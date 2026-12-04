-- Módulo Escolas, etapas 2 a 7 (03/12/2026; plano em docs/context/community-estudo.md §13.6, decisões do dono): turma com convite por
-- APLICADA em 04/12/2026 (ledger 20261204101306).
-- código, idade (13 anos ou mais) e consentimento ao entrar; livros da turma (acervo ou arquivo com declaração de direito); painel do
-- professor só com agregados (posição, tempo, quantos grifos, acertos), nunca trecho ou nota; decks de verdadeiro ou falso; campeonato
-- por período e ao vivo, corrigidos no servidor. Nada aparece na Comunidade. Tabelas fechadas: tudo passa pelas funções abaixo.

create table public.school_classes (
 id uuid primary key default gen_random_uuid(),
 teacher_id uuid not null references public.profiles(id) on delete cascade,
 name text not null check (char_length(btrim(name)) between 3 and 80),
 invite_code text not null unique check (invite_code ~ '^[A-HJ-NP-Z2-9]{8}$'),
 created_at timestamptz not null default now()
);
create table public.school_class_members (
 class_id uuid not null references public.school_classes(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 age_group text not null check (age_group in ('13-17', '18+')),
 guardian_aware boolean not null,
 consented_at timestamptz not null default now(),
 primary key (class_id, user_id),
 check (age_group = '18+' or guardian_aware)
);
create table public.school_class_books (
 id uuid primary key default gen_random_uuid(),
 class_id uuid not null references public.school_classes(id) on delete cascade,
 title text not null check (char_length(btrim(title)) between 1 and 200),
 author text not null default '' check (char_length(author) <= 200),
 source text not null check (source in ('acervo', 'upload')),
 file_name text check (file_name is null or file_name ~ '^[a-f0-9-]{36}\.(epub|pdf)$'),
 declared_rights_at timestamptz,
 created_at timestamptz not null default now(),
 check (source = 'acervo' or (file_name is not null and declared_rights_at is not null))
);
create table public.school_member_books (
 class_id uuid not null,
 user_id uuid not null,
 class_book_id uuid not null references public.school_class_books(id) on delete cascade,
 library_book_id text not null check (char_length(library_book_id) between 1 and 200 and library_book_id !~ '[/\\]'),
 primary key (class_id, user_id, class_book_id),
 foreign key (class_id, user_id) references public.school_class_members(class_id, user_id) on delete cascade
);
create table public.school_class_decks (
 id uuid primary key default gen_random_uuid(),
 class_id uuid not null references public.school_classes(id) on delete cascade,
 title text not null check (char_length(btrim(title)) between 3 and 80),
 cards jsonb not null check (jsonb_typeof(cards) = 'array' and jsonb_array_length(cards) between 1 and 100),
 created_at timestamptz not null default now()
);
create table public.school_deck_results (
 id bigint generated always as identity primary key,
 deck_id uuid not null references public.school_class_decks(id) on delete cascade,
 class_id uuid not null,
 user_id uuid not null,
 correct integer not null check (correct >= 0),
 total integer not null check (total > 0 and correct <= total),
 at timestamptz not null default now(),
 foreign key (class_id, user_id) references public.school_class_members(class_id, user_id) on delete cascade
);
create table public.school_championships (
 id uuid primary key default gen_random_uuid(),
 class_id uuid not null references public.school_classes(id) on delete cascade,
 deck_id uuid not null references public.school_class_decks(id) on delete cascade,
 mode text not null check (mode in ('period', 'live')),
 status text not null check (status in ('open', 'live', 'finished')),
 ends_at timestamptz,
 current_index integer,
 question_started_at timestamptz,
 created_at timestamptz not null default now(),
 check (mode = 'live' or ends_at is not null)
);
create table public.school_championship_answers (
 championship_id uuid not null references public.school_championships(id) on delete cascade,
 class_id uuid not null,
 user_id uuid not null,
 card_index integer not null check (card_index >= 0),
 answer boolean not null,
 correct boolean not null,
 answered_ms integer not null check (answered_ms >= 0),
 primary key (championship_id, user_id, card_index),
 foreign key (class_id, user_id) references public.school_class_members(class_id, user_id) on delete cascade
);
do $$ declare t text; begin
 foreach t in array array['school_classes','school_class_members','school_class_books','school_member_books','school_class_decks','school_deck_results','school_championships','school_championship_answers'] loop
  execute format('alter table public.%I enable row level security', t);
  execute format('revoke all on public.%I from public, anon, authenticated', t);
 end loop;
end $$;

-- Papel na turma: 'teacher', 'student' ou null. Professor só enquanto a aprovação dele valer.
create function public.school_role(p_class uuid, p_user uuid) returns text language sql stable security definer set search_path = '' as $$
 select case
  when exists (select 1 from public.school_classes c join public.school_teachers t on t.user_id = c.teacher_id and t.status = 'approved'
               where c.id = p_class and c.teacher_id = p_user) then 'teacher'
  when exists (select 1 from public.school_class_members m where m.class_id = p_class and m.user_id = p_user) then 'student'
  else null end
$$;
revoke all on function public.school_role(uuid, uuid) from public, anon, authenticated;

create function public.school_require(p_class uuid, p_role text) returns void language plpgsql stable security definer set search_path = '' as $$
declare actual text := public.school_role(p_class, auth.uid());
begin
 if not public.library_account_active() then raise exception 'active account required' using errcode = '42501'; end if;
 if actual is null or (p_role <> 'any' and actual <> p_role) then raise exception 'school: not allowed' using errcode = '42501'; end if;
end $$;
revoke all on function public.school_require(uuid, text) from public, anon, authenticated;

-- Nome que o professor e a turma veem: o nome de exibição, ou o @; nunca o e-mail.
create function public.school_member_name(p_user uuid) returns text language sql stable security definer set search_path = '' as $$
 select coalesce(nullif(btrim(p.display_name), ''), '@' || p.username, 'Aluno') from public.profiles p where p.id = p_user
$$;
revoke all on function public.school_member_name(uuid) from public, anon, authenticated;

-- ---------- Etapa 2: turma, convite, entrada e saída ----------
create function public.school_create_class(p_name text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare code text; created public.school_classes; alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
 if not public.library_account_active() then raise exception 'active account required' using errcode = '42501'; end if;
 if not exists (select 1 from public.school_teachers where user_id = auth.uid() and status = 'approved') then raise exception 'school: teacher approval required' using errcode = '42501'; end if;
 if (select count(*) from public.school_classes where teacher_id = auth.uid()) >= 30 then raise exception 'school: class limit' using errcode = '54000'; end if;
 loop
  code := (select string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '') from generate_series(1, 8));
  exit when not exists (select 1 from public.school_classes where invite_code = code);
 end loop;
 insert into public.school_classes (teacher_id, name, invite_code) values (auth.uid(), btrim(p_name), code) returning * into created;
 return jsonb_build_object('id', created.id, 'name', created.name, 'inviteCode', created.invite_code);
end $$;

create function public.school_delete_class(p_class uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
 perform public.school_require(p_class, 'teacher');
 -- Os arquivos saem antes, pela API do Storage (o Supabase recusa apagar direto na tabela); a regra aldus_school_files_delete permite ao professor.
 delete from public.school_classes where id = p_class;
end $$;

create function public.school_join_class(p_code text, p_age_group text, p_guardian_aware boolean, p_consent boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare target public.school_classes;
begin
 if not public.library_account_active() then raise exception 'active account required' using errcode = '42501'; end if;
 if p_consent is distinct from true or p_age_group not in ('13-17', '18+') or (p_age_group = '13-17' and p_guardian_aware is distinct from true) then
  raise exception 'school: consent required' using errcode = '22023'; end if;
 select * into target from public.school_classes where invite_code = upper(btrim(coalesce(p_code, '')));
 if not found then raise exception 'school: invite not found' using errcode = '22023'; end if;
 if target.teacher_id = auth.uid() then raise exception 'school: teacher cannot join' using errcode = '22023'; end if;
 if (select count(*) from public.school_class_members where class_id = target.id) >= 80 then raise exception 'school: class full' using errcode = '54000'; end if;
 insert into public.school_class_members (class_id, user_id, age_group, guardian_aware) values (target.id, auth.uid(), p_age_group, p_age_group = '13-17' or coalesce(p_guardian_aware, false))
 on conflict (class_id, user_id) do update set age_group = excluded.age_group, guardian_aware = excluded.guardian_aware, consented_at = now();
 return target.id;
end $$;

-- Sair (ou ser removido) apaga tudo o que a turma tinha da pessoa: ligações de livros, resultados e respostas.
create function public.school_leave_class(p_class uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
 perform public.school_require(p_class, 'student');
 delete from public.school_class_members where class_id = p_class and user_id = auth.uid();
end $$;
create function public.school_remove_member(p_class uuid, p_user uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
 perform public.school_require(p_class, 'teacher');
 delete from public.school_class_members where class_id = p_class and user_id = p_user;
end $$;

create function public.school_my_classes() returns jsonb language sql stable security definer set search_path = '' as $$
 select coalesce(jsonb_agg(item order by item->>'name'), '[]'::jsonb) from (
  select jsonb_build_object('id', c.id, 'name', c.name, 'role', 'teacher', 'inviteCode', c.invite_code,
   'members', (select count(*) from public.school_class_members m where m.class_id = c.id)) as item
  from public.school_classes c where c.teacher_id = auth.uid() and public.school_role(c.id, auth.uid()) = 'teacher'
  union all
  select jsonb_build_object('id', c.id, 'name', c.name, 'role', 'student', 'teacher', public.school_member_name(c.teacher_id)) as item
  from public.school_class_members m join public.school_classes c on c.id = m.class_id where m.user_id = auth.uid()) classes
$$;

-- ---------- Etapa 3: livros da turma ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
 values ('aldus-school-files', 'aldus-school-files', false, 104857600, array['application/epub+zip', 'application/pdf'])
 on conflict (id) do nothing;

create function public.school_file_allowed(p_name text, p_upload boolean) returns boolean language sql stable security definer set search_path = '' as $$
 select p_name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}\.(epub|pdf)$' and exists (
  select 1 from public.school_class_books b
  where b.class_id::text = split_part(p_name, '/', 1) and b.file_name = split_part(p_name, '/', 2)
   and public.school_role(b.class_id, auth.uid()) = any (case when p_upload then array['teacher'] else array['teacher', 'student'] end))
$$;
revoke all on function public.school_file_allowed(text, boolean) from public;
grant execute on function public.school_file_allowed(text, boolean) to authenticated;
create policy aldus_school_files_read on storage.objects for select to authenticated using (bucket_id = 'aldus-school-files' and public.school_file_allowed(name, false));
create policy aldus_school_files_insert on storage.objects for insert to authenticated with check (bucket_id = 'aldus-school-files' and public.school_file_allowed(name, true));
create policy aldus_school_files_delete on storage.objects for delete to authenticated using (bucket_id = 'aldus-school-files' and public.school_file_allowed(name, true));

create function public.school_add_book(p_class uuid, p_title text, p_author text, p_source text, p_extension text, p_declared_rights boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare created public.school_class_books; file text;
begin
 perform public.school_require(p_class, 'teacher');
 if p_source not in ('acervo', 'upload') then raise exception 'school: invalid source' using errcode = '22023'; end if;
 if p_source = 'upload' and (p_declared_rights is distinct from true or p_extension not in ('epub', 'pdf')) then raise exception 'school: rights declaration required' using errcode = '22023'; end if;
 if (select count(*) from public.school_class_books where class_id = p_class) >= 20 then raise exception 'school: book limit' using errcode = '54000'; end if;
 insert into public.school_class_books (class_id, title, author, source) values (p_class, btrim(p_title), btrim(coalesce(p_author, '')), 'acervo') returning * into created;
 if p_source = 'upload' then
  file := created.id::text || '.' || p_extension;
  update public.school_class_books set source = 'upload', file_name = file, declared_rights_at = now() where id = created.id returning * into created;
 end if;
 return jsonb_build_object('id', created.id, 'uploadPath', case when file is null then null else p_class::text || '/' || file end);
end $$;

create function public.school_remove_book(p_book uuid) returns void language plpgsql security definer set search_path = '' as $$
declare target public.school_class_books;
begin
 select * into target from public.school_class_books where id = p_book;
 if not found then raise exception 'school: not found' using errcode = '22023'; end if;
 perform public.school_require(target.class_id, 'teacher');
 -- O arquivo sai antes, pela API do Storage (ver school_delete_class).
 delete from public.school_class_books where id = p_book;
end $$;

-- O aluno liga o livro da turma a um livro da própria biblioteca (o mesmo id da sincronização).
create function public.school_link_book(p_book uuid, p_library_book text) returns void language plpgsql security definer set search_path = '' as $$
declare target public.school_class_books;
begin
 select * into target from public.school_class_books where id = p_book;
 if not found then raise exception 'school: not found' using errcode = '22023'; end if;
 perform public.school_require(target.class_id, 'student');
 if p_library_book is null then delete from public.school_member_books where class_book_id = p_book and user_id = auth.uid(); return; end if;
 insert into public.school_member_books (class_id, user_id, class_book_id, library_book_id) values (target.class_id, auth.uid(), p_book, p_library_book)
 on conflict (class_id, user_id, class_book_id) do update set library_book_id = excluded.library_book_id;
end $$;

-- ---------- Etapas 5 a 7: decks e campeonatos (cards de verdadeiro ou falso) ----------
create function public.school_clean_cards(p_cards jsonb) returns jsonb language plpgsql immutable set search_path = '' as $$
declare item jsonb; result jsonb := '[]'::jsonb;
begin
 if jsonb_typeof(p_cards) <> 'array' or jsonb_array_length(p_cards) not between 1 and 100 then raise exception 'school: invalid cards' using errcode = '22023'; end if;
 for item in select * from jsonb_array_elements(p_cards) loop
  if jsonb_typeof(item->'isTrue') <> 'boolean' or char_length(btrim(coalesce(item->>'statement', ''))) not between 3 and 300
   or char_length(coalesce(item->>'explanation', '')) > 500 then raise exception 'school: invalid cards' using errcode = '22023'; end if;
  result := result || jsonb_build_array(jsonb_build_object('statement', btrim(item->>'statement'), 'isTrue', (item->>'isTrue')::boolean, 'explanation', btrim(coalesce(item->>'explanation', ''))));
 end loop;
 return result;
end $$;
revoke all on function public.school_clean_cards(jsonb) from public, anon, authenticated;

create function public.school_add_deck(p_class uuid, p_title text, p_cards jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare created uuid;
begin
 perform public.school_require(p_class, 'teacher');
 if (select count(*) from public.school_class_decks where class_id = p_class) >= 50 then raise exception 'school: deck limit' using errcode = '54000'; end if;
 insert into public.school_class_decks (class_id, title, cards) values (p_class, btrim(p_title), public.school_clean_cards(p_cards)) returning id into created;
 return created;
end $$;
create function public.school_remove_deck(p_deck uuid) returns void language plpgsql security definer set search_path = '' as $$
declare target uuid;
begin
 select class_id into target from public.school_class_decks where id = p_deck;
 if target is null then raise exception 'school: not found' using errcode = '22023'; end if;
 perform public.school_require(target, 'teacher');
 delete from public.school_class_decks where id = p_deck;
end $$;
create function public.school_submit_deck_result(p_deck uuid, p_correct integer, p_total integer) returns void language plpgsql security definer set search_path = '' as $$
declare target public.school_class_decks;
begin
 select * into target from public.school_class_decks where id = p_deck;
 if not found then raise exception 'school: not found' using errcode = '22023'; end if;
 perform public.school_require(target.class_id, 'student');
 if p_total is null or p_correct is null or p_total < 1 or p_correct < 0 or p_correct > p_total or p_total > jsonb_array_length(target.cards) then raise exception 'school: invalid result' using errcode = '22023'; end if;
 insert into public.school_deck_results (deck_id, class_id, user_id, correct, total) values (p_deck, target.class_id, auth.uid(), p_correct, p_total);
end $$;

create function public.school_create_championship(p_deck uuid, p_mode text, p_ends_at timestamptz) returns uuid language plpgsql security definer set search_path = '' as $$
declare target public.school_class_decks; created uuid;
begin
 select * into target from public.school_class_decks where id = p_deck;
 if not found then raise exception 'school: not found' using errcode = '22023'; end if;
 perform public.school_require(target.class_id, 'teacher');
 if p_mode not in ('period', 'live') or (p_mode = 'period' and (p_ends_at is null or p_ends_at <= now() or p_ends_at > now() + interval '60 days')) then raise exception 'school: invalid championship' using errcode = '22023'; end if;
 insert into public.school_championships (class_id, deck_id, mode, status, ends_at) values (target.class_id, p_deck, p_mode, 'open', case when p_mode = 'period' then p_ends_at end) returning id into created;
 return created;
end $$;

-- Ao vivo: o professor começa, passa para a próxima pergunta e encerra; o tempo de cada resposta conta do início da pergunta.
create function public.school_live_control(p_championship uuid, p_action text) returns void language plpgsql security definer set search_path = '' as $$
declare target public.school_championships; total integer;
begin
 select * into target from public.school_championships where id = p_championship for update;
 if not found or target.mode <> 'live' then raise exception 'school: not found' using errcode = '22023'; end if;
 perform public.school_require(target.class_id, 'teacher');
 select jsonb_array_length(cards) into total from public.school_class_decks where id = target.deck_id;
 if p_action = 'start' and target.status = 'open' then
  update public.school_championships set status = 'live', current_index = 0, question_started_at = clock_timestamp() where id = p_championship;
 elsif p_action = 'next' and target.status = 'live' then
  if target.current_index + 1 >= total then update public.school_championships set status = 'finished', question_started_at = null where id = p_championship;
  else update public.school_championships set current_index = target.current_index + 1, question_started_at = clock_timestamp() where id = p_championship; end if;
 elsif p_action = 'finish' and target.status <> 'finished' then
  update public.school_championships set status = 'finished', question_started_at = null where id = p_championship;
 else raise exception 'school: invalid action' using errcode = '22023'; end if;
end $$;

-- Período: encerra sozinho no prazo (na próxima consulta).
create function public.school_close_due(p_championship uuid) returns void language sql security definer set search_path = '' as $$
 update public.school_championships set status = 'finished' where id = p_championship and mode = 'period' and status = 'open' and ends_at <= now()
$$;
revoke all on function public.school_close_due(uuid) from public, anon, authenticated;

create function public.school_answer(p_championship uuid, p_card_index integer, p_answer boolean) returns jsonb language plpgsql security definer set search_path = '' as $$
declare target public.school_championships; card jsonb; elapsed integer; is_correct boolean;
begin
 perform public.school_close_due(p_championship);
 select * into target from public.school_championships where id = p_championship;
 if not found then raise exception 'school: not found' using errcode = '22023'; end if;
 perform public.school_require(target.class_id, 'student');
 if p_answer is null then raise exception 'school: invalid answer' using errcode = '22023'; end if;
 if target.mode = 'period' and target.status <> 'open' then raise exception 'school: championship closed' using errcode = '22023'; end if;
 if target.mode = 'live' and (target.status <> 'live' or p_card_index is distinct from target.current_index) then raise exception 'school: not this question' using errcode = '22023'; end if;
 select cards->p_card_index into card from public.school_class_decks where id = target.deck_id;
 if card is null then raise exception 'school: invalid answer' using errcode = '22023'; end if;
 is_correct := (card->>'isTrue')::boolean = p_answer;
 elapsed := case when target.mode = 'live' then greatest(0, floor(extract(epoch from clock_timestamp() - target.question_started_at) * 1000))::integer
            else greatest(0, floor(extract(epoch from clock_timestamp() - target.created_at) * 1000))::integer end;
 insert into public.school_championship_answers (championship_id, class_id, user_id, card_index, answer, correct, answered_ms)
 values (p_championship, target.class_id, auth.uid(), p_card_index, p_answer, is_correct, elapsed)
 on conflict (championship_id, user_id, card_index) do nothing;
 if not found then raise exception 'school: already answered' using errcode = '22023'; end if;
 return jsonb_build_object('correct', is_correct, 'explanation', card->>'explanation');
end $$;

-- Ranking: mais acertos; no empate, menos tempo (ao vivo) ou quem respondeu antes (período).
create function public.school_ranking(p_championship uuid) returns jsonb language sql stable security definer set search_path = '' as $$
 select coalesce(jsonb_agg(jsonb_build_object('name', public.school_member_name(user_id), 'mine', user_id = auth.uid(), 'correct', correct, 'answered', answered) order by correct desc, ms asc), '[]'::jsonb)
 from (select user_id, count(*) filter (where correct) as correct, count(*) as answered, sum(answered_ms) as ms
       from public.school_championship_answers where championship_id = p_championship group by user_id) r
$$;
revoke all on function public.school_ranking(uuid) from public, anon, authenticated;

create function public.school_championship_state(p_championship uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare target public.school_championships; deck public.school_class_decks; role text; answered jsonb;
begin
 perform public.school_close_due(p_championship);
 select * into target from public.school_championships where id = p_championship;
 if not found then raise exception 'school: not found' using errcode = '22023'; end if;
 perform public.school_require(target.class_id, 'any');
 role := public.school_role(target.class_id, auth.uid());
 select * into deck from public.school_class_decks where id = target.deck_id;
 select coalesce(jsonb_object_agg(card_index::text, jsonb_build_object('answer', answer, 'correct', correct)), '{}'::jsonb) into answered
  from public.school_championship_answers where championship_id = p_championship and user_id = auth.uid();
 return jsonb_build_object('id', target.id, 'mode', target.mode, 'status', target.status, 'endsAt', target.ends_at, 'deckTitle', deck.title,
  'total', jsonb_array_length(deck.cards), 'currentIndex', target.current_index, 'role', role, 'mine', answered,
  -- As afirmações aparecem sem a resposta certa; ao vivo, só a pergunta da vez.
  'questions', case when target.mode = 'period' and target.status = 'open' then (select jsonb_agg(c->'statement') from jsonb_array_elements(deck.cards) c)
                    when target.mode = 'live' and target.status = 'live' then jsonb_build_array(deck.cards->target.current_index->'statement') else '[]'::jsonb end,
  'ranking', case when target.status = 'finished' or role = 'teacher' or target.mode = 'live' then public.school_ranking(p_championship) else null end);
end $$;

-- ---------- Etapa 4 (e o que a turma mostra): detalhe da turma ----------
create function public.school_class_detail(p_class uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare target public.school_classes; role text;
begin
 perform public.school_require(p_class, 'any');
 role := public.school_role(p_class, auth.uid());
 select * into target from public.school_classes where id = p_class;
 return jsonb_build_object('id', target.id, 'name', target.name, 'role', role, 'teacher', public.school_member_name(target.teacher_id),
  'inviteCode', case when role = 'teacher' then target.invite_code end,
  'books', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'title', b.title, 'author', b.author, 'source', b.source,
            'filePath', case when b.file_name is null then null else b.class_id::text || '/' || b.file_name end,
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

-- Painel do professor: por aluno e por livro da turma, só números. Posição: o progresso sincronizado do livro ligado; tempo: sessões medidas
-- desse livro; grifos: quantos existem nesse livro, nunca o trecho ou a nota. Sem ligação ou sem dado: null (o app diz "sem leitura medida").
create function public.school_class_report(p_class uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
 perform public.school_require(p_class, 'teacher');
 return (select coalesce(jsonb_agg(jsonb_build_object(
   'userId', m.user_id, 'name', public.school_member_name(m.user_id), 'joinedAt', m.consented_at,
   'books', (select coalesce(jsonb_agg(jsonb_build_object('classBookId', b.id,
      'linked', l.library_book_id is not null,
      'progress', (select case when i.payload->>'progress' ~ '^(0(\.[0-9]+)?|1(\.0+)?)$' then (i.payload->>'progress')::numeric end
                   from public.user_library_items i where i.user_id = m.user_id and i.kind = 'book' and i.id = l.library_book_id and i.deleted_at is null),
      'seconds', (select sum(s.active_seconds) from public.user_reading_sessions s where s.user_id = m.user_id and s.book_id = l.library_book_id),
      'highlights', case when l.library_book_id is null then null else (select count(*) from public.user_library_items h
                    where h.user_id = m.user_id and h.kind = 'highlight' and h.book_id = l.library_book_id and h.deleted_at is null) end
      ) order by b.created_at), '[]'::jsonb)
     from public.school_class_books b left join public.school_member_books l on l.class_book_id = b.id and l.user_id = m.user_id where b.class_id = p_class),
   'decks', (select coalesce(jsonb_agg(jsonb_build_object('deckId', d.id, 'best', r.best, 'total', r.total, 'attempts', r.attempts) order by d.created_at), '[]'::jsonb)
     from public.school_class_decks d left join lateral (select max(correct) as best, max(total) as total, count(*) as attempts
       from public.school_deck_results x where x.deck_id = d.id and x.user_id = m.user_id) r on true where d.class_id = p_class),
   'championships', (select coalesce(jsonb_agg(jsonb_build_object('championshipId', c.id, 'correct', a.correct, 'answered', a.answered) order by c.created_at), '[]'::jsonb)
     from public.school_championships c left join lateral (select count(*) filter (where correct) as correct, count(*) as answered
       from public.school_championship_answers y where y.championship_id = c.id and y.user_id = m.user_id) a on true where c.class_id = p_class)
  ) order by public.school_member_name(m.user_id)), '[]'::jsonb)
  from public.school_class_members m where m.class_id = p_class);
end $$;

do $$ declare f text; begin
 foreach f in array array[
  'school_create_class(text)', 'school_delete_class(uuid)', 'school_join_class(text,text,boolean,boolean)', 'school_leave_class(uuid)',
  'school_remove_member(uuid,uuid)', 'school_my_classes()', 'school_add_book(uuid,text,text,text,text,boolean)', 'school_remove_book(uuid)',
  'school_link_book(uuid,text)', 'school_add_deck(uuid,text,jsonb)', 'school_remove_deck(uuid)', 'school_submit_deck_result(uuid,integer,integer)',
  'school_create_championship(uuid,text,timestamptz)', 'school_live_control(uuid,text)', 'school_answer(uuid,integer,boolean)',
  'school_championship_state(uuid)', 'school_class_detail(uuid)', 'school_class_report(uuid)'] loop
  execute format('revoke all on function public.%s from public, anon, authenticated', f);
  execute format('grant execute on function public.%s to authenticated', f);
 end loop;
end $$;

notify pgrst, 'reload schema';
