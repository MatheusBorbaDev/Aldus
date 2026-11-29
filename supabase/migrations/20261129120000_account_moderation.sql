-- Pausar, banir e excluir contas pelo Admin (29/11/2026, regras escolhidas pelo dono):
--  * pausar: prazo opcional, a conta volta sozinha no fim; administradores com users.write pausam e reativam contas pausadas;
--  * banir, desfazer banimento e excluir: só o OWNER; excluir só uma conta já pausada ou banida, e é definitivo;
--  * a pessoa vê a situação, o prazo e a mensagem escrita para ela; o motivo interno fica só na auditoria.
-- Incremental: profiles.account_status continua 'active'/'disabled' (as regras de acesso e os aplicativos antigos já bloqueiam
-- 'disabled'); tipo, prazo e mensagem ficam numa tabela privada. Requer 20261015194604_aldus_admin.sql. Local até o dono autorizar.
begin;

create table aldus_admin_private.account_restrictions (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 kind text not null check (kind in ('paused','banned')),
 until_at timestamptz,
 message text not null default '' check (char_length(message) <= 500),
 created_at timestamptz not null default now(),
 created_by uuid not null,
 deleting_at timestamptz, deleting_by uuid, deleting_request uuid,
 check (kind = 'paused' or until_at is null),
 check ((deleting_at is null) = (deleting_by is null) and (deleting_at is null) = (deleting_request is null))
);
create index account_restrictions_until on aldus_admin_private.account_restrictions (until_at) where until_at is not null;
alter table aldus_admin_private.account_restrictions enable row level security;
revoke all on aldus_admin_private.account_restrictions from public, anon, authenticated;

create function aldus_admin_private.bump_revision(p_resource text) returns bigint
language sql security definer set search_path = '' as $$
 insert into aldus_admin_private.revisions as r (resource, revision) values (p_resource, 1)
 on conflict (resource) do update set revision = r.revision + 1 returning r.revision;
$$;

-- A ação antiga (account_status) aceita qualquer users.write: sem esta trava, um administrador desfaria um banimento do OWNER
-- ou reabriria uma conta no meio da exclusão. Vale também para escrita manual no banco.
create function aldus_admin_private.guard_reactivation() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r aldus_admin_private.account_restrictions;
begin
 if new.account_status = 'active' then
  select * into r from aldus_admin_private.account_restrictions where user_id = new.id for update;
  if found then
   if r.kind = 'banned' or r.deleting_at is not null then raise exception 'restricted account' using errcode = '42501'; end if;
   delete from aldus_admin_private.account_restrictions where user_id = new.id;
  end if;
 end if;
 return new;
end $$;
create trigger aldus_guard_reactivation before update of account_status on public.profiles
for each row execute function aldus_admin_private.guard_reactivation();

-- A exclusão remove a restrição em cascata; o registro na auditoria nasce na mesma transação que apaga a conta.
create function aldus_admin_private.audit_account_deleted() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
 if old.deleting_at is not null then
  insert into public.aldus_admin_audit (actor, resource, action, outcome, reason, changes, request_id)
  values (old.deleting_by, 'user:' || old.user_id, 'account_deleted', 'success', null, jsonb_build_object('previous', old.kind), old.deleting_request);
 end if;
 return old;
end $$;
create trigger aldus_audit_account_deleted after delete on aldus_admin_private.account_restrictions
for each row execute function aldus_admin_private.audit_account_deleted();

