#!/usr/bin/env node
'use strict';
// Checagem de entrega (pedido do dono em 16/11/2026: "garanta que o app estará exatamente do jeito que solicitei, não deixe faltar
// nada"). Cada item pedido ao longo do projeto tem marcadores que só existem no app quando o recurso está lá: um texto da tela, uma
// rota ou um trecho do documento do Reader. O APK ou o site exportado só pode ser entregue se TODOS aparecerem no pacote gerado.
//
//   node scripts/verify-release-features.cjs --source        confere a lista contra o código (roda na matriz crítica)
//   node scripts/verify-release-features.cjs --apk CAMINHO   confere o bundle Hermes, os livros e o manifesto de um APK
//   node scripts/verify-release-features.cjs --dist          confere os bundles do site em dist/ (depois de npm run export:web)
//
// Recurso novo pedido pelo dono entra nesta lista no mesmo commit que o implementa. Remover um item exige pedido do dono.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const cp = require('node:child_process');

const root = path.resolve(__dirname, '..');
const FEATURES = [
  // Reader
  { id: 'app-palettes', pedido: '16/11: tema Clássico e Moderno (Petróleo, Azul-tinta)', markers: ['Moderno · Petróleo', 'Moderno · Azul-tinta', '@aldus/app-palette.v1'] },
  { id: 'reader-paper-texture', pedido: '16/11: textura de papel nas páginas', markers: ['Textura do papel', 'Papel envelhecido', 'updateSurface'] },
  { id: 'reader-highlight-popup', pedido: '16/11: grifo por pressionar, pop-up e ajuste do trecho (compacto em 18/11)', markers: ['Palavra depois', 'Tirar a última', 'Tirar a primeira', 'Ajustar trecho', 'Frase inteira', 'studySelectAt', 'selectionchange'] },
  { id: 'sync-between-devices', pedido: '30/11: posição mais avançada não volta sozinha, nada se perde em conflito e estado da sincronização no leitor', markers: ['Você está em outro ponto em outro aparelho', 'Pendente: salvo neste aparelho', 'Revisar escolhas pendentes', 'Manter a versão deste aparelho como um novo item', '-restaurado-'] },
  { id: 'school-classes', pedido: '03/12: Escolas etapas 2 a 8, turmas, livros, painel do professor, decks e campeonatos (por período e ao vivo); Política 0.23, Termos item 16 e página Para escolas', markers: ['Para escolas públicas, é de graça', 'Entrar numa turma', 'school_class_report', 'Ranking parcial', 'school_live_control'], routes: ['schools/index', 'schools/class/[id]', 'schools/championship/[id]', 'schools/about'] },
  { id: 'school-teachers', pedido: '03/12: Escolas etapa 1, pedido de professor e aprovação pelo dono (plano grátis de escola pública)', markers: ['Pedir para ser professor', 'school_admin_decide', 'Plano grátis de escola pública'], routes: ['schools/teacher'] },
  { id: 'admin-storage-history', pedido: '03/12: histórico do armazenamento no painel (um retrato por dia, sem estimar)', markers: ['Histórico do armazenamento', 'aldus_admin_storage_history', 'nada antes disso foi estimado'] },
  { id: 'support-button', pedido: '03/12: botão Apoie o Aldus (link pelo painel) e selo de apoiador na Comunidade', markers: ['O Aldus é independente e gratuito durante o beta', 'Apoiador do Aldus', 'community_is_supporter'] },
  { id: 'store-links', pedido: '03/12: botão Comprar (Amazon com código de afiliado pelo painel e Estante Virtual), Política 0.21', markers: ['Comprar na ', 'estantevirtual.com.br/busca', 'stripbooks'] },
  { id: 'reader-fonts', pedido: '03/12: fontes extras no leitor (Atkinson Hyperlegible, Lora, Literata, EB Garamond; OFL), Pro liberado no beta', markers: ['Atkinson Hyperlegible (legibilidade)', 'updateFontFace', 'EB Garamond'] },
  { id: 'reading-stats', pedido: '03/12: estatísticas de leitura (tempo por semana, mês, ano e livro, sequências, livros do ano), Pro liberado no beta', markers: ['Estatísticas de leitura', 'Livros em que você mais leu', 'Melhor sequência'], routes: ['stats'] },
  { id: 'pro-palettes', pedido: '03/12: paletas extras Vinho, Floresta e Âmbar (Pro, liberadas para todos no beta)', markers: ['Vinho', 'Floresta', 'Âmbar', 'Pro, grátis no beta'] },
  { id: 'highlight-word-pdf', pedido: '03/12: exportar grifos e notas também em Word (.docx) e PDF, grátis', markers: ['Para abrir no Word, no Google Docs ou no LibreOffice', 'Salvar como PDF'] },
  { id: 'highlight-export', pedido: '30/11: exportar grifos e notas de um livro ou de todos em Markdown, CSV para o Readwise e texto (gratuito)', markers: ['Exportar grifos e notas', 'CSV para o Readwise', 'Copiar texto', 'Notas dos marcadores', 'aldus-grifos-'] },
  { id: 'device-books', pedido: '30/11: escolher pastas do Android e importar em lote, só os novos, sem repetir', markers: ['Livros do aparelho', 'Escolher vários arquivos', 'Procurar livros novos', 'Não mostrar mais'] },
  { id: 'collections', pedido: '30/11: criar coleções com nome e escolher os livros, excluir sem perder livros e agrupar por autor ou formato', markers: ['Nova coleção', 'Adicionar ou remover livros', 'Excluir coleção', 'Agrupar por autor', 'Agrupar por formato'] },
  { id: 'book-formats', pedido: '30/11: abrir TXT, CBZ, MOBI, AZW3, FB2 e DOCX (convertidos no aparelho)', markers: ['EPUB, PDF, MOBI, AZW3, FB2, DOCX, TXT ou CBZ', 'BOOKMOBI', 'urn:aldus:converted:', 'word/document.xml', 'Este CBZ'], androidMarkers: ['AldusImage'] },
  { id: 'command-palette', pedido: '09/12: paleta de comandos (A1 do plano Bitlab): Ctrl/Cmd+K e "Ir para" levam a qualquer tela; Admin só para quem pode', markers: ['Ir para uma tela ou buscar livros'] },
  { id: 'notice-center', pedido: '10/12: central de avisos (A3 do plano Bitlab): sincronização, importação, revisões do dia e avisos do painel, com sino no topo das abas', markers: ['Nenhum aviso agora', 'Tentar de novo na Biblioteca'] },
  { id: 'workspace-places', pedido: '10/12: retomada no PC (A4 do plano Bitlab): Últimos lugares e até cinco telas fixadas na barra lateral', markers: ['Fixar ', 'Últimos lugares'] },
  { id: 'screen-help', pedido: '09/12: ajuda de cada tela (A2 do plano Bitlab): botão ? e F1 com o que a tela faz e o caminho recomendado', markers: ['Buscar na ajuda de todas as telas'] },
  { id: 'failure-messages', pedido: '10/12: erros com causa (B6 do plano Bitlab): rede, sessão, permissão, armazenamento e arquivo dizem a causa e o que fazer, sem texto técnico', markers: ['Sem conexão com o servidor. Confira a internet e tente de novo.', 'O armazenamento do aparelho está cheio ou indisponível.'] },
  { id: 'diagnostics', pedido: '10/12: diagnóstico para o suporte (B5 do plano Bitlab): versão, aparelho, conta mascarada, sincronização, espaço e notificações, com Copiar relatório e sem e-mail', markers: ['Diagnóstico do Aldus', 'Sem e-mail, nome, senha ou conteúdo dos seus livros.'] },
  { id: 'export-hub', pedido: '10/12: hub Exportar (B3 do plano Bitlab): grifos e notas, lista da biblioteca e organização, com formato e contagem antes de gerar', markers: ['O que pode sair do Aldus, em que formato e quanto.', 'Nenhum grifo ou nota de marcador ainda.'] },
  { id: 'export-reading-time', pedido: '14/12: exportar o tempo de leitura medido em planilha, por dia e livro (sobra do B2 do plano Bitlab)', markers: ['Uma linha por dia e livro, com o tempo que o Aldus mediu.', 'Nenhuma leitura medida ainda.'] },
  { id: 'chapter-sentence-export', pedido: '14/12: a frase de cada capítulo sai na exportação do Caderno do livro', markers: ['Capítulos em uma frase'] },
  { id: 'school-file-report', pedido: '14/12: denunciar arquivo enviado à turma', markers: ['Denunciar o arquivo ', 'Arquivo de turma'] },
  { id: 'community-edit-club', pedido: '30/11 e 14/12: editar um clube', markers: ['Editar o clube', 'Salvar alterações'] },
  { id: 'reflow-formulas', pedido: '14/12: fórmulas da Leitura Livre no lugar certo, em recorte nítido (só no site)', markers: [], webMarkers: ['Fórmula: '] },
  { id: 'reflow-tables', pedido: '14/12: Leitura Livre com tabelas de verdade e letra capitular junto da palavra', markers: ['pdf-reflow-table'] },
  { id: 'admin-saved-views', pedido: '14/12: vistas salvas na lista de usuários do Admin, com filtros e ordem e sem o texto da busca', markers: ['Salvar estes filtros como vista', 'As contas continuam iguais.'] },
  { id: 'saved-views', pedido: '11/12: vistas salvas (B1 do plano Bitlab) na Biblioteca e em Todas as anotações: salvar, aplicar, renomear, excluir e abrir sempre numa vista, por conta e no aparelho', markers: ['Já existe uma vista com esse nome.', 'Salvar esta busca e estes filtros como vista'] },
  { id: 'today-panel', pedido: '14/12: painel Hoje com leitura e revisões do dia (B4 do plano Bitlab)', markers: ['Sua leitura e suas revisões deste dia.', 'Tempo de leitura ainda não medido'] },
  { id: 'frame-accessibility', pedido: '14/12: acessibilidade da moldura (C1 do plano Bitlab)', markers: ['Fechar', 'Salvando o flashcard'] },
  { id: 'data-grid', pedido: '14/12: grade de dados com colunas, densidade e seleção (B2 do plano Bitlab)', markers: ['Exportar marcadas', 'Colunas e espaçamento'] },
  { id: 'screen-tips', pedido: '14/12: dicas por tela, com volta em Ajustes (C4 do plano Bitlab)', markers: ['Comece pela fila do dia', 'Mostrar as dicas de novo'] },
  { id: 'admin-operations', pedido: '14/12: aba Operação do Admin com contadores e atalho (C3 do plano Bitlab)', markers: ['Para ver agora', 'Avisos do robô de vestibular'] },
  { id: 'vestibular-robot-health', pedido: '15/12: o Admin mostra a página de vestibular que o robô não conseguiu ler, com o motivo, e a conta na aba Operação', markers: ['Leitura das páginas oficiais', 'Vestibulares sem leitura do robô'] },
  { id: 'stale-tab-reload', pedido: '09/12: aba do site aberta antes de uma publicação pede para recarregar, com botão (auditoria M35)', markers: [], webMarkers: ['O Aldus foi atualizado. Recarregue a página para abrir este arquivo.'] },
  { id: 'update-banner', pedido: '14/12: aviso de nova versão no site (C2 do plano Bitlab), sem recarregar sozinho e fora do leitor', markers: ['Nova versão do Aldus disponível. Se estiver escrevendo algo, salve antes de recarregar.'] },
  { id: 'reader-text-lookup', pedido: '30/11: definir e traduzir a palavra ou o trecho selecionado (EPUB, Leitura Livre e PDF Original)', markers: ['Definir no Wikcionário', 'pt.wiktionary.org', 'Traduzir para', 'function pdfWordAt', 'envia só este texto'], androidMarkers: ['AldusTranslate', 'Baixar e traduzir'] },
  { id: 'reader-quote-card', pedido: '16/11: card de trecho para Stories e X (imagem, 400 caracteres); 18/11: capa e capítulo', markers: ['Compartilhar trecho', 'Compartilhar imagem', 'Stories 9:16', 'Mostrar título e autor', 'Mostrar capa', 'Mostrar capítulo', 'renderQuoteCard'], androidMarkers: ['public.jpeg'] },
  { id: 'reader-page-turn', pedido: '16/11: animação de virar página (Folhear) e Sem animação', markers: ['Virar página', 'Folhear', 'Sem animação', 'updateMotion', 'prefers-reduced-motion: reduce'] },
  { id: 'reader-epub-scroll', pedido: '16/11: rolagem contínua (EPUB e Leitura Livre)', markers: ['updateFlow', 'reader-scroll', 'longPress'] },
  { id: 'pdf-password', pedido: '14/12: pedir a senha de PDF protegido, sem guardar nem enviar', markers: ['Este PDF tem senha', 'Senha incorreta. Confira e tente de novo.'] },
  { id: 'android-pdf-transfer', pedido: '14/12: PDF grande no Android sem travar (M13) e PDF no Android sem internet, com o pdf.js dentro do APK (M36)', markers: [], androidMarkers: ['atualize o Android System WebView', 'pdfjs-worker', 'receivePdf'] },
  { id: 'reader-pdf-scroll', pedido: '16/11: rolagem contínua (PDF Original, fatia 1)', markers: ['Passar página', 'Rolar para baixo', 'Virar páginas', 'createPdfScroller'] },
  { id: 'reader-panel', pedido: 'Redesenho 10/11: painel de ajustes reorganizado', markers: ['Ajustes de leitura', 'Mais ajustes: '] },
  { id: 'reader-theme-auto', pedido: 'Onda A3: tema automático', markers: ['Tema automático: seguir claro e escuro do app'] },
  { id: 'reader-justify', pedido: 'Onda B3: texto justificado', markers: ['Justificado'] },
  { id: 'reader-time-left', pedido: 'Onda B4 (23/11: por pagina e no livro, nao por capitulo): tempo de leitura pelo ritmo medido', markers: [' por página · ', ' no livro'] },
  { id: 'reader-legible-font', pedido: 'FASE 1: fonte Alta legibilidade', markers: ['Alta legibilidade (Verdana)'] },
  { id: 'reader-focus', pedido: 'FASE 2: Ler em foco, resumo e Não perturbe', markers: ['Ler em foco por', 'Mostrar resumo ao terminar o foco', 'Abrir Não perturbe do Android'] },
  { id: 'reader-milestones', pedido: 'FASE 5b: marcos de leitura', markers: ['Marcos de leitura', 'Compartilhar cronograma'] },
  { id: 'reader-security', pedido: 'Segurança 15/11: CSP com nonce e pdf.js sem eval', markers: ["script-src 'nonce-"], androidMarkers: ['isEvalSupported'] },
  // Biblioteca e importação
  { id: 'library-continue', pedido: 'Onda A2: Continue lendo', markers: ['Continue lendo'] },
  { id: 'catalog-google-books', pedido: '19/11: catálogo com edições brasileiras (Google Books + Open Library), busca enquanto digita, sinopse e ano da edição', markers: ['Google Books e Open Library', 'Informações: ', 'Sinopse', 'Edição de ', 'gbs_api'] },
  { id: 'catalog-import-offer', pedido: '19/11: depois de importar um arquivo, buscar as informações no catálogo (só com o toque) e ficha com Ler livro e capa ao fundo', markers: ['Buscar informações no catálogo', 'coverBackdrop', 'Ler livro'] },
  { id: 'diary-calendar', pedido: '19/11: calendário de leitura com a capa no dia lido (privado, sem contadores)', markers: ['A capa aparece no dia em que você leu', 'Mostrar todos os dias', 'Mês anterior'] },
  { id: 'loading-quotes', pedido: '19/11: mais frases de domínio público, sorteadas a cada abertura do app', markers: ['Mar Português', 'Canção do Exílio', 'Língua Portuguesa'] },
  { id: 'catalog-portuguese-edition', pedido: '19/11: catálogo procura a edição brasileira (português primeiro, livros do mesmo autor em português)', markers: ['langRestrict', 'inauthor:'] },
  { id: 'reader-search-goto', pedido: '20/11 e 14/12: a busca no livro lista os trechos com o capítulo; tocar fecha o painel, abre a página e marca o trecho', markers: ['Nenhum trecho com', 'studySearchGo', 'aldus-found'] },
  { id: 'drive-file-shortcuts', pedido: '20/11: livros do Drive que são atalhos (compartilhados) entram na fonte e baixam pelo destino', markers: ['shortcutId'] },
  { id: 'reader-paged-longpress-edges', pedido: '20/11: grifar ao pressionar e segurar na primeira e na última linha da página em Virar páginas', markers: ['isScrollFlow() && isAnimating'] },
  { id: 'reader-longpress-drag', pedido: '23/11: depois de pressionar e segurar, arrastar o dedo estende o grifo palavra a palavra (sem depender dos botoes)', markers: ['studyDragTo', 'studyDragBegin'] },
  { id: 'desktop-shell', pedido: '23/11: modulo PC na Web (janela larga e mouse): barra lateral propria com busca e estado do sincronismo; celular intacto', markers: ['Buscar livros no catálogo', 'Abrir sincronização na Conta'] },
  { id: 'desktop-library', pedido: '23/11: Biblioteca do PC: painel de detalhes, clique duplo abre, Ctrl/Shift selecionam, soltar EPUB/PDF importa', markers: ['Detalhes do livro', 'Solte para importar', 'Fechar painel'] },
  { id: 'desktop-reader-spread', pedido: '23/11: leitor do PC com duas paginas lado a lado (janela >= 1100, modo pagina) e atalhos Espaco/Page Up/Page Down', markers: ['reader-spread'], webMarkers: ['PageDown'] },
  { id: 'vestibular-readings', pedido: '25/11: Estudo com leituras de vestibular (Fuvest, Unicamp, UFRGS, UEL, UFPR): proxima prova primeiro, listas ja usadas embaixo, fonte oficial, sugestoes; para todos', markers: ['Leituras de vestibular', 'ainda não foi publicada', 'vestibular_suggest', 'Fonte: edital oficial'], routes: ['vestibular'] },
  { id: 'desktop-reader-sheet', pedido: '25/11: leitor do PC numa folha centralizada com margem; escolher duas paginas ou uma pagina; rolar para baixo centralizado', markers: ['Páginas na tela', 'Uma página', 'box-decoration-break'] },
  { id: 'desktop-reader-input', pedido: '30/11: leitor do PC com atalhos e ajuda, mouse e roda, grifo pelo mouse e pelo teclado, foco visível, linha confortável e contraste cheio', markers: ['Atalhos de uma letra', 'Começar pela primeira palavra da página'], androidMarkers: ['Usar brilho do aparelho'], webMarkers: ['Não escurecer a página', 'updateDesktop', 'studyKeyboardWord', ':focus-visible { outline: 3px'] },
  { id: 'desktop-reader-panel', pedido: '30/11: painel lateral do leitor com sumário, grifos e marcadores; duas páginas do PDF Original no PC', markers: ['Painel do livro', 'Criar e editar em Marcações', 'desktopPdfPages'] },
  { id: 'desktop-reader-side-panels', pedido: '23/11: no PC, sumario a esquerda e ajustes, busca e marcacoes a direita em altura inteira, sem mudar a pagina', markers: ['desktopSheetStyles'] },
  { id: 'desktop-periodic-sync', pedido: '23/11: no site aberto e visivel, a biblioteca busca mudancas a cada 90 s (sem aba oculta ou offline)', markers: ['busca mudanças sozinha a cada 90 segundos'] },
  { id: 'landing-press-opening', pedido: '23/11: landing com a abertura da prensa: medalha cunhada que voa ao cabecalho, tipos que compoem o titulo, folha que imprime e livro que se monta; leitura que acende e fichas empilhadas', markers: [], webMarkers: ['Pular abertura', 'Ver a abertura', 'al-intro-wait', 'data-read-mark'] },
  { id: 'desktop-study-community-columns', pedido: '23/11: no PC, Estudo com decks numa coluna a direita e Comunidade com cartoes em duas colunas (clubes e perfil, desde 30/11)', markers: ['DesktopSplit', 'DesktopGrid'] },
  { id: 'status-bar-scrim', pedido: '23/11: Biblioteca e Conta nao passam mais por baixo da barra de status no Android (de ponta a ponta)', markers: ['no-hide-descendants'] },
  { id: 'discover-catalog-tab', pedido: '19/11: aba Descobrir vira o catalogo (vitrine, Sortear um livro, Suas fontes); sem Gutendex/BibliON/MEC', markers: ['Sortear um livro', 'abrir seus arquivos por aqui', 'Calculado neste aparelho'] },
  { id: 'library-tab-scroll-top', pedido: '19/11: tocar na aba Biblioteca, já nela, volta ao início da lista', markers: ['library-book-list'] },
  { id: 'library-first-steps', pedido: 'Onda A5: primeiros passos', markers: ['Primeiros passos'] },
  { id: 'library-open-with', pedido: 'Onda C3: Abrir com Aldus; 30/11: também TXT, FB2, DOCX, MOBI, AZW3 e CBZ, convertidos', markers: ['Importando para a sua Biblioteca…', 'Este arquivo não pode ser aberto pelo Aldus.'], routes: ['open-file'] },
  { id: 'import-duplicate', pedido: 'FASE 1: aviso de livro duplicado', markers: ['Este livro já está na biblioteca', 'Importar outra cópia'] },
  { id: 'import-reattach', pedido: 'Acervo etapa 2: reanexar o mesmo arquivo', markers: ['Livro restaurado'] },
  // Estudo
  { id: 'study-flashcard-from-highlight', pedido: 'Onda A1: flashcard a partir do grifo', markers: ['Criar flashcard deste grifo'] },
  { id: 'study-flashcard-kinds', pedido: '07/12: Estudo 2.0 fase 1, flashcards de pergunta, lacuna, V ou F e alternativas', markers: ['Toque nas palavras que quer esconder', 'Lembrei com esforço', 'Marque a alternativa correta.', 'Mostrar resposta'] },
  { id: 'study-passage-flashcard', pedido: '07/12: Estudo 2.0 fase 2, do trecho ao flashcard e Ver no livro', markers: ['Estudar este trecho', 'Ver no livro', 'Este trecho não foi encontrado nesta edição'] },
  { id: 'study-today', pedido: '07/12: Estudo 2.0 fase 3, fila Hoje entre decks com limite diário e sessão retomável', markers: ['Limite por dia', 'Uma fila só, com todos os decks', 'pelo seu ritmo medido'], routes: ['study/today'] },
  { id: 'study-notebook', pedido: '07/12: Estudo 2.0 fase 3, Caderno do livro por capítulo com o capítulo em uma frase', markers: ['O capítulo em uma frase', 'Seus livros', 'Mostrar capítulos sem anotações'], routes: ['notebook/[bookId]'] },
  { id: 'study-deck-csv', pedido: '14/12: Estudo 2.0 fase 4, importar e exportar decks em planilha e em texto para Anki e Quizlet', markers: ['Importar flashcards', 'Anki e Quizlet (texto)', 'linhas repetidas não entram de novo.'], routes: ['decks/import'] },
  { id: 'study-vocabulary', pedido: '14/12: Estudo 2.0 fase 5, palavras consultadas em Definir ficam com a frase e viram flashcard em um toque', markers: ['Guardar o que eu consultar', 'Guardada no Vocabulário, em Estudo.', 'Remover do vocabulário'], routes: ['study/vocabulary'] },
  { id: 'study-entities', pedido: '15/12: Estudo 2.0 ideia L2, fichas de personagens e conceitos ligadas aos grifos, que viram flashcard', markers: ['Personagens e conceitos', 'Ligar trecho', 'Toque num grifo para ligar ou desligar.', 'Apagar a ficha'], routes: ['study/entities'] },
  { id: 'study-sync', pedido: '18/12: Estudo 2.0 fase 6, decks, flashcards (com a imagem das figuras), revisões, vocabulário, fichas e frases de capítulo vão com a conta; edição nos dois aparelhos guarda as duas; Política 0.24', markers: ['rpc/study_sync', '(cópia deste aparelho)', 'chegou ao limite de espaço para sincronizar', 'O que você cria no Estudo também é sincronizado com a conta'] },
  { id: 'study-figure-cards', pedido: '15/12: Estudo 2.0 ideia L3, cartão de figura do PDF Original com partes cobertas (oclusão de imagem)', markers: ['Criar com esta página', 'Avançar com o recorte', 'Desfazer a última parte', 'O que está coberto na figura?', 'renderPdfFigure'] },
  { id: 'study-mock-exam', pedido: '14/12: Estudo 2.0 fase 9, simulado com correção só no fim e tempo opcional', markers: ['Encerrar e corrigir', 'De onde vêm as questões', 'min por questão'], routes: ['study/exam'] },
  { id: 'study-fsrs', pedido: '14/12: Estudo 2.0 fase 7, agendamento FSRS para comparar antes de virar padrão', markers: ['Como marcar a próxima revisão', 'no Padrão e '] },
  { id: 'study-pinned', pedido: 'FASE 3 A1: fixar trechos', markers: ['Fixar trecho', 'Desafixar trecho', 'Fixado · '] },
  { id: 'study-all-annotations', pedido: 'FASE 3 A2: todas as anotações', markers: ['Todas as anotações', 'Buscar em trechos, notas e livros'], routes: ['annotations'] },
  { id: 'reading-diary', pedido: 'FASE 3 B1: diário de leitura', markers: ['Diário de leitura', 'Mostrar minutos de leitura'], routes: ['diary'] },
  { id: 'goodreads-csv', pedido: 'FASE 3 B2: CSV no padrão Goodreads', markers: ['Exportar CSV (Goodreads)', 'Exclusive Shelf'] },
  { id: 'focus-card', pedido: 'FASE 3 C: cartão de foco', markers: ['Cartão de foco', 'Compartilhar cartão', 'Incluir estimativa de páginas'] },
  { id: 'study-history', pedido: 'Onda A4: histórico de revisão', markers: ['Seu histórico de revisão'] },
  { id: 'study-delete', pedido: '08/12: apagar flashcard e deck, sempre depois de um Sim (auditoria M29)', markers: ['Excluir deck', 'Manter o deck', 'Excluir flashcard', 'Sim, excluir o flashcard'] },
  { id: 'study-reminder', pedido: 'Onda C2: lembrete de revisão', markers: ['Lembrete diário'], androidMarkers: ['Lembrete de revisão'] },
  // Comunidade (rede social)
  { id: 'community-tab', pedido: '16/11: aba Comunidade na barra principal', markers: ['Comunidade'], routes: ['(tabs)/community/index'] },
  { id: 'community-people', pedido: 'Community Etapa 2: Pessoas e perfis', markers: ['Encontrar leitores', 'Publicar perfil como', 'Pedidos para seguir você', 'Retirar meu perfil da rede', 'não veem quem denunciou'], routes: ['(tabs)/community/people', '(tabs)/community/reader/[username]'] },
  { id: 'community-server', pedido: 'Community Etapa 2: grafo social no servidor', markers: ['community_find_reader', 'community_follow', 'community_report'] },
  { id: 'community-clubs', pedido: 'Community Etapa 3: clubes por convite e marcos', markers: ['Entrar no clube', 'Criar um clube', 'Até onde você leu?', 'Publicar comentário', 'Gerar outro código', 'community_join_club'], routes: ['(tabs)/community/clubs', '(tabs)/community/club/[id]'] },
  { id: 'community-forums', pedido: 'Community Etapa 3: fóruns com spoiler e moderação', markers: ['Publicar tópico', 'Contém spoiler · mostrar', 'Enviar denúncia', 'community_report_content'], routes: ['(tabs)/community/forums', '(tabs)/community/thread/[id]'] },
  { id: 'community-moderation', pedido: '30/11: fila de denúncias no Admin, denúncia de clube e prévia do convite', markers: ['Nenhuma denúncia aberta', 'Publicações denunciadas na Comunidade', 'Denunciar este clube', 'Ver convite', 'community_preview_club', 'aldus_community_moderate'] },
  { id: 'community-redesign', pedido: '30/11: Comunidade em abas, primeiro uso, criação em três etapas, trecho com confirmação, nomes e títulos com spoiler ocultos e menu de denunciar e bloquear', markers: ['Leia junto, no seu ritmo', '1 de 3: o livro', 'Confirmar mudança', 'Mostrar os nomes', 'Tópico com spoiler', 'Mostrar título', 'Copiar convite', 'A pessoa não é avisada'], routes: ['(tabs)/community/new-club'] },
  { id: 'community-reading-together', pedido: '30/11 (tarefa 8): mostrar o próprio trecho só com permissão e sair do clube sem apagá-lo (ligado em 01/12, com a migration 20261201120000 aplicada)', markers: ['Mostrar meu trecho aos membros', 'community_set_milestone_sharing', 'passa a cuidar dele', 'community-reading-together:'] },
  // Termos
  { id: 'public-settings', pedido: '02/12: configurações do painel valendo no app: aviso de manutenção, versão mínima do APK, aviso de política e Comunidade ligada/desligada', markers: ['aldus_public_settings', 'Comunidade desligada', 'Há uma versão mais nova do Aldus', 'Ver a Política de Privacidade'] },
  { id: 'reading-goal', pedido: '03/12: meta do ano e sequência de dias para todos (grátis), no Diário; data de conclusão gravada ao marcar Concluído', markers: ['Definir meta do ano', 'dias seguidos de leitura', 'concluído não tem data'] },
  { id: 'admin-authenticator', pedido: '01/12: código do autenticador do Admin com QR code, chave escondida e recomeço; 02/12: colar a chave longa e o Aldus calcular o código, sem guardá-la', markers: ['Confirmar com a chave', 'Gerar outra chave'], webMarkers: ['QR code para configurar o autenticador'] },
  { id: 'admin-accounts', pedido: '29/11: Admin em painel (resumo, lista e visão 360) com pausar, banir e excluir contas; aviso para a pessoa bloqueada', markers: ['Contas com mais livros', 'Visão 360', 'Excluir para sempre', 'Banir conta', 'aldus_account_restriction', 'account-admin-delete'] },
  { id: 'drive-public-link', pedido: '26/11: Drive só pelo link colado, sem acessar a conta Google (substitui drive-renewal e drive-folder-picker, que dependiam da conta)', markers: ['Qualquer pessoa com o link', 'X-Goog-Api-Key', 'Link da pasta do Google Drive'] },
  { id: 'loading-continue', pedido: '18/11: frase de abertura espera o botao Continuar', markers: ['Continuar', "O livro caindo n'alma"] },
  { id: 'record-books-sync', pedido: '18/11: livro sem arquivo em todos os aparelhos (migration 20261118120000)', markers: ['quando a biblioteca sincronizar'] },
  { id: 'goodreads-import', pedido: '18/11: importar estante do Goodreads (CSV) com revisao', markers: ['Importar do Goodreads', 'Export Library', 'Desmarcar todos'], routes: ['import/goodreads'] },
  { id: 'manual-progress', pedido: '18/11: progresso manual de livro sem arquivo (pagina ou porcentagem)', markers: ['Total de p', 'Porcentagem', 'Quanto voc'] },
  { id: 'rating-review', pedido: '18/11: nota e resenha pessoais na ficha do livro', markers: ['de 5', 'Toque de novo para tirar a nota'] },
  { id: 'catalog-link', pedido: '18/11: ligar livro importado ao catalogo (juntar com o livro guardado sem arquivo)', markers: ['Manter separados', 'Ligar ao cat', 'catalog-link-dismissed'] },
  { id: 'catalog-shelves', pedido: '18/11: vitrine do catalogo com categorias e Para voce calculado no aparelho', markers: ['Calculado neste aparelho', 'Mais categorias', 'Voltar ', 'subject:fantasy'] },
  { id: 'native-file-hash', pedido: '18/11: assinatura do arquivo nativa no Android (lentidao relatada por usuarios externos)', markers: [], androidMarkers: ['AldusFileHash'] },
  { id: 'reflow-preview', pedido: '18/11: ler o início do PDF enquanto a Leitura Livre é preparada', markers: ['Começar a ler o início', 'Fim do trecho disponível'] },
  { id: 'reflow-highlight', pedido: '18/11: grifar na Leitura Livre do PDF (relato de usuarios externos)', markers: ['Abra a Leitura Livre para ir'] },
  { id: 'catalog-search', pedido: '18/11: buscar qualquer livro no catalogo e guardar sem arquivo (Quero ler)', markers: ['Buscar qualquer livro', 'Buscar no cat', 'x.aldus-record', 'Quero ler'], routes: ['catalog'] },
  { id: 'library-catalog-offer', pedido: '19/11: busca da Biblioteca sem resultado leva ao catalogo ("a biblioteca como catalogo nao ta funcionando")', markers: ['Procurar no cat', 'não está na sua biblioteca'] },
  { id: 'default-cover', pedido: '18/11: capa padrao Aldus para livro sem capa (aprovada)', markers: ['terracota', '#8A3B25', 'trelica'] },
  { id: 'drive-quiet-header', pedido: '18/11: Drive "feio, dificil de acessar": aviso numa faixa fina e ordenacao num menu', markers: ['Reconecte o Google Drive para atualizar.', 'Os livros já listados continuam aqui.'] },
  { id: 'build-revision', pedido: '18/11: "nao mudou nada": cada APK mostra o commit em Ajustes > Versao', markers: [], androidMarkers: ['[0-9a-f]{7,12}'] },
  { id: 'release-notes', pedido: '18/11: aviso com aviso de beta e link para as limitações; 25/11: na beta, guia curto de como o app funciona no lugar das novidades', markers: ['Boas-vindas ao Aldus', 'COMO O ALDUS FUNCIONA', 'O que esperar desta beta', 'release-notes-seen'], routes: ['beta'] },
  { id: 'loading-quote', pedido: '18/11: frase de livro na tela de carregamento', markers: ["O livro caindo n'alma", 'Castro Alves'] },
  { id: 'account-delete', pedido: '17/11: excluir conta no app (betas públicas)', markers: ['Excluir conta', 'EXCLUIR MINHA CONTA', 'Continuar para a exclusão', 'account-delete'], routes: ['account/delete'] },
  { id: 'legal-antipiracy', pedido: 'FASE 1: texto antipirataria nos termos', markers: ['não vende nem empresta livros'] },
];

