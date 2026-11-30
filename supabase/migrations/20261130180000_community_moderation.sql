-- Comunidade: fila de denúncias no Admin, denúncia de clube, convite com o nome do clube e publicações ligadas à situação da conta
-- (30/11/2026). NÃO APLICADA: depende da autorização do dono. Nada muda nas migrações antigas; as funções trocadas mantêm nome,
-- parâmetros e permissões. Requer 20261116120000 (clubes e fóruns), 20261129120000 (moderação de contas) e as anteriores delas.
-- Regras: só administrador com users.write e TOTP recente lê ou decide, e só vê o que foi denunciado, nunca quem denunciou; publicação
-- de quem é da administração só o OWNER decide; ocultar não apaga; toda decisão fica na auditoria, sem o texto da publicação.
begin;

alter table public.community_content_reports drop constraint community_content_reports_kind_check;
alter table public.community_content_reports add constraint community_content_reports_kind_check check (kind in ('club_comment', 'thread', 'post', 'club'));
create index community_content_reports_target on public.community_content_reports (kind, content_id, created_at);
create index community_reports_target on public.community_reports (target_user_id, created_at);

-- Ocultado pela moderação: separado de removed_at (remoção pela própria pessoa), para restaurar sem desfazer uma remoção.
alter table public.community_clubs add column hidden_at timestamptz;
alter table public.community_club_comments add column hidden_at timestamptz;
alter table public.community_threads add column hidden_at timestamptz;
alter table public.community_posts add column hidden_at timestamptz;

-- Até quando as denúncias de cada item foram analisadas. Uma denúncia posterior reabre o caso sozinha.
create table aldus_admin_private.community_cases (
 kind text not null check (kind in ('club_comment', 'thread', 'post', 'club', 'profile')),
 target_id uuid not null,
 reviewed_through timestamptz not null,
 primary key (kind, target_id)
);
alter table aldus_admin_private.community_cases enable row level security;
revoke all on aldus_admin_private.community_cases from public, anon, authenticated;