-- Pausas vencidas voltam a ativas. Chamada pelo agendador e pela própria pessoa ao abrir o app.
create function aldus_admin_private.release_expired_pauses(p_user uuid default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare r record; released integer := 0;
begin
 if not exists (select 1 from aldus_admin_private.account_restrictions where kind = 'paused' and until_at <= now()
  and deleting_at is null and (p_user is null or user_id = p_user)) then return 0; end if;
 perform pg_advisory_xact_lock(hashtextextended('aldus_admin_changes', 0));
 for r in select user_id from aldus_admin_private.account_restrictions where kind = 'paused' and until_at <= now()
  and deleting_at is null and (p_user is null or user_id = p_user) for update loop
  delete from aldus_admin_private.account_restrictions where user_id = r.user_id;
  update public.profiles set account_status = 'active' where id = r.user_id;
  perform aldus_admin_private.bump_revision('user:' || r.user_id);
  insert into public.aldus_admin_audit (actor, resource, action, outcome, reason, changes)
  values (null, 'user:' || r.user_id, 'account_pause_ended', 'success', 'Prazo da pausa encerrado', '{}');
  released := released + 1;
 end loop;
 return released;
end $$;

-- Só a própria pessoa: situação, prazo e a mensagem escrita para ela. Nunca o motivo interno nem quem aplicou.
create function public.aldus_account_restriction() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
 if auth.uid() is null then raise exception 'session required' using errcode = '42501'; end if;
 perform aldus_admin_private.release_expired_pauses(auth.uid());
 return (select jsonb_build_object('kind', kind, 'until', until_at, 'message', message)
  from aldus_admin_private.account_restrictions where user_id = auth.uid());
end $$;

-- Nome que o administrador digita para confirmar banir/excluir: evita agir na conta errada.
create function aldus_admin_private.account_handle(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
 select coalesce(p.username, u.email, p.id::text) from public.profiles p join auth.users u on u.id = p.id where p.id = p_user;
$$;

-- Conferências comuns a moderar e excluir. Chamar depois do bloqueio global.
create function aldus_admin_private.check_account_target(p_target uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
 if not exists (select 1 from public.profiles where id = p_target) then raise exception 'account not found' using errcode = '22023'; end if;
 if p_target = auth.uid() then raise exception 'self administrative change denied' using errcode = '42501'; end if;
 -- Qualquer associação, mesmo revogada: o histórico administrativo segue ligado à conta.
 if exists (select 1 from public.aldus_admin_members where user_id = p_target) then
  raise exception 'admin account protected' using errcode = '42501'; end if;
 if (select count(*) from public.aldus_admin_audit where actor = auth.uid() and occurred_at > now() - interval '1 minute') >= 60 then
  raise exception 'administrative rate limit' using errcode = '54000'; end if;
end $$;

create function aldus_admin_private.failure_code(p_state text) returns text
language sql immutable set search_path = '' as $$
 select case p_state when '40001' then 'conflict' when '42501' then 'forbidden_or_mfa' when '54000' then 'rate_limit'
  when 'AL001' then 'deleting' when 'AL002' then 'state' when 'AL003' then 'confirmation' else 'invalid' end;
$$;

create function aldus_admin_private.audit_outsider(p_action text, p_request uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
 insert into public.aldus_admin_audit (actor, resource, action, outcome, changes, request_id)
 select auth.uid(), 'denied', left(coalesce(p_action, 'invalid'), 50), 'denied', '{"code":"forbidden_or_mfa"}', p_request
 where (select count(*) from public.aldus_admin_audit where actor = auth.uid() and outcome = 'denied' and occurred_at > now() - interval '1 minute') < 10;
 return jsonb_build_object('ok', false, 'code', 'forbidden_or_mfa');
end $$;

create function public.aldus_account_moderate(p_request_id uuid, p_action text, p_target uuid, p_expected_revision bigint,
 p_until timestamptz, p_message text, p_reason text, p_confirmation text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor_role text; request jsonb; receipt aldus_admin_private.receipts; current aldus_admin_private.account_restrictions;
 answer jsonb; next_revision bigint; note text := trim(coalesce(p_message, '')); account_state text;
begin
 if not aldus_admin_private.allowed('access') then return aldus_admin_private.audit_outsider(p_action, p_request_id); end if;
 request := jsonb_build_object('action', p_action, 'target', p_target, 'base', p_expected_revision, 'until', p_until, 'message', note, 'reason', p_reason);
 begin
  if p_request_id is null or p_target is null or p_expected_revision is null or p_expected_revision < 0
   or p_action is null or p_action not in ('pause', 'ban', 'reactivate', 'unban')
   or char_length(note) > 500 or char_length(trim(coalesce(p_reason, ''))) not between 8 and 500
   or (p_until is not null and p_action <> 'pause') then raise exception 'invalid command' using errcode = '22023'; end if;
  perform aldus_admin_private.require_permission('users.write');
  if not aldus_admin_private.recent_mfa() then raise exception 'recent TOTP MFA required' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('aldus_admin_changes', 0));
  -- A associação ou a sessão pode ter sido revogada durante a espera.
  perform aldus_admin_private.require_permission('users.write');
  if not aldus_admin_private.recent_mfa() then raise exception 'recent TOTP MFA required' using errcode = '42501'; end if;
  select role into actor_role from public.aldus_admin_members where user_id = auth.uid();
  if p_action in ('ban', 'unban') and actor_role <> 'OWNER' then raise exception 'OWNER required' using errcode = '42501'; end if;
  select * into receipt from aldus_admin_private.receipts where actor = auth.uid() and request_id = p_request_id;
  if found then
   if receipt.request <> request then raise exception 'request identity reused' using errcode = '22023'; end if;
   return receipt.response;
  end if;
  perform aldus_admin_private.check_account_target(p_target);
  if aldus_admin_private.revision('user:' || p_target) <> p_expected_revision then raise exception 'revision conflict' using errcode = '40001'; end if;
  select account_status into account_state from public.profiles where id = p_target for update;
  select * into current from aldus_admin_private.account_restrictions where user_id = p_target for update;
  if current.deleting_at is not null then raise exception 'deletion in progress' using errcode = 'AL001'; end if;
  if p_action = 'pause' then
   if p_until is not null and (p_until <= now() or p_until > now() + interval '5 years') then raise exception 'invalid end' using errcode = '22023'; end if;
   if current.kind is not distinct from 'banned' then raise exception 'banned account' using errcode = 'AL002'; end if;
  elsif p_action = 'ban' then
   if current.kind is not distinct from 'banned' then raise exception 'already banned' using errcode = 'AL002'; end if;
   if p_confirmation is distinct from 'BANIR ' || aldus_admin_private.account_handle(p_target) then raise exception 'confirmation' using errcode = 'AL003'; end if;
  elsif p_action = 'reactivate' then
   if current.kind is not distinct from 'banned' or account_state = 'active' then raise exception 'not paused' using errcode = 'AL002'; end if;
  elsif current.kind is distinct from 'banned' then raise exception 'not banned' using errcode = 'AL002';
  end if;
  if p_action in ('pause', 'ban') then
   update public.profiles set account_status = 'disabled' where id = p_target;
   insert into aldus_admin_private.account_restrictions (user_id, kind, until_at, message, created_by)
   values (p_target, case p_action when 'pause' then 'paused' else 'banned' end, p_until, note, auth.uid())
   on conflict (user_id) do update set kind = excluded.kind, until_at = excluded.until_at, message = excluded.message,
    created_by = excluded.created_by, created_at = now();
  else
   delete from aldus_admin_private.account_restrictions where user_id = p_target;
   update public.profiles set account_status = 'active' where id = p_target;
  end if;
  next_revision := aldus_admin_private.bump_revision('user:' || p_target);
  answer := jsonb_build_object('ok', true, 'revision', next_revision);
 exception when others then
  answer := jsonb_build_object('ok', false, 'code', aldus_admin_private.failure_code(sqlstate));
 end;
 -- A negativa é devolvida, não relançada, para a auditoria sobreviver à alteração desfeita.
 insert into public.aldus_admin_audit (actor, resource, action, outcome, reason, changes, request_id)
 values (auth.uid(), case when p_target is null then 'denied' else 'user:' || p_target end, left('account_' || coalesce(p_action, 'invalid'), 50),
  case when answer->>'ok' = 'true' then 'success' else 'denied' end, left(p_reason, 500),
  case when answer->>'ok' = 'true' then jsonb_build_object('until', p_until) else jsonb_build_object('code', answer->>'code') end, p_request_id);
 if answer->>'ok' = 'true' then insert into aldus_admin_private.receipts values (auth.uid(), p_request_id, request, answer); end if;
 return answer;
end $$;

-- Primeiro passo da exclusão. Chamada pela função account-admin-delete com a sessão do OWNER: confere tudo e trava a conta
-- (ninguém reativa depois disso). Os arquivos e o login são apagados pela função do servidor. Se ela falhar no meio, a conta
-- continua travada e o OWNER tenta de novo; nunca reabre com parte dos dados apagada.
create function public.aldus_account_delete_authorize(p_request_id uuid, p_target uuid, p_expected_revision bigint,
 p_reason text, p_confirmation text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare current aldus_admin_private.account_restrictions; answer jsonb; actor_role text;
begin
 if not aldus_admin_private.allowed('access') then return aldus_admin_private.audit_outsider('account_delete', p_request_id); end if;
 begin
  if p_request_id is null or p_target is null or p_expected_revision is null
   or char_length(trim(coalesce(p_reason, ''))) not between 8 and 500 then raise exception 'invalid command' using errcode = '22023'; end if;
  if not aldus_admin_private.recent_mfa() then raise exception 'recent TOTP MFA required' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('aldus_admin_changes', 0));
  perform aldus_admin_private.require_permission('users.write');
  if not aldus_admin_private.recent_mfa() then raise exception 'recent TOTP MFA required' using errcode = '42501'; end if;
  select role into actor_role from public.aldus_admin_members where user_id = auth.uid();
  if actor_role is distinct from 'OWNER' then raise exception 'OWNER required' using errcode = '42501'; end if;
  perform aldus_admin_private.check_account_target(p_target);
  select * into current from aldus_admin_private.account_restrictions where user_id = p_target for update;
  if not found then raise exception 'pause or ban first' using errcode = 'AL002'; end if;
  if p_confirmation is distinct from 'EXCLUIR ' || aldus_admin_private.account_handle(p_target) then raise exception 'confirmation' using errcode = 'AL003'; end if;
  -- Repetir o mesmo pedido (resposta perdida) continua a mesma exclusão; um pedido novo precisa da revisão atual.
  if current.deleting_request is distinct from p_request_id then
   if aldus_admin_private.revision('user:' || p_target) <> p_expected_revision then raise exception 'revision conflict' using errcode = '40001'; end if;
   update aldus_admin_private.account_restrictions set deleting_at = now(), deleting_by = auth.uid(), deleting_request = p_request_id where user_id = p_target;
   perform aldus_admin_private.bump_revision('user:' || p_target);
  end if;
  answer := jsonb_build_object('ok', true);
 exception when others then
  answer := jsonb_build_object('ok', false, 'code', aldus_admin_private.failure_code(sqlstate));
 end;
 insert into public.aldus_admin_audit (actor, resource, action, outcome, reason, changes, request_id)
 values (auth.uid(), case when p_target is null then 'denied' else 'user:' || p_target end, 'account_delete',
  case when answer->>'ok' = 'true' then 'success' else 'denied' end, left(p_reason, 500),
  case when answer->>'ok' = 'true' then '{}'::jsonb else jsonb_build_object('code', answer->>'code') end, p_request_id);
 return answer;
end $$;

-- Painel: resumo e lista com os mesmos filtros. Só contagens e metadados de conta; nenhum conteúdo da biblioteca.
create function public.aldus_accounts_read(p_filters jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare f_search text; f_status text; f_plan text; f_access text; f_books text; f_sort text; page_no integer; result jsonb;
begin
 perform aldus_admin_private.require_permission('users.read');
 f_search := left(trim(coalesce(p_filters->>'search', '')), 150);
 f_status := coalesce(p_filters->>'status', ''); f_plan := coalesce(p_filters->>'plan', '');
 f_access := coalesce(p_filters->>'access', ''); f_books := coalesce(p_filters->>'books', '');
 f_sort := coalesce(nullif(p_filters->>'sort', ''), 'recent'); page_no := coalesce((p_filters->>'page')::integer, 0);
 if f_status not in ('', 'active', 'paused', 'banned', 'disabled') or char_length(f_plan) > 64
  or f_access not in ('', '7d', '30d', 'older', 'never') or f_books not in ('', '0', '1-10', '11-50', '51+')
  or f_sort not in ('recent', 'oldest', 'name', 'access', 'books') or page_no < 0 or page_no > 100000 then
  raise exception 'invalid filter' using errcode = '22023'; end if;
 with base as (
  select p.id, p.display_name, p.username, u.email, u.created_at, u.last_sign_in_at,
   saas_private.effective_plan(p.id) as effective_plan, coalesce(r.kind, p.account_status) as situation,
   r.until_at, r.deleting_at is not null as deleting,
   exists (select 1 from public.aldus_admin_members m where m.user_id = p.id and m.active) as is_admin,
   case when u.last_sign_in_at is null then 'never' when u.last_sign_in_at >= now() - interval '7 days' then '7d'
    when u.last_sign_in_at >= now() - interval '30 days' then '30d' else 'older' end as access,
   coalesce(b.books, 0) as books
  from public.profiles p join auth.users u on u.id = p.id
  left join aldus_admin_private.account_restrictions r on r.user_id = p.id
  left join (select user_id, count(*) as books from public.user_library_items where kind = 'book' and deleted_at is null group by user_id) b on b.user_id = p.id
 ), sized as (
  select base.*, case when books = 0 then '0' when books <= 10 then '1-10' when books <= 50 then '11-50' else '51+' end as books_range from base
 ), filtered as materialized (
  select * from sized where (f_search = '' or strpos(lower(coalesce(display_name, '')), lower(f_search)) > 0
   or strpos(lower(coalesce(username, '')), lower(f_search)) > 0 or strpos(lower(coalesce(email, '')), lower(f_search)) > 0 or id::text = lower(f_search))
   and (f_status = '' or situation = f_status) and (f_plan = '' or effective_plan = f_plan)
   and (f_access = '' or access = f_access) and (f_books = '' or books_range = f_books)
 ), months as (
  select to_char(m, 'YYYY-MM') as month from generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') m
 )
 select jsonb_build_object(
  'total', (select count(*) from filtered), 'page', page_no, 'pageSize', 25, 'observedAt', now(),
  'summary', jsonb_build_object(
   'status', (select coalesce(jsonb_object_agg(situation, n), '{}') from (select situation, count(*) as n from filtered group by 1) x),
   'plan', (select coalesce(jsonb_object_agg(effective_plan, n), '{}') from (select effective_plan, count(*) as n from filtered where effective_plan is not null group by 1) x),
   'access', (select coalesce(jsonb_object_agg(access, n), '{}') from (select access, count(*) as n from filtered group by 1) x),
   'books', (select coalesce(jsonb_object_agg(books_range, n), '{}') from (select books_range, count(*) as n from filtered group by 1) x),
   'months', (select jsonb_agg(jsonb_build_object('month', months.month, 'count', (select count(*) from filtered where to_char(date_trunc('month', filtered.created_at), 'YYYY-MM') = months.month)) order by months.month) from months),
   'topBooks', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', coalesce(nullif(display_name, ''), username, 'Conta sem nome'), 'books', books) order by books desc, id), '[]')
     from (select * from filtered where books > 0 order by books desc, id limit 5) t)),
  'rows', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'display_name', display_name, 'username', username, 'email', email,
    'created_at', created_at, 'last_sign_in_at', last_sign_in_at, 'effective_plan', effective_plan, 'situation', situation,
    'until', until_at, 'deleting', deleting, 'is_admin', is_admin, 'books', books) order by position), '[]')
   from (select filtered.*, row_number() over (order by
     case when f_sort = 'recent' then created_at end desc nulls last, case when f_sort = 'oldest' then created_at end asc nulls last,
     case when f_sort = 'name' then lower(coalesce(nullif(display_name, ''), username, email)) end asc nulls last,
     case when f_sort = 'access' then last_sign_in_at end desc nulls last, case when f_sort = 'books' then books end desc nulls last, id) as position
     from filtered order by position limit 25 offset page_no * 25) page)
 ) into result;
 return jsonb_build_object('version', 1, 'source', 'server_database', 'data', result);