function fail(lines) { for (const line of lines) console.error(`FALTA ${line}`); process.exitCode = 1; }
// Hermes guarda texto acentuado em UTF-16; o JS minificado da Web escreve "á" como \xe1 ou á. Procura todas as formas.
const BACKSLASH = String.fromCharCode(92);
const jsEscaped = (text, short, upper) => [...text].map(ch => {
  const code = ch.codePointAt(0);
  if (code < 0x80 || code > 0xffff) return ch;
  const hex = short && code < 0x100 ? 'x' + code.toString(16).padStart(2, '0') : 'u' + code.toString(16).padStart(4, '0');
  return BACKSLASH + (upper ? hex[0] + hex.slice(1).toUpperCase() : hex);
}).join('');
const forms = text => [...new Set([text, jsEscaped(text, true, false), jsEscaped(text, false, false), jsEscaped(text, true, true), jsEscaped(text, false, true)])];
const has = (buffer, text) => buffer.includes(Buffer.from(text, 'utf16le')) || forms(text).some(form => buffer.includes(Buffer.from(form, 'utf8')));
const routeMarker = route => `./${route}.tsx`;

function sourceFiles() {
  const out = [];
  for (const dir of ['src', 'app']) {
    const pending = [path.join(root, dir)];
    while (pending.length) {
      const current = pending.pop();
      for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
        const full = path.join(current, entry.name);
        if (entry.isDirectory()) pending.push(full);
        else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
      }
    }
  }
  return out;
}

