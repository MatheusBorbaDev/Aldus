-- Escolas: o aluno denuncia um arquivo enviado à turma, e o Admin decide na mesma fila da Comunidade (14/12/2026). NÃO APLICADA: depende da
-- autorização do dono. Requer 20261201120000 (Comunidade) e 20261203190000 (turmas) com as anteriores delas.
-- ORDEM: o site com o Admin que conhece "Arquivo de turma" vai ao ar ANTES desta migration; um Admin antigo recusa a fila inteira ao ver um
-- tipo novo. Depois de aplicada, liga-se `SCHOOL_FILE_REPORTS_ENABLED`.
-- Regras: só aluno da turma denuncia, só arquivo enviado (o acervo é do Aldus), até 20 denúncias por dia; o professor não fica sabendo de quem
-- foi; ocultar tira o arquivo dos alunos sem apagar nada, e restaurar devolve. Quem já baixou continua com a própria cópia.
-- As quatro funções trocadas mantêm nome, parâmetros e permissões.
begin;

alter table public.community_content_reports drop constraint community_content_reports_kind_check;
alter table public.community_content_reports add constraint community_content_reports_kind_check check (kind in ('club_comment', 'thread', 'post', 'club', 'school_book'));
alter table aldus_admin_private.community_cases drop constraint community_cases_kind_check;
alter table aldus_admin_private.community_cases add constraint community_cases_kind_check check (kind in ('club_comment', 'thread', 'post', 'club', 'profile', 'school_book'));
alter table public.school_class_books add column hidden_at timestamptz;

create function public.school_report_book(p_book uuid, p_reason text, p_details text) returns void
language plpgsql security definer set search_path = '' as $$
declare target public.school_class_books; details text := pg_catalog.btrim(coalesce(p_details, ''));
begin
 select * into target from public.school_class_books where id = p_book;
 if not found then raise exception 'school: not found' using errcode = '22023'; end if;
 perform public.school_require(target.class_id, 'student');
 if target.source <> 'upload' or p_reason is null or p_reason not in ('spam', 'harassment', 'impersonation', 'illegal_content', 'other')
  or pg_catalog.char_length(details) > 1000 then raise exception 'school: invalid report' using errcode = '22023'; end if;
 if (select pg_catalog.count(*) from public.community_content_reports r where r.reporter_id = auth.uid() and r.created_at > pg_catalog.now() - interval '1 day') >= 20 then
  raise exception 'school: report limit' using errcode = '54000'; end if;
 insert into public.community_content_reports (reporter_id, kind, content_id, reason, details) values (auth.uid(), 'school_book', p_book, p_reason, details)
 on conflict (reporter_id, kind, content_id) do update set reason = excluded.reason, details = excluded.details, created_at = pg_catalog.now();
end $$;
revoke all on function public.school_report_book(uuid, text, text) from public, anon;
grant execute on function public.school_report_book(uuid, text, text) to authenticated;

-- O professor continua lendo o próprio arquivo: sem isso o Storage não o deixa apagar.
create or replace function public.school_file_allowed(p_name text, p_upload boolean) returns boolean language sql stable security definer set search_path = '' as $$
 select p_name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}\.(epub|pdf)$' and exists (
  select 1 from public.school_class_books b
  where b.class_id::text = split_part(p_name, '/', 1) and b.file_name = split_part(p_name, '/', 2)
   and public.school_role(b.class_id, auth.uid()) = any (case when p_upload then array['teacher'] when b.hidden_at is not null then array['teacher'] else array['teacher', 'student'] end))
$$;