end $$;

-- Complemento da visão 360: situação detalhada e contagens por tipo. Nunca títulos, notas ou arquivos.
create function public.aldus_account_overview(p_target uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
 perform aldus_admin_private.require_permission('users.read');
 return jsonb_build_object('version', 1, 'source', 'server_database', 'data', (
  select jsonb_build_object('id', p.id, 'handle', aldus_admin_private.account_handle(p.id), 'situation', coalesce(r.kind, p.account_status),
   'until', r.until_at, 'message', coalesce(r.message, ''), 'restrictedAt', r.created_at, 'deleting', r.deleting_at is not null,
   'protected', exists (select 1 from public.aldus_admin_members m where m.user_id = p.id) or p.id = auth.uid(),
   'library', (select coalesce(jsonb_object_agg(kind, n), '{}') from (select kind, count(*) as n from public.user_library_items
     where user_id = p.id and deleted_at is null group by kind) c))
  from public.profiles p left join aldus_admin_private.account_restrictions r on r.user_id = p.id where p.id = p_target));
end $$;

revoke all on all functions in schema aldus_admin_private from public, anon, authenticated;
revoke all on function public.aldus_account_restriction(), public.aldus_accounts_read(jsonb), public.aldus_account_overview(uuid),
 public.aldus_account_moderate(uuid, text, uuid, bigint, timestamptz, text, text, text),
 public.aldus_account_delete_authorize(uuid, uuid, bigint, text, text) from public, anon, authenticated;
grant execute on function public.aldus_account_restriction(), public.aldus_accounts_read(jsonb), public.aldus_account_overview(uuid),
 public.aldus_account_moderate(uuid, text, uuid, bigint, timestamptz, text, text, text),
 public.aldus_account_delete_authorize(uuid, uuid, bigint, text, text) to authenticated;
notify pgrst, 'reload schema';
commit;