-- ===== O que os leitores veem =====
create function public.community_author_active(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
 select exists (select 1 from public.profiles a where a.id = p_user and a.account_status = 'active');
$$;
revoke all on function public.community_author_active(uuid) from public, anon, authenticated;

create function public.community_require_visible_club(p_club uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
 if not exists (select 1 from public.community_clubs c where c.id = p_club and c.hidden_at is null) then
  raise exception 'community:target' using errcode = 'P0001'; end if;
end $$;
revoke all on function public.community_require_visible_club(uuid) from public, anon, authenticated;

-- Só quem tem o código vê o nome do clube e do livro antes de entrar; nunca membros, trechos, descrição ou conversas.
create function public.community_preview_club(p_invite_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := public.community_actor(); club public.community_clubs%rowtype;
begin
 select * into club from public.community_clubs c where c.invite_code = pg_catalog.upper(pg_catalog.btrim(coalesce(p_invite_code, '')));
 if not found or club.hidden_at is not null or public.community_blocked_between(actor, club.owner_id) then
  raise exception 'community:target' using errcode = 'P0001'; end if;
 return jsonb_build_object('name', club.name, 'book_title', club.book_title);
end $$;
revoke all on function public.community_preview_club(text) from public, anon;
grant execute on function public.community_preview_club(text) to authenticated;

create or replace function public.community_join_club(p_invite_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare actor uuid := public.community_actor(); club public.community_clubs%rowtype;
begin
 select * into club from public.community_clubs c where c.invite_code = pg_catalog.upper(pg_catalog.btrim(coalesce(p_invite_code, '')));
 if not found or club.hidden_at is not null or public.community_blocked_between(actor, club.owner_id) then
  raise exception 'community:target' using errcode = 'P0001'; end if;
 if exists (select 1 from public.community_club_members m where m.club_id = club.id and m.user_id = actor) then return club.id; end if;
 perform public.community_rate((select pg_catalog.count(*) from public.community_club_members m where m.club_id = club.id), 50);
 perform public.community_rate((select pg_catalog.count(*) from public.community_club_members m where m.user_id = actor), 50);
 insert into public.community_club_members (club_id, user_id, role) values (club.id, actor, 'member');
 return club.id;
end $$;

create or replace function public.community_list_my_clubs()
returns table (club_id uuid, name text, book_title text, role text, reached_milestone integer, milestone_count integer)
language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := public.community_actor();
begin
 return query select c.id, c.name, c.book_title, m.role, m.reached_milestone, pg_catalog.cardinality(c.milestones)
 from public.community_club_members m join public.community_clubs c on c.id = m.club_id
 where m.user_id = actor and c.hidden_at is null order by c.name limit 100;
end $$;

create or replace function public.community_club_detail(p_club uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := public.community_actor(); club public.community_clubs%rowtype; me public.community_club_members%rowtype;
begin
 perform public.community_require_visible_club(p_club);
 select * into me from public.community_club_members m where m.club_id = p_club and m.user_id = actor;
 if not found then raise exception 'community:target' using errcode = 'P0001'; end if;
 select * into club from public.community_clubs c where c.id = p_club;
 return jsonb_build_object(
  'club', jsonb_build_object('id', club.id, 'name', club.name, 'description', club.description, 'book_title', club.book_title,
   'milestones', to_jsonb(club.milestones), 'owner_id', club.owner_id,
   'invite_code', case when me.role = 'owner' then club.invite_code end),
  'me', jsonb_build_object('role', me.role, 'reached_milestone', me.reached_milestone),
  'members', coalesce((select jsonb_agg(public.community_public_name(m.user_id) || jsonb_build_object('role', m.role, 'reached_milestone', m.reached_milestone) order by m.joined_at)
   from public.community_club_members m where m.club_id = p_club and not public.community_blocked_between(actor, m.user_id)), '[]'::jsonb));
end $$;

create or replace function public.community_set_club_milestone(p_club uuid, p_milestone integer) returns void
language plpgsql security definer set search_path = '' as $$
declare actor uuid := public.community_actor(); total integer;
begin
 perform public.community_require_visible_club(p_club);
 if public.community_club_role(p_club, actor) is null then raise exception 'community:target' using errcode = 'P0001'; end if;
 select pg_catalog.cardinality(c.milestones) into total from public.community_clubs c where c.id = p_club;
 if p_milestone is null or p_milestone < 0 or p_milestone > total then raise exception 'community:text' using errcode = 'P0001'; end if;
 update public.community_club_members set reached_milestone = p_milestone where club_id = p_club and user_id = actor;
end $$;

create or replace function public.community_add_club_comment(p_club uuid, p_milestone integer, p_body text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare actor uuid := public.community_actor(); me public.community_club_members%rowtype; total integer; created uuid;
begin
 perform public.community_require_visible_club(p_club);
 select * into me from public.community_club_members m where m.club_id = p_club and m.user_id = actor;
 if not found then raise exception 'community:target' using errcode = 'P0001'; end if;
 select pg_catalog.cardinality(c.milestones) into total from public.community_clubs c where c.id = p_club;
 if p_milestone is null or p_milestone < 1 or p_milestone > total or p_milestone > me.reached_milestone then
  raise exception 'community:milestone' using errcode = 'P0001'; end if;
 perform public.community_rate((select pg_catalog.count(*) from public.community_club_comments k
  where k.author_id = actor and k.created_at > pg_catalog.now() - interval '1 hour'), 30);
 insert into public.community_club_comments (club_id, author_id, milestone, body)
 values (p_club, actor, p_milestone, public.community_clean_text(p_body, 1, 2000)) returning id into created;
 return created;
end $$;

create or replace function public.community_list_club_comments(p_club uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := public.community_actor(); me public.community_club_members%rowtype;
begin
 perform public.community_require_visible_club(p_club);
 select * into me from public.community_club_members m where m.club_id = p_club and m.user_id = actor;
 if not found then raise exception 'community:target' using errcode = 'P0001'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'milestone', k.milestone, 'body', k.body, 'created_at', k.created_at,
   'author', public.community_public_name(k.author_id), 'mine', k.author_id = actor) order by k.milestone, k.created_at)
  from (select * from public.community_club_comments k where k.club_id = p_club and k.removed_at is null and k.hidden_at is null
   and k.milestone <= me.reached_milestone and public.community_author_active(k.author_id)
   and not public.community_blocked_between(actor, k.author_id) order by k.milestone, k.created_at limit 500) k), '[]'::jsonb);
end $$;

create or replace function public.community_regenerate_invite(p_club uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare actor uuid := public.community_actor(); code text;
begin
 perform public.community_require_visible_club(p_club);
 if coalesce(public.community_club_role(p_club, actor), '') <> 'owner' then raise exception 'community:target' using errcode = 'P0001'; end if;
 code := pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(gen_random_uuid()::text, '-', ''), 1, 10));
 update public.community_clubs set invite_code = code where id = p_club;
 return code;
end $$;

create or replace function public.community_list_threads(p_query text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := public.community_actor(); needle text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_query, '')));
begin
 if pg_catalog.char_length(needle) > 80 then raise exception 'community:query' using errcode = 'P0001'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'contains_spoilers', t.contains_spoilers,
   'created_at', t.created_at, 'author', public.community_public_name(t.author_id), 'mine', t.author_id = actor) order by t.created_at desc)
  from (select * from public.community_threads t where t.removed_at is null and t.hidden_at is null and public.community_author_active(t.author_id)
   and not public.community_blocked_between(actor, t.author_id)
   and (needle = '' or pg_catalog.strpos(pg_catalog.lower(t.title), needle) > 0) order by t.created_at desc limit 50) t), '[]'::jsonb);