-- Igual à anterior, mais `hidden`; o aluno não recebe o endereço do arquivo oculto.
create or replace function public.school_class_detail(p_class uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare target public.school_classes; role text;
begin
 perform public.school_require(p_class, 'any');
 role := public.school_role(p_class, auth.uid());
 select * into target from public.school_classes where id = p_class;
 return jsonb_build_object('id', target.id, 'name', target.name, 'role', role, 'teacher', public.school_member_name(target.teacher_id),
  'inviteCode', case when role = 'teacher' then target.invite_code end,
  'books', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'title', b.title, 'author', b.author, 'source', b.source, 'hidden', b.hidden_at is not null,
            'filePath', case when b.file_name is null or (b.hidden_at is not null and role <> 'teacher') then null else b.class_id::text || '/' || b.file_name end,
            'linkedBookId', (select library_book_id from public.school_member_books l where l.class_book_id = b.id and l.user_id = auth.uid())) order by b.created_at), '[]'::jsonb)
            from public.school_class_books b where b.class_id = p_class),
  -- Com um campeonato aberto ou ao vivo nesse deck, o aluno não recebe as respostas (só depois de encerrado).
  'decks', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'title', d.title, 'size', jsonb_array_length(d.cards),
            'cards', case when role = 'teacher' or not exists (select 1 from public.school_championships c where c.deck_id = d.id and c.status <> 'finished'
              and not (c.mode = 'period' and c.ends_at <= now())) then d.cards end) order by d.created_at), '[]'::jsonb) from public.school_class_decks d where d.class_id = p_class),
  'championships', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'deckId', c.deck_id, 'mode', c.mode,
            'status', case when c.mode = 'period' and c.status = 'open' and c.ends_at <= now() then 'finished' else c.status end, 'endsAt', c.ends_at) order by c.created_at desc), '[]'::jsonb)
            from public.school_championships c where c.class_id = p_class));
end $$;

