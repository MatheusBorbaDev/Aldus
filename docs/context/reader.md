# Reader — EPUB, PDF Original e PDF Reflow

> Módulo de referência. Ler antes de mexer em Reader, âncoras, Reflow ou controles.
> Texto preservado do PROJECT_CONTEXT.md original (2192 linhas, escrito pelo Codex), movido sem reescrita em 06/11/2026. Trate como hipótese: confira Git/código antes de confiar. O estado atual e as pendências estão em [PROJECT_CONTEXT.md](../../PROJECT_CONTEXT.md).

## 3. Reader

ReaderScreen abre pelo OpenBookUseCase; DocumentReaderAdapter escolhe EPUB, PDF Original
ou PDF Reflow. EPUB usa EpubPageViewer.web/native e o documento combinado
EpubReaderDocument, em iframe sandboxed na Web e WebView no Native. O HTML é memoizado
pela lista de capítulos; configurações tipográficas chegam por mensagem, sem recriar o viewer.

PDF Original usa o arquivo fonte e página/zoom próprios. Reflow é derivado separado,
criado somente por escolha, com extração por plataforma, builder, assinatura do arquivo,
versão de processador e cache validado. Falha/extração ilegível/OCR insuficiente volta ao
Original. Não confundir página fonte do PDF com paginação dinâmica do Reflow.

Restauração retém intenção persistida até layoutReady e ACK do destino; mensagens
provisórias não salvam posição. O documento vivo passa a conduzir navegação após ACK.
Original/Reflow mantêm posições independentes. Gravação confirmada é direta, sem debounce
que descarte o último avanço ao sair; updates funcionais preservam as configurações atuais.
Barra distingue preview de commit; origem/operação descartam mensagens ultrapassadas.
Página 1 legítima não pode ser bloqueada por filtro global. Largura de coluna é fracionária,
medida por getBoundingClientRect, e totais usam fragmentos reais para evitar coluna fantasma.

Controles são overlays estáveis: visibilidade muda opacidade/interatividade, sem trocar
ancestralidade, key ou viewport documental. Insets de Safe Area são aplicados uma vez;
wrappers absolutos têm limites completos. No Native, controles usam View/opacidade literal
no caminho já validado, conservando a animação Web. Helpers enviados a WebView são código
literal portátil: Function.toString de Hermes não é fonte JavaScript.

AppThemeContext e ReaderSettingsContext são separados. Temas do livro incluem Papel,
sépia/claros/escuros; e-reader é atalho de aparência, não emulação de hardware e-ink.
Brilho Web é luminosidade da página; Native aplica/restaura brilho da sessão e respeita
AppState/cleanup. Tema/fonte/brilho não comandam restauração nem remontam documento.

Preparação Reflow permanece cancelável até confirmar cache e preparar HTML. Plano OCR,
qualidade, builder, conversão de blocos/HTML e serialização SQLite cooperam em fatias de
CPU; Native usa idle com prazo e não setImmediate/microtasks. O cache usa record.id como
bookId no guard de conta, transação exclusiva SQLite e oncomplete IndexedDB, sem sucesso
em memória. Cancelar durante gravação faz rollback antes do commit; cache confirmado
anterior não é apagado. Retorno antigo não publica após Back/troca de modo/livro/unmount.
Leitura geométrica e WebView/base64 da extração são liberados antes da fase final.
Assinatura do cache é SHA-256 do conteúdo, inclusive antes do primeiro upload atribuir
fileHash ao livro. Quando ausente, localFingerprint reutiliza o driver/hash em blocos,
somente leitura, com conta/abort; não grava metadata nem altera fila. Primeira sincronização
não invalida o mesmo derivado. Budget de CPU usa relógio monotônico, não relógio civil.
JSON.parse do cache, clone IndexedDB, flatten final e primeiro layout continuam tendo
custo proporcional ao documento; não prometer suporte ilimitado ou validação Android.

EPUB possui marcadores/notas, grifos/cores/comentários, seleção e export/import por livro.
Âncoras exact/relocated permitem retorno; ambiguous/missing exigem aviso e nunca navegação
silenciosa. Importação de estudo é transacional/idempotente. PDF Original tem marcador
por página; seleção/grifos mapeados entre PDF e Reflow ainda não equivalem ao suporte EPUB.

