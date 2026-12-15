-- Leituras de vestibular: lista da UEL (15/12/2026). Requer 20261125120000.
-- Fonte: o PDF da Cops/UEL "Obras literárias indicadas para o processo seletivo Vestibular UEL 2025 – 2026 – 2027", ligado no menu
-- "Lista de Obras Literárias" do site do vestibular. Lido em 15/12/2026, com o sim do dono para baixar o arquivo. A mesma lista valeu
-- para as três edições; entra só a de 2027, a mais recente, para a tela não mostrar a mesma lista três vezes. A lista de 2028 ainda não
-- saiu, e a partir de janeiro o app avisa isso.
-- Duas correções em relação ao texto do PDF: "ltamar" é Itamar Vieira Junior; "Cabeça dinossauro" aparece sob o título "Álbum musical",
-- que vira a nota da obra.
-- A UEL é ligada aqui porque o Admin publica listas, mas não mostra um vestibular oculto. Se o Admin já tiver publicado a lista de 2027,
-- ela fica como está. O robô passa a conferir a página "Sobre o Vestibular", que só tem os PDFs do menu (a lista e o manual). A página
-- inicial muda a cada edital novo e daria aviso falso toda semana.
begin;
insert into public.vestibular_reading_lists (vestibular_id, exam_year, source_url, books) values ('uel', 2027,
 'https://sites.uel.br/vestibular/wp-content/uploads/2025/04/Obras-Literarias-Vestibular-UEL-2025-2026-2027.pdf',
 $json$[
  {"position": 1, "title": "O rei da vela", "author": "Oswald de Andrade"},
  {"position": 2, "title": "O seminarista", "author": "Bernardo Guimarães"},
  {"position": 3, "title": "Niketche", "author": "Paulina Chiziane"},
  {"position": 4, "title": "Torto arado", "author": "Itamar Vieira Junior"},
  {"position": 5, "title": "Melhores poemas", "author": "Fernando Pessoa"},
  {"position": 6, "title": "Chove sobre minha infância", "author": "Miguel Sanches Neto"},
  {"position": 7, "title": "Cartas chilenas", "author": "Tomás Antônio Gonzaga"},
  {"position": 8, "title": "Cabeça dinossauro", "author": "Titãs", "note": "álbum musical"}
 ]$json$::jsonb)
 on conflict (vestibular_id, exam_year) do nothing;
update public.vestibulares set active = true, watch_url = 'https://sites.uel.br/vestibular/sobre-o-vestibular/' where id = 'uel';
commit;