-- Igual à anterior, mais o arquivo da turma: título, autor, formato e turma. O arquivo em si não é aberto por aqui.
create or replace function aldus_admin_private.community_content(p_kind text, p_target uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
 select case p_kind
  when 'thread' then (select jsonb_build_object('author', t.author_id, 'title', t.title, 'body', t.body, 'createdAt', t.created_at,
   'removed', t.removed_at is not null, 'hidden', t.hidden_at is not null) from public.community_threads t where t.id = p_target)
  when 'post' then (select jsonb_build_object('author', p.author_id, 'title', null, 'body', p.body, 'createdAt', p.created_at,
   'removed', p.removed_at is not null, 'hidden', p.hidden_at is not null) from public.community_posts p where p.id = p_target)
  when 'club_comment' then (select jsonb_build_object('author', k.author_id, 'title', null, 'body', k.body, 'createdAt', k.created_at,
   'removed', k.removed_at is not null, 'hidden', k.hidden_at is not null) from public.community_club_comments k where k.id = p_target)
  when 'club' then (select jsonb_build_object('author', c.created_by, 'title', c.name || ' · ' || c.book_title,
   'body', pg_catalog.concat_ws(E'\n', nullif(c.description, ''), pg_catalog.array_to_string(c.milestones, E'\n')), 'createdAt', c.created_at,
   'removed', false, 'hidden', c.hidden_at is not null) from public.community_clubs c where c.id = p_target)
  when 'school_book' then (select jsonb_build_object('author', c.teacher_id, 'title', b.title,
   'body', pg_catalog.concat_ws(E'\n', nullif(b.author, ''), 'Arquivo ' || pg_catalog.upper(pg_catalog.split_part(b.file_name, '.', 2)) || ' da turma ' || c.name), 'createdAt', b.created_at,
   'removed', false, 'hidden', b.hidden_at is not null) from public.school_class_books b join public.school_classes c on c.id = b.class_id where b.id = p_target)
  when 'profile' then (select jsonb_build_object('author', a.id, 'title', coalesce(p.display_name, a.username), 'body', coalesce(p.bio, ''),
   'createdAt', null, 'removed', false, 'hidden', false) from public.profiles a left join public.community_profiles p on p.user_id = a.id where a.id = p_target)
 end;
$$;

-- Igual à anterior, mais ocultar e restaurar o arquivo da turma.
create or replace function public.aldus_community_moderate(p_request_id uuid, p_kind text, p_target uuid, p_action text, p_expected_revision bigint,
 p_seen_until timestamptz, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb; receipt aldus_admin_private.receipts; content jsonb; resource text; answer jsonb; actor_role text; next_revision bigint;
begin
 if not aldus_admin_private.allowed('access') then return aldus_admin_private.audit_outsider('community_moderate', p_request_id); end if;
 resource := 'community:' || p_kind || ':' || p_target;
 request := jsonb_build_object('action', 'community_' || p_action, 'target', resource, 'base', p_expected_revision, 'seen', p_seen_until, 'reason', p_reason);
 begin
  if p_request_id is null or p_target is null or p_expected_revision is null or p_expected_revision < 0 or p_seen_until is null
   or p_kind is null or p_kind not in ('club_comment', 'thread', 'post', 'club', 'profile', 'school_book')
   or p_action is null or p_action not in ('hide', 'restore', 'close') or (p_kind = 'profile' and p_action <> 'close')
   or char_length(trim(coalesce(p_reason, ''))) not between 8 and 500 then raise exception 'invalid command' using errcode = '22023'; end if;
  perform aldus_admin_private.require_permission('users.write');
  if not aldus_admin_private.recent_mfa() then raise exception 'recent TOTP MFA required' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('aldus_admin_changes', 0));
  -- A associação ou a sessão pode ter sido revogada durante a espera.
  perform aldus_admin_private.require_permission('users.write');
  if not aldus_admin_private.recent_mfa() then raise exception 'recent TOTP MFA required' using errcode = '42501'; end if;
  select role into actor_role from public.aldus_admin_members where user_id = auth.uid();
  select * into receipt from aldus_admin_private.receipts where actor = auth.uid() and request_id = p_request_id;
  if found then
   if receipt.request <> request then raise exception 'request identity reused' using errcode = '22023'; end if;
   return receipt.response;
  end if;
  if (select count(*) from public.aldus_admin_audit where actor = auth.uid() and occurred_at > now() - interval '1 minute') >= 60 then
   raise exception 'administrative rate limit' using errcode = '54000'; end if;
  -- Só se decide sobre algo denunciado, e só até uma denúncia que existe.
  if not exists (select 1 from aldus_admin_private.community_all_reports r where r.kind = p_kind and r.target_id = p_target and r.created_at >= p_seen_until) then
   raise exception 'report not found' using errcode = '22023'; end if;
  if aldus_admin_private.revision(resource) <> p_expected_revision then raise exception 'revision conflict' using errcode = '40001'; end if;
  content := aldus_admin_private.community_content(p_kind, p_target);
  if content is null and p_action <> 'close' then raise exception 'content gone' using errcode = 'AL002'; end if;
  if actor_role is distinct from 'OWNER' and exists (select 1 from public.aldus_admin_members where user_id = (content->>'author')::uuid) then
   raise exception 'OWNER required' using errcode = '42501'; end if;
  if p_action <> 'close' then
   if (content->>'hidden')::boolean = (p_action = 'hide') then raise exception 'already done' using errcode = 'AL002'; end if;
   case p_kind
    when 'thread' then update public.community_threads set hidden_at = case p_action when 'hide' then now() end where id = p_target;
    when 'post' then update public.community_posts set hidden_at = case p_action when 'hide' then now() end where id = p_target;
    when 'club_comment' then update public.community_club_comments set hidden_at = case p_action when 'hide' then now() end where id = p_target;
    when 'club' then update public.community_clubs set hidden_at = case p_action when 'hide' then now() end where id = p_target;
    when 'school_book' then update public.school_class_books set hidden_at = case p_action when 'hide' then now() end where id = p_target;
   end case;
  end if;
  insert into aldus_admin_private.community_cases as c (kind, target_id, reviewed_through) values (p_kind, p_target, p_seen_until)
  on conflict (kind, target_id) do update set reviewed_through = greatest(c.reviewed_through, excluded.reviewed_through);
  next_revision := aldus_admin_private.bump_revision(resource);
  answer := jsonb_build_object('ok', true, 'revision', next_revision);
 exception when others then
  answer := jsonb_build_object('ok', false, 'code', aldus_admin_private.failure_code(sqlstate));
 end;
 -- A negativa é devolvida, não relançada, para a auditoria sobreviver. O texto da publicação nunca entra nela.
 insert into public.aldus_admin_audit (actor, resource, action, outcome, reason, changes, request_id)
 values (auth.uid(), coalesce(left(resource, 120), 'denied'), left('community_' || coalesce(p_action, 'invalid'), 50),
  case when answer->>'ok' = 'true' then 'success' else 'denied' end, left(p_reason, 500),
  case when answer->>'ok' = 'true' then '{}'::jsonb else jsonb_build_object('code', answer->>'code') end, p_request_id);
 if answer->>'ok' = 'true' then insert into aldus_admin_private.receipts values (auth.uid(), p_request_id, request, answer); end if;
 return answer;
end $$;

notify pgrst, 'reload schema';
commit;