Motion cues é experimental/manual, desligado por padrão. DeviceMotion Android, preferência
reader.motionCues.enabled, processamento em memória e overlay pointerEvents=none acima do
Reflow. Hidratação/foco/foreground/permissão controlam sessão e cleanup; não simular sensor
indisponível. Amostras não mudam documento/progresso. Eficácia anti-enjoo não foi demonstrada.

## Plano de mercado — FASE 3 (planejamento, 11/11/2026)

**16/11/2026**: A1, A2, B1, B2 e C implementados (C compartilha texto: a imagem exigiria `react-native-view-shot`, não aprovado). A2 abre o
livro, não a âncora (o Reader só recebe `bookId` pela rota). A3, A4, B3 e D seguem só planejados. Ver log do PROJECT_CONTEXT.

Tamanho: **P** ≤ 1 dia, um commit; **M** 2–4 dias, 2–4 commits com teste; **G** > 1 semana ou exige aparelho/servidor/dependência nova.
Regras herdadas: números só medidos e ocultáveis; sem streak punitivo, ranking ou comparação; dizer o que é só Android; nada que
envie arquivos de livros a outras pessoas.

**A. Pacote de anotações** (base existente: grifos EPUB em 5 cores, notas, busca, filtro por cor, export/import por livro; PDF não equivale).
- A1 Fixar trechos (**P/M**): campo `pinned` no grifo, fixados no topo do painel e no início do livro. Exige campo novo no payload de Sync
  dos grifos (compatível: ausente = não fixado) e teste de âncora/escopo de conta.
- A2 "Todas as anotações" entre livros (**M**): lista e busca sobre `highlightRepository`/`bookmarkRepository` de todos os livros da conta;
  abrir leva à âncora (missing/ambiguous com aviso, nunca navegação silenciosa).
- **A3 feito em 18/11/2026** (`af90ca2`, `daf6096`, pedido "Implementar agora" após relato de usuários externos): mesma âncora de texto do
  EPUB sobre os capítulos `<livro>-reflow-<n>` (determinísticos para o mesmo PDF e versão do processador); o grifo leva `mode:
  "pdf-reflow"` na localização (ausente = EPUB; modo desconhecido não aparece); `highlightsForReaderMode` separa os grifos por modo.
  Se uma nova versão do processador mudar os capítulos, o grifo aparece como "sem trecho" (missing), nunca é movido em silêncio.
  Assinatura do cache na âncora NÃO foi adotada. Texto original do plano:
- A3 Grifos na Leitura Livre do PDF (**M/G**): reaproveitar a seleção do documento EPUB (Reflow usa o mesmo iframe); âncora por capítulo
  derivado + assinatura SHA-256 do cache. PDF Original continua só com marcador por página (grifo no PDF Original = **G**).
- A4 Anotar/desenhar sobre o texto (**G**, só Android no MVP): camada de traço por página paginada; quebra com repaginação (fonte, margem),
  por isso precisa de âncora própria. Recomendo adiar para depois de A1–A3.

**B. Diário de leitura** (base: sessões medidas da FASE 2, só no aparelho e por conta; `readingStatus`; `addedDate`).
- B1 Tela Diário (**M**): sessões por dia e por livro com minutos ativos medidos; tudo ocultável; sem "dias seguidos", metas diárias
  ou comparação. Livros sem sessão aparecem sem número (nunca zero inventado).
- B2 Exportar CSV no padrão Goodreads (**P/M**): colunas `Title, Author, ISBN, ISBN13, My Rating, Number of Pages, Date Read, Date Added,
  Bookshelves, Exclusive Shelf, My Review, Private Notes`. Preenchidas só com dado real: Title, Author, Date Added (`addedDate`),
  Exclusive Shelf (`unread`→to-read, `reading`→currently-reading, `completed`→read; `interrupted` fica em Bookshelves). Date Read
  só se houver data de conclusão medida (hoje não há: fica vazio); ISBN só se o EPUB declarar; avaliação/resenha vazias. Arquivo gerado
  no aparelho pelo compartilhamento do sistema; não inclui arquivos de livros.
- B3 Sessões no Sync (**M**, servidor): hoje são só locais. Exige tabela/payload novos e autorização de schema remoto.

