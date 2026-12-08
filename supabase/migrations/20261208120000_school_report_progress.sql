-- Painel do professor (auditoria 08/12/2026, M31): a posição do aluno era procurada no item `book` da biblioteca, que não guarda
-- progresso, e o painel mostrava sempre "posição sem medida". A posição fica no item `progress` do mesmo livro (id = id do livro;
-- `payload.percentage`, fração de 0 a 1, como o leitor grava). Sem posição sincronizada, ou apagada: null. Só troca esta função;
-- `create or replace` mantém dono e permissões.
create or replace function public.school_class_report(p_class uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
 perform public.school_require(p_class, 'teacher');
 return (select coalesce(jsonb_agg(jsonb_build_object(
   'userId', m.user_id, 'name', public.school_member_name(m.user_id), 'joinedAt', m.consented_at,
   'books', (select coalesce(jsonb_agg(jsonb_build_object('classBookId', b.id,
      'linked', l.library_book_id is not null,
      'progress', (select case when p.payload->>'percentage' ~ '^(0(\.[0-9]+)?|1(\.0+)?)$' then (p.payload->>'percentage')::numeric end
                   from public.user_library_items p where p.user_id = m.user_id and p.kind = 'progress' and p.id = l.library_book_id and p.deleted_at is null),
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
