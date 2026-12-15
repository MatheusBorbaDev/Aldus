-- Saúde do robô das leituras de vestibular (15/12/2026). Até aqui, uma página que o robô não conseguia ler ficava em silêncio: em 14/12
-- a Fuvest falhou no certificado (o site não envia a cadeia intermediária) e a UFRGS, que o servidor nunca conseguiu ler desde 25/11, passou
-- do tempo limite. Agora cada leitura guarda o motivo da falha e a data da última leitura certa, e o Admin mostra a situação de cada
-- página. A UFPR, que não tinha página para conferir, passa a ter a do Núcleo de Concursos. Requer 20261125120100_vestibular_watch.sql.
begin;

alter table aldus_admin_private.vestibular_watch
 add column last_ok_at timestamptz,
 add column last_error text check (last_error is null or last_error in ('certificate', 'timeout', 'http', 'network'));

-- Só o que os dados estabelecem: a última conferência que voltou 200 foi uma leitura certa. Falhas anteriores ficam sem motivo registrado.
update aldus_admin_private.vestibular_watch set last_ok_at = checked_at where last_status = 200;

create or replace function aldus_admin_private.vestibular_watch_collect() returns integer
language plpgsql security definer set search_path = '' as $$
declare w record; response record; fingerprint text; failure text; collected integer := 0;
begin
 for w in select * from aldus_admin_private.vestibular_watch where pending_request is not null loop
  select status_code, content, timed_out, error_msg into response from net._http_response where id = w.pending_request;
  if not found then continue; end if;
  fingerprint := case when response.status_code = 200 then aldus_admin_private.vestibular_fingerprint(response.content) end;
  failure := case
   when response.status_code = 200 then null
   when response.status_code is not null then 'http'
   when coalesce(response.timed_out, false) then 'timeout'
   when response.error_msg ~* 'certificate' then 'certificate'
   else 'network' end;
  update aldus_admin_private.vestibular_watch set
   checked_at = now(), last_status = response.status_code, pending_request = null, last_error = failure,
   last_ok_at = case when failure is null then now() else last_ok_at end,
   -- Primeira leitura só registra a base; aviso só quando uma página lida antes mudou de fato.
   changed_at = case when fingerprint is not null and w.last_fingerprint is not null and fingerprint <> w.last_fingerprint then now() else changed_at end,
   last_fingerprint = coalesce(fingerprint, last_fingerprint)
  where vestibular_id = w.vestibular_id;
  collected := collected + 1;
 end loop;
 return collected;
end $$;

-- Igual à de 20261125120000, mais 'watch': a situação da leitura de cada página (só quem tem acesso ao painel).
create or replace function public.vestibular_admin_read() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
 perform aldus_admin_private.require_permission('access');
 return jsonb_build_object(
  'vestibulares', coalesce((select jsonb_agg(to_jsonb(v) order by v.sort, v.id) from public.vestibulares v), '[]'),
  'lists', coalesce((select jsonb_agg(jsonb_build_object('vestibular_id', l.vestibular_id, 'exam_year', l.exam_year, 'source_url', l.source_url, 'books', l.books, 'updated_at', l.updated_at)
    order by l.vestibular_id, l.exam_year desc) from public.vestibular_reading_lists l), '[]'),
  'suggestions', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'vestibular_id', s.vestibular_id, 'message', s.message, 'created_at', s.created_at) order by s.created_at desc)
    from (select * from public.vestibular_suggestions where handled_at is null order by created_at desc limit 200) s), '[]'),
  'alerts', coalesce((select jsonb_agg(jsonb_build_object('vestibular_id', w.vestibular_id, 'changed_at', w.changed_at, 'checked_at', w.checked_at, 'status', w.last_status) order by w.changed_at desc)
    from aldus_admin_private.vestibular_watch w where w.changed_at is not null and (w.acknowledged_at is null or w.acknowledged_at < w.changed_at)), '[]'),
  'watch', coalesce((select jsonb_agg(jsonb_build_object('vestibular_id', w.vestibular_id, 'checked_at', w.checked_at, 'status', w.last_status, 'error', w.last_error, 'ok_at', w.last_ok_at)
    order by w.vestibular_id) from aldus_admin_private.vestibular_watch w), '[]'));
end $$;

-- UFPR: a página inicial do Núcleo de Concursos lista o vestibular de cada ano; "2028" nela avisa que a próxima edição começou.
update public.vestibulares set watch_url = 'https://servicos.nc.ufpr.br/PortalNC/Home' where id = 'ufpr' and watch_url is null;
commit;