end $$;

create or replace function public.community_thread_detail(p_thread uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := public.community_actor(); thread public.community_threads%rowtype;
begin
 select * into thread from public.community_threads t where t.id = p_thread and t.removed_at is null and t.hidden_at is null;
 if not found or not public.community_author_active(thread.author_id) or public.community_blocked_between(actor, thread.author_id) then
  raise exception 'community:target' using errcode = 'P0001'; end if;
 return jsonb_build_object(
  'thread', jsonb_build_object('id', thread.id, 'title', thread.title, 'body', thread.body, 'contains_spoilers', thread.contains_spoilers,
   'created_at', thread.created_at, 'author', public.community_public_name(thread.author_id), 'mine', thread.author_id = actor),
  'posts', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'body', p.body, 'contains_spoilers', p.contains_spoilers, 'created_at', p.created_at,
    'author', public.community_public_name(p.author_id), 'mine', p.author_id = actor) order by p.created_at)
   from (select * from public.community_posts p where p.thread_id = p_thread and p.removed_at is null and p.hidden_at is null
    and public.community_author_active(p.author_id)
    and not public.community_blocked_between(actor, p.author_id) order by p.created_at limit 500) p), '[]'::jsonb));
end $$;

create or replace function public.community_add_post(p_thread uuid, p_body text, p_spoilers boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare actor uuid := public.community_actor(); author uuid; created uuid;
begin
 select t.author_id into author from public.community_threads t where t.id = p_thread and t.removed_at is null and t.hidden_at is null;
 if author is null or not public.community_author_active(author) or public.community_blocked_between(actor, author) then
  raise exception 'community:target' using errcode = 'P0001'; end if;
 perform public.community_rate((select pg_catalog.count(*) from public.community_posts p
  where p.author_id = actor and p.created_at > pg_catalog.now() - interval '1 hour'), 60);
 insert into public.community_posts (thread_id, author_id, body, contains_spoilers)
 values (p_thread, actor, public.community_clean_text(p_body, 1, 4000), coalesce(p_spoilers, false)) returning id into created;
 return created;
end $$;

-- Igual à anterior, mais o clube (nome, descrição e trechos): só membros denunciam, e ninguém denuncia o próprio clube.
create or replace function public.community_report_content(p_kind text, p_id uuid, p_reason text, p_details text) returns void
language plpgsql security definer set search_path = '' as $$
declare actor uuid := public.community_actor(); details text := pg_catalog.btrim(coalesce(p_details, ''));
begin
 if p_kind is null or p_reason is null or p_kind not in ('club_comment', 'thread', 'post', 'club')
  or p_reason not in ('spam', 'harassment', 'impersonation', 'illegal_content', 'other')
  or pg_catalog.char_length(details) > 1000 then raise exception 'community:report' using errcode = 'P0001'; end if;
 if not ((p_kind = 'thread' and exists (select 1 from public.community_threads where id = p_id))
  or (p_kind = 'post' and exists (select 1 from public.community_posts where id = p_id))
  or (p_kind = 'club' and coalesce(public.community_club_role(p_id, actor), '') = 'member')
  or (p_kind = 'club_comment' and exists (select 1 from public.community_club_comments k
   join public.community_club_members m on m.club_id = k.club_id and m.user_id = actor where k.id = p_id))) then
  raise exception 'community:target' using errcode = 'P0001'; end if;
 perform public.community_rate((select pg_catalog.count(*) from public.community_content_reports r
  where r.reporter_id = actor and r.created_at > pg_catalog.now() - interval '1 day'), 20);
 insert into public.community_content_reports (reporter_id, kind, content_id, reason, details) values (actor, p_kind, p_id, p_reason, details)
 on conflict (reporter_id, kind, content_id) do update set reason = excluded.reason, details = excluded.details, created_at = pg_catalog.now();
end $$;

-- ===== Fila do Admin =====
create view aldus_admin_private.community_all_reports as
 select kind, content_id as target_id, reason, details, created_at from public.community_content_reports
 union all select 'profile', target_user_id, reason, details, created_at from public.community_reports;
revoke all on aldus_admin_private.community_all_reports from public, anon, authenticated;

-- Só o item denunciado. Sem ele (apagado com a conta ou com o clube), devolve null: nada é reconstruído.
create function aldus_admin_private.community_content(p_kind text, p_target uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
 select case p_kind
  when 'thread' then (select jsonb_build_object('author', t.author_id, 'title', t.title, 'body', t.body, 'createdAt', t.created_at,
   'removed', t.removed_at is not null, 'hidden', t.hidden_at is not null) from public.community_threads t where t.id = p_target)
  when 'post' then (select jsonb_build_object('author', p.author_id, 'title', null, 'body', p.body, 'createdAt', p.created_at,
   'removed', p.removed_at is not null, 'hidden', p.hidden_at is not null) from public.community_posts p where p.id = p_target)
  when 'club_comment' then (select jsonb_build_object('author', k.author_id, 'title', null, 'body', k.body, 'createdAt', k.created_at,
   'removed', k.removed_at is not null, 'hidden', k.hidden_at is not null) from public.community_club_comments k where k.id = p_target)
  when 'club' then (select jsonb_build_object('author', c.owner_id, 'title', c.name || ' · ' || c.book_title,
   'body', pg_catalog.concat_ws(E'\n', nullif(c.description, ''), pg_catalog.array_to_string(c.milestones, E'\n')), 'createdAt', c.created_at,
   'removed', false, 'hidden', c.hidden_at is not null) from public.community_clubs c where c.id = p_target)
  when 'profile' then (select jsonb_build_object('author', a.id, 'title', coalesce(p.display_name, a.username), 'body', coalesce(p.bio, ''),
   'createdAt', null, 'removed', false, 'hidden', false) from public.profiles a left join public.community_profiles p on p.user_id = a.id where a.id = p_target)
 end;
$$;

create function public.aldus_community_reports_read(p_status text default 'open', p_page integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
 perform aldus_admin_private.require_permission('users.write');
 -- Uma denúncia pode trazer uma conversa privada de clube: ler também exige o segundo fator recente.
 if not aldus_admin_private.recent_mfa() then raise exception 'recent TOTP MFA required' using errcode = '42501'; end if;
 if p_status is null or p_status not in ('open', 'closed') or p_page is null or p_page < 0 or p_page > 10000 then
  raise exception 'invalid filter' using errcode = '22023'; end if;
 with grouped as (
  select r.kind, r.target_id, max(r.created_at) as latest, count(*) as total from aldus_admin_private.community_all_reports r group by 1, 2
 ), selected as (
  select g.*, c.reviewed_through from grouped g left join aldus_admin_private.community_cases c using (kind, target_id)
  where (c.reviewed_through is null or g.latest > c.reviewed_through) = (p_status = 'open')
  order by g.latest desc, g.kind, g.target_id limit 26 offset p_page * 25
 ), numbered as (
  select s.*, row_number() over (order by s.latest desc, s.kind, s.target_id) as n, aldus_admin_private.community_content(s.kind, s.target_id) as content from selected s
 )
 select jsonb_build_object('version', 1, 'page', p_page, 'more', count(*) > 25, 'rows', coalesce(jsonb_agg(jsonb_build_object(
   'kind', n.kind, 'target', n.target_id, 'total', n.total, 'latest', n.latest,
   'revision', aldus_admin_private.revision('community:' || n.kind || ':' || n.target_id),
   -- Motivo, detalhes e data; nunca quem denunciou.
   'reports', (select jsonb_agg(jsonb_build_object('reason', x.reason, 'details', x.details, 'createdAt', x.created_at) order by x.created_at desc)
    from (select * from aldus_admin_private.community_all_reports r where r.kind = n.kind and r.target_id = n.target_id order by r.created_at desc limit 20) x),
   'content', n.content - 'author',
   'author', (select jsonb_build_object('id', a.id, 'username', a.username, 'status', coalesce(r.kind, a.account_status),
     'protected', exists (select 1 from public.aldus_admin_members m where m.user_id = a.id))
    from public.profiles a left join aldus_admin_private.account_restrictions r on r.user_id = a.id where a.id = (n.content->>'author')::uuid)
  ) order by n.n) filter (where n.n <= 25), '[]'::jsonb)) into result from numbered n;
 return result;
end $$;

-- hide/restore: muda o que os leitores veem; close: encerra sem ocultar. p_seen_until é a denúncia mais nova que a pessoa leu: uma que
-- chegue depois mantém o caso aberto. Repetir o mesmo pedido devolve a mesma resposta.
create function public.aldus_community_moderate(p_request_id uuid, p_kind text, p_target uuid, p_action text, p_expected_revision bigint,
 p_seen_until timestamptz, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare request jsonb; receipt aldus_admin_private.receipts; content jsonb; resource text; answer jsonb; actor_role text; next_revision bigint;
begin
 if not aldus_admin_private.allowed('access') then return aldus_admin_private.audit_outsider('community_moderate', p_request_id); end if;
 resource := 'community:' || p_kind || ':' || p_target;
 request := jsonb_build_object('action', 'community_' || p_action, 'target', resource, 'base', p_expected_revision, 'seen', p_seen_until, 'reason', p_reason);
 begin
  if p_request_id is null or p_target is null or p_expected_revision is null or p_expected_revision < 0 or p_seen_until is null
   or p_kind is null or p_kind not in ('club_comment', 'thread', 'post', 'club', 'profile')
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

revoke all on function aldus_admin_private.community_content(text, uuid) from public, anon, authenticated;
revoke all on function public.aldus_community_reports_read(text, integer), public.aldus_community_moderate(uuid, text, uuid, text, bigint, timestamptz, text) from public, anon, authenticated;
grant execute on function public.aldus_community_reports_read(text, integer), public.aldus_community_moderate(uuid, text, uuid, text, bigint, timestamptz, text) to authenticated;
notify pgrst, 'reload schema';
commit;
