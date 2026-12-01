-- Leitura em conjunto (30/11/2026, tarefa 8 de 8): permissão para mostrar o próprio trecho e saída de quem criou o clube.
-- NÃO APLICADA: depende da autorização do dono. Testada só em PostgreSQL local (PGlite). Requer 20261130180000_community_moderation.
-- Regras: sem permissão (o padrão), o servidor não envia o trecho de ninguém aos outros membros; a permissão vale por clube e pode ser
-- desligada a qualquer momento; quando quem cuida do clube sai, o membro ativo mais antigo assume e nada da conversa é apagado; sem
-- outro membro ativo, a saída é recusada; na fila de denúncias, o autor do nome e da descrição continua sendo quem criou o clube.
-- As funções trocadas mantêm nome, parâmetros e permissões. Apps antigos recebem 0 no trecho de quem não permitiu.
begin;

alter table public.community_club_members add column shares_milestone boolean not null default false;

-- Quem criou o clube: não muda quando outra pessoa assume. Fica vazio se a conta de quem criou for excluída.
alter table public.community_clubs add column created_by uuid references auth.users(id) on delete set null;
update public.community_clubs set created_by = owner_id;
create function public.community_club_creator() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
 NEW.created_by := NEW.owner_id;
 return NEW;
end $$;
create trigger community_club_creator before insert on public.community_clubs for each row execute function public.community_club_creator();
revoke all on function public.community_club_creator() from public, anon, authenticated;

-- Cada pessoa decide só por si.
create function public.community_set_milestone_sharing(p_club uuid, p_share boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare actor uuid := public.community_actor();
begin
 perform public.community_require_visible_club(p_club);
 if p_share is null then raise exception 'community:text' using errcode = 'P0001'; end if;
 update public.community_club_members set shares_milestone = p_share where club_id = p_club and user_id = actor;
 if not found then raise exception 'community:target' using errcode = 'P0001'; end if;
end $$;
revoke all on function public.community_set_milestone_sharing(uuid, boolean) from public, anon;
grant execute on function public.community_set_milestone_sharing(uuid, boolean) to authenticated;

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
  'me', jsonb_build_object('role', me.role, 'reached_milestone', me.reached_milestone, 'shares_milestone', me.shares_milestone),
  'members', coalesce((select jsonb_agg(public.community_public_name(m.user_id) || jsonb_build_object('role', m.role, 'shares_milestone', m.shares_milestone,
    'reached_milestone', case when m.user_id = actor or m.shares_milestone then m.reached_milestone else 0 end) order by m.joined_at)
   from public.community_club_members m where m.club_id = p_club and not public.community_blocked_between(actor, m.user_id)), '[]'::jsonb));
end $$;

create or replace function public.community_leave_club(p_club uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare actor uuid := public.community_actor(); heir uuid;
begin
 -- Uma saída por vez em cada clube: duas pessoas saindo juntas não deixam o clube sem ninguém cuidando dele.
 perform 1 from public.community_clubs c where c.id = p_club for update;
 if public.community_club_role(p_club, actor) = 'owner' then
  -- Um clube ocultado pela moderação não é passado adiante.
  perform public.community_require_visible_club(p_club);
  select m.user_id into heir from public.community_club_members m
  where m.club_id = p_club and m.user_id <> actor and public.community_author_active(m.user_id)
  order by m.joined_at, m.user_id limit 1 for update;
  if heir is null then raise exception 'community:owner' using errcode = 'P0001'; end if;
  update public.community_club_members set role = 'owner' where club_id = p_club and user_id = heir;
  update public.community_clubs set owner_id = heir where id = p_club;
 end if;
 delete from public.community_club_members where club_id = p_club and user_id = actor;
end $$;

-- Igual à anterior, menos o autor do clube: quem criou, e não quem cuida dele agora.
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
  when 'profile' then (select jsonb_build_object('author', a.id, 'title', coalesce(p.display_name, a.username), 'body', coalesce(p.bio, ''),
   'createdAt', null, 'removed', false, 'hidden', false) from public.profiles a left join public.community_profiles p on p.user_id = a.id where a.id = p_target)
 end;
$$;

notify pgrst, 'reload schema';
commit;
