-- Comunidade (auditoria 08/12/2026, confirmado em 14/12): tópicos e clubes com mais de 500 mensagens devolviam as 500 mais antigas, e as
-- novas nunca apareciam. Agora voltam as 500 mais recentes, na mesma ordem de leitura (da mais antiga para a mais nova; no clube, por
-- trecho). Só troca estas duas funções, iguais às de 20261130180000 fora da ordem; `create or replace` mantém dono e permissões.
create or replace function public.community_list_club_comments(p_club uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := public.community_actor(); me public.community_club_members%rowtype;
begin
 perform public.community_require_visible_club(p_club);
 select * into me from public.community_club_members m where m.club_id = p_club and m.user_id = actor;
 if not found then raise exception 'community:target' using errcode = 'P0001'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'milestone', k.milestone, 'body', k.body, 'created_at', k.created_at,
   'author', public.community_public_name(k.author_id), 'mine', k.author_id = actor) order by k.milestone, k.created_at, k.id)
  from (select * from public.community_club_comments k where k.club_id = p_club and k.removed_at is null and k.hidden_at is null
   and k.milestone <= me.reached_milestone and public.community_author_active(k.author_id)
   and not public.community_blocked_between(actor, k.author_id) order by k.created_at desc, k.id desc limit 500) k), '[]'::jsonb);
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
    'author', public.community_public_name(p.author_id), 'mine', p.author_id = actor) order by p.created_at, p.id)
   from (select * from public.community_posts p where p.thread_id = p_thread and p.removed_at is null and p.hidden_at is null
    and public.community_author_active(p.author_id)
    and not public.community_blocked_between(actor, p.author_id) order by p.created_at desc, p.id desc limit 500) p), '[]'::jsonb));
end $$;