function checkSource() {
  const corpus = Buffer.from(sourceFiles().map(file => fs.readFileSync(file, 'utf8')).join('\n'), 'utf8');
  const missing = [];
  const ids = new Set();
  for (const feature of FEATURES) {
    if (ids.has(feature.id)) missing.push(`${feature.id}: id repetido`); ids.add(feature.id);
    // Only-Android items (a native module) carry androidMarkers alone: checked in the APK, never required in the site.
    // Only-Web items (the public landing, a .web.tsx route) carry webMarkers alone: checked in the site, never required in the APK.
    if (!feature.markers.length && !feature.androidMarkers?.length && !feature.webMarkers?.length) missing.push(`${feature.id}: sem marcador`);
    for (const marker of [...feature.markers, ...(feature.androidMarkers ?? []), ...(feature.webMarkers ?? [])]) if (!has(corpus, marker)) missing.push(`${feature.id} (${feature.pedido}): texto "${marker}" não está no código`);
    for (const route of feature.routes ?? []) if (!fs.existsSync(path.join(root, 'app', `${route}.tsx`))) missing.push(`${feature.id}: rota app/${route}.tsx não existe`);
  }
  if (missing.length) return fail(missing);
  console.log(`PASS lista de entrega: ${FEATURES.length} recursos pedidos, todos com marcadores presentes no código e rotas existentes.`);
}

