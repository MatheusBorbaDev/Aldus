-- Estudo entre aparelhos (Estudo 2.0, fase 6, 18/12/2026), com a autorização do dono e a Política 0.24.
-- Tabelas separadas de propósito: os aplicativos já instalados recusam tipos desconhecidos em user_library_items e parariam de
-- sincronizar tudo. Cada deck, flashcard, palavra, ficha, frase de capítulo e os ajustes são um item com revisão (CAS): o aparelho
-- diz em qual revisão editou, e a escrita só entra se ela ainda for a atual. Exclusão de deck, flashcard, palavra e ficha é
-- permanente (não volta por aparelho antigo). As revisões de flashcard só se somam (mesmo id não duplica), então não conflitam.
-- Teto por conta: 30 MB de itens (as figuras levam a imagem), 60 mil itens e 500 mil revisões. Requer 20261015160539
-- (library_account_active). Sem acesso direto: só a função, só da própria conta, só com a conta ativa.
begin;

create sequence public.user_study_revision_seq;
create table public.user_study_items (
 user_id uuid not null references public.profiles(id) on delete cascade,
 kind text not null check (kind in ('deck', 'card', 'word', 'entity', 'chapter', 'settings')),
 id text not null check (char_length(id) between 1 and 600),
 deleted boolean not null default false,
 payload jsonb,
 bytes integer not null default 0 check (bytes between 0 and 1500000),
 revision bigint not null default nextval('public.user_study_revision_seq'),
 primary key (user_id, kind, id),
 check ((deleted and payload is null and bytes = 0 and kind in ('deck', 'card', 'word', 'entity')) or (not deleted and jsonb_typeof(payload) = 'object'))
);
create unique index user_study_items_changes on public.user_study_items (user_id, revision);
create table public.user_study_reviews (
 user_id uuid not null references public.profiles(id) on delete cascade,
 id text not null check (char_length(id) between 1 and 200),
 card_id text not null check (char_length(card_id) between 1 and 200),
 rating smallint not null check (rating between 1 and 4),
 reviewed_at bigint not null check (reviewed_at > 0),
 duration_ms integer not null check (duration_ms between 0 and 86400000),
 revision bigint not null default nextval('public.user_study_revision_seq'),
 primary key (user_id, id)
);
create unique index user_study_reviews_changes on public.user_study_reviews (user_id, revision);
alter table public.user_study_items enable row level security;
alter table public.user_study_reviews enable row level security;
-- Leitura e escrita só pela função abaixo: nenhuma política e nenhuma permissão direta.
revoke all on public.user_study_items from public, anon, authenticated;
revoke all on public.user_study_reviews from public, anon, authenticated;
revoke all on sequence public.user_study_revision_seq from public, anon, authenticated;

