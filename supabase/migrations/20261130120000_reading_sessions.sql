-- Diário de leitura entre aparelhos (30/11/2026). APLICADA em 03/12/2026 (ledger 20261203115858) com a autorização do dono e a Política 0.20.
-- Tabela separada de propósito: os aplicativos já instalados recusam tipos desconhecidos em user_library_items e parariam de
-- sincronizar tudo. Uma sessão só cresce (mesmo id, mais tempo ativo), então não existe conflito: vale a mais longa.
-- Guarda só datas, duração, modo e meta de foco; nenhum título, trecho ou nota. Requer 20261015160539 (library_account_active).
begin;

create sequence public.user_reading_sessions_revision_seq;
create table public.user_reading_sessions (
 user_id uuid not null references public.profiles(id) on delete cascade,
 id text not null check (char_length(id) between 1 and 200 and id !~ '[/\\]'),
 book_id text not null check (char_length(book_id) between 1 and 200 and book_id !~ '[/\\]'),
 format text not null check (format in ('epub', 'pdf', 'reflow')),
 started_at bigint not null check (started_at > 0),
 ended_at bigint not null,
 active_seconds integer not null check (active_seconds between 10 and 604800),
 focus_goal_minutes integer check (focus_goal_minutes between 1 and 1440),
 focus_goal_reached boolean,
 revision bigint not null default nextval('public.user_reading_sessions_revision_seq'),
 primary key (user_id, id),
 check (ended_at >= started_at and active_seconds::bigint * 1000 <= ended_at - started_at + 1000)
);
create unique index user_reading_sessions_changes on public.user_reading_sessions (user_id, revision);
alter table public.user_reading_sessions enable row level security;
-- Leitura e escrita só pela função abaixo: nenhuma política e nenhuma permissão direta.
revoke all on public.user_reading_sessions from public, anon, authenticated;
revoke all on sequence public.user_reading_sessions_revision_seq from public, anon, authenticated;

-- Recebe as sessões novas deste aparelho e devolve as que mudaram depois do cursor. Sempre da própria conta, e só se ela estiver ativa.
create function public.reading_sessions_sync(p_sessions jsonb, p_after bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); answer jsonb;
begin
 if not public.library_account_active() then raise exception 'active account required' using errcode = '42501'; end if;
 if p_sessions is null or jsonb_typeof(p_sessions) <> 'array' or jsonb_array_length(p_sessions) > 200 or p_after is null or p_after < 0 then
  raise exception 'invalid sessions' using errcode = '22023'; end if;
 -- Um aparelho por vez em cada conta: sem isto, uma revisão menor poderia aparecer depois de o outro aparelho já ter passado dela.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text || '/reading-sessions', 0));
 insert into public.user_reading_sessions as s (user_id, id, book_id, format, started_at, ended_at, active_seconds, focus_goal_minutes, focus_goal_reached)
 select distinct on (item->>'id') actor, item->>'id', item->>'bookId', item->>'format', (item->>'startedAt')::bigint, (item->>'endedAt')::bigint,
  (item->>'activeSeconds')::integer, (item->>'focusGoalMinutes')::integer, (item->>'focusGoalReached')::boolean
 from jsonb_array_elements(p_sessions) item order by item->>'id', (item->>'activeSeconds')::integer desc
 on conflict (user_id, id) do update set ended_at = excluded.ended_at, active_seconds = excluded.active_seconds,
  focus_goal_minutes = excluded.focus_goal_minutes, focus_goal_reached = excluded.focus_goal_reached,
  revision = nextval('public.user_reading_sessions_revision_seq')
 where s.book_id = excluded.book_id and s.format = excluded.format and s.started_at = excluded.started_at and s.active_seconds < excluded.active_seconds;
 if (select count(*) from public.user_reading_sessions where user_id = actor) > 20000 then
  raise exception 'too many sessions' using errcode = '54000'; end if;
 select jsonb_build_object(
  'sessions', coalesce(jsonb_agg(jsonb_build_object('id', id, 'bookId', book_id, 'format', format, 'startedAt', started_at, 'endedAt', ended_at,
   'activeSeconds', active_seconds, 'focusGoalMinutes', focus_goal_minutes, 'focusGoalReached', focus_goal_reached) order by revision), '[]'::jsonb),
  'cursor', coalesce(max(revision), p_after), 'more', count(*) = 500)
 into answer from (select * from public.user_reading_sessions where user_id = actor and revision > p_after order by revision limit 500) page;
 return answer;
end $$;
revoke all on function public.reading_sessions_sync(jsonb, bigint) from public, anon, authenticated;
grant execute on function public.reading_sessions_sync(jsonb, bigint) to authenticated;
notify pgrst, 'reload schema';
commit;