function checkBundle(buffer, label, android) {
  const missing = [];
  for (const feature of FEATURES) {
    for (const marker of [...feature.markers, ...(android ? feature.androidMarkers ?? [] : feature.webMarkers ?? [])]) if (!has(buffer, marker)) missing.push(`${feature.id} (${feature.pedido}): "${marker}" não está no ${label}`);
    for (const route of feature.routes ?? []) if (!has(buffer, routeMarker(route))) missing.push(`${feature.id} (${feature.pedido}): rota ${route} não está no ${label}`);
  }
  return missing;
}

function sdkTool(name) {
  const props = path.join(root, 'android', 'local.properties');
  const sdk = fs.existsSync(props) ? (fs.readFileSync(props, 'utf8').match(/^sdk\.dir=(.*)$/m)?.[1] ?? '').trim().replace(/\\:/g, ':').replace(/\\\\/g, '/') : process.env.ANDROID_HOME;
  if (!sdk) return null;
  const tools = path.join(sdk, 'build-tools');
  if (!fs.existsSync(tools)) return null;
  for (const version of fs.readdirSync(tools).sort().reverse()) {
    const candidate = path.join(tools, version, process.platform === 'win32' ? `${name}.exe` : name);
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function unzipEntries(apk, pattern, target) {
  try { cp.execFileSync('unzip', ['-q', '-o', apk, ...pattern, '-d', target], { stdio: 'ignore' }); return true; }
  catch { try { cp.execFileSync('tar', ['-xf', apk, '-C', target, ...pattern], { stdio: 'ignore' }); return true; } catch { return false; } }
}

function checkApk(apk) {
  if (!apk || !fs.existsSync(apk)) return fail([`APK não encontrado: ${apk}`]);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'aldus-release-check-'));
  const missing = [];
  try {
    unzipEntries(apk, ['assets/index.android.bundle'], work);
    const bundlePath = path.join(work, 'assets', 'index.android.bundle');
    if (!fs.existsSync(bundlePath)) return fail(['assets/index.android.bundle não foi extraído do APK (o JS não está empacotado)']);
    missing.push(...checkBundle(fs.readFileSync(bundlePath), 'bundle do APK', true));
    // Livros: exatamente o acervo ativo em domínio público; nenhum título do acervo antigo.
    const listing = cp.execFileSync('unzip', ['-Z1', apk], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split(/\r?\n/).filter(name => /^res\/.*\.(pdf|epub)$/i.test(name));
    if (listing.length) unzipEntries(apk, listing, work);
    const active = JSON.parse(fs.readFileSync(path.join(root, 'src/data/library/bundledBookManifest.json'), 'utf8'));
    const legacy = JSON.parse(fs.readFileSync(path.join(root, 'src/data/library/legacyBundledAssets.json'), 'utf8'));
    const hashes = listing.map(name => crypto.createHash('sha256').update(fs.readFileSync(path.join(work, name))).digest('hex'));
    for (const [index, hash] of hashes.entries()) {
      if (legacy.some(item => item.hash === hash)) missing.push(`acervo: título protegido dentro do APK (${listing[index]})`);
      else if (!active.some(item => item.hash === hash)) missing.push(`acervo: livro não declarado dentro do APK (${listing[index]})`);
    }
    for (const item of active) if (!hashes.includes(item.hash)) missing.push(`acervo: livro em domínio público ausente do APK (${item.fileName})`);
    // Manifesto: permissões e backup decididos pelo dono.
    const aapt = sdkTool('aapt');
    if (!aapt) missing.push('aapt não encontrado (android/local.properties ou ANDROID_HOME): manifesto não conferido');
    else {
      const badging = cp.execFileSync(aapt, ['dump', 'badging', apk], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
      const tree = cp.execFileSync(aapt, ['dump', 'xmltree', apk, 'AndroidManifest.xml'], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
      if (/SYSTEM_ALERT_WINDOW/.test(badging)) missing.push('manifesto: permissão SYSTEM_ALERT_WINDOW de volta no release');
      if (/ACTIVITY_RECOGNITION/.test(badging)) missing.push('manifesto: permissão ACTIVITY_RECOGNITION de volta (a Play passa a exigir a declaração de saúde)');
      if (/application-debuggable/.test(badging)) missing.push('manifesto: APK depurável');
      if (!/android:allowBackup\([^)]*\)=\(type 0x12\)0x0/.test(tree)) missing.push('manifesto: allowBackup não está desligado');
      if (!/android:dataExtractionRules/.test(tree)) missing.push('manifesto: dataExtractionRules ausente (transferência entre aparelhos)');
      // Ícone Aldus (pedido "pode ser" para a logo, 18/11): adaptativo, com monocromático, fundo azul-noite.
      const icon = [...badging.matchAll(/application-icon-\d+:'([^']+)'/g)].at(-1)?.[1];
      let iconTree = ''; // an image icon (not adaptive XML) makes aapt fail: that is the old, non-brand icon
      try { if (icon) iconTree = cp.execFileSync(aapt, ['dump', 'xmltree', apk, icon], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { iconTree = ''; }
      const resources = cp.execFileSync(aapt, ['dump', 'resources', apk], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
      const background = resources.match(/resource (0x[0-9a-f]+) [\w.]+:color\/iconBackground: t=0x1d d=0xff1b1c30/)?.[1];
      if (!/adaptive-icon/.test(iconTree) || !/E: monochrome/.test(iconTree) || !background || !iconTree.includes(`=@${background}`))
        missing.push('brand-icon (18/11: ícone Aldus adaptativo, monocromático, fundo azul-noite): ícone do app não é o da marca');
    }
  } finally { fs.rmSync(work, { recursive: true, force: true }); }
  if (missing.length) return fail(missing);
  console.log(`PASS APK ${path.basename(apk)}: ${FEATURES.length} recursos pedidos presentes no bundle, só o acervo em domínio público, manifesto conforme.`);
}

function checkDist() {
  const dir = path.join(root, 'dist');
  if (!fs.existsSync(dir)) return fail(['dist/ não existe: rode npm run export:web antes']);
  const chunks = [];
  const pending = [dir];
  while (pending.length) {
    const current = pending.pop();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) pending.push(full);
      else if (entry.name.endsWith('.js')) chunks.push(fs.readFileSync(full));
    }
  }
  const missing = checkBundle(Buffer.concat(chunks), 'site exportado', false);
  if (missing.length) return fail(missing);
  console.log(`PASS site exportado: ${FEATURES.length} recursos pedidos presentes nos bundles de dist/.`);
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.includes('--apk')) checkApk(args[args.indexOf('--apk') + 1]);
  else if (args.includes('--dist')) checkDist();
  else checkSource();
}
module.exports = { FEATURES, checkBundle, has };