-- Recebe as mudanças deste aparelho e devolve as da conta depois dos cursores. O que este aparelho acabou de gravar não volta
-- na resposta (ele já tem); o recusado volta em `rejected` com a versão atual, e o que passaria do teto de espaço, em `refused`.
create function public.study_sync(p_items jsonb, p_reviews jsonb, p_after bigint, p_after_reviews bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
 actor uuid := auth.uid();
 item jsonb; v_kind text; v_id text; v_base bigint; v_deleted boolean; v_payload jsonb; v_bytes integer; v_rev bigint; v_found boolean;
 cur public.user_study_items;
 total bigint; items_before bigint; reviews_before bigint; inserted boolean := false;
 accepted jsonb := '[]'::jsonb; rejected jsonb := '[]'::jsonb; refused jsonb := '[]'::jsonb;
 page jsonb; page_cursor bigint; more boolean; review_page jsonb; review_cursor bigint; more_reviews boolean;
begin
 if not public.library_account_active() then raise exception 'active account required' using errcode = '42501'; end if;
 if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 100
  or p_reviews is null or jsonb_typeof(p_reviews) <> 'array' or jsonb_array_length(p_reviews) > 500
  or p_after is null or p_after < 0 or p_after_reviews is null or p_after_reviews < 0 then
  raise exception 'invalid study' using errcode = '22023'; end if;
 -- Um aparelho por vez em cada conta: as revisões novas desta conta são sempre as maiores, e o cursor não pula nenhuma.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text || '/study', 0));
 select coalesce(sum(bytes), 0), coalesce(max(revision), 0) into total, items_before from public.user_study_items where user_id = actor;
 select coalesce(max(revision), 0) into reviews_before from public.user_study_reviews where user_id = actor;

 for item in select value from jsonb_array_elements(p_items) loop
  if jsonb_typeof(item) <> 'object' or jsonb_typeof(item->'kind') <> 'string' or jsonb_typeof(item->'id') <> 'string'
   or jsonb_typeof(item->'base') <> 'number' or jsonb_typeof(item->'deleted') <> 'boolean' then
   raise exception 'invalid study item' using errcode = '22023'; end if;
  v_kind := item->>'kind'; v_id := item->>'id'; v_base := (item->>'base')::bigint; v_deleted := (item->>'deleted')::boolean; v_payload := item->'payload';
  if v_base < 0 or v_kind not in ('deck', 'card', 'word', 'entity', 'chapter', 'settings') or char_length(v_id) not between 1 and 600 then
   raise exception 'invalid study item' using errcode = '22023'; end if;
  if v_deleted then
   if v_kind not in ('deck', 'card', 'word', 'entity') or (v_payload is not null and jsonb_typeof(v_payload) <> 'null') then
    raise exception 'invalid study item' using errcode = '22023'; end if;
   v_payload := null; v_bytes := 0;
  else
   if jsonb_typeof(v_payload) is distinct from 'object' then raise exception 'invalid study item' using errcode = '22023'; end if;
   v_bytes := octet_length(v_payload::text);
   if v_bytes > 1500000 then raise exception 'study item too large' using errcode = '22023'; end if;
  end if;
  select * into cur from public.user_study_items where user_id = actor and kind = v_kind and id = v_id for update;
  v_found := found;
  if (not v_found and v_base = 0 and not v_deleted) or (v_found and cur.revision = v_base and not (cur.deleted and not v_deleted)) then
   if v_bytes > coalesce(cur.bytes, 0) and total - coalesce(cur.bytes, 0) + v_bytes > 31457280 then
    refused := refused || jsonb_build_object('kind', v_kind, 'id', v_id);
    continue;
   end if;
   if v_found then
    update public.user_study_items set deleted = v_deleted, payload = v_payload, bytes = v_bytes, revision = nextval('public.user_study_revision_seq')
     where user_id = actor and kind = v_kind and id = v_id returning revision into v_rev;
   else
    insert into public.user_study_items (user_id, kind, id, deleted, payload, bytes) values (actor, v_kind, v_id, v_deleted, v_payload, v_bytes)
     returning revision into v_rev;
    inserted := true;
   end if;
   total := total - coalesce(cur.bytes, 0) + v_bytes;
   accepted := accepted || jsonb_build_object('kind', v_kind, 'id', v_id, 'revision', v_rev);
  elsif v_found then
   rejected := rejected || jsonb_build_object('kind', v_kind, 'id', v_id, 'revision', cur.revision, 'deleted', cur.deleted, 'payload', cur.payload);
  else
   rejected := rejected || jsonb_build_object('kind', v_kind, 'id', v_id, 'missing', true);
  end if;
 end loop;
 if inserted and (select count(*) from public.user_study_items where user_id = actor) > 60000 then
  raise exception 'too many study items' using errcode = '54000'; end if;

 insert into public.user_study_reviews (user_id, id, card_id, rating, reviewed_at, duration_ms)
 select distinct on (r->>'id') actor, r->>'id', r->>'cardId', (r->>'rating')::smallint, (r->>'reviewedAt')::bigint, (r->>'durationMs')::integer
 from jsonb_array_elements(p_reviews) r order by r->>'id'
 on conflict (user_id, id) do nothing;
 if jsonb_array_length(p_reviews) > 0 and (select count(*) from public.user_study_reviews where user_id = actor) > 500000 then
  raise exception 'too many study reviews' using errcode = '54000'; end if;

 -- Página de itens: até 200 e cerca de 2 MB (sempre ao menos um), sem o que este pedido gravou.
 select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'id', id, 'revision', revision, 'deleted', deleted, 'payload', payload) order by revision), '[]'::jsonb), max(revision)
 into page, page_cursor
 from (select *, sum(bytes) over (order by revision rows unbounded preceding) as running
  from (select * from public.user_study_items where user_id = actor and revision > p_after and revision <= items_before order by revision limit 200) first_rows) sized
 where running - bytes < 2000000;
 more := exists (select 1 from public.user_study_items where user_id = actor and revision > coalesce(page_cursor, p_after) and revision <= items_before);
 if not more then select greatest(coalesce(max(revision), 0), p_after) into page_cursor from public.user_study_items where user_id = actor;
 end if;

 select coalesce(jsonb_agg(jsonb_build_object('id', id, 'cardId', card_id, 'rating', rating, 'reviewedAt', reviewed_at, 'durationMs', duration_ms) order by revision), '[]'::jsonb), max(revision)
 into review_page, review_cursor
 from (select * from public.user_study_reviews where user_id = actor and revision > p_after_reviews and revision <= reviews_before order by revision limit 1000) r;
 more_reviews := exists (select 1 from public.user_study_reviews where user_id = actor and revision > coalesce(review_cursor, p_after_reviews) and revision <= reviews_before);
 if not more_reviews then select greatest(coalesce(max(revision), 0), p_after_reviews) into review_cursor from public.user_study_reviews where user_id = actor;
 end if;

 return jsonb_build_object('accepted', accepted, 'rejected', rejected, 'refused', refused, 'items', page, 'cursor', page_cursor, 'more', more,
  'reviews', review_page, 'reviewCursor', review_cursor, 'moreReviews', more_reviews);
end $$;
revoke all on function public.study_sync(jsonb, jsonb, bigint, bigint) from public, anon, authenticated;
grant execute on function public.study_sync(jsonb, jsonb, bigint, bigint) to authenticated;
notify pgrst, 'reload schema';
commit;