**C. Cartão compartilhável de foco** (**M**; dependência nova de captura de imagem, p.ex. `react-native-view-shot`, exige aprovação).
- Conteúdo: minutos ativos da sessão de foco (medidos). Título do livro só se a pessoa ligar. Sem ranking, sem comparação.
- Equivalências ("≈ N páginas"): **estimativa** rotulada, só com ritmo medido (`@kindle/reading-pace.v1`, mediana de ≥5 viradas);
  sem ritmo medido não aparece; interruptor para ocultar. Compartilha uma imagem, nunca o arquivo do livro.

**D. Catálogo "Onde ler"** (conversa de 11/11/2026, modelo Stremio): metadados de fontes abertas (Open Library/Google Books, conferir
termos), links para lojas e bibliotecas com direitos, e fontes adicionadas pela própria pessoa (**G**). Não serão integradas nem
pré-configuradas fontes de pirataria; preço e disponibilidade só quando a fonte informar.

Ordem sugerida: B1 → B2 → A1 → A2 → C → A3 → D → A4.

## Grifo: seleção e pop-up (Fase B, 16/11/2026)

- **Captura** (`ReaderAnchorDocument.ts`): por `pointerup` ou quando a seleção fica parada 650 ms (`selectionchange`), porque as alças
  nativas do Android não disparam `pointerup` no documento. Captura idêntica não é reenviada; o trecho é aparado de espaços.
- **Mensagens novas**: `studySelectAt` (x, y do contêiner da página → palavra inteira; ponto fora do texto é recusado com mensagem) e
  `studyAdjust` (`growStart`, `growEnd`, `shrinkStart`, `shrinkEnd`, `sentence`). Ambas mostram a seleção no documento e respondem
  com a âncora `epub-text` validada; nenhuma envia mensagem de página. `studySelection` desligado limpa a seleção.
- **App**: `ReadingTouchZones` converte o pressionar e segurar para coordenadas da página (mesmo contêiner da WebView);
  `HighlightSelectionPopup` grava com uma cor via `createStudyHighlight` (mesmo formato do painel), ajusta e passa a nota ao painel.
  Com o pop-up aberto as zonas de toque não existem. Só EPUB.
- **Próximo passo natural**: o card de trecho (Fase C) entra como ação do pop-up.

## Card de trecho (Fase C, 16/11/2026)

- **Regras** (`src/domain/reader/quoteCard.ts`): até 400 caracteres (decisão do dono; acima disso explica e não desenha), espaços colapsados,
  formatos Stories 9:16, Post 4:5 e Quadrado 1:1, modelos Papel/Claro/Noite/Destaque a partir das paletas do app, título/autor e marca ocultáveis.
- **Desenho**: `QUOTE_CARD_RENDERER` é fonte JavaScript literal (Hermes não dá fonte por `toString`). Android: `QuoteCardCanvas.native`
  (WebView invisível só para o canvas, sem rede e sem navegação, separada do documento do livro); site: canvas fora da tela. JPEG 0,9; respostas
  de desenhos antigos são ignoradas.
- **Envio**: Android grava o JPEG no cache do app e abre a folha do sistema com `expo-sharing` (sem botão direto de Stories, decisão do dono);
  site usa `navigator.share` com arquivo quando aceito, senão baixa a imagem. Só o trecho (e título/autor, se ligados) sai do aparelho.

## Virar página (Fase D, 16/11/2026)

- **Modos** (`src/domain/reader/pageTurn.ts`): `none`, `slide` (padrão, a transição de 0,24 s de sempre) e `flip`. A escolha fica nos
  ajustes de leitura; o app manda `updateMotion` já resolvido com o reduzir movimento do sistema (`useReduceMotion`), e o documento também
  respeita `prefers-reduced-motion`. Mudar o modo não refaz layout.
- **Folhear** (`flipToPage` no documento): gira o `#reader-viewport` em 3D (origem na lombada), troca o `translateX` quando a página está de
  lado e abre a nova. A largura é lida antes de girar. Um temporizador de 700 ms encerra a virada se `transitionend` não vier.
- **Invariantes**: a mensagem de página só sai no fim da virada (`finishNavigation`); toques durante a virada acumulam em `deferredPage`;
  nada fica girado depois. O PDF Original não usa estes modos.

## Rolagem contínua (Fase E, 16/11/2026)

