-- Comunidade: quem cuida do clube corrige nome, combinado, livro e trechos depois de criar (14/12/2026). NÃO APLICADA: depende da
-- autorização do dono; o app só mostra "Editar o clube" com `COMMUNITY_CLUB_EDIT_ENABLED` ligada. Uma função nova; nenhuma tabela ou função
-- existente muda. Requer 20261201120000 (leitura em conjunto) e as anteriores dela.
-- Trechos: os que existem só mudam de nome e os novos entram no fim. A quantidade nunca diminui, porque o ponto de cada pessoa e os
-- comentários são guardados pelo número do trecho.
begin;

create function public.community_update_club(p_club uuid, p_name text, p_description text, p_book_title text, p_milestones text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare actor uuid := public.community_actor(); marks text[] := '{}'; mark text; current_total integer;
begin
 perform public.community_require_visible_club(p_club);
 -- A trava vem antes do papel: quem perde o cuidado do clube durante a espera (saída, ou conta apagada) não grava.
 select pg_catalog.cardinality(c.milestones) into current_total from public.community_clubs c where c.id = p_club for update;
 if coalesce(public.community_club_role(p_club, actor), '') <> 'owner' then raise exception 'community:target' using errcode = 'P0001'; end if;
 if p_milestones is null or pg_catalog.cardinality(p_milestones) not between current_total and 12 then
  raise exception 'community:text' using errcode = 'P0001'; end if;
 foreach mark in array p_milestones loop marks := marks || public.community_clean_text(mark, 1, 120); end loop;
 update public.community_clubs set name = public.community_clean_text(p_name, 2, 80), description = public.community_clean_text(coalesce(p_description, ''), 0, 600),
  book_title = public.community_clean_text(p_book_title, 1, 200), milestones = marks where id = p_club;
end $$;
revoke all on function public.community_update_club(uuid, text, text, text, text[]) from public, anon;
grant execute on function public.community_update_club(uuid, text, text, text, text[]) to authenticated;

notify pgrst, 'reload schema';
commit;