- **Fatia 1, PDF Original (feita, `b2d35e0`)**: ajuste `flow` ("paged" | "scroll") nos ajustes do PDF por livro, local (não entra em
  `pdfPositionPayload`). `createPdfScroller` (fonte literal) empilha as páginas na largura, desenha só perto da área visível e libera as
  distantes (±3 da atual), informa a página do topo 220 ms depois de parar, separa toque de arrasto (< 10 px) e não ecoa a navegação do app
  (`goTo` suprime relatórios por 450 ms). Sem zonas de toque nesse modo. Progresso = página do topo; o deslocamento dentro da página não é salvo.
- **Fatias 2 e 3, EPUB e Leitura Livre (feitas juntas, `0c31cf2`)**: o livro inteiro já está no documento, então não há carga por capítulo.
  `html.reader-scroll` troca as colunas por uma coluna vertical; páginas = telas virtuais (`scrollPageFor`). Toda conversão âncora→página usa
  `pageForRect`; na rolagem `topForRect` põe o trecho no topo (Páginas ↔ Rolagem sem deriva). `updateFlow` guarda a âncora do topo, troca o
  layout e volta a ela (origem SETTINGS_LAYOUT, mesma âncora). Rolagem do leitor: relato 200 ms após parar, origem SCROLL, nova âncora.
  `goToPage` com LAYOUT_RECALC/SETTINGS_LAYOUT não move a rolagem. Sem zonas de toque: o documento envia `tap` (< 10 px) e `longPress`
  (500 ms parado); toques são ignorados com seleção armada. Imagens fora da tela no modo página carregam na rolagem e podem deslocar páginas
  ao voltar: a posição segue a âncora.

## Ajustes depois do teste no aparelho (16/11/2026)

- **Folhear = dobra de página** (`curlToPage`): `curlPageRange` acha o intervalo do primeiro ao último caractere visível (busca binária,
  a partir do capítulo atual), `curlCopy` clona esse intervalo numa folha alinhada à primeira linha original; a cada quadro, o canto de baixo
  percorre um arco, `curlClip` corta a folha pela linha da dobra (mediatriz entre o canto original e o atual), o verso é o reflexo da parte
  levantada e a sombra cai na página de baixo. Voltar copia a página de destino e desdobra. Sem texto visível: desliza.
- **Textura**: o ruído `fractalNoise` tem opacidade perto de 0,5; sem a tabela `feFuncA` vira um tom liso. Intensidade por tema limitada
  pelo contraste do texto (`paperTextureCss(texture, background, text)`).
- **Passar página**: uma escolha global na primeira tela do painel (`readingFlow`), também para o PDF Original (que usa página única na rolagem).
- **Dobra sem repintura** (`841ae54`, depois do retorno "travada" no Redmi): nada de `clip-path`/degradê por quadro. `curlBox` cria contêineres
  girados pela linha da dobra (recorte = borda do contêiner, conteúdo contra-girado); o verso é a página espelhada (`scale(-1,1)`); sombra e borda são
  faixas fixas. 30 quadros-chave para `element.animate` (compositor); `requestAnimationFrame` só como reserva. Medir com trace: Paint por virada.

## Card de trecho com capa e capítulo (18/11/2026, feito em `ca8f5b0`; pop-up compacto em `4b69142`)
Fatia C do plano "a leitura além do arquivo" (`biblioteca-sync.md` §7), tamanho P. `QuoteCardSpec` ganha capa (miniatura
da capa já guardada do livro, lida do aparelho, nunca de rede) e posição pelo **capítulo** (`chapterTitle`); "página X de Y"
não vale no EPUB, onde a página muda com a letra. Cada um com interruptor "Mostrar capa" / "Mostrar capítulo"; sem capa
guardada, o card sai sem ela. Renderer nativo e Web em sincronia (string literal, Hermes). Testes: `test-quote-card`,
`test-quote-card-modal`, recurso na lista de entrega. Depois de A, citação digitada para livro sem arquivo (mesmo limite
de 400 caracteres). Padrão da capa (ligada ou desligada) é decisão do dono.

## Exportar grifos e notas (30/11/2026, tarefa 5 de 8)

**Onde:** menu "⋯" do livro na Biblioteca (também no painel do PC), Marcações (abas Grifos e Marcadores) e Todas as anotações (todos os
livros). Gratuito, sem `canUse`. Feito no aparelho; nada é enviado. Substitui "Salvar como texto/Markdown" dos grifos; as cópias de
segurança em JSON continuam iguais.

**Dados:** grifo = trecho, cor, data, capítulo e nota (`startCfi`), no aparelho e no Sync. **Não há página** num grifo; a posição interna só
ordena, e o capítulo é o título gravado. Grifo antigo sem capítulo ou data fica com o campo vazio. Nota de um grifo que esta versão não sabe
mostrar no leitor também sai. Dos marcadores sai só a nota, com nome e capítulo ou página do PDF, nunca a prévia da página; no CSV, não
entram. Sem livros removidos ou sem arquivo, sem prefixo/sufixo da âncora e sem capítulos. Nada é cortado.

**Markdown:** símbolos do livro e da nota são protegidos (título, lista, link, etiqueta, `==`, `%%`, `$`, HTML); o recuo no começo da linha sai.
Conferido com `markdown-it` 14.1.0, fora do projeto: 36 textos no trecho e na nota, 72/72. Notion e Obsidian reais NÃO TESTADOS.

**CSV do Readwise:** `Highlight,Title,Author,Note,Location,Date`, UTF-8 sem BOM, CRLF entre linhas. Compatibilidade **INFERIDA**. A página oficial
que lista as colunas pede login (https://readwise.io/import_bulk, indicada em
https://docs.readwise.io/readwise/docs/importing-highlights). Três páginas de terceiros concordam nessas colunas:
https://kb.iany.me/para/lets/r/Readwise/Import+Highlights+to+Readwise+Via+CSV (acrescenta `URL`, opcional; só `Highlight` é obrigatória;
`Location` inteira ou, se vazia, a ordem do arquivo; `Date` em UTC), https://jamesking.io/2021/10/12/readmill-to-readwise-with-jq (cita a
página oficial) e https://github.com/sameerbajaj/kindle-to-readwise. Uma quarta, de 2020, não cita `Date`. Escolhas:
- `Location` vazia e linhas na ordem de leitura; `Date` em UTC.
- Nota iniciada por "." ganha "Nota: ": o ponto cria etiqueta, título ou junção
  (https://docs.readwise.io/highlights/guides/action-tags; a página não cita o CSV).
- Contra fórmulas em planilhas: "-" inicial vira "–"; antes de "=", "+" e "@" entra U+2060 (invisível).
- Acima de 8.191 letras o app avisa, sem cortar: é o limite da API; o do CSV não é público. Cor e capítulo não têm coluna.

**Arquivos:** Android: Compartilhar (arquivo no cache; só o último fica) e Salvar (`modules/aldus-export`, `ACTION_CREATE_DOCUMENT`, sem
permissão e sem acesso guardado; apaga o arquivo se a gravação falhar); copiar até 200 mil letras. Web: baixar e copiar.

**Integração por API (só documentada, sem código; fontes oficiais lidas em 30/11/2026).** As duas enviariam notas a terceiros: exigem decisão do
dono, texto da Política, consentimento, remoção da conexão e um lugar seguro para o token (nunca no Sync nem em log). As páginas não
dizem se aceitam chamadas do navegador (CORS); sem isso, o site precisaria de um servidor.
- **Readwise** (https://readwise.io/api_deets): a pessoa cola o token de `readwise.io/access_token`; a página não descreve OAuth. Cabeçalho
  `Authorization: Token …`; teste em `GET /api/v2/auth/` (204); envio em `POST /api/v2/highlights/`. Limites: 240 pedidos por minuto,
  `Retry-After` no 429; trecho e nota até 8.191, título 511, autor 1.024. `highlighted_at` em ISO 8601. Não repete quando título, autor,
  trecho e `source_url` são iguais. Começaria manual, pelo Android e por livro.
- **Notion** (https://developers.notion.com/docs/authorization, /reference/request-limits, /reference/post-page e
  /reference/patch-block-children): para várias pessoas, OAuth, em que cada uma escolhe as páginas. A troca do código usa o segredo do app,
  que não pode ficar no app nem no site: seria uma Edge Function (conclusão nossa). Também há token pessoal, mas ele age como a própria
  pessoa. `POST /v1/pages` e `PATCH /v1/blocks/{id}/children`, até 100 blocos por pedido, 2.000 letras por texto, 1.000 blocos e 500 KB
  por envio; média de 3 pedidos por segundo (10 nos planos Business e Enterprise), com `Retry-After`. Seria preciso dividir os textos
  e guardar o vínculo de cada grifo, para atualizar sem repetir.

**Roteiro (use uma conta de teste e textos fictícios ou de domínio público).** Site e, depois do próximo APK, Android. NÃO TESTADO em celular.
1. Num EPUB, crie 3 grifos em capítulos e cores diferentes. Num, escreva a nota: `Coração, "ação" — café`, quebra de linha e `# não é título`. Em
   outro, a nota `.h1 teste`. Crie um marcador com nota.
2. Biblioteca → ⋯ do livro → Exportar grifos e notas. Esperado: título, 3 grifos, 2 com nota e 1 nota de marcador.
3. Site: Baixar arquivo nos três formatos. Confira ordem, acentos, aspas, linhas, cores e datas. O trecho do marcador não aparece.
4. Copiar texto em Markdown: cole numa página nova do Notion e do Obsidian. `# não é título` aparece como texto. Copie também o texto simples.
5. Readwise (opcional; só com os textos de teste, porque eles vão para o Readwise): abra `readwise.io/import_bulk` na sua conta, compare as
   colunas e importe. Esperado: 3 grifos na ordem, com autor, data e notas; `.h1 teste` aparece como "Nota: .h1 teste". Importe de novo e
   veja se repete. Se a página pedir outras colunas, pare e informe só os nomes delas.
6. Abra o CSV numa planilha: um trecho que comece com `=1+1` aparece como texto, não como 2.
7. Marcações → Grifos, Marcações → Marcadores (num PDF em PDF Original) e ⋯ da Biblioteca → Todas as anotações: o botão abre a mesma janela;
   na última, com todos os livros.
8. Livro sem grifos: "Este livro ainda não tem grifos nem notas". Só com nota de marcador: o CSV explica e não baixa.
9. Android: Compartilhar com um app de notas ou arquivos; Salvar em arquivo na pasta Download e abrir; fechar a tela de salvar sem salvar
   (não aparece "Arquivo salvo"); Copiar texto. Não deve surgir pedido de permissão. Repita em modo avião: só depende de rede o app que
   recebe o arquivo. Confira com texto ampliado e com o celular deitado.

## Leitor no PC (30/11/2026, tarefa 7 de 8)

Vale só no PC (`useFormFactor() === "desktop"`: site, janela de 1024 px ou mais e mouse). Celular, tablet e Android não mudam:
`test-reader-desktop` compara o documento do Android **byte a byte** com o de `0952367`. Uma mudança intencional nele exige recalcular os dois
hashes e testar no aparelho.

**Antes (medido no app exportado, EPUB e PDF fictícios):** linhas de até 90 letras (duas páginas) e mais longas em uma página ou na rolagem;
texto com opacidade de 65% (Sépia inicial em 3,2:1); depois de um clique no alto ou embaixo do livro, as teclas paravam (o foco ia para o
iframe); roda, ↓ e ↑ não faziam nada; não havia seleção com o mouse; pop-up do grifo na largura toda; PDF Original com duas barras fixas, 7 px
cortados e começo inalcançável com zoom; Tab entrava nos menus escondidos.

**Agora:**
- **Documento:** `ReaderDesktopDocument.ts` entra só no iframe da Web (`desktopInput`) e fica parado até `updateDesktop`. O mouse não usa o toque
  longo nem as zonas de toque. Arrastar ou dar dois cliques seleciona palavras inteiras; um clique vira nas laterais (30%) ou mostra os menus,
  e espera 280 ms se estiver sobre uma palavra. Mensagens `desktopInput`: `turn`, `menus`, `select`, `dismiss`, `place` e `key`.
- **Teclado:** uma só tabela (`domain/reader/readerShortcuts.ts`) para a página, o iframe e a ajuda (F1 ou ?); `hooks/useReaderShortcuts.ts`.
  Atalhos de uma letra, número ou sinal podem ser desligados (WCAG 2.1.4). G começa um grifo pelo teclado; as setas mudam de palavra e
  Shift + seta muda o tamanho. No PDF Original, Ctrl+F é do navegador. Janelas e campos de texto têm prioridade.
- **Foco:** contorno de teclado (`ReaderFocusStyles`); quem chega a um menu escondido pelo Tab vê os menus.
- **Roda:** um gesto, uma página (`domain/reader/wheelTurn.ts`); a inércia do trackpad não vira outra. Ctrl + roda fica com o navegador.
- **Texto e luz:** até 35 vezes o tamanho da letra (cerca de 77 letras), e a folha acompanha; "Margens e largura: Larga" ocupa a folha toda. A
  luminosidade escurece a página inteira; no automático (inicial) não escurece, e uma escolha anterior continua valendo. Contraste de 4,5:1 ou
  mais em todos os temas de 70% a 100%; abaixo disso depende do tema (Sépia a 65%: 4,44:1).
- **Painel lateral** (`ReaderSidePanel`, `desktopPanel`): sumário, grifos e marcadores com notas, sem cobrir o livro; a escolha fica salva neste
  navegador. Criar e editar continuam em Marcações. Trecho ausente ou ambíguo só mostra o aviso.
- **PDF Original:** página inteira sem barras; duas páginas opcionais (`desktopPdfPages`, padrão uma), só se cada uma ficar com 85% ou mais do
  tamanho que teria sozinha; com zoom, roda e setas movem a página e só um gesto novo na borda vira.
- **Busca:** Ctrl+F, / e foco no campo. Desde 14/12 mostra a lista dos trechos do livro (capítulo, texto em volta, contagem inteira e até 200 na
  lista), sem diferença de maiúsculas, acentos e aspas curvas; procurar não move a página.

**BUG 06 no site (PC, PDF fictício de 500 páginas só com texto):** primeira página em 2,6 s, maior travada de 0,13 s, reabrir em 1,1 s e virar em
0,08 s. Não reproduzido; segue aberto para celular, PDF digitalizado e os arquivos reais.

**Testes:** `test-reader-desktop` (crítico) e `npm run export:web && npm run test:reader:desktop:web` (app exportado, teclado e mouse por CDP, conta
e livros fictícios; base em `reader-pc-harness.cjs`; no CDP, use posições inteiras, senão o Chrome ignora o arraste). 22/22 proteções desfeitas
acusadas. Celular (toque, 390 e 320 px; deitado, 844 px), antes e depois: 11 de 15 capturas idênticas; as 4 deitadas diferem em até 50 pixels
(no máximo 4 de 255), exatamente como a versão antiga difere dela mesma.

**Limites:** o grifo não passa de uma página para outra; o painel não se redimensiona; janela abaixo de
1024 px ou tela de toque usa o leitor de toque; PDF Original sem busca, sumário ou grifo. NÃO TESTADO: trackpad e mouse físicos, leitor de
tela, Firefox, Safari e conta real.

**Roteiro no PC (Chrome ou Edge, janela larga):**
1. Abra um EPUB. Confira a linha e o contraste. Use →, ←, Espaço, Shift + Espaço, ↓ e ↑. Clique no alto do livro e use as setas de novo.
2. Clique nas laterais e no meio. Gire a roda devagar e depressa; no trackpad, um gesto vira uma página.
3. Arraste sobre o texto, inclusive até a margem; dê dois cliques numa palavra da lateral. A página não vira. Grife, defina e traduza. Escolha um
   trecho no fim da página: o pop-up sobe. Clique fora para fechar.
4. Sem o mouse: G, →, Shift + →, 1 a 5. Esc fecha a seleção; sem seleção, mostra e esconde os menus. Tab mostra o contorno do foco.
5. Ctrl+F e / abrem a busca; digite letras e espaços. F1 abre a ajuda; desligue os atalhos de uma letra: S e G param, as setas continuam.
6. S abre o painel. Vá a um capítulo, a um grifo e a um marcador; continue lendo com ele aberto. Feche e abra outro livro.
7. Ajustes: escureça a página e volte ao Automático; troque entre duas páginas, uma página e rolagem; use "Margens e largura: Larga".
8. PDF Original: página inteira sem barras; duas páginas; zoom com roda e setas até a borda. Leitura Livre: repita 1 a 5.
9. Estreite a janela para menos de 1024 px: volta o leitor de toque, no mesmo trecho.

**No celular (site e Android):** nada deve mudar. Abra EPUB, Leitura Livre e PDF Original; toque nas laterais e no meio, segure uma palavra, grife,
gire o aparelho e confira as margens. O Android só recebe este código num APK novo, e o documento dele é o mesmo.
