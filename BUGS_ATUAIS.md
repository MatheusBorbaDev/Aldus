# Aldus Reader — Bugs Atuais

## LEITOR 01 — Abrir um painel no PC gravava outra posição de leitura (22/12/2026). Status: CORRIGIDO NO CÓDIGO (não publicado)

- No site, com a conta do dono, em Ubirajara (página 95 de 157): abrir a busca ou o painel de marcações estreita a página. O leitor
  recontava as páginas (167 de 291, 57%) e gravava essa posição, que ia para a conta como "Pendente"; ao fechar, gravava 95 de 157 de novo.
- O trecho na tela não mudava; o erro era só no que se salvava. Cada painel aberto mandava duas posições à conta e a outra tela podia
  receber o percentual errado. Correção: em `ReaderScreen.tsx`, a recontagem (`LAYOUT_RECALC`, `SETTINGS_LAYOUT`) não grava; só a navegação.
- Teste: `scripts/test-reader-screen.cjs` (falha sem a correção). Android: NÃO TESTADO (sem aparelho).

## BATALHA 01 — Uma busca por adversário nunca expira (22/12/2026). Prioridade: BAIXA. Status: ABERTO (correção exige migration; não autorizada)

- Achado no teste do site com a conta do dono: ao abrir `/battle`, a tela mostrou "Buscando outro usuário…" sem toque nenhum. A tela só lê o estado
  (`flashcard_private.state`, `202610090001_flashcard_battles.sql`): a conta tinha uma entrada antiga em `flashcard_private.queue`, sem prazo.
- Efeito: quem busca depois pode ser pareado com alguém que não está mais ali e esperar a confirmação. Cancelada pelo botão da tela em 22/12.
- Correção sugerida: a busca expira (por exemplo, depois de alguns minutos sem consulta) no servidor. Migration: só com autorização do dono.

## BIBLIOTECA 01 — Livros que saíram do acervo incluído apareciam como "Sincronização pendente" (22/12/2026). Status: CORRIGIDO NO CÓDIGO

- No site, os PDFs antigos do acervo (Sêneca, Debord) estavam na Biblioteca como se o arquivo fosse chegar, e ao abrir pediam que a pessoa importasse o arquivo.
- `LibrarySyncCoordinator.availability` devolve `NO_FILE` ("Sem arquivo · importe o seu") para `isLegacyBundledBook` sem cópia na nuvem;
  `test-catalog-records` cobre o rótulo.

## PDF WEB 05 — Ao trocar de arquivo, o site pedia a página a um PDF já fechado (17/12/2026). Status: CORRIGIDO E PUBLICADO no site em 17/12 (`9482c1f`; o Android não usa este caminho)

- Achado no Chromium, ao testar o cartão de figura. Quando o arquivo e a página mudavam na mesma atualização, o efeito de desenho ainda usava, por uma
  renderização, o documento anterior, já fechado: o pdf.js respondia "Transport destroyed" e o leitor mostrava "Não foi possível abrir este PDF." no lugar
  do arquivo novo (num PDF com senha, no lugar da pergunta da senha).
- **17/12: CORRIGIDO NO CÓDIGO.** `PdfPageViewer.web.tsx` guarda o documento aberto (`openDocument`), e os efeitos de rolagem, página, palavras e figura
  ignoram qualquer outro. `test-pdf-viewer-browser` troca o arquivo e uma página fora do cache juntos: sem o conserto, falha na pergunta da senha; com ele,
  passa. O visualizador do Android não mudou.
- Limite observado em 17/12: numa série de 5 execuções de `test-pdf-viewer-browser`, uma falhou numa comparação de imagem, sem causa identificada; as outras
  e a execução final, no `9909d4d`, passaram. INCONCLUSIVO.

## TURMA 01 — Excluir a conta de um professor deixa os arquivos da turma no servidor (15/12/2026). Prioridade: MÉDIA. Status: CORRIGIDO E PUBLICADO em 15/12 (exclusão real NÃO TESTADA; ninguém afetado)

- Achado lendo o código, sem simulação. Até `2aea749`, `supabase/functions/account-delete/handler.ts` e `account-admin-delete` (o mesmo `listAccountFiles` com
  `PRIVATE_LIBRARY_BUCKET`) só apagavam `aldus-private-library`. As turmas do professor saem em cascata (`school_classes.teacher_id … on delete cascade`,
  `20261203190000_school_classes.sql`), mas os arquivos em `aldus-school-files/<turma>/<livro>.<ext>` ficavam: o banco não apaga objetos do Storage.
- Excluir a turma pelo app está certo: `SchoolClassRepository.remove` apaga os arquivos antes e só depois chama `school_delete_class`.
- Efeito: arquivo sem dono e sem tela que o alcance, contra a Política (§12: o arquivo sai quando o livro deixa a turma ou a turma é excluída).
  Em 15/12 (consulta só de leitura): 0 professores, 0 turmas e 0 objetos em `aldus-school-files`.
- **15/12: CORRIGIDO NO CÓDIGO.** `removeAccountFiles` (em `account-delete/handler.ts`, usada pelas duas funções) apaga os livros particulares e a pasta
  de cada turma do professor, em lotes de até 100, confere que nada sobrou e só então o login sai; falha em qualquer passo mantém a conta para nova tentativa.
  Testes: `test-account-delete` (professor com duas turmas, sete falhas e o caminho real nas migrations das turmas em PGlite: as linhas saem em cascata e
  o aluno fica), `test-account-moderation` e `test:admin:web`; o teste novo falha contra a função antiga. A chave de serviço lê `school_classes` no banco real.
- **15/12: PUBLICADO** (sim do dono, rodada final): `account-delete` v5 (arquivo único: `index.ts` e `handler.ts` de `646e8d8`, `verify_jwt=false`) e
  `account-admin-delete` v2 (os três arquivos do repositório, `verify_jwt=true`); o código no ar, lido de volta, é o do commit. Sem sessão, `account-delete`
  responde 401 `session` (GET 405, OPTIONS 204) e `account-admin-delete` 401 no portão (OPTIONS 204). Exclusão real com conta de teste: NÃO TESTADA.

## AUDITORIA 08/12/2026 — 88 problemas confirmados no código, mais o M37, achado ao corrigir o M11. Status: OS 89 CORRIGIDOS NO CÓDIGO e publicados no site e no APK 26 (NÃO TESTADOS no aparelho)

Auditoria somente leitura de `5aa0a80`, em 12 áreas. Cada área teve um auditor e um verificador cético, que conferiu cada achado no código atual e, em alguns casos, simulou a lógica em script.
**NÃO TESTADO** em aparelho ou navegador. O relatório completo, com cenário, impacto e correção sugerida, foi entregue ao dono fora do repositório; aqui fica a lista para retomar.
Códigos: G = grave, M = médio, B = baixo. Ao corrigir um item, marque-o aqui com o commit.
**15/12:** os 40 commits citados abaixo estão na `main` publicada (site em `54d2609`) e no APK 26 (`0238c45`); onde um item diz "Sem push", vale esta linha.

**Graves**
- **G1** “Voltar à biblioteca” empilha a Biblioteca por cima do leitor, que continua montado por trás (`src/presentation/screens/ReaderScreen.tsx:1345`; Android e site). **08/12: CORRIGIDO NO CÓDIGO** em `3297d74` (sair usa `router.dismissTo` da Biblioteca; `test-reader-screen`). Sem push; NÃO TESTADO no aparelho.
- **G2** Cada sincronização regrava o estado inteiro do Sync uma vez por item da biblioteca (custo quadrático) e trava o app de quem tem muitos grifos (`src/data/library/LibrarySyncService.ts:86`; Android e site). **08/12: CORRIGIDO NO CÓDIGO** em `e6e84db` (a passada de recuperação lê o estado do Sync uma vez e só grava o que mudou; `test-library-reading-sync` exige uma leitura e nenhuma gravação numa biblioteca sem mudança). Limites: dados que o Sync ainda não conhece (biblioteca antiga na primeira entrada na conta) ainda são gravados um a um, e no site marcadores e grifos ainda são listados uma vez por livro. Sem push; NÃO TESTADO no aparelho.
- **G3** Sync baixa a biblioteca inteira quatro vezes por rodada e reaplica cada linha sem mudança no banco local (`src/data/library/LibrarySyncService.ts:217`; Android e site). **08/12: CORRIGIDO NO CÓDIGO** em `de20be7` (o pull pede só o que veio depois do último pull concluído, `pullCursor`, e pula linhas já confirmadas; o que chega é gravado no aparelho antes do diário, em lotes; a biblioteca inteira é conferida uma vez por sessão e a cada 6 h, porque revisões de livros diferentes podem chegar fora de ordem; o primeiro pull depois da atualização reaplica tudo uma vez; `test-library-sync`, `test-library-remote`). Sem push; NÃO TESTADO no aparelho nem com o servidor real.
- **G4** Professor no Android não consegue enviar arquivo EPUB/PDF para a turma (upload com Blob no React Native) (`src/data/schools/SchoolClassRepository.ts:73`; Android). **08/12: CORRIGIDO NO CÓDIGO** em `759cde2` (no Android o arquivo sai do próprio aparelho em envio binário com a sessão, como os livros da biblioteca; no site o arquivo escolhido vai pelo Storage; envio recusado tira o livro da turma e avisa; `test-school-upload`, `test-school-classes-ui`). Sem push; NÃO TESTADO no aparelho nem com o servidor real.
- **G5** Excluir turma, sair, tirar aluno, excluir deck e tirar livro apagam dados com um toque, sem confirmação (`app/schools/class/[id].tsx:46`; Android e site). **08/12: CORRIGIDO NO CÓDIGO** em `b49778c` (o primeiro toque só mostra, no lugar do botão, o aviso do que sai junto, conferido com as exclusões em cascata do banco, e os botões “Sim, …” e “Cancelar”; `SchoolConfirmButton`; `test-school-classes-ui`). Sem push; NÃO TESTADO no aparelho.

**Médios**
- **M1** Atalhos de teclado do leitor escondido continuam ativos na Biblioteca (`src/presentation/hooks/useReaderShortcuts.ts:126`; site). **PARCIAL (08/12):** o G1 tira o leitor da pilha ao sair; ainda acontece se outra tela abrir por cima do leitor (por exemplo, a notificação de revisão). **09/12: CORRIGIDO NO CÓDIGO** em `bd57fc0` (a rota diz ao leitor quando outra tela está por cima, e as teclas ficam com ela, inclusive as das zonas de toque; de volta ao leitor, voltam, sem reabrir o livro; `test-desktop-layout`, `test-reader-screen`, `test-sync-status`; as teclas do PC seguem a mesma regra, conferida no código). Sem push; NÃO TESTADO no navegador.
- **M2** Brilho do leitor e estilo da barra de status continuam valendo na Biblioteca (`src/presentation/hooks/useNativeReaderBrightness.ts:248`; Android). **PARCIAL (08/12):** o G1 tira o leitor da pilha ao sair; ainda acontece se outra tela abrir por cima do leitor (por exemplo, a notificação de revisão). **09/12: CORRIGIDO NO CÓDIGO** em `1b7cd60` (com outra tela por cima, a barra de status volta a ser a dela e o brilho do sistema volta; de volta ao leitor, os dele voltam, sem reabrir o livro; o voltar do Android também vai para a tela de cima durante a preparação da Leitura Livre; `test-reader-screen`). Sem push; NÃO TESTADO no aparelho.
- **M3** Leitor escondido credita tempo de leitura a cada volta ao primeiro plano (`src/presentation/hooks/useReadingSession.ts:1`; Android e site). **PARCIAL (08/12):** o G1 tira o leitor da pilha ao sair; ainda acontece se outra tela abrir por cima do leitor (por exemplo, a notificação de revisão). **09/12: CORRIGIDO NO CÓDIGO** em `3b13049` (outra tela por cima conta como sair da leitura: a sessão é gravada uma vez e nada conta até voltar ao leitor, que retoma a mesma sessão; fechado escondido, o fim da sessão não inclui o tempo escondido; `test-reading-session`). Sem push; NÃO TESTADO no aparelho.
- **M4** Aviso de posição de outro aparelho mostra 38% ou o % do livro anterior durante a abertura (`src/presentation/components/reader/ReaderSyncStatus.tsx:34`; Android e site). **08/12: CORRIGIDO NO CÓDIGO** em `76c0bbc` (a escolha que compara com a tela espera o leitor restaurar este livro; a que já tem as duas posições guardadas continua aparecendo; `test-sync-status`, `test-reader-screen`). Sem push; NÃO TESTADO no aparelho.
- **M5** Trocar página Única/Dupla no PDF Original volta à posição de abertura (`src/presentation/screens/ReaderScreen.tsx:827`; Android e site). **08/12: CORRIGIDO NO CÓDIGO** em `2063d05` (a troca restaura a posição da leitura atual; `test-reader-screen`). Sem push; NÃO TESTADO no aparelho.
- **M6** Rota aldus://reader/web abre qualquer endereço numa WebView do app, sem validação (`app/reader/web.tsx:1`; Android). **08/12: CORRIGIDO NO CÓDIGO** em `0b62ac1` (rota removida, decisão do dono: nenhuma tela a usava; a de serviços só abre a lista fixa dela; `test-platform-security`). Sem push.
- **M7** Tag <a id="…"/> de EPUB XHTML vira um link que envolve o resto do livro (sublinhado, 85% de opacidade, clique do PC desativado) (`src/domain/reader/sanitizeBookHtml.ts:89`; Android e site). **08/12: CORRIGIDO NO CÓDIGO** em `9b07cb3` (elemento que não é vazio escrito como autofechado ganha o fechamento explícito; `img`, `br` e outros vazios continuam iguais; `test-book-html-security`). Sem push; NÃO TESTADO no aparelho.
- **M8** No modo Rolagem, o fim do livro nunca chega à última página nem a 100% (o livro não fica 'Concluído') (`src/presentation/components/EpubReaderDocument.ts:346`; Android e site). **08/12: CORRIGIDO NO CÓDIGO** em `c524756` (o fim da rolagem é a última página; `test:reader:browser` no Chromium com o documento real, `test-reader-last-page`). Sem push; NÃO TESTADO no aparelho.
- **M9** No modo Rolagem, links internos do livro (sumário da Leitura Livre, índice do EPUB) não levam ao capítulo (`src/presentation/components/EpubReaderDocument.ts:1083`; Android e site). **08/12: CORRIGIDO NO CÓDIGO** em `4264aae` (na Rolagem, o link leva o capítulo ao topo da tela; `test:reader:browser` no Chromium com o documento real, `test-reader-last-page`). Sem push; NÃO TESTADO no aparelho.
- **M10** Virar a página enquanto o livro restaura a posição deixa o leitor preso: o progresso não é salvo e grifos e 'Ver no livro' ficam bloqueados (`src/presentation/screens/ReaderScreen.tsx:911`; Android e site). **09/12: CORRIGIDO NO CÓDIGO** em `8490dc0` (enquanto a posição salva é aplicada, virar a página, o controle deslizante e o sumário esperam; a pessoa não perde o ponto em que parou; `test-reader-screen`). Sem push; NÃO TESTADO no aparelho.
- **M11** Busca no livro e notas de rodapé (#id) podem rolar o viewport por dentro no modo Páginas e desalinhar as colunas (Android e site no celular) (`src/presentation/components/EpubReaderDocument.ts:789`; Android e site). **09/12: CORRIGIDO NO CÓDIGO** em `047239d` (a busca zera a rolagem interna antes de medir a página; nota de rodapé e outros links #id, inclusive os de âncora antiga `name`, vão à página do destino pelo leitor; `test:reader:browser` no Chromium com o documento real, `test-reader-last-page`; no Chromium, o código antigo deixava o link de nota com 44.964 px de rolagem interna, e a da busca não se reproduziu, então ali o teste serve de proteção). Sem push; NÃO TESTADO no aparelho.
- **M12** OCR falha no livro inteiro quando o PDF digitalizado tem uma página em branco ou só com imagem (`src/data/local/pdfOcrPolicy.ts:53`; Android). **08/12: CORRIGIDO NO CÓDIGO** em `85fc3af` (a página sem texto legível fica como está, com a imagem, e o OCR segue; sem texto em página nenhuma, o aviso de OCR continua; `test-reflow-native-lifecycle`). Sem push; NÃO TESTADO no aparelho.
- **M13** PDF Original no Android trava a interface ao abrir PDF grande (base64, atob e pdf-lib no JS) (`src/presentation/components/PdfPageViewer.native.tsx:58`; Android). **14/12: CORRIGIDO NO CÓDIGO** (o arquivo vai em pedaços de 768 KB, um por vez, direto para a WebView; a contagem de páginas vem do pdf.js; trocar Única/Dupla não recarrega; o mesmo vale para a Leitura Livre; `test-pdf-webview-transfer`, `test:reader:pdf:native-html`). No mesmo trecho: girar de volta a 0° era ignorado, zoom e rotação não valiam na Rolagem, e a WebView encerrada pelo Android não era tratada. Sem push; NÃO TESTADO no aparelho.
- **M14** Restaurar cópia de segurança com grifo ou marcador já excluído é desfeito na sincronização seguinte (`src/presentation/components/StudyHighlightsPanel.tsx:102`; Android e site). **09/12: CORRIGIDO NO CÓDIGO** em `15666ee` (o item já excluído na conta volta com identidade nova e fica; o que ainda existe é preservado; `test-library-reading-sync` com SQLite e Sync reais). Sem push; NÃO TESTADO no aparelho.
- **M15** Nota digitada é descartada sem aviso ao fechar o painel ou tocar “Selecionar outro trecho” (`src/presentation/components/StudyHighlightsPanel.tsx:71`; Android e site). **09/12: CORRIGIDO NO CÓDIGO** em `1973bb2` (fechar, voltar, trocar de aba, selecionar outro trecho ou ir a uma marcação perguntam “Descartar o texto que você digitou?”, com “Continuar escrevendo”; vale também para o marcador; `test-study-panels` e `test:reader:markings:web`, que confere a pergunta em 320 px; o cenário desse teste web não montava desde 07/12, quando o painel passou a abrir o editor de flashcards, e foi consertado). Sem push; NÃO TESTADO no aparelho.
- **M16** Cópia de segurança pelo compartilhamento do Android falha com muitos grifos e mostra erro em inglês (`src/presentation/components/StudyHighlightsPanel.tsx:44`; Android). **09/12: CORRIGIDO NO CÓDIGO** em `c39aa61` (a cópia de grifos e a de marcadores vão como arquivo; `test-study-panels` com 300 grifos). Sem push; NÃO TESTADO no aparelho.
- **M17** Sessão não termina ao voltar do segundo plano: a leitura de vários dias vai para o dia em que o livro foi aberto e a sequência zera (`src/presentation/hooks/useReadingSession.ts:85`; Android e site). **08/12: CORRIGIDO NO CÓDIGO** em `a7807ea` (voltar ao app em outro dia encerra a sessão gravada ao sair e começa outra; no mesmo dia, a sessão continua; `test-reading-session`). Sem push; NÃO TESTADO no aparelho.
- **M18** Data de conclusão inferida pela última sessão muda ou some ao reabrir o livro concluído, alterando a meta do ano (`src/domain/reader/readingGoal.ts:36`; Android e site). **09/12: CORRIGIDO NO CÓDIGO** em `7b3d3b9` (decisão do dono em 09/12: ao chegar a 100% lendo, o livro fica “Concluído” com a data do dia, uma vez só; reaberto já no fim, sem estado escolhido, guarda o fim da última sessão de antes de reabrir, ou fica concluído sem data; voltar páginas depois não o tira da meta; um estado escolhido pela pessoa, como “Lendo” numa releitura, só vira “Concluído” quando ela chega de novo ao fim; `test-reading-goal`). Limite: pular para o fim pelo sumário também conta como chegar ao fim, como já contava para a meta. Sem push; NÃO TESTADO no aparelho.
- **M19** Diário e Estatísticas dizem que as sessões ficam neste aparelho, mas elas são sincronizadas com o servidor (`src/presentation/screens/ReadingDiaryScreen.tsx:73`; Android e site). **08/12: CORRIGIDO NO CÓDIGO** em `8922a9b` (textos aprovados pelo dono: as sessões ficam na conta, sincronizadas entre os aparelhos, como diz a Política; `test-reading-diary`, `test-reading-stats`). Sem push.
- **M20** Salvar em “Organizar livro” divide coleções e tags cujo nome tem vírgula (`src/presentation/components/BookOrganizationModal.tsx:54`; Android e site). **08/12: CORRIGIDO NO CÓDIGO** em `25a1da3` (nome que o livro já tem volta inteiro; o resto divide pelas vírgulas, como antes; `splitNameList`; `test-book-organization-modal`). Sem push; NÃO TESTADO no aparelho.
- **M21** Importar do Goodreads conta todos os livros “lidos” como concluídos hoje na meta do ano (`src/domain/types/libraryOrganization.ts:103`; Android e site). **08/12: CORRIGIDO NO CÓDIGO** em `99d2702` (o livro lido fica com o "Date Read" do CSV; sem data, ou data inválida, fica concluído sem data e aparece à parte na meta; `test-goodreads-import`). Sem push; NÃO TESTADO no aparelho.
- **M22** O leitor mostra 'Erro ao sincronizar' em todos os livros quando o arquivo de um único livro não sobe (franquia ou rede) (`src/data/library/LibrarySyncCoordinator.ts:119`; Android e site). **08/12: CORRIGIDO NO CÓDIGO** em `4e06326` (só a rodada que falha por inteiro marca os dados dos livros; o arquivo que não sobe e o diário aparecem na biblioteca e no estado do próprio arquivo; `test-sync-status`). Sem push; NÃO TESTADO no aparelho.
- **M23** Título de PDF importado vira “Mem_rias_P_stumas” (acentos e espaços trocados por _ ou -) (`src/data/imports/LocalBookImportService.ts:86`; Android e site). **08/12: CORRIGIDO NO CÓDIGO** em `c253b3d` (o nome seguro fica só no caminho do arquivo; o título sai do nome original; `test-book-import`). Sem push; NÃO TESTADO no aparelho.
- **M24** “Carregar mais” de catálogo OPDS falha sempre com “Invalid URL” quando o link next é relativo (`src/data/scraping/UserSourceSearchPlugin.ts:48`; Android e site). **08/12: CORRIGIDO NO CÓDIGO** em `0b9dfa0` (o link é resolvido contra a página buscada, para todas as fontes, e só HTTP(S) pagina; `test-opds-next-page`). Sem push; NÃO TESTADO com catálogos reais.
- **M25** Segundo “Abrir com” durante uma importação deixa a tela presa em “Importando…” (`app/open-file.tsx:25`; Android). **08/12: CORRIGIDO NO CÓDIGO** em `0107e7d` (o novo arquivo cancela a importação anterior e começa a dele; endereço recusado mostra o aviso; `test-open-with`). Sem push; NÃO TESTADO no aparelho.
- **M26** Entrar digitando “@usuario” falha sempre e manda conferir os dados (`src/data/remote/authService.ts:22`; Android e site). **08/12: CORRIGIDO NO CÓDIGO** em `5e49fd1` (o @ do começo é tirado e a entrada vai pelo nome de usuário; `test-auth-flows`). Sem push; NÃO TESTADO no aparelho nem com o servidor real.
- **M27** Login dá “Confira os dados” para email não confirmado, falta de internet e excesso de tentativas (`src/data/remote/authErrors.ts:55`; Android e site). **08/12: CORRIGIDO NO CÓDIGO** em `9a4378e` (cada um tem aviso próprio, também na entrada por nome de usuário; senha errada e conta inexistente continuam com a mesma frase; `test-auth-flows`). Sem push; NÃO TESTADO no aparelho nem com o servidor real.
- **M28** Estudar um deck aplica o SM-2 em todos os flashcards, mesmo os que não venceram; repetir no mesmo dia infla os intervalos (`src/data/local/FlashcardRepository.ts:155`; Android e site). **08/12: CORRIGIDO NO CÓDIGO** em `e25b944` (estudar o deck inteiro é treino: só o flashcard que vence até o fim do dia segue o SM-2; acertar antes da hora não muda a data e errar ou ficar em dúvida traz de volta para amanhã; `test-flashcard-sessions`). Sem push; NÃO TESTADO no aparelho.
- **M29** Não há como apagar um flashcard nem um deck na interface (`app/decks/[deckId].tsx:102`; Android e site). **08/12: CORRIGIDO NO CÓDIGO** em `ad987e2` ("Excluir deck" na tela do deck e "Excluir flashcard" na edição, os dois só depois de um "Sim"; sessão em andamento com flashcard apagado recomeça; `test-flashcard-delete`). Sem push; NÃO TESTADO no aparelho.
- **M30** Toque duplo em "Salvar rascunhos" cria dois decks com os mesmos flashcards (`app/(tabs)/study.tsx:453`; Android e site). **08/12: CORRIGIDO NO CÓDIGO** em `e8508db` (trava de toque duplo `useSingleFlight`, que vale entre renderizações, e botão desligado enquanto salva; `test-single-flight`). Sem push; NÃO TESTADO no aparelho.
- **M31** Painel do professor nunca mostra a posição de leitura do aluno (sempre “posição sem medida”) (`supabase/migrations/20261203190000_school_classes.sql:383`; Android e site). **08/12: CORRIGIDO NO CÓDIGO** em `7bffdea` (o painel lê a posição do item `progress` do livro ligado, `payload.percentage` de 0 a 1; apagada ou inválida, sem medida; migration `20261208120000_school_report_progress.sql`; `test-school-classes` com o formato real). **APLICADA no servidor em 08/12** (ledger `20261208131224`; conferida só com leitura: a função lê o item `progress` e `percentage`, segue `security definer` e com as mesmas permissões). Sem push; NÃO TESTADO com conta real.
- **M32** Estudar outro deck no meio de um estudo continua a contagem do deck anterior e envia resultado errado ao professor (`app/schools/class/[id].tsx:118`; Android e site). **08/12: CORRIGIDO NO CÓDIGO** em `138e161` (o estudo tem a chave do deck e recomeça ao trocar; `test-school-classes-ui`). Sem push; NÃO TESTADO no aparelho.
- **M33** Tocar no lembrete de revisão com o app fechado não abre o Estudo (`src/presentation/hooks/useReviewReminderNavigation.ts:22`; Android). **08/12: CORRIGIDO NO CÓDIGO** em `d36b688` (o destino espera a conta pronta e a primeira tela aberta e então abre uma vez; a resposta usada é apagada; `test-review-reminder`). Sem push; NÃO TESTADO no aparelho.
- **M34** Abertura com a frase não rola: com fonte grande ou tela baixa o botão Continuar fica fora da tela e o app trava (`src/presentation/components/AppLoadingScreen.tsx:34`; Android e site). **08/12: CORRIGIDO NO CÓDIGO** em `0edd764` (a abertura rola quando não cabe e continua centrada quando cabe; `test-release-notes`). Sem push; NÃO TESTADO no aparelho.
- **M35** Aba do site aberta antes de uma publicação não abre PDF nem converte livros até recarregar (`src/presentation/components/pdfjsRuntime.web.ts:14`; site). **09/12: CORRIGIDO NO CÓDIGO** em `f1bcaa2` (decisão do dono em 09/12: aviso com botão. Depois de uma falha ao carregar o pdf.js, o conversor ou o worker do PDF, o site compara o script de entrada da página com o do `/app` publicado, sem cache; só quando os dois são conhecidos e diferentes aparece “O Aldus foi atualizado. Recarregue a página para abrir este arquivo.” com “Recarregar”, no PDF Original e na importação; sem internet, com a mesma versão ou sem resposta em 4 s, fica a falha de antes. O worker que não carrega agora falha, em vez de deixar o PDF carregando para sempre; no leitor as zonas de toque saem de cima do botão e tocar fora dele mostra os controles; `test-app-update` e `test-pdf-viewer-browser`, com captura a 320 px). Achado junto: o caso “arquivo indisponível” do `test-pdf-viewer-browser` esperava a frase de antes do PDF WEB 04 (03/12) e falhava desde então; ajustado. Limite: NÃO TESTADO numa publicação real na Cloudflare.
- **M36** PDF no Android depende do cdnjs: sem internet (e sem cache) não abre e a mensagem culpa o aparelho (`src/presentation/components/PdfPageViewer.native.tsx:234`; Android). **14/12: CORRIGIDO no código** (o pdf.js 3.11.174 vai dentro do APK, conferido pelo SHA-512 publicado; no Chromium, abrir, girar, rolar, senha e Leitura Livre sem nenhum pedido à internet, com a mesma versão do APK). Limite: as tabelas de letras asiáticas (cMaps) seguem no cdnjs, e sem internet só fazem falta em PDFs que dependem delas. Vale a partir do APK 26; NÃO TESTADO no aparelho.
- **M37** A busca no livro EPUB diz que encontrou o trecho, mas não leva até ele: o texto do EPUB não é selecionável, e o Chromium (WebView do Android e navegadores) acha o trecho sem selecioná-lo, então o leitor não sabe a página (`src/presentation/components/EpubReaderDocument.ts:811`; Android e site). Achado em 08/12 ao corrigir o M11 e reproduzido no Chromium do `test:reader:browser`; bate com a queixa de 19/11 (“diz que o trecho foi encontrado, mas não leva até ele”). Na Leitura Livre, de texto selecionável, a busca leva ao trecho. **09/12: CORRIGIDO NO CÓDIGO** em `cf26055` (só durante a busca o texto aceita seleção: o leitor vai à página do trecho, a busca seguinte segue dele e o texto volta a não se selecionar; `test:reader:browser` no Chromium com o documento real, `test-reader-last-page`). Sem push; NÃO TESTADO no aparelho.

**Baixos**
- **B1** Plural errado no aviso das marcações (“1 grifos … 1 ambíguos”) (`src/presentation/screens/ReaderScreen.tsx:184`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (`highlightPlacementNotice` em `i18n/ptBR.ts`: plural certo e só as partes que existem); teste `reader-low-bugs`. NÃO TESTADO no aparelho.
- **B2** “Ver no livro” é perdido sem aviso se a abertura do livro levar mais de 2 minutos (`src/presentation/services/readerJump.ts:1`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (o leitor pega o pedido ao abrir e o aplica depois de restaurar a posição; o prazo só vale para o livro que não chegou a abrir); teste `reader-screen`. NÃO TESTADO no aparelho.
- **B3** Object URL vaza ao sair do leitor no site enquanto o arquivo ainda está sendo lido (`src/presentation/screens/ReaderScreen.tsx:404`; site). **10/12: CORRIGIDO NO CÓDIGO** (o endereço do arquivo só é criado com o leitor ainda aberto; teste `reader-low-bugs`.) NÃO TESTADO no aparelho.
- **B4** Em página só de imagem, o progresso é salvo com a âncora de texto antiga; ao reabrir, o livro volta para trás (`src/presentation/screens/ReaderScreen.tsx:989`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (sem âncora de texto numa página nova, a posição salva é a porcentagem; teste `reader-screen`.) NÃO TESTADO no aparelho.
- **B5** Uma falha ao desenhar uma página deixa o aviso de erro fixo no livro todo (`src/presentation/components/PdfPageViewer.web.tsx:201`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (cada página desenhada começa sem o erro da anterior; teste `reader-low-bugs` e `pdf-viewer-browser` (Chromium).) NÃO TESTADO no aparelho.
- **B6** Android não diz que o PDF tem senha ou está danificado, e a mensagem do Reflow sai duplicada (`src/presentation/components/PdfReflowProcessor.native.tsx:228`; Android). **10/12: CORRIGIDO NO CÓDIGO** (o Reflow do Android usa a regra de `pdfFailure`: senha e arquivo danificado com frase própria; sem a frase repetida; teste `reflow-native-lifecycle`.) NÃO TESTADO no aparelho.
- **B7** Na prévia aberta, um PDF que precisa de OCR fica eternamente em “Extraindo página 0 de N” (`src/presentation/components/PdfReflowProcessorProps.ts:30`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (a prévia diz que algumas páginas precisam de reconhecimento de texto e que é preciso fechá-la para escolher; teste `reader-low-bugs`.) NÃO TESTADO no aparelho.
- **B8** Contador de ilustrações mostra só as da página atual e diz “1 ilustrações” (`src/presentation/components/PdfReflowProcessorProps.ts:30`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (o contador soma as ilustrações das páginas já lidas, no Android e no site, com singular para 1; testes `reader-low-bugs` e `reflow-native-lifecycle`.) NÃO TESTADO no aparelho.
- **B9** Cada abertura de PDF no site cria um Worker do pdf.js que nunca é encerrado (`src/presentation/components/PdfPageViewer.web.tsx:68`; site). **10/12: CORRIGIDO NO CÓDIGO** (o Worker de cada documento é encerrado ao fechar ou trocar; teste `reader-low-bugs` e `pdf-viewer-browser` (Chromium).) NÃO TESTADO no aparelho.
- **B10** Capítulo do grifo e do flashcard vem do capítulo atual do leitor, não da âncora (`src/presentation/screens/ReaderScreen.tsx:1196`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (o capítulo do grifo, do flashcard e da marcação do painel vem da âncora (`anchorChapterTitle`); o da tela só sem o capítulo na lista; teste `reader-low-bugs`.) NÃO TESTADO no aparelho.
- **B11** Restaurar cópia perde o “Fixado” dos grifos (`src/domain/usecases/StudyHighlights.ts:32`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (a cópia restaurada traz o `pinned` de cada grifo (só `true` vale); teste `reader-low-bugs`.) NÃO TESTADO no aparelho.
- **B12** Compartilhar cartão de foco ou de marcos não faz nada no site sem Web Share (`src/presentation/screens/ReaderScreen.tsx:1485`; site). **10/12: CORRIGIDO NO CÓDIGO** (`shareMessage`: no site sem Web Share, o texto é copiado e o leitor avisa; testes `reader-low-bugs` e `reading-milestones`.) NÃO TESTADO no aparelho.
- **B13** Voltar do Android com o pop-up do grifo aberto sai do livro (`src/presentation/screens/ReaderScreen.tsx:1394`; Android). **10/12: CORRIGIDO NO CÓDIGO** (com o pop-up do grifo aberto, o voltar do Android fecha o pop-up; teste `reader-screen`.) NÃO TESTADO no aparelho.
- **B14** Ordem dos marcadores difere entre Android e site; o painel lateral do PC não põe fixados no topo (`src/data/repositories/IndexedDbRepositories.ts:48`; site). **10/12: CORRIGIDO NO CÓDIGO** (no site, marcadores e grifos mais recentes primeiro, como no Android; o painel lateral do PC põe os fixados no topo; teste `reader-low-bugs`.) NÃO TESTADO no aparelho.
- **B15** “Todas as anotações” e o Caderno ignoram o título do livro editado em Organizar (`src/presentation/screens/AllAnnotationsScreen.tsx:35`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (`organizedBookTitle` em `services/bookDisplay.ts`, o mesmo título da Biblioteca); testes `all-annotations` e `book-notebook`. NÃO TESTADO no aparelho.
- **B16** Marcador de página do PDF aparece como cartão vazio em “Todas as anotações” (`src/domain/study/allAnnotations.ts:41`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (o cartão do marcador mostra o nome dele, a página do PDF ou "Marcador", e o capítulo quando há; teste `all-annotations`.) NÃO TESTADO no aparelho.
- **B17** “Todas as anotações” não atualiza ao voltar do livro (`src/presentation/screens/AllAnnotationsScreen.tsx:45`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (a tela relê ao receber o foco (`useFocusEffect`); teste `all-annotations`.) NÃO TESTADO no aparelho.
- **B18** Plurais errados e sucesso mostrado como alerta de erro nos painéis de grifos e marcadores (`src/presentation/components/StudyHighlightsPanel.tsx:103`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (plural certo (`countLabel`, `backupImportResult`) e o resultado da importação como confirmação, não como alerta de erro; teste `study-low-bugs`.) NÃO TESTADO no aparelho.
- **B19** Ritmo de leitura é do aparelho, não da conta: a conta B vê o ritmo da conta A e compartilha estimativa com ele (`src/presentation/hooks/useChapterTimeLeft.ts:6`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (ritmo guardado por conta, `readingPaceKey`; o antigo, sem dono, não é lido e o ritmo recomeça); testes `reading-pace` e `focus-card`. NÃO TESTADO no aparelho.
- **B20** Meta do ano: 'Faltam 1' e 'por mês até dezembro' mesmo em dezembro (`src/presentation/components/ReadingGoalCard.tsx:55`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (`goalPaceText`: "Falta 1 livro" no singular; em dezembro, "até o fim do ano"; meta de outro ano sem ritmo por mês; teste `reading-goal`.) NÃO TESTADO no aparelho.
- **B21** Histórico de sessões cortado em 2000 sem aviso, com sessões antigas sumindo das estatísticas (`src/data/local/ReadingSessionStore.ts:63`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (o aparelho registra desde quando o histórico vai quando o limite de 2.000 corta sessões, e as Estatísticas dizem isso; testes `reading-session` e `reading-stats`.) NÃO TESTADO no aparelho.
- **B22** Aba Descobrir não recarrega a biblioteca: livro removido continua “Na sua biblioteca” (`src/presentation/screens/CatalogScreen.tsx:43`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (a aba relê a biblioteca ao receber o foco (`useFocusEffect`); teste `catalog-records`.) NÃO TESTADO no aparelho.
- **B23** Busca do catálogo sem rede mostra “Catálogo indisponível” junto com os resultados da busca anterior (`src/presentation/screens/CatalogScreen.tsx:128`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (a busca que falha limpa os resultados anteriores antes do aviso; teste `catalog-records`.) NÃO TESTADO no aparelho.
- **B24** Renomear coleção para nome igual a outro com outra caixa ou acento cria duplicata, ao contrário do texto (`src/presentation/components/LibraryBulkModal.tsx:65`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (renomear para um nome que só muda maiúsculas ou acento reúne na coleção que já existe; mudar a caixa da própria coleção continua valendo; teste `collections`.) NÃO TESTADO no aparelho.
- **B25** “Continue lendo” mostra porcentagem e barra mesmo com “Ocultar porcentagem e páginas” (`app/(tabs)/library.tsx:428`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (o cartão de "Continue lendo" esconde porcentagem e barra com "Ocultar porcentagem e páginas"; teste `library-low-bugs`.) NÃO TESTADO no aparelho.
- **B26** Plural errado na barra de seleção (“1 selecionados”) (`app/(tabs)/library.tsx:396`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (`countLabel` na barra de seleção ("1 selecionado"); teste `library-low-bugs`.) NÃO TESTADO no aparelho.
- **B27** Ordenar por Progresso ignora o progresso manual dos livros sem arquivo (`app/(tabs)/library.tsx:211`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (`libraryBookProgress` (o informado à mão no livro sem arquivo) também na ordenação; teste `library-low-bugs`.) NÃO TESTADO no aparelho.
- **B28** Falha de rede no envio ou download de arquivo mostra mensagem em inglês ('Failed to fetch') (`src/data/library/SupabaseBookFileDriver.ts:78`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (falha de rede no envio ou download vira "Sem conexão com o servidor de arquivos…" (o erro original fica em `cause`; cancelar continua cancelamento); testes `saas-quota-driver` e `library-files`.) NÃO TESTADO no aparelho.
- **B29** Plurais errados no painel de sincronização ('Confirmar vínculo de 1 livros', 'reservados em 1 envios') (`src/presentation/components/LibrarySyncControls.tsx:44`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (`countLabel` em "Confirmar vínculo de 1 livro" e "reservados em 1 envio"; teste `library-low-bugs`.) NÃO TESTADO no aparelho.
- **B30** Depois de resolver a última escolha, a janela 'Escolhas pendentes' fica aberta e vazia (`src/presentation/components/LibrarySyncControls.tsx:45`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (resolvida a última escolha, a janela "Escolhas pendentes" fecha; teste `library-low-bugs`.) NÃO TESTADO no aparelho.
- **B31** “Abrir com Aldus” sem sessão descarta o arquivo em silêncio após o login (`src/presentation/components/AuthGuard.tsx:20`; Android). **10/12: CORRIGIDO NO CÓDIGO** (a tela de importação pede para voltar a ela; depois do login, a entrada da conta vai para o arquivo em vez da Biblioteca (só na memória da execução); teste `open-with`.) NÃO TESTADO no aparelho.
- **B32** Exclusão de conta diz “Nada foi excluído” depois de apagar parte dos livros da nuvem (`src/domain/account/accountDeletion.ts:33`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (a mensagem diz que parte dos livros da nuvem pode já ter saído e que repetir conclui a exclusão; teste `account-delete-ui`.) NÃO TESTADO no aparelho.
- **B33** Cadastro com email que já tem conta diz que um link foi enviado, mas nada chega (`app/auth/signup.tsx:48`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (a tela não afirma que o link foi enviado: diz que um email com conta não recebe link novo e leva a entrar ou recuperar a senha, sem revelar quem tem conta; teste `auth-flows`.) NÃO TESTADO no aparelho.
- **B34** “Voltar aos Ajustes” do Meu Plano empilha a aba Conta em vez de voltar (`src/presentation/saas/PlanScreens.tsx:43`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** ("Voltar aos Ajustes" volta (ou, sem histórico, abre os Ajustes) em vez de empilhar; teste `saas-ui`.) NÃO TESTADO no aparelho.
- **B35** Alterar senha e Editar perfil terminam sem confirmação e, no site sem histórico, a tela não fecha (`app/account/change-password.tsx:17`; site). **10/12: CORRIGIDO NO CÓDIGO** (ao salvar, a tela diz "Senha alterada"/"Perfil salvo" e "Voltar à conta" volta ou, sem histórico, abre a Conta; sem rede, aviso e o botão não fica preso; teste `account-low-bugs`.) NÃO TESTADO no aparelho.
- **B36** Tela “Conta indisponível”: “Sair” falha sem aviso e as ações não são anunciadas como botões (`src/presentation/components/AccountEntry.tsx:16`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** ("Tentar novamente" e "Sair" são botões anunciados e a falha ao sair ou recarregar é dita; teste `account-low-bugs`.) NÃO TESTADO no aparelho.
- **B37** Sessão de deck retomada usa o gabarito antigo depois de editar o flashcard e penaliza o agendamento (`src/data/local/FlashcardRepository.ts:149`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (editar o flashcard atualiza a cópia dele na sessão em andamento onde ainda não foi respondido (mesma ordem embaralhada); o já respondido fica; incompleto tira a sessão; testes `flashcard-kinds` e `flashcard-sessions`.) NÃO TESTADO no aparelho.
- **B38** Caderno do livro não atualiza ao voltar da revisão ou do leitor (`src/presentation/screens/BookNotebookScreen.tsx:79`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (o caderno relê ao receber o foco, `useFocusEffect`); teste `book-notebook`. NÃO TESTADO no aparelho.
- **B39** Tela Hoje deixada aberta passa da meia-noite com o dia velho e "Revisar mais" ignora o limite do novo dia (`src/presentation/screens/FlashcardStudyScreen.tsx:42`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (`hooks/useLocalDayNow.ts`: o “agora” da tela Hoje muda na meia-noite, por timer, e ao voltar ao app); teste `study-low-bugs`. NÃO TESTADO no aparelho.
- **B40** Batalha mostra erros de rede e de JSON em inglês (`src/data/remote/FlashcardBattleRepository.ts:31`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (sem rede, tempo esgotado e resposta que não é JSON viram avisos em português; teste `battle-account`.) NÃO TESTADO no aparelho.
- **B41** Plurais errados no Estudo: "1 flashcards completos", "1 respostas · 1 acertos · 1 erros", "1 flashcards" (`src/presentation/screens/FlashcardStudyScreen.tsx:193`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (`countLabel` em `i18n/ptBR.ts`: singular só para 1 e -1; também "1 erro em 2 revisões" e os pontos e acertos da Batalha); teste `study-low-bugs` e `flashcard-ui`. NÃO TESTADO no aparelho.
- **B42** Lembrete diário de revisão continua disparando depois de sair da conta e vale para qualquer conta do aparelho (`src/presentation/services/reviewReminder.ts:9`; Android). **10/12: CORRIGIDO NO CÓDIGO** (o lembrete guarda a conta dona; sair ou trocar de conta cancela o agendamento; o gravado antes, sem dono, é cancelado e aparece desligado); teste `review-reminder`. NÃO TESTADO no aparelho.
- **B43** Recusas do servidor das turmas aparecem como “Não foi possível falar com o servidor” (`src/data/schools/SchoolClassRepository.ts:25`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (recusa com código do banco ou prefixo "school:" diz que o servidor recusou; só falha sem código diz que não deu para falar com ele; teste `account-low-bugs`.) NÃO TESTADO no aparelho.
- **B44** Admin > Professores: trocar de aba rápido pode mostrar a lista da aba anterior (`src/admin/presentation/AdminTeachers.tsx:21`; site). **10/12: CORRIGIDO NO CÓDIGO** (só a consulta mais recente atualiza a lista; teste `school-teachers`.) NÃO TESTADO no aparelho.
- **B45** Texto branco sobre a cor de destaque no modo escuro fica ilegível (Ajuda e feedback, Minhas bibliotecas) (`app/support.tsx:29`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (texto sobre o destaque usa `palette.onAccent` (Ajuda e feedback, Minhas bibliotecas), com contraste conferido em todas as paletas; teste `account-low-bugs`.) NÃO TESTADO no aparelho.
- **B46** Rota inexistente mostra a tela padrão do expo-router em inglês ("Unmatched Route", "Sitemap") (`app/_layout.tsx:116`; Android e site). **10/12: CORRIGIDO NO CÓDIGO** (`app/+not-found.tsx`: "Página não encontrada" com "Ir para o início"; teste `account-low-bugs`.) NÃO TESTADO no aparelho.
- **B47** No site, "Conforto durante a leitura" oferece o modo anti-enjoo e mostra mensagem técnica "expo-sensors" (`src/presentation/components/MotionCuesControl.tsx:12`; site). **10/12: CORRIGIDO NO CÓDIGO** (o modo anti-enjoo e o atalho "Conforto durante a leitura" só aparecem no Android; no site, a página diz que esses ajustes ficam no app; sem a mensagem "expo-sensors"; testes `account-low-bugs` e `settings-navigation`.) NÃO TESTADO no aparelho.

**Incertos, a conferir:** a superfície do texto do leitor fica com 65% de opacidade no site em celular, por causa do brilho padrão (`ReaderScreen.tsx:746`), e pode baixar o contraste. **14/12: CONFIRMADO E CORRIGIDO NO CÓDIGO** (sem push): o celular usa a regra do PC (`webPageLight`): começa sem escurecer, a barra escurece a página toda e há o botão "Não escurecer a página"; `test:reader:desktop:web` a 320 e 390 px;
em tópicos e clubes com mais de 500 mensagens, as mais novas ficam de fora (`supabase/migrations/*community_moderation.sql`, `limit 500`). **14/12: CONFIRMADO NO SQL** (a ordem é da mais antiga para a mais nova antes do corte); correção pronta em `20261214120000_community_latest_messages.sql` (as 500 mais recentes) e aviso na tela; testada só em Postgres local (`test-community-latest-messages`). **Migration aplicada em 14/12** (ledger `20261214155908`), com autorização do dono, e conferida por hash; contas reais NÃO TESTADAS.
**Fora da auditoria (08/12):** `test:library:bulk:web` (fora do `test:critical`) não monta a fixture do site: `expo-modules-core` importa `TurboModuleRegistry`, que o react-native-web não tem. Sem relação com o G2; causa não investigada. **14/12:** voltou a passar, sem mudança feita para isso.


## PDFs variados no site (01/12/2026): PDF WEB 03 e 04, REFLOW 04 a 06. Status: PDF WEB 03 CORRIGIDO E NO AR (só no site); REFLOW 04 a 06 CORRIGIDOS E NO AR no site (Android no APK 26); PDF WEB 04 CORRIGIDO E NO AR no site desde 14/12 (Android no APK 26)

Teste no site exportado (código de `e33c02f`), com 16 arquivos e conta fictícios e o Supabase simulado, no Chrome 158 e no Edge 158 (mesmos resultados).
- **PDF WEB 03 — As imagens testadas somem da Leitura Livre no site (prioridade ALTA).** PNG, JPEG e imagem impressa pelo Chrome: 0 na Leitura Livre. No teste direto do
  pdf.js 6.3.289, os três casos vieram com `data` nulo e a imagem em `bitmap` (`ImageBitmap`, ou `VideoFrame` no JPEG). `imageObjectToDataUri`
  (`PdfReflowProcessor.web.tsx`) só lê `data` e `src`. No PDF Original, só as primeiras páginas foram vistas; as imagens ficam em outras. Firefox, WebKit e Android
  (pdf.js 3.11.174, que também só lê `data`): NÃO TESTADOS. Textos já preparados no aparelho só ganhariam as imagens se fossem refeitos (decisão do dono).
  **01/12 — CORRIGIDO E NO AR em `df15eed`, só no site (`pdfReflowImages.ts`): CI 46721071509 (165/165) e Cloudflare concluída; no site publicado, o mesmo teste passou no Chrome e no Edge.** `bitmap` passa a ser lido, com fundo branco; uma imagem com problema não impede a leitura. Também:
  (1) a imagem repetida entre páginas era procurada na lista errada do pdf.js (1,5 s por página, sem nunca chegar); um PDF de 100 páginas com logotipo ficou pronto em
  0,7 s; (2) imagens em blocos com posição própria (Form XObject) e em páginas giradas; (3) a foto atrás do texto da página (digitalizada com texto) não aparece; (4) imagem
  no mesmo lugar em 3 páginas ou mais (logotipo) também não; (5) no site, as imagens não decidem mais o aviso de OCR: uma capa de página inteira faria o livro parar de
  abrir na Leitura Livre (um PDF sem texto continua pedindo OCR); (6) limite de ~40 milhões de letras de imagens por livro, e depois só texto, sem aviso: com 150 fotos
  (64 MB), 90 apareceram, pronto em 9,6 s e sem travar.
  **VALIDADO** no site exportado, no Chrome 158 (com e sem os recursos dos PDF WEB 01 e 02) e no Edge 158. `test-pdf-reflow-images` (25/25 proteções acusadas) e
  `test:pdf:compat:web` (4/4; falhava antes da correção); na 1ª rodada, 5 das 29 passavam, e os testes foram reforçados. **Limites:** PDFs já preparados no aparelho
  continuam sem imagens até serem refeitos (versão 12 mantida; decisão do dono). Máscaras, imagens desenhadas em grupo e gráficos vetoriais continuam de fora; uma foto com muito
  texto por cima também some. **NÃO TESTADO:** Firefox, WebKit, Safari, PDFs reais e Android (código próprio, sem mudança).
  **01/12, segunda parte — NENHUMA IMAGEM SAI POR ESPAÇO (no ar em `0adfbee`; só no site, `pdfReflowFigures.ts` e `pdfReflowImages.ts`), a pedido do dono.** O limite acima, que deixava
  fotos de fora, foi trocado: se o total passar de ~30 MB por livro, só as maiores diminuem (nunca abaixo de 640 pixels de lado). Também entram: gráficos vetoriais, tabelas
  com linhas (imagem e texto), máscaras, imagens em pedaços ou em grupo, imagens viradas e figuras dentro de páginas digitalizadas com texto. A foto atrás de texto
  **visível** agora aparece (só o fundo de uma cor sai); o logotipo da margem aparece uma vez. Cada imagem tem o tamanho do PDF (4/3 de pixel por ponto). Páginas viradas são
  lidas no sentido do texto. Corrigido: imagem preto e branco (1 bit) saía em negativo. Rótulos curtos de um gráfico viram a descrição dele. O código evita `toBlob`, porque o livro
  não ficou pronto (mais de 240 s) com outra aba na frente. **Tempo** (Chrome, até ficar pronto): 400 páginas de texto 2,5 s; 60 gráficos 2,6 s; 100 páginas digitalizadas
  com texto 6,1 s (100 figuras); 150 fotos (64 MB) 16,8 s, 150 de 150 (antes 9,6 s com 90). **VALIDADO** no site exportado: 10 figuras na ordem, no tamanho e na posição
  certos (Chrome e Edge); 58/58 proteções acusadas, com as do texto (na 1ª rodada, 44/49 nas regras; testes reforçados).
  **Limites:** desenhos menores que 36 pontos e imagens menores que 24 não entram; texto escrito em outro sentido na mesma página não é reposicionado; numa página digitalizada,
  figura muito clara, com menos de 56 pontos ou encostada no texto pode faltar. Num PDF impresso pelo Chrome com letra 9, o pdf.js entrega palavras partidas ("liv ro").
- **REFLOW 04 — Duas colunas saem misturadas, linha por linha (ALTA).** 0/24 parágrafos corretos. Nenhuma regra de colunas foi encontrada em `PdfReflowDocumentBuilder.ts`
  (comum ao Android; lá, INFERIDO). Nesse PDF (Chrome, letra 9), "liv ro" e "v ento" já saem partidos do pdf.js, antes do código do Aldus; em PDFs reais, NÃO TESTADO.
- **REFLOW 05 — Parágrafos ficam juntos (MÉDIA).** O texto fica completo, mas `shouldStartParagraph` só separa com recuo (depois de um fim de frase) ou espaço
  acima de 2,2× a letra; entre páginas, só com recuo. No PDF impresso com espaço entre parágrafos, 13 parágrafos e a tabela viraram 2 parágrafos (os 2 títulos continuam
  separados). Num diálogo com recuo, as 4 falas e o texto seguinte viraram 1. No PDF de 400 páginas, 399 parágrafos tinham dois juntos.
- **REFLOW 06 — PDF curto com texto recebe aviso de OCR (MÉDIA).** Menos de 500 caracteres (ou 20 por página) vira `image-based`, mesmo quando o plano de OCR diz
  `TEXT_VALID`; em português também. O aviso usa "Reflow", e não "Leitura Livre".
- **REFLOW 04 a 06 e textos perdidos — CORRIGIDOS E NO AR no site em 01/12, `0adfbee` (CI 46751689440, 166/166; teste repetido no site no Chrome e no Edge; `pdfReflowLayout.ts`, comum ao Android; lá, só num APK novo).** O dono pediu para revisar a conversão.
  Antes, 2 de 24 PDFs com resultado conhecido saíam exatos. A revisão achou também: "Capítulo 1 A chegada" virava "Capítulo 1"; uma frase com "Capítulo 2…" no começo da linha
  era cortada ou apagada; número do texto na margem, título igual ao cabeçalho e "SUMÁRIO" sumiam; cabeçalho com número ou de poucas páginas entrava no texto; número de nota e
  nota de rodapé cortavam a frase; "guarda-" + "chuva" virava "guardachuva". Regra nova: **na dúvida, o texto fica.**
  **VALIDADO neste PC:** `test-pdf-reflow-precision` (crítico): 28/28 exatos, sem letra perdida; *Memórias póstumas* (PDF real do app) com as
  275.673 letras (antes faltavam 2.085), e 160 títulos completos (antes, 162 capítulos: dois eram frases do texto; "CAPÍTULO PRIMEIRO" segue como texto); e 3.000 PDFs sorteados, fora dos usados para criar as regras: 0 com texto
  perdido, fora de ordem ou cortado no meio, e 47.794/47.870 separações de parágrafo (99,8%). Na comparação com o código antigo, 45/200 saíam completos e na ordem.
  **Limites:** quando a última linha enche a coluna ou a página, o PDF não mostra onde o parágrafo termina, e dois podem ficar juntos; num PDF de uma página, o cabeçalho fica
  (em bloco próprio); fórmulas, negrito e itálico, tabelas e letra capitular: abaixo. Os PDFs sorteados são fictícios: PDFs reais,
  OCR e Android NÃO TESTADOS. Textos já preparados não mudam (versão 12 mantida).
- **Letra capitular e tabelas na Leitura Livre (14/12, só local, sem push).** A letra grande do começo do capítulo volta para a palavra ("D" + "esci" → "Desci"); se a letra sozinha também é
  palavra ("A psicologia"), o resto do livro decide. Três linhas ou mais com as mesmas colunas (duas, se há cabeçalho em negrito) viram tabela de verdade; índice com número de página segue como texto.
  **VALIDADO neste PC:** 37 PDFs montados com o texto exato; em 28 livros do projeto, cerca de 80 letras capitulares corrigidas em 8 livros, nenhuma letra perdida ou a mais e os mesmos capítulos.
  No Chromium (320 e 392 px, páginas e rolagem) nada é cortado; com letra grande demais, cada linha vira uma ficha.
  **Limites:** tabela cuja célula ocupa várias linhas pode seguir como texto; na prévia, a tabela aparece como texto; PDFs já preparados não mudam (versão 12). Android NÃO TESTADO.
- **Negrito e itálico na Leitura Livre (01/12, no ar em `0af0fe8`; só no site; CI 46763114538, e o teste repetido no site no Chrome e no Edge).** `fontStyle` (`pdfReflowImages.ts`) usa as marcas e o nome da fonte ("MinionPro-BoldIt", CMBX10), e
  também reconhece a letra comum inclinada. O estilo fica em `styles`, à parte do texto (`styleRanges`, `pdfReflowLayout.ts`), e vira `<strong>` e `<em>`: as letras, os grifos e as
  posições não mudam; se a conta das letras não fechar, o trecho fica sem estilo. Nos títulos, só o itálico. 19/19 proteções acusadas (na 1ª rodada, 16/17 nas regras).
  **Limites:** negrito feito só com contorno e fontes sem marca nem nome reconhecível. PDFs reais NÃO TESTADOS.
  **14/12 — ANDROID, no código (só num APK novo):** a página da WebView passou a enviar o estilo, com as mesmas regras. Na mesma revisão: a imagem que o pdf.js entrega pronta (`bitmap`, sem `data`) era descartada, como
  no site antes da PDF WEB 03, e a preto e branco saía em negativo; as duas corrigidas. Validado com o script real no Node e no Chromium (pdf.js 6.3.289 no lugar do 3.11.174); aparelho NÃO TESTADO.
- **Fórmulas na Leitura Livre (14/12, só local, sem push; só no site).** Uma fórmula em linha própria com partes em mais de uma altura (fração, raiz, somatório, integral, índice, matriz) vira um recorte nítido da página,
  no lugar exato da frase; o número "(3.1)" fica perto dela, e as letras viram a descrição (`pdfReflowFormulas.ts`). Conta numa linha só segue como texto. Se o recorte falhar, o texto fica.
  **VALIDADO neste PC:** PDF com fórmulas feitas no Chrome (MathML) e PDF montado no teste, no site exportado (Chromium, 390 px); em 33 livros do projeto, 1 fórmula encontrada (uma real, em O Capital) e nenhuma falsa.
  **Limites:** fração no meio de uma frase continua como texto, e a parte de baixo pode cair em outro parágrafo; em tema escuro o recorte tem fundo branco, como as outras figuras; PDF feito em LaTeX NÃO TESTADO;
  no Android as fórmulas seguem como texto; PDFs já preparados não mudam.
- **PDF WEB 04 — PDF com senha ou danificado (BAIXA).** A Leitura Livre mostra texto em inglês ("No password given", "Invalid PDF structure."). No PDF Original, o aviso fica
  no canto superior esquerdo, com uma caixa branca vazia no meio. O app não pede a senha.
  **14/12 — O APP PERGUNTA A SENHA** (Original e Leitura Livre, site e Android; só na memória). Validado no Chromium com PDF protegido gerado no teste; aparelho NÃO TESTADO. No ar no site desde 14/12 (`10ff12d`); no Android, no APK 26.
  **03/12 — CORRIGIDO NO CÓDIGO (site; Android: a volta ao Original também traduz o motivo, num APK novo).** `pdfFailure.ts`: senha, danificado e não encontrado viram frases
  em português, e o inglês do pdf.js nunca aparece; no Original o aviso fica centralizado e cobre a página. `test-pdf-failure` (crítico) abre com o pdf.js real 6.3.289 um PDF
  com senha gerado no teste (RC4), um danificado e um vazio. O app continua sem pedir a senha (fica para depois). NÃO TESTADO: Firefox, Safari e Android.
- **Passaram:** PDFs girados 90° e 180°, com formulário, com página em branco, com a tabela interna clássica e só com restrições (sem senha) mantiveram o texto procurado.
  O digitalizado avisou sobre OCR; um arquivo falso foi recusado em português; no chinês, o PDF Original foi desenhado (cMaps 3.11.174 no visualizador e 6.3.289 na Leitura
  Livre, sem erro). 400 páginas: primeiro texto em 2,7 s (pode ser a prévia) e os 5 trechos conferidos presentes.
- **Erros do teste, já corrigidos:** os 32 s por PDF eram um clique automático esperando 30 s (no PDF curto, o texto aparece em 0,3 s), e a primeira medição de imagens travou
  ao gerar o JPEG. O arquivo falso contava como falha, mas a recusa é o certo.
- **Também em 01/12:** os 26 testes de navegador passaram. `test:legal:browser` passou com o Chrome em outra porta (`LEGAL_PREVIEW_CDP_URL` e `LEGAL_PREVIEW_ORIGIN`), sem mexer no HopToDesk.

## PDF WEB 01 e 02 — PDF no Firefox 142 e Leitura Livre no WebKit 26 (01/12/2026). Prioridade: ALTA. Status: CORRIGIDOS E NO AR (só no site)

- **Correção:** `pdfjsCompat.ts` acrescenta só o que falta (Map/WeakMap `getOrInsert*` e leitura de stream com `for await`), sem trocar recurso nativo, e carrega antes
  do pdf.js na página e no worker. Android (pdf.js 3.11.174 no WebView), CSP e carga sob demanda não mudaram.
- **VALIDADO no site exportado neste PC:** capa, PDF Original e Leitura Livre (96/96 parágrafos) no Firefox 142, no WebKit 26, no Chrome e no Chrome sem os recursos
  (retirados da página e do worker). Conta e PDFs fictícios e Supabase simulado.
- **Testes:** `test-pdf-compat.cjs` (crítico; acusou 17/17 proteções desfeitas) e `npm run test:pdf:compat:web` (no `verify:publish`; falha sem o complemento na página
  ou no worker). A 1ª versão do segundo não percebia a falta no worker: só PDFs com recursos na página **e** no grupo de páginas passam por `Dict.merge`.
- **No ar em `e33c02f`:** CI 46692315073 (164/164), Cloudflare concluída e o complemento presente nos arquivos da página e do worker. No site, com conta fictícia:
  Firefox 142 10/10, Chrome 158 10/10 e WebKit 26 9/10 (PDF Original e 96/96 parágrafos nos três). Os 14 erros do WebKit são todos "access control checks", o mesmo
  tipo visto ao trocar de página no teste anterior (parada, 0). Navegadores de teste apagados.
- `test:csp:web` falhou uma vez ao apagar a pasta temporária do Chrome (EPERM no Windows) e passou na repetição.
- **NÃO TESTADO:** Firefox atual, Safari real (iPhone e Mac) e PDFs reais variados.

Antes da correção:

Teste no site publicado (`ea7246d`), com conta e livros fictícios e Supabase simulado (Playwright 1.56.1, perfil normal, nada enviado).
- **PDF WEB 01 (Firefox 142):** nenhum PDF abre, nem no PDF Original (aviso e tela preta) nem na Leitura Livre. Causa CONFIRMADA: o site usa a versão moderna do
  pdf.js 6.3.289, que precisa de `Map.prototype.getOrInsertComputed`, e o Firefox 142 não tem esse recurso. Outros navegadores sem ele devem falhar (INFERIDO);
  as versões atuais do Firefox NÃO foram testadas.
- **PDF WEB 02 (WebKit 26, base do Safari 26):** o PDF Original abre, mas a Leitura Livre falha. Causa CONFIRMADA: `getTextContent` lê o texto com `for await` e falta
  `ReadableStream.prototype[Symbol.asyncIterator]`. A versão legacy do pdf.js **não resolve** este caso. O WebKit no Windows não é igual ao Safari do iPhone ou do
  Mac: no Safari real, INFERIDO e NÃO TESTADO.
- **Solução testada só fora do app:** com um pequeno complemento antes do pdf.js, na página **e no worker**, com `getOrInsertComputed` e a leitura aos poucos,
  desenho, texto e lista de imagens funcionaram no Firefox 142, no WebKit 26 e no Chrome 158, com as versões moderna e legacy. Só a legacy resolve o 01, não o 02.
- **Passaram nos dois:** Biblioteca; EPUB (importar, avançar, voltar, atalhos, roda do mouse e posição depois de recarregar); TXT convertido; e 20 páginas em
  1280, 390 e 320 px sem rolagem lateral. O PDF Original passou no WebKit. Resultado: Firefox 8/10 e WebKit 9/10, desconsiderando os erros de pedidos cancelados na
  troca de página (parada, 0 erros).
- **Safari em aba privada (INFERIDO):** no modo temporário do WebKit, não dá para guardar arquivos, e o app mostra "Não foi possível gravar os dados persistentes";
  no perfil normal, funciona.
- **Erros do próprio teste, já corrigidos:** ele aceitava a tela preta como PDF desenhado e saía da página antes de a importação terminar (o app só mostra o livro com
  ela completa). **NÃO TESTADOS:** login e Drive reais, grifos, CBZ, outros formatos, iPhone, Mac e leitor de tela.

## BIBLIOTECAS — novos avisos em 01/12/2026 (sem mudança no projeto). Status: ABERTO

- **15/12 — conferido de novo, sem mudança:** os mesmos 4 moderados (`npm audit`, com e sem `--omit=dev`). O `cheerio` 1.2.0 (23/01/2026) segue o mais novo e o
  `cheerio-select` 2.1.0 ainda pede o `css-what` 6; o `css-what` 8.1.0 (02/12) só entraria trocando a versão principal dentro do `cheerio`.
- **14/12 — de 8 para 4 moderados, com autorização do dono:** `terser` 5.51.4 e `minimatch` 11.0.13 (por `overrides`, só dentro do `@expo/fingerprint`). Lockfile escrito pelo npm 10;
  instalação limpa conferida no npm 10 e simulada no 11. Ficam `css-what`, `css-select`, `cheerio-select` e `cheerio`: o `cheerio` mais novo ainda usa o `css-what` 6, e corrigir exigiria
  forçar duas versões principais dentro do app. O aviso é sobre seletores vindos de fora; o app só usa o seletor fixo `a[href]` (`UserSourceSearchPlugin.ts`). Refazer quando o `cheerio` atualizar.
- **03/12 — `npm audit fix` (sem `--force`), a pedido do dono ("corrigir os bugs"):** de 7 (1 alto) para 4 moderados; `ws`, `node-forge` e `fast-xml-parser` corrigidos, só versões de correção
  (Expo 57.0.33 → 57.0.34 e módulos 57.0.x). Ficam `minimatch` (exige trocar a versão do Expo) e `terser` (das ferramentas de montagem). Efeito no APK NÃO TESTADO.
  **REVERTIDO no mesmo dia (`f955254`):** a partir dele o build da Cloudflare falhou (8ccacd3 e 6ebd113; o site ficou em a4a39a4), embora o mesmo `npm run build` passe numa
  cópia limpa neste PC. **Causa ACHADA (03/12):** a Cloudflare instala com npm 10, e o lockfile escrito pelo npm 11 deste PC com o `audit fix` falha nele
  ("Unable to resolve reference $react-native", por causa do `overrides`); o lockfile antigo instala. **Refeito** só com `ws`, `node-forge` e `fast-xml-parser`
  (`npm@10 update`), lockfile conferido com `npm ci` no npm 10 e no 11: 4 moderados, sem o alto. Ficam `minimatch` e `terser`.
- `npm audit --omit=dev` passou de 3 para 6 (1 baixo, 4 moderados, 1 alto: `ws`; nenhum crítico), com o mesmo `package-lock.json`. Para `ws`, `node-forge` e `terser`, o npm
  indica atualização sem trocar versão principal; para `minimatch` e as que dependem dele, indica trocar a do Expo (não usar `npm audit fix --force`). O `ws` vem das ferramentas de
  montagem e também por baixo do React Native; efeito no app Android NÃO VERIFICADO. Corrigir depende do dono.

## LEITOR 01 — "Sair de duas páginas volta uma página" (01/12/2026). Status: FECHADO, NÃO ERA FALHA

- O registro estava errado. A comparação olhava só o capítulo no topo da página, e uma página pode ter o fim de um capítulo e o começo do outro. Com o critério certo (o trecho
  guardado está na página mostrada), 109 de 109 pares passaram na Leitura Livre (39 com dois capítulos na página) e 109 de 109 num EPUB. O leitor não mudou.
- `test-reader-browser` agora usa esse critério e volta a incluir trocas de capítulo (15 pares; na Leitura Livre, 9 trocas e 2 páginas com dois capítulos). Três erros de posição
  colocados de propósito foram acusados (pelas primeiras conferências do teste).
- `test:reader:pdf:web` às vezes falha ao comparar a imagem da página do PDF Original (5 de 6 numa série); o visualizador não mudou. Causa NÃO INVESTIGADA.

## INSTALAÇÃO 01 — APK baixado do GitHub pelo navegador: "pacote parece ser inválido" (19/11/2026)

- Redmi do dono (23117RA68G, Android 16, instalador do Google). Arquivo `Aldus-1.0.0-beta.2-10.apk` do pré-release
  `MatheusBorbaDev/aldus-downloads` (era `matheusbitlab`, transferido em 25/11), baixado pelo navegador do celular. O instalador mostra nome e ícone do Aldus e falha com "Como o pacote
  parece ser inválido, o app não foi instalado." Repetiu depois de desinstalar a v9 (chave antiga) — não é conflito de assinatura.
- Descartado no PC: o asset publicado tem o mesmo tamanho (157.165.047) e SHA-256 (`258d1191…`) do APK local; apksigner verifica (v2,
  chave do dono); `zipalign -c -P 16 4` OK; `.so` e `resources.arsc` sem compressão; minSdk 24/targetSdk 36. O mesmo arquivo instalou por
  USB (`adb install` → `Success`).
- Não confirmado: o arquivo baixado não estava em `/sdcard/Download` na hora da conferência (sem hash do lado do celular) e o logcat só mostra
  a tela `InstallFailed` às 18:03, sem o código. Hipótese principal: download incompleto/corrompido no celular. INCONCLUSIVO.
- Hipótese forte (19/11, não confirmada no aparelho): verificação de desenvolvedor do Android, em vigor no Brasil desde 30/09/2026 —
  app de desenvolvedor não registrado só instala em aparelho certificado por `adb` ou pelo "fluxo avançado"; `adb` é isento. Casa com o
  padrão observado (navegador falha, USB instala) e com o relato de celulares de terceiros. Assinatura dos APKs conferida: v2 válida
  para minSdk 24, um signatário (chave do dono). Saída do dono: registrar `com.aldus.reader` + certificado no Android Developer Console
  (ou conta de distribuição limitada, até 20 aparelhos). Fonte: blog Android Developers, jun/2026.
- 15/12 (páginas oficiais do Google): a regra vale no Brasil desde 30/09/2026 em aparelhos certificados; app sem registro só instala por `adb`
  ou pelo fluxo avançado (modo desenvolvedor, reinício e um dia de espera). A Play Console (criada em 04/12) registra também apps de fora da Play.
  A mesma FAQ diz que quem instala o APK direto ainda não é afetado, então a conferência no aparelho continua sendo o passo que decide.
- Próximo passo: no próximo download pelo navegador, com o Redmi no USB, conferir tamanho/hash do arquivo em `Download` antes de instalar e
  ler `logcat` do `PackageInstallerSession` no mesmo minuto. Importa antes de pôr o botão de download no site.

## APARELHO 18/11 — Relato do dono antes do próximo APK (build instalada no Redmi não identificada)

- **IMPORT 01 — "Abrir com Aldus" de um EPUB: "Não foi possível identificar o formato do arquivo selecionado."** O mesmo arquivo pelo
  Drive funcionou. Causa CONFIRMADA no código: o documento chega como `content://` sem tipo e sem extensão (`app/open-file.tsx` passa
  `mimeType: null` e o nome do endereço), e `LocalBookImportService.detectFormat` lia os 5 primeiros bytes direto do `content://`
  (`readAsStringAsync` com `position/length`), o que o Android não faz antes da cópia. **CORRIGIDO NO CÓDIGO** (`1e4fb86`): copia
  primeiro e lê da cópia; o teste `test-book-import` recusa leitura parcial de `content://` como o Android e falha na versão anterior com
  a mesma mensagem. NÃO TESTADO no aparelho.
- **REFLOW 02 — Leitura Livre de PDF longo ("Marx biografia") pronta, texto na tela, mas "Carregando página..." e "Calculando
  páginas..." não saem.** **CAUSA CONFIRMADA NO APARELHO E CORRIGIDA** (`ebbd4c5`, 18/11): Redmi do dono por USB, APK de diagnóstico
  local com inspeção do WebView (mudança não commitada, desfeita): o documento carregado tinha 14.720 caracteres de 2,4 milhões, 1
  capítulo de 11 e nenhum script, terminando num título "S". Texto extraído do PDF com caractere nulo; o documento passado à WebView do
  Android era cortado ali (o Chrome do PC não corta). `createEpubReaderDocument` remove controles invisíveis; com a correção o mesmo livro
  carregou inteiro (11 capítulos, 2.350.563 caracteres, script presente) e, no APK final `727c69a`, abriu sem o overlay. Tempos medidos no
  APK final ao preparar do zero (1.144 páginas): extração ~20 s, validação ~12 s, "Montando documento" ~3 min 50 s (gargalo), finalização
  ~30 s, primeira página ~15 s. A preparação do zero vinha de o dono ter reimportado o PDF (livro novo, sem cache), não de defeito:
  depois de preparar (~4,5 min, montagem ~3 min 40 s), reabrir o mesmo livro usou o cache: "Abrindo livro" ~11 s, "Carregando página"
  ~11 s, texto aos ~25 s, sem nova preparação. PENDENTE: a montagem do documento ("Montando documento...", JS no Hermes) é o gargalo da
  primeira preparação; abrir pelo cache leva ~25 s num PDF de 1.144 páginas. 18/11: agendamento sem tempo ocioso (`cooperativeWork`) NÃO
  mudou a montagem no aparelho (~4,5 min). Causa CONFIRMADA no PC: montagem quadrática em parágrafo longo (junção da linha ao texto inteiro);
  corrigida no código e no APK `5651bc8`; medido no Redmi: montagem ~36 s, preparação ~2 min no total. 18/11: segunda validação
  removida (`ec9c75a`), contagem de qualidade mais leve (`d4aa73e`) e prévia das 40 primeiras páginas durante a preparação (`aecdb90`);
  NÃO medidos no aparelho. Texto abaixo é o registro anterior, mantido como histórico: O overlay de `EpubPageViewer.native.tsx` só some com a primeira mensagem `page` do documento; ela não chegou.
  Causa INCONCLUSIVA. Descartado no Chrome (`EpubReaderDocument` real, 2 milhões de caracteres, 1 ou 30 capítulos, CPU 6× mais
  lenta, com as injeções que o app faz no carregamento): primeira `page` com `layoutReady` em 7–14 s, cerca de 2.900 páginas. Com o
  script vivo, o `beginInitialRestore` injetado no `onLoadEnd` reenvia o estado (zera `lastReportedKey`), então uma mensagem inicial
  perdida não basta: ou o `onLoadEnd` não chegou, ou o documento foi remontado, ou o script parou. Script parado por WebView antigo foi
  considerado (o script do Reader exige ES2020, Chrome 80+, por `??`, `catch {}` e regex `\p{}`), mas é improvável aqui: a preparação
  usou o pdf.js 3.11 no WebView do mesmo aparelho e terminou. Relato de **usuários externos** (sem acesso ao aparelho nem ao logcat):
  falta saber a build instalada, o modelo, a versão do Android e a do Android System WebView. Preparar a Leitura Livre de PDF longo é
  lento (ver BUG 06); a importação de PDF longo também foi relatada como lenta, sem medição.
- **REFLOW 03 — Leitura Livre junta palavras curtas** (visto em 30/11/2026, antes e depois da tarefa 7; até 01/12 usava por engano o código REFLOW 02). Num PDF fictício (pdf-lib, Times 12), "dormia
  a e e a lugar" virou "dormiaaeea lugar". Reprodução: `makePdf` em `scripts/reader-pc-harness.cjs`, parágrafo 7. Causa e efeito em PDFs reais:
  NÃO INVESTIGADOS (registro de 30/11).
  **01/12 — CORRIGIDO NO CÓDIGO; Android, OCR e PDFs reais variados NÃO TESTADOS.** Causa CONFIRMADA: `compactSpacedLetters` (`PdfReflowDocumentBuilder.ts`, comum ao
  site e ao Android) confundia palavras de uma letra ("a e e a") com um título espaçado e ainda colava outras no mesmo pedaço ("livro o" → "livroo"). O pdf.js entregava os
  espaços. Efeito: 1 parágrafo em ~317 mil palavras das 6 obras do app (*Dom Casmurro*, linhas simuladas). Agora a sequência precisa de consoante; no meio de frase, só
  maiúsculas contam; e só as letras dela são juntadas. `test-reflow-words` (falha na versão anterior; 15/15 proteções acusadas; PDFs de verdade). Versão 12 mantida por decisão
  do dono: textos já preparados continuam iguais até serem refeitos. Limites: listas ("A B C D" → "ABCD"), frases quase só de letras ("de A a Z"), palavras espaçadas só de
  vogais (não juntadas) e duas palavras espaçadas em maiúsculas (coladas, como antes). Um grifo ou posição no trecho corrigido pode não ser encontrado (deve haver aviso).
- **GRIFO 03 — "Tirar a última" não encurta trecho com blocos colados** (visto em 30/11/2026). Se o arquivo não tem espaço entre o título e o parágrafo
  ("1Parágrafo"), `shrinkEnd` (`studyAdjust`, comum ao Android) trata tudo como uma palavra. No PC, Shift + ← já respeita o bloco; o botão continua
  igual, porque a tarefa 7 não podia mudar o Android. Status: ABERTO, prioridade baixa. **Reproduzido em 01/12** com a regra real: "1Parágrafo" não encurta; "1 Parágrafo" vira "1".
  **03/12 — CORRIGIDO NO CÓDIGO** (`ReaderAnchorDocument.ts`, comum ao Android: num APK novo): "Tirar a última" e "Tirar a primeira" usam `studyBreaks`, a mesma troca de bloco do
  Shift + ←. `test-highlight-blocks-web` (página real no Chromium, no `verify:publish`) falha no código anterior e passa agora. Android NÃO TESTADO.
- **CARGA 01 — Assinatura SHA-256 do arquivo calculada em JavaScript no Android** (achado ao investigar "tudo demora muito").
  `ImportDuplicateService.hash` (antes de importar), `SupabaseBookFileDriver.hash` (envio e conferência do Sync) e
  `PrivateBookFileService.localFingerprint` (assinatura da Leitura Livre enquanto o livro não foi enviado) leem o arquivo em base64 em
  blocos de 1 MiB, convertem com `Uint8Array.from(atob(...), callback)` e calculam SHA-256 com `@noble/hashes` no Hermes. Medido
  neste PC, 50 MiB: 5,0 s no Node com JIT (94% na conversão) e 50,9 s sem JIT (`node --jitless`, mais perto do interpretador do
  Hermes; 45 s no SHA-256). Num celular intermediário, minutos por arquivo, e a mesma conta pode rodar até 3 vezes. Entre blocos a
  thread de JS só cede por `setTimeout(0)`: cada bloco a trava por cerca de 1 s ou mais, atrasando toque, pop-up de grifo (que desiste
  em 5 s com "O leitor não respondeu") e mensagens do leitor. Hipótese que une os três relatos (lentidão, "Carregando página" e grifo
  que não responde) enquanto um PDF grande está sendo assinado; NÃO confirmada no aparelho. Dono: "Sim, implementar".
  **IMPLEMENTADO NO CÓDIGO** (`50b8f6a`): módulo local `modules/aldus-file-hash` (Kotlin, SHA-256 em fluxo em `Dispatchers.IO`,
  cancelável), usado por `hashLocalBookFile` no import, no Sync e na assinatura da Leitura Livre; Web/testes seguem em JS. VALIDADO no
  PC: `test-file-hash` (critical), suítes de import/arquivos/driver, Kotlin compilado (`:aldus-file-hash:compileDebugKotlin`).
  NÃO TESTADO: o hash do Kotlin no aparelho e o ganho real de tempo; precisa de APK novo e de um PDF grande no celular.
- **GRIFO 02 — "não consigo grifar trechos dos livros"** (relato junto do "Marx biografia", Leitura Livre). Build dos usuários
  externos confirmada pelo dono: `79ad0a2` (18/11, já com `83f2dc6`). Causa CONFIRMADA no código: **grifo na Leitura Livre do PDF não
  existe**. `ReaderScreen.tsx` liga o segurar-para-grifar só em EPUB (`selectTextAt = isEpub ? … : undefined`), os grifos desenhados
  só em EPUB (`studyHighlights={isEpub ? …}`) e o painel de estudo fica fora da Leitura Livre (`onStudy: !isReflowPdf …`). É o item
  A3 do plano (`docs/context/reader.md`, M/G), nunca implementado, e a página da beta não avisa. Não é regressão. Dono: "Implementar
  agora". **IMPLEMENTADO NO CÓDIGO** (`af90ca2`, `daf6096`): segurar para grifar, pop-up, grifos desenhados e painel Marcações na
  Leitura Livre; grifo guarda `mode: "pdf-reflow"`. VALIDADO no PC: `test-reader-screen` (falha no ReaderScreen anterior),
  `test-highlight-flashcard`, `test:reader:reflow-highlight:web` (construtor real, Chromium), suítes de leitor no navegador. NÃO TESTADO
  no aparelho. Grifo em EPUB nessa build: sem relato específico.
- **Distribuição:** o `79ad0a2` é APK de ensaio assinado com o certificado de debug (chave pública no repositório, ver revisão de 17/11):
  quem tiver o repositório consegue assinar uma atualização aceita por esse app. Distribuir a externos pede a chave privada do Beta.

## GRIFO 01 — Seleção do grifo ruim e pop-up que não abre (relato do dono, 16/11/2026)

- Prioridade: ALTA. Status: **CORRIGIDO NO CÓDIGO** (`763feca`, `ee53a66`); Android NÃO TESTADO.
- Causa CONFIRMADA no código: o documento do Reader só capturava o trecho no `pointerup` e só depois de armar o modo pelo painel
  ("Grifar um trecho"). No Android, as alças nativas ajustam a seleção sem disparar `pointerup` no documento: o trecho nunca chegava ao
  app e o pop-up não abria. As zonas de toque por cima da página também impediam selecionar sem passar pelo painel.
- Correção: captura quando a seleção para de mudar; pressionar e segurar seleciona a palavra sob o dedo; pop-up próprio com cores,
  ajuste do trecho sem depender das alças e nota; zonas de toque suspensas com o pop-up aberto.
- Validado: `test:reader:browser` (documento real no Chromium) e `test-reader-screen`/`test-highlight-popup` (componentes controlados).
- Falta: homologar no Redmi com APK novo (pressionar e segurar, alças nativas, salvar em cada cor, TalkBack). Até lá, NÃO TESTADO no aparelho.
- Não regredir: seleção não grava progresso nem move a página; âncora com prefixo/sufixo; `missing`/`ambiguous` continuam com aviso.
- **17/11/2026, relato do dono no APK:** "não funcionou da página 106 pra frente". Não reproduzido no Chrome do PC (livro de 349 páginas). Endurecido em
  `83f2dc6`: pressionar não é mais recusado com a restauração inicial pendente (sessão aberta direto numa página distante cuja restauração não fechava
  recusava todo grifo com "Aguarde"); ponto do toque com reserva por geometria quando o motor não devolve texto; palavra não atravessa troca de bloco
  ("Capítulo 1" + "primeiro" virava "1primeiro"); pontas da seleção nativa em elementos ou no capítulo seguinte passam a ser aceitas. Nova suíte
  `test:reader:highlight:web` (livro de ~310 páginas, a cada 7 páginas, incluindo a 106) falha na versão anterior e passa agora. Redmi NÃO TESTADO.

## 15/11/2026 — Verificação de segurança (corrigidos no código; riscos que dependem do dono)

Sobre `main` `ad8ad80`, neste PC (Windows). Inventário de segredos, dependências, manifesto, cabeçalhos Web, conteúdo de livros,
WebViews, Auth/deep links e sonda REST anônima no Supabase. Nada validado em aparelho Android.

- **SEG 01 — Filtro do HTML dos livros contornável (ALTA). CORRIGIDO NO CÓDIGO (`64ad127`).** O filtro por expressões regulares de
  uma passada deixava passar `<scr<script>ipt>`, `<img src="x"onerror=…>`, `<img/onerror=…>`, `java&#115;cript:`, tabulação dentro do
  esquema e `<me<meta>ta http-equiv=refresh>` (sonda local). Agora `sanitizeBookHtml` reconstrói as tags e a CSP do documento só aceita
  o script do Reader por nonce. Validado em Node (29 ataques, `test-book-html-security`) e no Chromium (script e manipulador injetados
  depois do filtro não executam). NÃO TESTADO na WebView Android.
- **SEG 02 — WebViews do Reader navegavam para fora e o PDF Original tinha acesso a arquivos (MÉDIA). CORRIGIDO NO CÓDIGO (`e71b31d`).**
  Navegação presa ao próprio documento; removidos `allowFileAccess*`/`allowUniversalAccessFromFileURLs`; links externos não navegam.
- **SEG 03 — pdf.js 3.11.174 sem `isEvalSupported:false` (ALTA; CVE-2024-4367, código por fonte em PDF hostil). CORRIGIDO NO CÓDIGO
  (`e71b31d`)** nas duas WebViews nativas; o script do CDN ganhou integridade sha512 conferida no cdnjs. A Web usa pdfjs-dist 6.3.289.
- **SEG 04 — Permissão "sobrepor a outros apps" no release e Web sem proteção contra exibição em outro site (BAIXA). CORRIGIDO NO
  CÓDIGO (`68b18cd`).** Manifesto do release conferido por `processReleaseMainManifest`; `X-Frame-Options: DENY` e `Permissions-Policy`
  só valem depois de um deploy no Vercel.
- **Servidor (sonda anônima, 15/11):** todas as tabelas privadas, RPCs e escrita direta respondem 401/404; só `community_profiles` e
  `community_activities` respondem 200 com lista vazia; Storage não lista buckets nem objetos; cadastro por e-mail exige confirmação.
- **15/12 — Avisos do Supabase (segurança e desempenho), só leitura:** nenhum ERROR e nada novo das migrations de 15/12. Segurança: RLS sem políticas
  em 36 tabelas fechadas (acesso só pelas funções, de propósito); as 101 funções definer têm `search_path` fixo; das 85 que quem entrou pode chamar,
  84 conferem a sessão no corpo e a outra são as configurações públicas; as 6 que a chave pública chama são essas configurações e testes de permissão
  das políticas, que sem sessão só dizem o que já é público (o selo de apoiador segue a privacidade do perfil, de propósito). `pg_net` registrado em
  `public`, com tudo no esquema `net`, que a API não expõe (sonda anônima de 15/12: só `public` e `graphql_public`); mudar exigiria recriar a extensão
  e parar o robô dos vestibulares, então não mexi. Proteção contra senhas vazadas desligada: só existe do plano Pro para cima (docs do Supabase, 15/12).
  Desempenho: só INFO (22 chaves estrangeiras sem índice, 14 índices nunca usados); nada mudado.
- **Pendentes, dependem do dono (não alterados):**
  1. **CORRIGIDO EM PARTE (01/12):** 0 críticos e altos e 3 moderados; ver BUG 13. Registro de 15/11: `npm audit --omit=dev`: 3 altos (`expo-router` → `query-string` → `decode-uri-component`, negação de serviço ao decodificar URL;
     correção só no Expo SDK 58, versão maior) e 5 moderados em ferramentas de build (`glob`, `minimatch`, `sucrase`, `postcss-selector-parser`).
  2. ~~`android:allowBackup="true"`~~ **CORRIGIDO NO CÓDIGO (`127b7db`, decisão do dono em 16/11):** backup na nuvem e transferência
     entre aparelhos desligados (`allowBackup`/`fullBackupContent` false e `data_extraction_rules.xml` para o SDK 31+). Quem trocar de
     celular não leva dados locais; o que precisa passar vai pela sincronização da conta. NÃO TESTADO no aparelho.
  3. `android/app/debug.keystore` (senha pública) versionado e usado nos APKs de ensaio: quem tiver o repositório consegue assinar uma
     atualização aceita pelo app de ensaio instalado. Mitigação real é distribuir só com a chave privada do Beta.
  4. **CORRIGIDO (30/11, no ar):** CSP em todo o site, calculada a cada build, e HSTS (`0309438`; `test-csp-web`, inclusive no site publicado). Login e Drive
     reais com a CSP: NÃO TESTADOS. Registro de 15/11: a CSP do app Web inteiro ainda não existia.
- **Ambiente:** `test:legal:browser` BLOQUEADO neste PC: espera um Chrome de pré-visualização na porta 9333, ocupada pelo HopToDesk.

## 09/11/2026 — Achados da revisão de qualidade (Etapa A) e Onda 0

Diagnóstico sobre `main` `3cc1107`, neste PC (Windows). Evidência por código e medição local; nada validado em Android.

- **BUG 21 — Falha ao LER preferências sobrescrevia as salvas com os padrões; falhas ao GRAVAR eram engolidas.** Onda 5 (R4).
  `ReaderSettingsContext` e `AppThemeContext`: se `AsyncStorage.getItem` rejeitava, o `.catch` marcava `ready` e o efeito de gravação
  escrevia os valores em memória (padrões) por cima dos salvos. Reproduzido com a versão do HEAD `a1399ef` lida do Git e AsyncStorage
  controlado: 1 gravação `fontSize=16 theme=sepia` logo após a leitura falhar. Além disso, as gravações de ajustes de leitura, tema e ajustes
  do PDF (`ReaderScreen` → `pdfReaderSettings.save`) usavam `.catch(() => undefined)`: o leitor perdia a escolha ao reabrir sem aviso.
  **CORRIGIDO NO CÓDIGO (09/11):** depois de leitura falha nada é gravado até o usuário mudar algo; `latestWriteTracker`
  (`src/core/utils/latestWrite.ts`) expõe a falha só da gravação mais recente (`saveError`), mostrada no painel de ajustes do Reader
  (ajustes do livro ou do PDF aberto) e em Aparência; o valor continua valendo em memória. Sem novo timeout/retry. VALIDADO por
  `test-preference-persistence` (critical) e suítes Chromium do Reader (ver PROJECT_CONTEXT §3). NÃO TESTADO: Android/AsyncStorage real com falha.
  Classificação dos demais `catch` que engolem erro (86 ocorrências por `rg` amplo; o diagnóstico citou 56 com padrão mais estrito): limpeza de
  arquivos temporários/rollback, cancelamento de tarefas nativas e `destroy()` do pdf.js, encadeamento de filas (`queue.catch(()=>undefined).then`)
  cujo erro chega a quem chamou, diagnósticos/métricas, leitura de cache opcional (CFI legado, cache de perfil/Reflow) e recarga com estado de
  erro próprio (organização, biblioteca, Sync). `DownloadManager`: os catches são de cancelamento/limpeza; a falha do download é publicada como
  estado `failed` com mensagem (não é silenciosa, ao contrário do que o diagnóstico supunha). Pistas de movimento já avisavam a falha. Resíduos
  aceitos e não alterados: `AuthContext` não remove o cache de perfil da conta anterior se `removeItem` falhar; `SupabaseBookFileDriver` não
  reporta falha ao cancelar a reserva de cota (Sync/SaaS fora do escopo).
- **BUG 20 — Reflow: página final em branco (coluna fantasma).** Achado ao rodar `test:reader:reflow:web` neste PC com o PDF versionado
  `assets/Livros/sobre-o-ocio.pdf` (49 págs. fonte, 9 capítulos): na largura fracionária 419,72 px o documento tem 24 páginas
  (`scrollWidth` 10073), o último texto do livro termina na página 23 e a página 24 só contém o contêiner `section.epub-chapter`, sem texto
  (`{"total":24,"visible":0}`, `scripts/test-reader-browser.cjs:73`). Determinístico em 3 execuções; o EPUB real e o documento sintético
  passam a mesma verificação. Antes deste PC a suíte lia `Livros/sobre-o-ocio.pdf` pessoal (arquivo possivelmente diferente), por isso o PASS
  registrado em 06/11 não contradiz. Causa provável na contagem de colunas do documento (`EpubReaderDocument.ts`), **não investigada**: o motor
  do Reader está fora das ondas aprovadas. Status: ABERTO; Android NÃO TESTADO.
  **CORRIGIDO NO CÓDIGO (11/11, onda B2):** causa confirmada em `calculateTotalPages` (`EpubReaderDocument.ts`): o total vinha dos fragmentos
  de cada seção, e a margem inferior da última seção criava um fragmento sem texto. Agora o total é a página do último conteúdo real (texto
  não vazio ou mídia), com a regra antiga só como reserva. VALIDADO no Chromium: `test:reader:reflow:web` PASS (24→23 páginas, 17 trechos
  visíveis na última) e as outras 7 suítes do Reader PASS; EPUB inalterado (121 páginas). Durante a correção, um `S` dentro da template do
  iframe virou `/S/` e o teste passou por acaso; trocado por `trim()` e travado em `test-reader-last-page`. NÃO TESTADO: Android.
- **BUG 14 — Sem fronteira de erro de renderização.** Nenhum `ErrorBoundary`/`componentDidCatch` em `app/` ou `src/` (rg). Uma exceção de
  render derruba a árvore inteira (tela branca na Web; tela de erro/fechamento no Android) sem caminho de volta.
  **Onda 0 (09/11): CORRIGIDO NO CÓDIGO.** `app/_layout.tsx` exporta `ErrorBoundary` (expo-router) com `src/ui/ErrorScreen.tsx` (fora dos
  providers; "Tentar de novo" e "Voltar à Biblioteca"; detalhe técnico só em `__DEV__`; nada é registrado ou enviado). VALIDADO por
  `scripts/test-error-boundary.cjs` (renderer de teste + fiação estática; no `test:critical`). NÃO TESTADO: erro real disparado no app Web/Android.
- **BUG 15 — Entrelinha/espaço entre parágrafos padrão não correspondem às opções.** `ReaderSettingsContext.tsx:41-42` (1,65 e 1) vs opções
  `ReaderSettingsPanel.tsx:298/307` (1,2/1,5/1,8 e 0,4/0,8/1,2) com `closestValue`. O painel marca "Médio" (1,5) para 1,65; tocar no item
  já marcado **reduz** a entrelinha. **Onda 1 (09/11): CORRIGIDO NO CÓDIGO** — "Médio" é o padrão do modo (EPUB 1,65 / Reflow 1,6; parágrafo 1);
  valores salvos fora da lista não são reescritos e nenhum item fica marcado. VALIDADO: `test-reader-settings-categories`, `test:reader:settings:web`.
  NÃO TESTADO: Android.
- **BUG 16 — Contraste abaixo de AA em temas do Reader.** `src/theme/tokens.ts:86-90`, medido (WCAG): Claro `accent`/fundo 2,84:1; Sépia
  `secondaryText` 3,51:1 e `accent` 3,58:1 (texto pequeno exige 4,5:1). Escuro/Preto/Papel passam. Também: texto branco fixo sobre `accent`
  em segmentos/modos/categorias selecionados (Escuro 2,28:1). **Onda 1 (09/11): CORRIGIDO NO CÓDIGO** — novos `accent`/`secondaryText` e `onAccent`
  por tema; todos ≥ 4,5:1 em `background` e `panel`. VALIDADO: `test-app-design` (5 temas) e capturas Chromium. NÃO TESTADO: tela física.
- **BUG 17 — Hifenização do EPUB inativa.** CSS pede `hyphens: auto` (`EpubReaderDocument.ts:171`), mas o documento gerado não tem `lang`
  (`<html>` na linha 46) e o parser não extrai `dc:language`; Chromium/WebView só hifenizam com idioma declarado. A opção de justificar existe
  no documento (`alignment`), mas nenhum chamador a passa ao EPUB (só o Reflow tem o controle). Status: ABERTO (código); efeito visual no
  Android NÃO TESTADO.
  **CORRIGIDO NO CÓDIGO (11/11, onda B3):** `chapterLanguage` lê `lang`/`xml:lang` do `<html>`/`<body>` de cada capítulo (validado como BCP 47
  simples; sem declaração não há idioma, nada é presumido) e o documento recebe `<html lang>` e `lang` por seção. Funciona para livros já
  importados (o XHTML original fica guardado). O EPUB do acervo declara idioma em 25 de 26 capítulos. Novo `alignment` do EPUB nos ajustes
  (salvo; Texto → Alinhamento), já ligado ao documento. VALIDADO: `test-epub-language` e 6 suítes Chromium do Reader. NÃO TESTADO: efeito da
  hifenização no WebView do Android e EPUB sem idioma declarado (continua sem hifenizar).
- **BUG 18 — Estilo-função em `Pressable` ainda presente** (padrão que empilhou conteúdo no Redmi, ver design-system.md):
  `StudyPanelControls.tsx:13` (Reader), `community/presentation/components.tsx:40`, `admin/presentation/components.tsx:16`,
  `saas/PlanScreens.tsx:28`. **Onda 0 (09/11): CORRIGIDO NO CÓDIGO** (estilo estático + `android_ripple`; feedback de opacidade ao pressionar
  na Web foi retirado, como nos primitivos). `test-ui-primitives` agora varre todo `app/` e `src/`. VALIDADO: `test:critical`, `test:saas:web`,
  `test:admin:web`, `test:reader:study:web`/`markings:web`. Efeito físico NÃO TESTADO.
- **BUG 19 — Suítes Chromium do Reader dependem da pasta pessoal `Livros/`.** `npm run test:reader:epub:web` falhava neste PC com
  `ENOENT scandir 'C:\KIndle\Livros'` (`scripts/test-reader-browser.cjs:45`), embora o mesmo EPUB exista em `assets/Livros`. As outras suítes
  já usavam `assets/Livros`. **Onda 0 (09/11): CORRIGIDO** — a suíte lê `assets/Livros` (versionado). Resultado neste PC: 7/8 `test:reader:*:web`
  PASS; `reflow:web` FAIL pelo BUG 20. Desde 11/11 (`51f69f0`, `809cfac`) as fixtures usam só obras em domínio público (Dom Casmurro EPUB, Memórias Póstumas PDF).

## 09/11/2026 — "Continue lendo" nunca aparece na Biblioteca (CORRIGIDO NO CÓDIGO; Android pendente)

- Reprodução: Redmi, APK `ae98991`, após ler "Amêndoas" e voltar à Biblioteca: o cartão "Continue lendo" não aparece.
- Causa CONFIRMADA no código: `continueBook` (`app/(tabs)/library.tsx`) exige `LibraryBook.lastOpenedDate`, mas nenhum caminho grava esse campo ao
  abrir um livro (nasce `null` em importações/catálogo; `OpenBookUseCase`/`UpdateReadingProgressUseCase` não o atualizam; SQLite não o lê). Pré-existente
  ao redesign: o recurso nunca funcionou para usuários reais. Fixtures de teste preenchem o campo, por isso os testes passavam.
- Correção (09/11): `LibraryBook.lastReadAt` é **derivado na leitura** do `updatedAt` do progresso já persistido (`SqliteBookRepository` via JOIN,
  `IndexedDbBookRepository` via `reading_progress`); `null` sem progresso; removido antes de salvar (não vai a `account_json`/IndexedDB nem ao Sync,
  cujo payload lista campos explícitos). `library.tsx` usa a maior entre `lastOpenedDate` e `lastReadAt`. Sem migration nem novo dado gravado.
- VALIDADO: `scripts/test-library-last-read.cjs` (SQLite real + IndexedDB stub, conta A/B, não regravação) no `test:critical` 90/90; export;
  `test:library:bulk:web` e `test:library:web`. NÃO TESTADO no Redmi (requer novo APK).

## 06/11/2026 — EPUB/Reflow: reset ao abrir controles e restauração de posição (registro retroativo)

Origem: dossiês de 02/10 (`BUG_CONTEXT_EPUB_CENTER_RESET.md`, `BUG_CONTEXT_EPUB_PROGRESS_RESTORE.md`, apagados em 7f50a90). Síntese verificada com o código atual em
`docs/context/referencias/bugs-epub-center-reset-e-restore.md`.

- Reset ao tocar no centro: RELATO do usuário no EPUB Web; NÃO reproduzido no EPUB (Chromium headless e browser integrado); REPRODUZIDO só no PDF Reflow.
  Causa CONFIRMADA no Reflow (troca de ancestralidade do documento por `controlsVisible` → remount do iframe → `epubPage 15→1`); corrigida estruturalmente
  (`ReaderScreen.tsx` ≈L1043-1052, overlay estável). Cobertura: `test-reader-screen.cjs` (10 toggles, mocks), `test-reader-browser.cjs`. O usuário confirmou em 06/11/2026 (em chat) que o reset já foi RESOLVIDO; não há mais ação pendente. Se voltar no EPUB, a causa seria DESCONHECIDA. Diagnóstico: `localStorage.epubCenterResetDiagnostics="1"`.
- Oscilação 1↔11 na reabertura: era PDF Reflow (corrida entre 1º e 2º page info, total 165→241). Causa CONFIRMADA; handshake `reflowRestoreState`
  (`pending→applying→inactive`, `layoutReady` + ACK) implementado e hoje também usado no EPUB. Validação: Redmi `c382f99` (EPUB, 23/10) e Chromium de âncoras; reabertura Reflow
  com total mutável sem teste dedicado identificado. Status: IMPLEMENTADO / VALIDAÇÃO FÍSICA DO REFLOW PENDENTE.

## 27/10/2026 — UX/UI em reformulação (PARCIAL)

Atualização 06/11/2026: código consolidado em d6ef9c7/ea0b1ec/f970c2d; typecheck, 87/87 críticas, export e 8 suítes Chromium PASS (ver PROJECT_CONTEXT §3). Seguem pendentes preview/APK novos, revisão visual das tabs e homologação física.

A missão integral continua aberta. Biblioteca/fontes/navegação/Estudo/Ajustes têm incrementos locais; 86/86 suítes críticas e Library Chromium passaram no bloco intermediário. O novo export/reteste inclui correção da altura dos rótulos inferiores e labels do Estudo. Capturas, logs e limites estão no registro de 27/10 do PROJECT_CONTEXT.md. Ainda não há preview/APK novos nem homologação física deste diff. Não encerrar pendências anteriores de Reader/Android por testes controlados. Preservados dados, fontes e alterações locais preexistentes.


## 24/10/2026 — UX das marcações corrigida; Android físico pendente

IMPLEMENTADO em 00b6e4d: a interface anterior misturava formulário de marcador e exportação/JSON com a ação de grifar. Agora Marcações possui abas Grifos/Marcadores; Grifar um trecho inicia seleção explícita, seguida de cor, nota opcional e salvar. JSON restrito à restauração avançada, saída fixa, exclusão confirmada e ações secundárias recolhidas. Dados/IDs e backups anteriores preservados. Corrigida também ativação das cores por Enter na Web. Captura de marcador não é tratada como seleção de grifo.

VALIDADO local: typecheck, export Web, 86/86 críticas e Chromium em oito layouts/temas com IndexedDB real, gravação/erro/retry, edição sem trocar ID, importação segura, reabertura, marcador PDF e teclado. c0536b4 ajusta somente espera do documento no harness de reload. Evidências e escopos em PROJECT_CONTEXT.md e .expo/study-redesign. Preview e APK privados atualizados para o código funcional 00b6e4d; integridade/assinatura conferidas, sem alegar login autenticado no preview ou testes físicos atuais.

BLOQUEADO: emulador isolado sem serviço phone falhou antes da instalação do APK novo; VM encerrada, inicialização nova não comprovada. Redmi indisponível e dados intactos. Restam os ensaios físicos de grifos, PDF Original/Leitura Livre e concentração/posição, além de restaurar heads_up_notifications_enabled para 1 na reconexão. A limitação entre abas e spinner anterior inconclusivo não foram encerrados. APK Beta privado não pode substituir a assinatura pessoal; derivado compatível existe somente local, sem instalação. Sem mudanças remotas Supabase/Auth/OAuth ou produção nesta rodada.



## 23/10/2026 — validações adicionais sem Redmi

PASS local: 86/86 críticas, typecheck/export, 128 layouts de categorias, 16 pares de concentração, biblioteca responsiva/1000 livros e regressões do documento EPUB/Reflow. Novos testes Chromium versionados em b3292b7: study/seleção DOM com dois capítulos, cache de texto alternado, grifos em cores, referências após novo documento, missing/ambiguous e cancelamento; PdfPageViewer Web com worker PDF.js real em dez cenários de navegação, zoom/rotação, modos, erro/recuperação, offline após carga e resposta tardia. Ambos passaram também no checkout limpo isolado. Evidências e escopos em PROJECT_CONTEXT.md e .expo/no-device-20261023; scripts npm test:reader:study:web e test:reader:pdf:web.

Não foi confirmada nova regressão funcional. Dois ajustes do harness foram necessários e registrados: expectativa de capítulo único numa página compartilhada e espera do ACK de nova carga PDF. Código do aplicativo não mudou, portanto não houve nova compilação/distribuição APK ou novo deploy. Não confundir seleção DOM/props controladas com gestos/persistência no Android, nem navegação de PDF já carregado com recuperação offline a frio.

BLOQUEADO físico continua: brilho/permissões, seleção/grifos, repetição PDF Original/Leitura Livre e interface Ciclo 2 na build atual do Redmi; restaurar heads_up_notifications_enabled de 0 para 1 na reconexão. A limitação de concorrência entre abas Web, o spinner de inicialização anterior inconclusivo e demais gates remotos não foram encerrados por estes testes. Sem alterações Supabase, contas, migrations, RLS, OAuth ou dados reais.



## 23/10/2026 — continuidade entre processos corrigida; fechamento físico ainda parcial

CORRIGIDO E VALIDADO no Redmi (c382f99): EPUB 15→16→reinício offline→15 e 15→18→reinício offline→15 restauram página 3/13 e exatamente o recorte do corpo. Intenção textual agora persistida no campo existente de progresso, com envelope validado, restauração confirmada e proteção contra eventos iniciais; não depende só de memória. Margens após reinício, temas, quatro categorias, foco, navegação e reabertura passaram. Regressões SQLite em arquivo e Chromium EPUB/Reflow passaram. O FAIL histórico 2/13 permanece no registro anterior como baseline, não como estado atual da correção.

BLOQUEADO por ausência USB do Redmi: repetição atual de PDF Original/Leitura Livre, brilho, seleção/grifos afetados e UI Ciclo 2. A build instalada e exercitada era c382f99; não apresentar PDF testado em 53b4e32 ou emulador como prova física atual. Nenhuma desinstalação, limpeza ou adoção dos livros QA A/Amêndoas. Configuração temporária heads_up_notifications_enabled deve voltar de 0 para 1 quando o aparelho reconectar; Wi-Fi/dados restaurados 1/1, font_scale 1.0, keep-awake originalmente 3. Episódio de spinner no início do app recuperou após rede/reabertura, causa INCONCLUSIVA; UIAutomator 137 preservado como falha de ensaio.

CORRIGIDO no incremento Ciclo 2: seleção acessível por teclado (Space/Enter) e saída do filtro quando o último livro deixa uma coleção. Organização coletiva reutiliza modelo/Sync/outbox; CAS/guarda de conta em escrita local única impedem parcial conhecida e publicação tardia A→B→A. Renomeação inclui todos os membros e detecta alterações concorrentes. I/O de resultado indeterminado mantém write-ahead; Sync remoto continua por livro. Concorrência entre abas Web separadas não foi comprovada como atômica. Criação de coleção exige um livro no modelo existente, sem nova entidade vazia.

VALIDADO: 86/86 críticas, typecheck/export Web, regressões de Reader/organização/Sync e Chromium real dos componentes da biblioteca (8 layouts claro/escuro, mouse/toque/teclado, escala CSS, 1000 livros virtualizados). Checkout limpo com npm ci/setup e gates finais PASS. Preview 254d4b1 confirmado com sessão QA existente e EPUB sintético offline realmente renderizado; primeira captura ainda com loader foi mantida/reclassificada e repetida com ACK layoutReady. Novo login por senha e callbacks OAuth/recovery nesse origin não foram comprovados/alterados.

APK universal Beta 254d4b1 compilado, assinatura privada e bundle/source map verificados; instalação/hash e inicialização offline no emulador isolado passaram. APK ARM anterior falhou no AVD x86_64 por ABI/libreactnative.so, não por login; universal inclui x86_64. Certificado Beta não corresponde ao Redmi pessoal: não instalar por cima, não desinstalar para contornar. Entrega privada em partes + reconstrução SHA-256 testada; metadados remotos privados conferidos. Ver PROJECT_CONTEXT.md para hashes, caminhos, limites e evidências. Homologação integral física continua PARCIAL/BLOQUEADA até reconexão. Nenhuma migration/deploy de produção ou alteração de permissões.

Limite do emulador: o ensaio inicial 1080×2400 sofreu ANRs do Pixel Launcher e da System UI por pressão de memória do ambiente. Capturas mantidas; as duas inicializações offline foram repetidas em 540×1200/density 210, com Aldus em primeiro plano e login renderizado. Não é prova de desempenho físico ou autenticação.


## Ciclo 1, incremento 2 — homologação física de 23/10/2026

Continuação do checkpoint 225f9d1, sem refazer o painel. Implementados: seleção acessível das quatro categorias, valor numérico da fonte, slider Web por teclado e ponteiro (ef8f8c8, 53b4e32). Corrigida a deriva cumulativa da âncora em mudanças sucessivas de tipografia no documento EPUB/Leitura Livre (4872238): captura de intenção mantida até navegação explícita, sem novo armazenamento nem alteração de ReaderScreen, Sync, Auth ou landing.
VALIDADO no Redmi Android 16, APK com código de aplicação 53b4e3263978cf7d339decaba23d28aed3cea5c4: EPUB nas quatro categorias, abrir/fechar mantendo página e pixels do corpo; fonte 15→16→15 retorna 3/13→3/14→3/13; margens Larga→Normal→Larga restauram o corpo; Claro/Escuro/Sépia preservam posição. Ler em foco, recuperação dos controles, navegação e preferência de ocultar contagens/reabertura/reinício foram exercitados. PDF Original: quatro categorias, zoom 100→125→100, quatro rotações, foco e navegação 3/4→4/4→3/4. Leitura Livre: quatro categorias, foco repetido e reabertura em 6/8; retorno ao Original em 3/4. Página/fonte preservadas no tamanho salvo após reinício. Escalas físicas Android 130% e 160%: quatro categorias e fechamento visíveis, oito capturas; configuração restaurada para 100%. Não é prova integral de TalkBack ou de todos os controles por leitor de tela.
PARCIAL — fechamento integral do Ciclo 1 ainda pendente: no cenário adicional fonte 15→16, reinício e retorno a 15, o tamanho e a contagem oculta persistem e a página no tamanho salvo é restaurada, mas a volta à fonte anterior resulta em 2/13 em vez de 3/13. A intenção tipográfica retida é apenas em memória; a restauração existente usa página/progresso, sem persistir essa intenção textual. Não apagar a evidência FAIL nem declarar âncora durável exata comprovada entre processos. Abrir/fechar ajustes sem mudar tipografia passou; a lacuna requer solução de persistência compatível e nova prova física antes de encerrar integralmente a homologação. Ciclo 2 não iniciado.
Qualidade: 84/84 suítes críticas PASS após a correção da âncora, typecheck e export Web PASS. Chromium no documento real: EPUB e PDF Reflow, roundtrips tipográficos e navegação explícita PASS. Matriz do painel real em fixture controlada: 128 layouts (320/390/430/768/1440, claro/escuro, 100/130/160%, mais categorias PDF Original/Reflow), teclado, ponteiro, fechamento fixo, rolagem e isolamento dos ajustes PDF PASS. Scripts incorporados em package.json: test:reader:settings:web, test:reader:browser, test:reader:epub:web, test:reader:reflow:web (110cf0d). Ferramenta de bundling de teste esbuild 0.28.2 preparada isoladamente em .expo/reader-matrix-tools; não é dependência nativa ou de produção. Resultados controlados não substituem Android.
APK exclusivo de homologação: artifacts/apk/Aldus-53b4e32-cycle1-homologacao.apk; 346587934 bytes; SHA-256 093eb4f19868c1312eb96514fcdb84da5c782f5a1f0c5a8bf2a1912a76105caf. Package com.aldus.reader, 1.0.0-beta.2/code 3, não debuggable, bundle Hermes incluído, inicialização/reinício sem dependência de Metro. Certificado SHA-256 fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c igual ao instalado. adb install -r confirmado; hash instalado correlacionado e firstInstallTime 2026-10-11 21:38:27 preservado. Source map confere exatamente ReaderSettingsPanel, ReaderSettingsSlider e EpubReaderDocument com as fontes finais. Nenhuma desinstalação ou limpeza. Tela da biblioteca mostrava 35 livros antes/depois das atualizações; é contagem visual contextual, não inventário total nem prova de perda em relação aos 40 históricos.
Evidências locais ignoradas em .expo/research-cycle1-increment2: apk-install-anchor.json, final-source-map-proof.json, final-embedded-bundle-proof.json (bundle APK igual ao Hermes gerado), anchor-fixed-epub-preferences.json (inclui FAIL do cenário após reinício), pdf-final-physical.json, final-epub-cold-focus.json, android-font-scale.json, categories-web-results.json e capturas final-epub-*, final-pdf-*, android-font-*. Logs críticos/typecheck/export em .expo/cycle1-anchor-*.log. Captura categories-before-390.png é baseline Web controlado, não Android antigo. Sem acesso direto aos valores persistidos de âncora no APK release; prova física usa conteúdo/página visível e reabertura, complementada por regressão do documento real no Chromium.
Preservadas alterações locais preexistentes em .gitignore, PROJECT_CONTEXT.md e BUGS_ATUAIS.md; apenas esta seção documental foi adicionada ao índice. Nenhum deploy, migration remota, mudança de usuário/permissão, pagamento ou APK de distribuição. Módulos nativos não mudaram. Distribuição requer nova compilação assinada pela chave final e homologação da pendência de continuidade; o APK device-rehearsal não foi publicado como beta comercial. Configurações temporárias de teste do aparelho devem estar restauradas ao encerrar.


## Ciclo 1, incremento 2 — checkpoint de 23/10/2026

PARCIAL: painel do Reader organizado em Aparência, Tipografia, Página e layout e Concentração e conforto; fechamento fixo fora do scroll. Controles e handlers existentes preservados; nenhuma alteração no armazenamento, documentos, ReaderScreen ou landing.
Código: 29c2b87. Regressão de categorias: 8976ba8, incorporada à matriz crítica (84 entradas). Execução concluída: 83/83 suítes anteriores e nova suíte separada PASS; typecheck, export Web, ReaderScreen, paginação, persistência, concentração e 16 pares Chromium do rodapé PASS. Esses pares não comprovam o layout das novas categorias.
Redmi reconectado via ADB, Aldus em primeiro plano; tela atual mostra 35 livros. Isso não é inventário total nem prova de perda em relação aos 40 históricos. Nenhuma instalação, limpeza ou exclusão realizada neste checkpoint. APK instalado beta.2/code3 ainda não contém este incremento.
Compilação local exclusiva de homologação iniciada com device-rehearsal, sem publicação; log .expo/cycle1-increment2-android-build.log. Antes de instalar: conferir certificado contra pacote realmente instalado, package e versionCode. Não usar APK antigo como prova de JS novo.
Pendentes: matriz visual das categorias em 320/390/430/768/1440, temas e escalas 100/130/160%; inspeção e instalação compatível da build; EPUB/PDF Original/Leitura Livre físicos, foco, tipografia, âncoras, reabertura e reinício. Homologação física do incremento NÃO EXECUTADA; não declarar conclusão nem iniciar Ciclo 2.
Revisão auxiliar Astra não iniciou por limite de uso; implementação e testes acima executados pelo agente principal.


Atualizado em 16/10/2026. Branch oficial main; integração antiga é somente histórica.
Referência funcional: HEAD da branch/commit que contém esta atualização.
Reconciliação Git: 7f50a9048876aec350186b594006c24f2bc73a22 é ancestral de
ea30fabe26405db6e1cf9f9870814ad903c3b9f3; ambos já presentes no remoto da integração.
Oito incidentes originais mantidos, além dos três problemas ativos adicionais 11–13;
nenhum encerramento é inferido de merge, export ou teste controlado.
Problemas ativos e validações recentes da campanha, sempre limitadas ao cenário executado.
Contexto permanente: [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md).
APK release consolidado de 761c28d gerado e atualizado no Redmi sem desinstalação/limpeza;
assinatura, hash instalado e abertura conferidos. Isso não repete a QA funcional completa.
Identidade do artefato e limites em PROJECT_CONTEXT.md, seção de entrega consolidada.

Interface de 16/10: landing pública Web, acabamento Admin e apresentação pt-BR implementados
e homologados localmente; não encerram incidentes de Reader/Auth/Sync por inferência.
Dados financeiros e telemetria ausentes permanecem indisponíveis. Capturas Admin usam
fixtures identificadas. Posteriormente, com autorização explícita, backend SaaS/Admin
implantado e OWNER provisionado após backup real e restauração local. Login/TOTP real
e fluxo completo autenticado ainda pendentes; ver seção “Dashboard remoto” do contexto.
Detalhes e
limites de validação na seção “Interface pública, Aldus Admin e português brasileiro”
de PROJECT_CONTEXT.md. Biblioteca mantém menu discreto e exportação nos Ajustes.

### Origem e escopo da campanha do caderno

| Entradas | Origem comprovada | Tratamento nesta campanha |
| --- | --- | --- |
| 01, 02, 03 | Relatos A/B/C do diagnóstico Android de 12/10, recuperado em Git; reiterados no pedido atual | Prioritários: EPUB, Sync e Drive |
| 06, 07 | Relatos D/E explicitamente reiterados no pedido; histórico físico de 09/10 | Prioritários: Reflow e Preferências |
| 08 | DIAGNOSTICO_BUGS_APK histórico, BUGS 5/6/7: email, cadastro e recovery | Caderno confirmado; falta evidência autenticada/configuração externa, sem expansão de Auth |
| 09, 10 | Endpoint/integração indisponíveis; origem como item independente do caderno não comprovada | Mantidos abertos, fora da correção prioritária; não inferir origem |
| 11–13 | Achados adicionais de conta desativada, Sources DEVICE e dependências | Preservados, sem auditoria/correção genérica nesta campanha |

Referência histórica somente via Git: 7f50a90^:DIAGNOSTICO_PENDENCIAS_ANDROID_2026-10-12.md
e 7f50a90^:DIAGNOSTICO_BUGS_APK.md. Não restaurar esses arquivos como contexto.

## BUG 01 — Importação do EPUB Amêndoas congela

- Prioridade original: CRÍTICA. Status: VALIDADO FÍSICO no cenário Amêndoas/Redmi de 16/10.
- Sintoma/reprodução: importar Amêndoas mantém “Lendo arquivo…” e Cancelar não responde;
  outro EPUB importa. Na campanha anterior o arquivo pessoal não foi localizado no computador;
  em 16/10 foi encontrado no Downloads do Redmi, sem copiar seu conteúdo para o Git.
- Evidência: parser do baseline repetia CSS/fontes por capítulo e não recebia signal.
  Fixture de 91 capítulos: HTML 127.262.661 → 1.422.501 bytes; fontes 182→2 leituras,
  CSS 91→1 e leituras simultâneas 182→1. Não é medição do arquivo Amêndoas.
- Primeira divergência: amplificação durante recursos/CSS confirmada na fixture;
  primeira chamada bloqueada no Android continua sem trace.
- Causa: CONFIRMADA para o mecanismo; PROVÁVEL para Amêndoas físico.
- Arquivos: src/data/epub/EpubParserService.ts, EpubValidatorService.ts, EpubTypes.ts,
  src/domain/usecases/ImportEpubUseCase.ts; scripts/test-epub-resources.cjs.
- Correção: cache por parse, capítulos/recursos sequenciais, yield cooperativo, abort entre
  etapas/leitura e fontes idênticas apenas na última posição original, preservando cascata.
  Nova primeira divergência CONFIRMADA no caminho Native: leitura Base64 seguida de atob
  e cópia por caractere bloqueava JS antes do ZIP. Agora usa File.bytes assíncrono já instalado.
  test-epub-native-read.cjs falha no baseline 3df3f5b e passa com bytes/cancel/erro/retry.
  Fixture controlada de 8 MiB: 11.184.812 caracteres Base64 decodificados → zero;
  etapa completa 3298→5 ms no desktop com filesystem controlado, não tempo Android.
- Testes realizados: fixture/fontes/condições CSS/SVG/srcset/imagens/links/JSON/cancelamento
  PASS; Freud saudável com 26 capítulos PASS; test-book-import/test-catalogs PASS.
  Baseline 25.767 ms e primeira revisão 1.339 ms sob carga concorrente; revisão final 318 ms
  e Freud 402 ms em outra carga desktop. Não usar como promessa de desempenho Android.
- Validação física em 16/10: EPUB original de 1.331.333 bytes importou em 16.295 ms no debug;
  nova tentativa cancelou durante reading em 3.986 ms, com terminal cancelled e sem livro
  adicional. Biblioteca 35→36 pela importação concluída; original conservou seu SHA-256.
  Foram encontradas quatro cópias locais com esse hash, sem baseline por arquivo que permita
  atribuir sua origem. Nenhuma foi apagada; não declarar limpeza física do cancelamento comprovada.
  Abertura/reabertura após parar e relançar o processo confirmou 15/728; runner final
  repetiu controles e reabertura a frio em 18/728, com 36 livros preservados.
- Nova falha física identificada na abertura: “Calculando páginas…” permanecia indefinidamente.
  Oito imagens lazy fora da coluna não eram solicitadas, mas a barreira layoutReady esperava
  todas. Contraprova diagnóstica solicitou as imagens e liberou 1/728; não é o teste final.
  Correção 101395c em EpubReaderDocument.ts instala listeners load/error antes de promover
  imagens pendentes a eager. Reabertura normal em outra WebView, sem intervenção no DOM,
  carregou as dez imagens e confirmou paginação. FontFaceSet estava loaded (nove declarações).
  Recursos não foram removidos. Novo test-epub-image-readiness falha no baseline f851b3a,
  passa corrigido; Chromium com imagem fora da coluna, matriz 66/66, typecheck/export PASS.
- Limites: desempenho medido no debug, não release; sem certificação de EPUBs ilimitados ou
  de todos os aparelhos. Uma descompressão ZIP já iniciada pode terminar internamente.
- Dependências externas do cenário original: arquivo e Redmi disponíveis; demais regressões
  físicas e resultados específicos continuam discriminados nos respectivos itens.
- Não regredir: metadata, spine, CSS/fontes/imagens, links, rollback, conta e EPUBs saudáveis.

## BUG 02 — Library Sync implantado, validação autenticada pendente

- Prioridade: ALTA. Status: PARCIAL / IMPLANTAÇÃO INFORMADA / VALIDAÇÃO AUTENTICADA PENDENTE.
- Sintoma/reprodução: “37 operações pendentes”, último sync ausente e servidor indisponível.
  37 é relato do aparelho; a UI soma entidades dirty e arquivos pendentes.
- Evidência histórica: 10:58 BRT HTTP404/PGRST205; após deploy informado, nova sonda de
  12:58 BRT retornou HTTP401/42501 nas duas tabelas. Usuário informou versions remotas
  20261015145012/20261015145018, bucket privado e sete policies. NÃO reaplicar 001/002.
- Reconferência real em 15/10 às 15:17 BRT: as duas tabelas seguem HTTP401/42501;
  RPCs reconferidas às 15:28 BRT: library_apply nulo negado (401/42501), helper Storage false.
  Bucket HTTP400/NoSuchBucket ao anônimo não comprova ausência de bucket privado.
  IMPLEMENTADO LOCALMENTE / VALIDADO ANÔNIMO; APLICADO REMOTAMENTE conforme operador.
  VALIDADO AUTENTICADO / A-B / CONTA DESATIVADA / STORAGE real / ANDROID: PENDENTES.
- Primeira divergência atual: fluxo autenticado não executado neste ambiente; sem nova
  tentativa do aparelho não atribuir as 37 pendências ao antigo contrato ausente.
- Causa atual: INCONCLUSIVA. A causa histórica de contrato ausente foi superada pelo deploy
  informado e pela mudança na sonda; invisibilidade anônima não prova bucket ausente.
- Arquivos: SupabaseLibraryAdapter.ts, migrations 202610110001/002, supabase/audit/01_inventory.sql,
  02_library_sync_inventory.sql e scripts/audit-library-sync-public.cjs.
- Correção: sonda read-only reproduzível e inventário completado; engine/outbox preservados.
  Nenhum SQL remoto, deploy ou descarte de operações foi executado.
  Na missão integrada, engine.cancel passou a encerrar running; coordinator ganhou lifecycle
  para impedir rede após stop e permitir restart da mesma conta sem reutilizar Promise antiga.
  Causa desses caminhos CONFIRMADA em teste controlado; não atribuída ao relato físico de37 operações.
  Nova causa de implementação CONFIRMADA: adapter aguardava sessão SDK/fetch/corpo sem
  corrida de cancelamento; podia manter a Promise pendente após cancelar. Agora usa withAbort
  nas três fronteiras e rejeita retorno de sessão tardio antes da rede; outbox não é alterada.
  test-library-remote --baseline falha em getSession pendente; corrigido passa sessão/rede/
  corpo/prazo de I/O/retry e separa contrato, sessão, autorização (42501) e rede.
- Testes realizados: library-sync/files/reading-sync/coordinator/restart PASS em SQLite/
  fronteiras controladas; library-rls PASS em PostgreSQL/PGlite A/B/anon e fences Storage.
  App Web com dois IndexedDB/HTTP fixture passou upload/download/remoções/rollback/conta.
- 30/11/2026: cinco falhas reproduzidas e corrigidas em dois aparelhos simulados com as migrations e RLS reais em Postgres local
  (`test-sync-two-devices`): posição avançada voltava sozinha (sem internet, releitura e livro aberto), edição sumia quando o item era
  apagado no outro aparelho, versão guardada era descartada por nova edição e escrita recusada podia sobrescrever a outra versão.
  Isso não explica as 37 operações antigas. Roteiro real em docs/context/biblioteca-sync.md §6.0: **NÃO TESTADO**; o BUG continua aberto.
- Testes pendentes: inventário admin, comparar implantação existente e avaliar somente a nova
  migration de hardening (BUG 11); HTTP autenticado A/B/disabled, Storage e dois aparelhos.
- Dependências externas: plugins Supabase/GitHub/Vercel disponíveis na Etapa 1.5; inventário
  remoto somente leitura confirmou ledger Library 20261015145012/018. Implantação requer
  autorização explícita e deve seguir [LIBRARY_SYNC_DEPLOYMENT.md](LIBRARY_SYNC_DEPLOYMENT.md):
  comparar ledger/objetos/ACL/RLS/bucket; reconhecer o mapeamento remoto 20261015145012/018;
  repetir inventário e testes autenticados. Não reaplicar nem editar migrations históricas.
- Não regredir: USER A != USER B, Storage privado, CAS/recibos/tombstones, offline e fila durável.

### SaaS Etapa 1 — dependência de implantação e validação da Library

- Status: IMPLEMENTADO LOCALMENTE / IMPLANTAÇÃO REMOTA E QA AUTENTICADO PENDENTES.
- Migration nova 20261015190705_saas_plans_entitlements.sql depende do hardening do BUG 11;
  preservar o mapeamento histórico do ledger e aplicar somente incrementais após inventário.
- Catálogo Free/Pro, concessão Free no servidor, assinatura, entitlements e snapshot tipado
  estão implementados. Free inclui Sync/Storage privado. Cliente não promove plano;
  master não significa Pro. Sem backend, plano é indisponível e leitura local permanece.
- Quotas preservam dados existentes acima do limite, atualizações/estudo e outbox;
  bloqueiam apenas novos livros remotos/crescimento de bytes. Legado sem metadata.size
  confiável mantém arquivo e reporta uso desconhecido (`null`), exigindo reconciliação
  administrativa antes de ampliar bytes. Não preencher tamanhos com JSON do cliente.
- Testes locais: SaaS PostgreSQL/PGlite (RLS A/B/anon, autopromoção, disabled, backfill,
  expirado/revogado, UPSERT no limite e probe/commit Storage), adapter controlado e
  compatibilidade SQLite/OpenBook PASS. Typecheck/export Web PASS; matriz crítica 56/56
  anterior à adição da suíte de compatibilidade, que também passou isoladamente.
- Pendente: inventário/implantação autorizada e HTTP real A/B/disabled, upload/download
  com versão real do Storage e concorrência entre dispositivos. O constraint trigger de
  bytes é deferred para não bloquear a sonda revertida de permissão; integração real não
  foi exercitada. Nenhuma certificação de produção/Android é inferida do PGlite/export.
- Não regredir: leitura local/importação, Sync no Free, USER A != USER B, Storage privado,
  perfis/contas desativadas, recibos e fila durável. Sem APK, cobrança ou Etapa 2.

### Aldus Admin Etapa 1.5 — ativação remota pendente

- IMPLEMENTADO LOCALMENTE / IMPLANTAÇÃO E QA REMOTO PENDENTES. Migration nova
  20261015194604_aldus_admin.sql depende de hardening e SaaS Etapa 1. Inventário do plugin
  list_migrations em 15/10 mostrou somente Battle/Library/recuperação com versões remotas
  20261015144958/20261015145012/20261015145018; não inferir estado de objetos fora do ledger.
- OWNER inicial não concedido. Script supabase/admin/bootstrap_aldus_owner.sql exige UUID
  Auth real, e-mail indicado confirmado e perfil ativo, em conexão confiável autorizada.
  Nenhuma conta real foi consultada/criada/alterada nem SQL administrativo remoto executado.
- Testes locais: PostgreSQL/RLS, bootstrap/MFA/revogação/último OWNER/CAS/auditoria,
  contrato/adapter, typecheck, export Web e matriz crítica 59/59 PASS. Ensaio Web real do
  app exportado com HTTP/PostgreSQL locais PASS em OWNER/ADMIN/comum, Pro/preços/avisos,
  confirmação, revogação e layouts desktop/mobile. Auth/JWT/TOTP são fixtures controladas.
- Pendente: inventário completo/implantação autorizada, identidade inicial e MFA reais,
  sessões HTTP A/B, disputa entre conexões PostgreSQL, Storage e validação Android.
- Configurações marcadas requires_deploy ficam armazenadas/versionadas até integração
  de runtime; só app.notice aparece em Ajustes nesta etapa. Financeiro sem provedor é
  indisponível, nunca receita zero presumida; sem logs de falhas ou telemetria inventados.
- Não regredir: Sync/Storage Free, Reader, dados privados, master separado de Admin/Pro,
  auditoria imutável, conta ativa e último OWNER. Sem APK/deploy/cobrança/Etapa 2 SaaS.

## BUG 03 — Drive real preso em conectar/indexar

- Prioridade: ALTA. Status: IMPLEMENTADO / VALIDAÇÃO ANDROID PENDENTE.
- 20/11/2026: dono relata livros soltos na pasta da fonte que não aparecem. Atalhos para arquivos deixaram de ser limitação: `1869411`
  indexa atalho para PDF/EPUB como o livro de destino (download confere o atalho). Se os livros da raiz NÃO forem atalhos, a causa segue
  aberta (o teste com livro solto na raiz passa) e precisa do log do aparelho. Mesmo dia: o dono confirmou que os livros soltos NÃO têm a
  seta de atalho, então a causa segue ABERTA e não é atalho.
- 19/11/2026: dono relata no APK assinado com a chave própria (v10) "Não foi possível concluir a consulta ao Drive. A causa não foi
  identificada" (código `api`). Causa provável CONFIRMADA na configuração, não no aparelho: `GOOGLE_AUTH_DRIVE_DEPLOYMENT.md` registra o
  client Android com SHA-1 `5E:8F:16:06:…:F6:25` (debug.keystore público), e o APK agora é assinado com a chave do dono, SHA-1
  `C8:DE:59:A3:E7:20:A6:F9:85:5B:6D:3D:D1:F5:FF:5F:80:D6:E2:78`. A autorização do Google para Android confere pacote + SHA-1, então o
  APK novo não casa com o client registrado. Correção: acrescentar client Android (`com.aldus.reader` + SHA-1 novo) no Google Cloud —
  operação remota, só com autorização do dono. Sem log do aparelho na mesma tentativa: ligação sintoma↔causa INCONCLUSIVA.
- 18/11/2026: reconexão a toda hora corrigida no código (`67457a5`, renovação silenciosa; ver `docs/context/sources-drive.md` §8.x).
  NÃO TESTADO no aparelho.
- Sintoma/reprodução: cadastrar/atualizar ROOT 1PwrGP2UiCNGhyhvhDUpszZZwFjfkjaw4 pode manter
  “Conectando / indexando…” no Android. Login Google foi relatado funcional.
- Evidência: diagnóstico controlado e HEAD confirmavam fonte ausente na fila deixando loading,
  signal externo sem propagação e erro do catálogo omitido no gerenciador.
- Primeira divergência: esses caminhos de estado são reproduzíveis; tentativa física não tem trace.
- Causa: CONFIRMADA nos caminhos corrigidos; INCONCLUSIVA para a operação real da pasta.
- Arquivos: SourceCatalogService.ts, sourceStore.ts, SourceManagerModal.tsx;
  scripts/test-source-indexing.cjs e suítes de Drive/Sources.
- Correção: abort até catálogo/leitura/lookup/rede, fonte ausente/alterada termina em erro,
  cancelar conserva snapshot e bloqueia publicação tardia, write nativa permanece na fila.
  Modal oferece Cancelar indexação e exibe erro real do catálogo; crawler/OAuth preservados.
- Testes realizados: source-indexing/catalog, drive-tree/google-drive PASS; 500 pastas/5000
  livros, ciclos/paginação/keys/lookup/save pendentes e writes tardias. Browser real/IndexedDB
  com fixtures passou árvore/breadcrumbs/busca source-wide/import/offline/rollback.
- Testes pendentes: API Drive autorizada e trace da mesma tentativa no Android, distinguindo
  authorize/root/list/página/queue/persistência/publicação. Página pública não equivale à API.
- Redmi/Android 16 em 16/10: Ajustes→Minhas fontes→biblioteca existente→gerenciador→
  fechar/retornar funcionaram. Fonte preservada com catálogo local vazio e mensagem
  explícita de reconexão necessária. Não havia grant válido para atualizar/indexar;
  API/indexação e cancelamento em andamento BLOQUEADOS nesta execução. Nenhum OAuth,
  consentimento, desativação, remoção ou alteração de arquivos foi realizado.
- Dependências externas: conta/grant e aparelho. Roteiro humano em
  [GOOGLE_AUTH_DRIVE_DEPLOYMENT.md](GOOGLE_AUTH_DRIVE_DEPLOYMENT.md); sem reabrir OAuth por hipótese.
- Não regredir: ROOT/árvore/atalhos de pasta/ciclos, fuzzy local, snapshot offline e download escolhido.
  Atalhos para arquivos continuam limitação conhecida, sem implementação especulativa nesta campanha.

## BUG 06 — Reflow grande demora em 98–100% e cancelamento final sem fechamento

- Prioridade: ALTA. Status: IMPLEMENTADO / ANDROID PARCIAL: CANCELAR, CONCLUSÃO E CACHE PASS.
- Sintoma/reprodução: histórico físico Weber 584 páginas parado em 582/584; cancelar/Back
  atrasados. Arquivo original de 969 páginas não identificado. Travamento físico não reproduzido.
- Evidência/primeira divergência: execução Weber eventualmente publicou cache; await exato
  do intervalo não foi isolado. República 525 páginas cancelou durante extração e depois
  concluiu, sem validar cancelamento na montagem final ou no arquivo de 969 páginas.
- Causa física: INCONCLUSIVA. Novas causas CONFIRMADAS no código: guard esperava bookId
  mas cache fornece id; save era rejeitado e o Reader ignorava erro/publicava antes do commit.
  Plano OCR repetia scans síncronos/flatMap; qualidade final, HTML e JSON também eram síncronos.
  Bytecode/scheduler histórico já corrigidos não são apresentados como defeitos novos.
- Arquivos: PdfReflowProcessor.native.tsx, PdfReflowDocumentBuilder.ts, ReaderScreen.tsx.
- Site no PC (30/11/2026): NÃO REPRODUZIDO com um PDF fictício de 500 páginas só com texto (primeira página em 2,6 s; maior travada de 0,13 s;
  reabrir em 1,1 s). Não vale para celular, PDF digitalizado nem os arquivos reais.
- Correção: guard aceita ID do cache apenas em repository findByBookId; preparação aguarda
  commit sem ocultar falha. Validação/OCR/HTML/JSON cooperativos, CPU budget de 8ms, aborto
  em cada fronteira, SQLite exclusivo/rollback e IndexedDB oncomplete/abort, geração protegida.
  Libera geometria/base64/WebView de extração antes do commit; Original e cache anterior preservados.
- Testes realizados: evidência histórica de extração/cancelamento/cache e suítes controladas;
  mudanças OCR posteriores não certificam a reprodução física específica.
- Novos testes: test-reflow-finalization (guard falha no baseline, SQLite real/rollback,
  IndexedDB abort após put, fixture JSON de 9,6MB, heartbeat/cancel), test-reader-screen
  --finalization-baseline falha antes do commit; corrigido mantém Back e ignora save tardio.
  test-reflow-native-lifecycle exercita componente Native real com bridge/IO controlados:
  cancel/unmount nos últimos 1%, falha de cache, terminal único e liberação da WebView.
  PDFs reais em desktop/texto sem imagens: Ócio 49p, Ética 63p, República 525p e Weber 584p
  passaram abertura→extração→montagem→validação→HTML→commit→releitura. Weber disponível:
  5.265.071 bytes, 2.055.524 caracteres; montagem 4675ms, cache/serialização 1665ms sob carga.
  Não é reprodução física, nem prova do PDF original de 969p ou de imagens/OCR Android.
  Web exportado/PDF.js real de 49p: falhou ao reabrir porque a assinatura metadata→fileHash
  da primeira sincronização invalidava o cache. Agora assinatura SHA-256 estável desde o
  primeiro preparo, calculada em blocos sem writes/Upload quando o hash ainda não existe.
  test-library-web.cjs --reflow passou Reader/commit/primeiro layout, reload em documento
  novo e reutilização do mesmo cache/updatedAt. Auth/Storage continuam fixtures HTTP.
  ReaderScreen passou dez toggles e tipografia na página intermediária sem remount/perda.
  Regressão de cancelamento OCR confirmada no componente Native: write temporária podia
  terminar após unmount sem cleanup. Nome agora único, limpeza do retorno tardio/parcial;
  test-reflow-native-lifecycle --ocr-temp-baseline falha no e54bf50 e versão corrigida passa.
- Redmi/Android 16 em 16/10, Weber 584p/5.265.071 bytes: extração chegou a 584/584;
  Cancelar durante “Validando texto extraído” removeu overlay e retornou ao Original
  1/584. Repetição concluiu validação→montagem→finalização→SUCCESS em 212.227ms pelos
  eventos START/SUCCESS (observação UI terminal em cerca de 225s), exibindo 1/2098.
  Voltar à biblioteca e reabrir recuperou 1/2098 sem novo START de extração: cache
  reutilizado. Não foi necessário alterar o processador nesta campanha.
  Tempo de preparo continua alto no debug; amostras PSS do processo aproximadamente
  1,3–1,6 GiB, sem medição de pico/conjunto de renderers ou diagnóstico de vazamento.
  Uma tentativa anterior ficou sem acompanhamento durante a pausa; a retomada encontrou
  Metro indisponível e modo Original, sem diagnóstico da causa. Não prova conclusão ou
  falha específica de cache. Relatórios locais ignorados:
  .expo/redmi-qa/reflow-summary.json e reflow-resume-observation.jsonl.
- Testes pendentes: Back especificamente na finalização, OCR físico (Weber tem texto),
  PDF original de 969p não identificado e desempenho em distribuição consolidada.
- Dependências externas: arquivo original; build release somente sob pedido específico.
- Não regredir: Original independente, cache validado, posição, cleanup e terminal único.

## BUG 07 — Rolagem do painel Preferências no Android

- Prioridade: MÉDIA. Status: ROLAGEM VALIDADA FISICAMENTE / REPAGINAÇÃO PARCIAL.
- Sintoma/reprodução: demonstração física de 09/10 registrou falha de rolagem global do painel.
- Evidência/primeira divergência: contraprova de backdrop/painel foi compilada; última nota
  ainda dizia teste em execução, sem resultado físico conclusivo. Slider/controles positivos
  em outros cenários não encerram a rolagem. Não é nova falha observada no HEAD desta campanha.
- Causa: INCONCLUSIVA; competição de Pressables ancestrais era hipótese.
- Arquivos: ReaderSettingsPanel.tsx, ReaderControls.tsx, ReaderScreen.tsx.
- Correção: nenhuma adicional; não alterar Reader sem nova primeira divergência.
- Testes realizados: controles e contratos Web/controlados anteriores positivos, não prova de scroll Native.
  Novo test-reader-preferences-layout.cjs: componente Native real em React, backdrop irmão
  sem Pressable ancestral, teclado e 12 layouts Yoga (retrato/paisagem, conteúdo curto/longo
  e equivalente a fonte ampliada) passaram. Slider real mantém gesto vertical no ScrollView.
  Nenhuma divergência de layout/contrato reproduzida; não foi feita alteração especulativa
  no painel, na paginação ou na WebView. Yoga/React não exercitam toques físicos Android.
- Redmi 23117RA68G/Android 16, development build compatível + Metro em 16/10:
  painel longo rolou de fonte até margens/modo anti-enjoo; arraste vertical iniciado
  sobre o slider rolou o painel sem alterar fonte 26px nem deslocamento do documento.
  Arraste horizontal alterou efetivamente a fonte para 22px; retorno a 26px confirmado
  na WebView. Claro e Sépia aplicaram cores distintas; Sépia original restaurado.
  Abrir/fechar o painel sem ajustes preservou 18/728 no runner físico. No ciclo de
  fonte 26→22→26 a página final foi 17/728: não comprova preservação exata da âncora.
  Nenhuma correção especulativa de layout foi feita. Evidências locais ignoradas:
  .expo/redmi-qa/reader-controls-result.json e preferences-*.json/PNG.
- Fonte do sistema 130%: navegação Meu Plano/Comparar e rolagem longa das Preferências
  PASS físico, com screenshots revisados; 100% original restaurado. Pedido de rotação
  via sistema manteve aplicativo em retrato (1080×2400), conforme bloqueio declarado,
  e configurações originais restauradas. Isso não testa gesto físico de girar o aparelho.
- Testes pendentes: precisão da âncora após repaginação, sensor/orientação física e
  TalkBack real. A validação da rolagem não encerra esses cenários independentes.
- Dependências externas: distribuição futura com bundle consolidado; debug usa Metro.
- Não regredir: texto/posição/instância do viewer e separação de gesto do painel/documento.

## BUG 08 — Incidentes email/cadastro/recovery ainda sem fechamento real

- Prioridade: ALTA. Status: PARCIAL (15/12: o bloqueio do envio acabou em 25/11; falta o teste com conta real).
- 25/11 (PROJECT_CONTEXT §3): o Supabase Auth envia pela Brevo, com SMTP próprio e remetente `contato@`; a recuperação de senha foi enviada,
  entregue e aberta segundo o log da Brevo. A leitura de 17/11 abaixo (SMTP desligado, 2 e-mails por hora) ficou velha; o limite atual não foi relido.
- Sintoma/reprodução: relatos históricos de erro seguido de entrada, rejeição de cadastro
  e recovery voltando para localhost; sem nova captura dessas operações nesta campanha.
- Leitura do painel em 17/11: SMTP próprio desligado, limite de 2 e-mails/hora, confirmação de e-mail ligada, Site URL
  `aldus://auth/callback`, redirecionamentos `aldus://` + duas URLs de preview do Vercel (nenhum localhost configurado).
- Evidência/primeira divergência: cliente já separa credencial, navegação, perfil e erros
  operacionais. Não existe prova de acesso sem sessão. A sonda de callback de 12/10 foi de
  cancelamento OAuth; usuário relatou Google funcionando depois, o que supera a antiga
  generalização de “Google sempre bloqueado”, sem validar cadastro/recovery.
  Nova sonda real desta missão preservou Native/recovery exatos; porém callback Web dev
  virou aldus e caminho Native não aprovado foi aceito. Ajuste remoto pendente, não defeito
  comprovado na construção do callback cliente.
- Causa: INCONCLUSIVA para os incidentes atuais; configuração/policy/logs exigem acesso autorizado.
- Arquivos: app/auth/, AuthContext.tsx, authService.ts, authRedirect.ts e inventário Auth.
- Correção: nenhuma expansão Auth nesta campanha; preservados os guardas/correções existentes.
- Testes realizados: test-auth-flows/auth-callback PASS, incluindo SDK HTTP controlado,
  sessão/perfil/conta disabled, races A/B/ABA, PKCE e recuperação exata.
- Testes pendentes: contas reais, Auth/Postgres Logs sanitizados, policy/trigger/profile/email,
  recovery→app→senha→login, RLS A/B/anon e identificação do build instalado.
- Dependências externas: operador Supabase/contas/aparelho; roteiro humano
  [GOOGLE_AUTH_DRIVE_DEPLOYMENT.md](GOOGLE_AUTH_DRIVE_DEPLOYMENT.md).
- Não regredir: sessão e profile ativo do mesmo UUID, master sem acesso a dados alheios,
  secret somente no servidor; não reabrir Google/Drive genericamente sem evidência.

## BUG 09 — Login por username (função implantada em 19/11; login real NÃO TESTADO)

- Prioridade: MÉDIA. Status: **IMPLANTADO em 19/11/2026**; login real com conta e senha NÃO TESTADO.
- 19/11 (dono: "deixei o uptash e o supabase abertos aqui no chrome, faz ai oq precisa"): Redis do Upstash criado pelo dono ("Aldus reader",
  `funky-yeti-207186`, AWS us-east-1, Free, eviction desligado; o Supabase fica em us-west-2, ~70 ms a mais por login). Segredos da função no
  painel do Supabase, sem passar pelo chat: URL digitada (SHA-256 `066aeb52…`), token copiado do console pela área de transferência
  (`b33e94d9…`), `USERNAME_LOGIN_HMAC_KEY` gerada no PC direto para a área de transferência (48 bytes aleatórios, `a13fb9cf…`); cada digest
  do painel conferido com o hash local; área de transferência limpa depois. Função publicada pelo editor do painel como arquivo único
  (import do `index.ts` + `handler.ts` + `Deno.serve`, SHA-256 `83c6e3aa…`, conferido no editor antes e depois de publicar), "Verify JWT"
  desligado e conferido depois de recarregar. Sondas anônimas do PC: OPTIONS 200, GET 405, formato inválido 401, @ inexistente 401 com a
  mesma mensagem; o limitador gravou as 3 chaves (global e duas HMAC) no Redis. Falta: login válido pelo app com conta real, limite (429)
  observado de verdade, APK/Web com a tela de login por @usuário.
- Sintoma/reprodução: login por username chama Edge Function username-login.
- Evidência/primeira divergência: OPTIONS /functions/v1/username-login retornou
  HTTP404/NOT_FOUND reconfirmado em 15/10/2026 às 14:22 BRT, sem autenticar/criar conta.
- Causa: endpoint esperado indisponível CONFIRMADO; estado administrativo final não inventariado.
- Arquivos: supabase/functions/username-login/index.ts e src/data/remote/authService.ts.
- Correção: handler público com Redis/Upstash atômico global/origem/username, HMAC,
  fail-closed, body limitado e rechecagem de perfil ativo. verify_jwt=false preservado.
- Testes realizados: node scripts/test-username-login.cjs PASS: credenciais erradas,
  inexistente/disabled, perfil desativado durante login, session owner, corpo inválido/grande,
  falha do limitador, 24 pedidos concorrentes em 4 workers (8 aceitos) e canários de segredo.
  Redis REST/Auth são controlados; Redis e Auth reais continuam pendentes.
- Testes pendentes: rate limit/abuso, usuário inexistente/senha errada com mesma resposta,
  login válido sem devolver email ou credencial privada ao cliente.
- Dependências externas: conferir projeto/ledger e Auth; operador pode executar
  supabase functions deploy username-login --no-verify-jwt --project-ref <projeto verificado>,
  configurando secrets somente no ambiente da função.
- Não regredir: não expor service_role, não usar public.users como auth.users nem enumerar emails.

## BUG 10 — Integração BNDigital indisponível

- Prioridade: BAIXA. Status: BLOQUEADO EXTERNAMENTE.
- Sintoma/reprodução: fonte BNDigital informa integração indisponível.
- Evidência/primeira divergência: BNDigitalSearchPlugin permanece com motivo explícito;
  última prova de rede foi HTTP403 em 09/10 e aquisição EPUB/PDF não validada.
  Não houve nova tentativa externa nem prova de mudança desse contrato nesta campanha.
- Causa: restrição externa/ausência de aquisição suportada PROVÁVEL; contrato atual completo INCONCLUSIVO.
- Arquivos: BNDigitalSearchPlugin.ts, catalogPlugins.ts e test-source-integrations.cjs.
- Correção: nenhuma tentativa de bypass/crawler especulativo; mensagem explícita preservada.
- Testes realizados: inspeção atual do bloqueio declarado; regressões anteriores de fontes.
- Testes pendentes/dependências externas: acesso/documentação oficial que permita consulta e aquisição.
- Não regredir: não tratar DocReader/página HTML como EPUB/PDF nem bloquear fontes funcionais.

## BUG 11 — Conta desativada ainda pode usar o contrato remoto da Library

- Prioridade: ALTA. Status: **PROTEÇÃO APLICADA E CONFERIDA NO SERVIDOR (01/12/2026)**; conta desativada real NÃO TESTADA.
- 01/12/2026, consulta só de leitura autorizada pelo dono: `library_active_account_fences` está no ledger (`20261016203037`); 4/4 funções e 5/5 regras
  restritivas iguais às do projeto, já com as migrations posteriores. RLS ligada, depósito privado, escrita direta negada e esquema interno sem acesso.
  `test-integrated-security` PASS. Nenhum dado de usuário foi lido. O título e o registro abaixo descrevem o problema antes da correção.
- Causa CONFIRMADA no PostgreSQL local: library_apply original valida auth.uid mas não
  account_status; RLS/Storage próprios também não exigem perfil ativo. Remoto não explorado.
- Correção: migration 20261015160539_library_active_account_fences.sql move implementação
  CAS intacta para schema privado, publica wrapper com perfil ativo e fences restritivas.
  Não altera registros, grants de outros buckets ou migrations históricas. Helper anon
  library_object_allowed é necessário às fences e retorna false para anon/paths alheios;
  grant anon por si só não é vazamento confirmado.
- Testes: node scripts/test-integrated-security.cjs PASS em PostgreSQL/PGlite real;
  reproduz baseline, preserva linhas, bloqueia disabled/A-B/anon e autopromoção/overrides.
- Pendente: com contas de teste do dono, pausar uma conta e conferir, pelo app, que a Library e os arquivos são recusados e voltam quando ela é reativada.
  (Feito em 01/12: comparação das definições e confirmação da migration.)
- Não regredir: recibos/CAS/idempotência, livros locais offline e dados de produção.

## BUG 12 — Fontes por conta: corrigido no código; Android pendente (antes: configuração e snapshot do dispositivo)

- Prioridade: ALTA. Status: **RESOLVIDO NO CÓDIGO** (conferido em 16/11/2026); Android NÃO TESTADO.
- 16/11/2026: o registro abaixo estava desatualizado. `10d6d24` (16/10) deu `ownerId` a cada fonte em `UserSourceRepository`: só aparecem
  as fontes da conta atual; as antigas (sem dono) ficam fora até a pessoa vinculá-las por ato explícito (`adoptLegacy`, tela Fontes), sem
  inferir dono nem apagar catálogos. `node scripts/test-source-ownership.cjs` PASS (adoção explícita, isolamento A/B/sair, A → B → A tardio).
  Falta: conferir no aparelho com fontes criadas antes da correção. Reconferido em 01/12 (`test-source-ownership` PASS).
- **Histórico (antes de `10d6d24` e `ownerId`; não descreve mais o código):** os itens abaixo, até "Arquivos".
- Causa CONFIRMADA: UserSourceRepository usa chave global kindle-reader.user-sources.v1,
  e snapshots/vínculos não têm owner. Outra conta no mesmo dispositivo pode ver metadados
  locais da fonte. Não implica acesso a bytes privados Drive sem nova autorização.
- Correção desta missão: grants/índices em memória são limpos sincronicamente ao trocar
  conta; consentimento pendente e resposta antiga são rejeitados. Snapshots preservados.
- Testes: test-google-drive.cjs PASS para clearSession e callback antigo; não certifica
  isolamento persistido de Sources (que continua ausente por contrato DEVICE).
- Pendente: ownership por conta e adoção explícita dos legados, sem inferir dono, ocultar
  definitivamente fontes existentes nem apagar livros/catálogos. Exige migração/UI próprias.
- 06/11/2026: a aba Descobrir passou a filtrar fontes por conta também nos chips de busca (antes listava fontes ativas
  de outras contas do aparelho); `test-discover-ui.cjs`. Na época, o item seguia aberto.
- Arquivos: UserSourceRepository, sourceStore, repositories de SourceCatalog e driveDependencies.
- Não regredir: raiz, árvore, snapshots offline e biblioteca pessoal; não atribuir legado automaticamente.

## BUG 13 — Avisos de dependências sem atualização compatível validada

- Prioridade: MÉDIA (era ALTA). Status: **PARCIAL: 0 críticos, 0 altos e 3 moderados (01/12/2026)**; Android NÃO TESTADO.
- **01/12/2026 (no site; Android só num APK novo):** `cross-spawn` 7.1.2 (crítico), atualizações compatíveis (`glob`, `sucrase`, `postcss-selector-parser`) e
  `decode-uri-component` 0.5.1 com adaptação do Metro, sem trocar o `expo-router` (`test-route-query`, `test-csp-web`). Restam `expo`, `@expo/fingerprint` e
  `minimatch`: a mesma cadeia de uma ferramenta de build; o `npm audit` sugere voltar ao Expo 52 (não fazer). Isto substitui, abaixo, "só no SDK 58".
- **Neste PC (01/12, RESOLVIDO):** a pasta principal tinha as versões antigas; o dono autorizou `npm ci`, as 774 versões agora são as do `package-lock.json`,
  e `test-route-query` e `verify:publish` passam nela. Nenhum APK foi gerado.
- Evidência: npm audit --omit=dev de 15/10 13:17 BRT: 70 registros propagados,
  0 críticos/58 altos/12 moderados, com causas em braces, decode-uri-component,
  node-forge, postcss-selector-parser e uuid. Versão em advisories não prova explorabilidade.
- Correção: quatro transitivas atualizadas dentro das faixas existentes; shell-quote
  rejeita o caso de newline após comentário; matriz crítica/export passou após atualização.
- Pendente: patches upstream/compatibilidade da cadeia Tailwind/Router/Expo e análise de
  alcançabilidade. Não aplicar downgrade Expo44 ou major upgrades só para zerar contador.
- Arquivos: package-lock.json; CI mantém avisos visíveis e bloqueia novos críticos.
- Não regredir: SDK57/RN0.86, build Web/Android e notices/licenças.
- **Investigação 09/11 (onda 5, R5; nada instalado/atualizado):** `npm audit --omit=dev` = 0 críticos, 6 altos, 11 moderados, 1 baixo. Altos:
  `node-forge` 1.4.0 e `zod` 3.25.76 só via `@expo/cli` (ferramenta de build, fora do bundle do app); `decode-uri-component` 0.2.2 via
  `expo-router` → `query-string` 7 (**no bundle**, DoS por URL malformada no próprio cliente), correção só em `expo-router` 58 (SDK 58, major).
  `expo install --check`: 9 pacotes atrás do patch esperado do SDK 57 (`expo` ~57.0.32, `expo-router` ~57.0.30, `expo-asset`, `expo-constants`,
  `expo-dev-client`, `expo-document-picker`, `expo-linking`, `expo-network`, `expo-sqlite`). Declarações diretas fora de linha: `@react-native/js-polyfills`
  0.76.9 em `dependencies` (RN 0.86 traz 0.86.3) e `metro-cache` ^0.81.5 em `devDependencies` (Expo usa 0.84.5), sem referência em
  `metro.config.js`/código; origem no commit inicial. **Proposta (aguarda decisão):** (1) alinhar os 9 patches do SDK 57 — vários têm código
  nativo, **exige novo APK** e regressão completa (critical, export, Chromium, Redmi); (2) remover as duas declarações antigas após confirmar
  qual `js-polyfills` o Metro resolve (hipótese: o da raiz, 0.76.9) e regenerar os avisos de licença — também exige novo APK; (3) SDK 58
  (resolve `decode-uri-component`) só como projeto próprio. Não usar `audit fix --force`.
- **Opção (1) aplicada em 09/11 por decisão do usuário** (`npx expo install --fix`): `expo` 57.0.32, `expo-router` 57.0.30, `expo-asset` 57.0.21,
  `expo-constants` 57.0.23, `expo-dev-client` 57.0.21, `expo-document-picker` 57.0.3, `expo-linking` 57.0.13, `expo-network` 57.0.3,
  `expo-sqlite` 57.0.4; `expo install --check` = em dia. Transitivas mudaram só na família Expo (+ `react-native-gesture-handler` 3.3.0→3.5.0,
  nativo). `npm audit --omit=dev`: 6 altos/11 moderados/1 baixo → **3 altos/6 moderados/0** (`node-forge` 1.4.3; `zod` saiu); os 3 altos
  restantes são a cadeia `decode-uri-component` do `expo-router` (só SDK 58). Avisos de licença regenerados (`npm run legal:notices`).
  **Exige novo APK** para chegar ao aparelho (módulos nativos mudaram): APK de ensaio `6883532` compilado e conferido em 09/11
  (PROJECT_CONTEXT §3), **não instalado**; execução em Android NÃO TESTADA. Opção (2) segue pendente.
- **Opção (2) aplicada em 11/11 (onda D2):** a hipótese estava errada. O Metro resolve `@react-native/js-polyfills` pela cópia do próprio
  `react-native` (0.86.3, via `rn-get-polyfills`), não pela 0.76.9 da raiz; `metro-cache` 0.81.5 não era usado (o Expo usa 0.84.5 do `@expo/metro`).
  Nenhum script importava os dois. Removidos com `npm uninstall`: saíram 4 pacotes (os dois + `metro-core`/`metro-resolver` 0.81.5), nenhum entrou.
  VALIDADO: typecheck, `test:critical` 108/108, `export:web` e 3 suítes Chromium. Como nada disso entrava no build, o APK não muda por esta remoção
  (não recompilado).

### SaaS Etapa 2 — quotas de Sync/Storage e validação remota pendente

- Status: IMPLEMENTADO LOCALMENTE / VALIDAÇÃO REMOTA AUTENTICADA PENDENTE.
- Incremental 20261015215745_saas_quota_reservations.sql: reserva transacional por objeto,
  fence RLS contra upload sem reserva, conferência deferred de bytes reais e reconciliação
  idempotente. Catálogo backend conserva Free 100/500 MiB e Pro 2000/10 GiB configuráveis.
- Livros, bytes de objetos existentes/órfãos e uploads reservados são medidos separadamente;
  objeto concluído não soma também a reserva. Tamanho desconhecido permanece null e exige
  reconciliação confiável; não usar fileSize/metadados do aplicativo como uso real.
- Recusas de cota preservam outbox/operationId e deixam notas/progresso/organização de livros
  existentes sincronizarem. Background não repete envios bloqueados com snapshot inalterado;
  mudança de capacidade ou Sincronizar agora retoma. Leitura/importação local e recuperação
  de arquivos existentes continuam. Downgrade acima da cota não exclui nem oculta dados.
- Evidência local: matriz crítica 62/62 PASS; 19 cenários SQL PGlite, SQLite/outbox e driver
  com HTTP controlado PASS; typecheck/export Web PASS. PGlite serializa solicitações:
  a homologação posterior acrescentou PostgreSQL nativo 17.6 com sessões independentes
  (19 cenários/cinco locks reais). Storage HTTP/Supabase autenticado continua pendente.
- Ledger remoto reconfirmado somente leitura: 20261015144958/20261015145012/20261015145018.
  Não aplicar a nova SQL diretamente sem reconciliar schema real, ledger, pré-requisitos,
  RLS/ACL e versão do Storage. Pendente autorização/implantação e validação real de A/B,
  disabled, bypass direto, probes, tamanho real, disputa de capacidade, cancelamento,
  conclusão tardia, objeto órfão, downgrade e recuperação da fila.
- Nenhum bug físico anterior foi encerrado por estes testes; nenhuma produção alterada.
  Nenhum APK foi iniciado nesta etapa e nenhum pagamento ativado. A implementação original
  na integração foi consolidada; novas implementações usam main.

### Homologação gratuita SaaS/Admin — bloqueios remotos remanescentes

- VALIDADO LOCALMENTE: quatro incrementais originais em PostgreSQL 17.6 isolado,
  biblioteca sintética anterior preservada, RLS/grants/RPCs/A-B/disabled/anon,
  autopromoção Pro/ADMIN negada, downgrade/upgrade, reservas/idempotência e falhas.
  19 cenários PASS, cinco disputas reais entre sessões, incluindo último OWNER/CAS Admin.
- Admin Web: dez áreas/formulários, TOTP controlado, OWNER/delegação/Pro negado,
  revogação/offline, auditoria, desktop/mobile PASS. E-mail pessoal retirado de fixtures.
  Auth/JWT/TOTP e bytes HTTP são controlados: não declarar validação GoTrue/S3 real.
- Ensaio de recuperação sintética PASS: cluster parado, SHA256, restauração em cluster
  novo, Auth/perfis/metadata/ledger/auditoria e bytes separados; corrupção rejeitada.
  Recuperação de PRODUÇÃO não comprovada. Sem exportação pessoal autorizada, pg_dump/
  pg_restore portátil ou restore gerenciado. Implantação depende dessa prova e aprovação.
- Remoto revalidado por contagem: duas contas reais, zero biblioteca/receipts/objetos;
  não usar contas reais como fixtures. Quatro incrementais continuam pendentes.
- Supabase Free: 50 MB/arquivo e 1 GB incluído por organização na Fase A, reconferir.
  Não equivale ao catálogo Aldus Free 500 MiB/Pro 10 GiB. Pro comercial não habilitado.
  Piloto remoto pequeno proposto, sem criação de projeto ou consumo pago.
- Backup/exportação/restore isolado já autorizados posteriormente, ainda não concluídos;
  não executados na Etapa 3. PENDENTE AUTORIZAÇÃO: incrementais/ledger, contas descartáveis
  e Auth/RLS/Storage reais, bootstrap OWNER com UUID reconfirmado (separado)
  e deploy Web (separado). Proprietário participa do login/TOTP; conferir protocolo de
  uploads em clientes antigos antes de rollout. Sem mudanças remotas nesta missão.
- Nenhum bug físico anterior encerrado. Sem APK/deploy/cobrança. Procedimento e evidência
  detalhados em PROJECT_CONTEXT.md; main permanece a branch oficial.

### SaaS Etapa 3 — interface pronta, ativação e QA físico pendentes

- IMPLEMENTADO/VALIDADO LOCALMENTE: Meu Plano e Comparar Planos, integrados a Ajustes,
  Conta, catálogo autenticado e RPCs SaaS/quotas existentes. Sem limites comerciais
  duplicados na UI, cache de entitlements, autopromoção ou contratação simulada.
- Uso desconhecido continua null/“Em verificação”; reservas separadas de bytes armazenados,
  progresso limitado a 0–100%, excesso e downgrade preservam os dados e a outbox.
  Conflito/bloqueio de franquia agora aparecem nos estados centrais dos livros; metadata
  sem remotePath confirmado não anuncia arquivo sincronizado na nuvem. Remoções atuais
  mantidas, com acesso a Meu Plano e ao gerenciamento existente da biblioteca.
- Sessão/rede/autorização/contrato inválido geram indisponibilidade recuperável. Fences
  por identidade/geração descartam A→B→A e respostas tardias. Offline/background/logout
  limpam a apresentação; reconexão/foco revalidam no servidor. Free nunca vira Pro local.
- Evidência: typecheck/export Web e matriz 64/64 PASS; 27 cenários SQL/TS novos, componentes
  Native e hook React controlados PASS; Chromium desktop/360px/claro/escuro/fonte ampliada,
  teclado/AX, consumo, erros/retry, trocas de conta e navegação PASS. Regressões Web Library
  (EPUB/Reader/IndexedDB/outbox) e Admin (TOTP/formulários) PASS. Dados sempre sintéticos.
- PENDENTE: quatro migrations de produção, backend/Auth/Storage gerenciados autenticados,
  recuperação real e autorizações já registradas. UI mostra serviço indisponível enquanto
  backend não estiver ativo. Catálogo Pro informativo, sem comercialização/pagamentos.
- Android físico permanece pendente; futuro build/instalação necessário para distribuir
  o novo bundle. Nenhum APK/deploy/migration remota/backup real nesta etapa. A janela de
  senha anterior foi encerrada sem leitura de credenciais. Bugs físicos anteriores intactos.

### Drive / fontes — atualização local de 16/10/2026

- BUG-03 permanece ABERTO para conexão/indexação real no Redmi. Instrumentação correlacionada
  separa autorização, pasta, busca, organização e gravação sem tokens/URLs/nomes nos traces.
  ADB sem aparelho nesta execução: não foi possível identificar a primeira divergência real.
- Corrigidos localmente isolamento de cadastros por conta, adoção explícita dos legados,
  cancelamento antes do commit, retorno tardio, corrupção de configuração sem sobrescrita
  e preservação do índice anterior em edição/falha. Testes controlados não são prova física.
- Teste real da fonte Teste, contagem atual de livros, reconexão, importação e navegação
  Android continuam pendentes; nenhum cadastro ou livro real foi removido nesta execução.

### Cadastro, Google e travamentos Android — atualização de 19/10/2026

- Cadastro HTTP 500: confirmado conflito profiles_username_unique_ci no trigger de criação
  do perfil durante o incidente. Correção local adia a reivindicação do username ao fluxo
  autenticado, sem modificar trigger/RLS remoto. Cadastro real autorizado criou identidade e
  perfil ativo/user; UI Verifique seu email. Ainda pendentes confirmação e login posterior.
- Login Google: SDK sem SubtleCrypto gerava PKCE plain, rejeitado pelo validador S256.
  Corrigidos RNG Native e desafio S256 preservando verifier e validações. Vetor correto no
  Hermes físico; autorização/callback/sessão completos ainda pendentes. Auditoria também
  encontrou allowlist remota ampla para caminho Native e localhost Web não preservado;
  nenhuma configuração externa alterada nesta missão.
- BUG-03: reconexão/indexação Google real concluiu no Redmi, 713 livros e 62 pastas, em
  117.056 ms. Cancelamento real encerrou loading preservando índice; erro network após
  segundo plano também terminou sem perda e retry explícito concluiu. SQLite persistiu;
  reabrir processo e abrir offline preservaram catálogo. 38 livros pessoais mantidos.
- Reduzidos trabalho duplicado ao abrir e busca síncrona grande; busca cooperativa cancela
  e rejeita resultados tardios. Não foi demonstrada causa única para todos os congelamentos
  relatados; não há baseline físico cronometrado comparável. Manter acompanhamento até
  completar importação física e fluxos de conta. Sem ANR no período inspecionado.
- Typecheck/export e matriz final 74/74 PASS; Sources UI/Chromium com fixtures controladas
  PASS, sem substituir prova física. Resultados adicionais de conta devem ser registrados
  ao concluir. Nenhum release/deploy/migration remota nesta correção.

### Fechamento dos ensaios Android — 19/10/2026

- Cadastro por e-mail VALIDADO com a identidade autorizada: criação, confirmação, login,
  conclusão do username e Free automático. Primeiro carregamento de perfil falhou e retry
  recuperou com HTTP 200; manter essa falha intermitente ABERTA, causa ainda inconclusiva.
- Google PARCIAL/BLOQUEADO: S256/RNG local corrigidos e fluxo abriu/recebeu consentimento
  real, mas Supabase registrou invalid_client na troca com Google. Sem sessão Google.
  Configuração do provedor remoto exige autorização específica, sem relaxar RLS/PKCE.
- Corrida de callback corrigida: Root registra URI Native validado; initial URL atrasada
  do development client não substitui evento real. Parâmetros de rota sem URI confiável
  não fazem exchange. Testes e erro sintético no Redmi PASS; não confundir com login Google.
- Drive: indexação completa e repetida com 713 livros/62 pastas, cancelamento, recuperação
  de erro e leitura offline/persistência demonstrados. EPUB importado sob demanda, aberto
  no Reader e retorno à fonte; contagem 38→39 por esse acréscimo, sem apagar os anteriores.
  Conta original restaurada e sessão validada no servidor; cadastro legado não foi adotado.
- Estabilidade não declarada universal: alto uso de memória observado no build de
  desenvolvimento e ausência de baseline físico equivalente; causa de todos os travamentos
  ainda não demonstrada. Sem ANR nos ensaios. PDF físico permanece fora da prova desta rodada.
- Gates finais 75/75 + typecheck/export + Auth/Chromium PASS. Futuro bundle Android
  necessário para distribuir; sem release, deploy ou alteração de configuração remota.

### 20/10/2026 — Capas, Ajustes e Admin

- IMPLEMENTADO/VALIDADO em contratos e interfaces controladas: capa EPUB declarada agora
  aproveitada; BookCover editorial em biblioteca/Drive/busca/seleção; fallback para imagem
  quebrada/pequena e fonte sem capa; sem download automático dos livros do Drive.
  Capas de importações antigas não são extraídas retroativamente. SVG/arte >1 MiB e PDF
  Native sem miniatura existente usam o placeholder, sem novo subsistema de renderização.
- IMPLEMENTADO/VALIDADO: Ajustes compactos, índice legal público e controles anteriores
  preservados; Admin com dez seções agrupadas e configurações editadas sob demanda.
  Histórico, revisões, MFA, confirmações, auditoria e permissões continuam nas camadas existentes.
- Leitura Livre: otimização experimental DESCARTADA. Weber 584 páginas no desktop apresentou
  ~22 ms de economia no agrupamento, sem comprovação de melhoria dos 212 s informados no
  Redmi. Nenhum algoritmo do Reader/extrator/cache de produção alterado. Dois avisos JBIG2
  no ensaio desktop limitam prova de imagens; tempos reais de WebView/ponte/OCR/cache Native
  continuam sem comparação pareada nesta rodada. Não declarar conversão acelerada.
- Redmi: 40 livros confirmados, navegação/temas/Legal/fonte 1,3x após reabertura e catálogo
  Teste preservado em cache com 713 livros. Atualização do Drive aguarda reconexão, não
  repetida aqui. Automação da árvore acessível após alterar escala exigiu reabrir o dev client;
  não houve prova de ANR. Preferências originais e APK independente 35d092b restaurados.
- Qualidade: 79/79 críticas, typecheck/export, regressões específicas e Chromium do export
  com PostgreSQL/PGlite isolado PASS. Não equivalem a validação remota ou TalkBack físico.
  Alterações novas exigem futuro bundle Android autorizado; APK/preview 35d092b são anteriores.
  Bloqueio Google invalid_client e investigação intermitente de perfil/memória anteriores
  permanecem abertos; esta revisão não alterou configuração OAuth nem declarou sua correção.


### 20/10/2026 — Beta: evidência e bloqueios atuais

- CORRIGIDO: CI Linux falhava em touchAction no componente de desenho; tipagem específica
  Web preserva Native. CI do código 579cf75 PASS, matriz 80/80. Identidade da versão Web
  agora usa configuração pública de fallback quando Constants.expoConfig não existir.
- IMPLEMENTADO: assinatura privada obrigatória e exceção explícita de ensaio; feedback
  manual, contato aprovado e metadados 1.0.0-beta.1/build 2. Novo APK e preview protegidos
  do mesmo código existem; isso não equivale a GO nem a instalação da nova chave no Redmi.
- Backup deixou de estar bloqueado: dump real + seis arquivos físicos cifrados, restore
  isolado de 65 tabelas e hashes conferidos. Serviços gerenciados/configurações externas
  e recuperação EFS/DPAPI fora desta máquina não foram reconstituídos.
- Piloto real teve 12 cenários PASS e uma asserção inicial de limpeza FAIL. Causa inicial
  não determinada; estado final confirmado por consulta do objeto ausente, GET 404,
  remoção repetida e tombstone idempotente. Conservar essa ressalva na entrega.
- QA A NÃO é mais puramente descartável: Amêndoas foi escolhido/importado pelo proprietário
  durante o seletor. Preservar livro local, conta e fila; não apagar nem transferir para
  a conta pessoal sem ação explícita. Ensaio dos dois arquivos sintéticos usa QA B.
- Redmi confirmou importação EPUB/PDF QA, Reader, avanço e marcador/nota; Storage B contém
  os dois arquivos (7.190 bytes), zero reservas. Ciclo completo com preview ainda em curso.
  Automação foi protegida contra leitura de XML antigo e toques fora do Aldus/seletor;
  perda de foco para outro aplicativo não é evidência de travamento do Aldus.
- Google invalid_client, username-login ausente, incidente intermitente de perfil e
  validação real de confirmação/recovery continuam abertos. Não alterar OAuth nem esconder
  Google sem autorização específica. Nova assinatura beta exige ensaio Drive separado.
- Retenção/identificação formal do controlador, custódia das chaves, instalação limpa da
  assinatura beta e admissão restrita precisam ser concluídas/aprovadas antes de convites.
  Sem deploy de produção, migrations, OWNER, cobrança ou convites nesta missão.


### 20/10/2026 — Beta: fechamento de Sync real e recuperação Android

- CORRIGIDO/VALIDADO: BookCover lançava exceção no onLoad real do React Native Web por
  assumir nativeEvent.source. 22eb657 aceita Native e target/naturalWidth/naturalHeight,
  mantendo fallback para imagens inválidas. Oito casos reais do novo preview e conflito
  em duas sessões reais PASS, zero exceções. Typecheck/export e 80/80 críticas PASS.
- CORRIGIDO no teste: CI Linux de 22eb657 falhou por espera de cache baseada em cem
  setImmediate; f521187 aguarda a fronteira efetiva de save. Reader de produção intacto.
  CI remoto 39477626025 SUCCESS. Não atribuir a falha do harness à conversão do Reader.
- VALIDADO nos artefatos funcionais 22eb657: Android→Web→Android para EPUB/PDF, progresso,
  notas, organização; grifo Web recebido no Redmi; nota Native offline sobrevive ao
  cold reopen e chega ao servidor após reconectar. Criação de grifo Native→Web pendente.
  Ensaios físicos usam derivado do mesmo payload com certificado antigo, não a chave nova.
- Recovery Android deixou de estar bloqueado: novo link abriu Redefinir senha, proprietário
  salvou nova senha, Auth aceitou e sessão original persistiu após reabrir. 40 livros
  confirmados. Primeiro link rejeitado com One-time token not found permanece registrado,
  sem causa original inventada. Cadastro/confirm atual e recovery Web ainda não validados.
- Novo APK privado/preview 22eb657 prontos, mas NO-GO: 27/34 portões PASS (79,4%), um FAIL
  e seis bloqueados. O APK de assinatura nova não foi instalado no Redmi; não apagar o app
  pessoal para testá-lo. Google invalid_client, username-login ausente, perfil novo
  intermitente e Drive com nova assinatura continuam pendentes. Sem convite/produção.
- Proteção de backup: temporários do restore/perfis QA sem herança EFS foram identificados
  e cifrados; dump e credenciais já protegidos, ACL privada mantida. Zero arquivos não
  vazios sem EFS na revisão final. Restore de 65 tabelas/seis objetos comprovado apenas
  neste Windows; custódia das chaves em outra máquina ainda depende do proprietário.
- Memória é só amostra release (PSS 235.756 KiB, sem CRASH/ANR retido), sem baseline
  dev/release ou prova de ausência de vazamentos. Leitura Livre grande não foi acelerada.
- Preservar QA A/Amêndoas e outbox; não tratar A como descartável. Seis arquivos privados
  anteriores e 40 livros originais mantidos. Nenhuma migration, OAuth, OWNER, cobrança
  ou produção modificada. Detalhes de hashes/caminhos/portões em PROJECT_CONTEXT.md.


### 21/10/2026 — Google Android corrigido; ajustes e homologação pendentes

- GOOGLE AUTH: causa remota confirmada no callback Google/Supabase: secret rejeitado
  com invalid_client. Proprietário, com aprovação específica, criou segunda chave
  no cliente Web existente e salvou somente o secret no Supabase, preservando anterior.
  Redmi retornou à conta original, servidor registrou login google e nova sessão,
  perfil ativo e 40 livros; sessão persiste após cold reopen. Google Android VALIDADO
  no payload 22eb657 compatível; Google Web segue pendente de allowlist/teste específico.
  Não confundir esse sucesso com autorização/indexação Google Drive.
- ff2f131: cache opcional com erro não substitui perfil remoto fresco/desativado.
  de64178: erro de exchange do provedor não é confundido com cancelamento. Regressões
  antes FAIL/depois PASS e typecheck da primeira correção PASS. Rebuild pendente;
  incidente original de primeiro perfil novo permanece com causa inconclusiva.
- REPRODUZIDO no Redmi: Ajustes empilha ícone/título/seta. Correção estática local e
  teste de navegação passam; confirmação física no novo artefato ainda pendente.
- APK privado 22eb657 instalado no AVD isolado com hash idêntico, mas a tradução
  ARM→x86_64 falha antes da UI em SoLoader/libreactnative.so. Não é PASS de runtime.
  Preparar próximo build com x86_64 nativo; não apagar o app pessoal do Redmi.
- NO-GO permanece. Evidências anteriores mantidas; novos resultados em PROJECT_CONTEXT.
  Sem migrations, RLS, OWNER, contas reais, Drive ou produção alterados nesta rodada.


### 21/10/2026 — Google Web e regressões beta.2

- Google Web REAL também validado no preview22eb657, com conta original/perfil, biblioteca,
  reload, logout e segunda entrada. Duas URLs exatas desse preview foram autorizadas e
  adicionadas; callbacks/Site URL Native preservados. Secret válido resolveu o exchange
  remoto; não enfraquecer PKCE/RLS nem confundir login com a autorização Google Drive.
- Cliente Android OAuth existente usa só certificado antigo. Nova assinatura privada
  ainda exige configuração/teste Drive autorizado em instalação isolada. OAuth está
  Externo/Testando, com três usuários de teste; nenhuma mudança de público foi feita.
- c92308f: beta.2/code3; typecheck,80/80 críticas,export e CI remoto39638828390 PASS.
  Novo preview protegido gfwlrbj7z READY com bundle conferido; fluxos autenticados nele
  e APK novo ainda pendentes. Build ARM64/ARMv7/x86_64 em execução, sem declarar sucesso.
- Cadastro sintético e e-mails autorizados; formulário preparado, senha e envio deixados
  ao proprietário. Cadastro/confirm/recovery Web não declarados PASS antes de resultado.
- Ajustes: correção7ed1339 aguardando novo APK físico. Leitura prolongada, grifo Native→Web,
  username-login, admissão/retenção e custódia fora deste Windows continuam pendentes.
  Somente C: disponível; não exportar PFX/keystore/segredos sem destino aprovado.


### 21/10/2026 — Novos bloqueios encontrados no cadastro real Web

- Conta de teste com endereço escolhido pelo proprietário foi criada e verificada;
  login por senha aceito. Link no Chrome do Redmi abriu a WEB do preview e mostrou erro
  de sessão genérico. Não foi falha da confirmação de e-mail, comprovada no servidor.
- 68d6061 diferencia ausência/incompatibilidade do verificador local de links expirados,
  orienta login por senha ou novo recovery no contexto correto; sem relaxar PKCE e sem
  afirmar confirmação baseada só em URL. SDK controlado/regressões antesFAIL/depoisPASS.
  A mensagem anterior não identifica a causa interna exata daquele callback real.
- BUG WEB REPRODUZIDO: primeira entrada confirmada sem username volta à landing como
  visitante, podendo entrar em loop de cadastro. f6cf52c encaminha perfil ativo/matching
  à conclusão existente, preservando bloqueios de conta desativada, UUID estranho, loading
  e ausência de perfil. Teste real do componente antesFAIL/depoisPASS; typecheckPASS.
  Conclusão remota do username foi deixada pendente até o preview corrigido. Incidente
  Native intermitente de19/10 permanece separado e inconclusivo.
- APK c92308f foi gerado com certificado privado/3ABIs e conferido, mas antecede essas
  correções e não deve ser entregue como artefato atualizado. Main atualf6cf52c enviada;
  matriz/export/build finais em andamento. Dados pessoais e conta QA A/outbox preservados.
- Templates atuais são padrão; não há SMTP personalizado. Site URL/template não foram
  alterados nesta análise. RecoveryWeb, grifoNative→Web, homologação prolongada, nova
  assinatura/Drive, custódia e admissão continuam pendentes. Sem GO ou convites.


### 21/10/2026 — Resultado físico beta.2 e bloqueio real de recovery

- CORRIGIDO/VALIDADO no Redmi Android16: Ajustes com ícone/título/seta alinhados, após
  atualização compatível f6cf52c beta.2/code3. Login Google original, identidade,40 livros
  e reabertura offline/sem Metro PASS; primeira instalação/dados preservados.
- Cadastro autorizado confirmado, perfil/username presentes, login e reload do preview
  f6cf52c PASS. Tela intermediária do dono não capturada; regressão de encaminhamento
  do componente real PASS. Incidente Native intermitente antigo permanece inconclusivo.
- Senha principal recusada nas duas plataformas; Native17:58:59UTC recebeu400/
  invalid_credentials com e-mail correto, antes da sessão. Conta ativa/confirmada e
  credencial presente; não atribuir a falha a perfil/Android, nem alterar senha automaticamente.
- Recovery principal extra autorizado às18:12:29UTC falhou com429/over_email_send_rate_limit.
  NÃO enviado, sem novo retry, mudança de SMTP/limites ou senha. Web recovery permanece
  BLOQUEADO até envio permitido e conclusão pessoal do proprietário.
- Por nova instrução explícita, projeto Vercel tornou-se público: somente SSO da Vercel
  desativado. Preview f6cf52c abre sem login Vercel; /admin e /library anônimos continuam
  sem acesso ao conteúdo privado. Seis callbacks exatos conferidos; Site URL preservado.
- Cliente OAuth Android do certificado beta criado sob aprovação específica; antigo e
  Web preservados. Funcionalidade Drive com nova assinatura ainda NÃO validada.
- APK privado f6cf52c gerado/conferido com bundle atualizado/3ABIs. Derivado Redmi de
  mesmo payload validado fisicamente; não confundir com execução da nova assinatura.
  AVD encerrado por orientação do dono. Typecheck,80/80 críticas,export e CI39643844900 PASS.
- Mantidos bloqueios de custódia externa, grifo Native→Web e leitura prolongada final,
  além de recuperação Web e runtime privado. Sem GO, produção, migrations ou pagamentos.


### 21/10/2026 — Homologação da landing Web cinematográfica

- SUBSTITUÍDO: sequência CSS anterior por livro sólido WebGL e morphing GPU entre estruturas distintas; um objeto principal fechado no início e no fim. Header/Auth/planos/FAQ/legal/SEO preservados.
- CORRIGIDOS durante revisão visual: oclusão do texto Reader pelo bloco de papel (folhas agora acima do bloco/abaixo da capa), proporção de flashcards, área reservada para legendas e sobreposição em landscape844×390. Contratos e capturas finais atualizados.
- 81/81 críticas, typecheck/export/marketing e Chromium72 amostras PASS. Timeout inicial do Battle sob carga concorrente preservado no log; rodada serial PASS, sem mudança do recurso. Harness corrigido para escrita momentânea do DevToolsActivePort/fechamento CDP e capitalização real dos títulos legais.
- Fallback estático validado com GPU indisponível/contexto perdido/perfil limitado/reduced motion/no-JS; sem branco, ciclo de retry ou rolagem vazia forçada. Dispose/remount, hold e reversibilidade PASS.
- DESEMPENHO: números comparativos e limites registrados no PROJECT_CONTEXT.md; rodadas em SwiftShader e D3D11 com hardware local confirmado, sem garantia universal de60FPS. Outros GPUs/mobile físico pendentes.
- Preview https://kindle-reader-odm52odxt-matheus-projects-70f48ed9.vercel.app, código82be6a46788b3bbb2d9a90aeccb4b9fd88f2b418; nenhuma produção/Auth/OAuth/conta/Supabase/Android alterada. Novo domínio de preview não recebe callbacks automaticamente. Bloqueios de beta/recovery/Drive/QA anteriores preservados.
- GPU local Intel HD520/D3D11 confirmada:240/240 frames com Canvas ativo/sem fallback nos dois tamanhos. Falso positivo de cold gap corrigido; sondas não dependem da cadência da mão do visitante. Outros dispositivos/mobile físico pendentes.


## Pesquisa de usuários — concentração (21/10/2026)

- Lacuna de UX tratada: ajustes agora expõem Concentração e Ler em foco, reutilizando a ocultação de controles existente. Nova preferência local persistida oculta porcentagem e contagem de páginas, inclusive da acessibilidade, sem remover o espaço do rodapé ou os controles de navegação.
- Compatibilidade: configuração v1 antiga mantém aparência e padrão de contagens visíveis; nenhuma preferência de fonte/margem é redefinida. Mudança não grava posição. ReaderScreen controlado conserva documento/página 51 ao entrar/sair do foco e alterar a opção.
- Validação: typecheck/export Web; 82/82 suítes críticas (antes 81); regressão específica de provider/footer; 16 pares de layouts Chromium com temas e texto ampliado. Capturas de componente sintético em .expo/research-cycle1. Não são prova de Android físico.
- Pendências: Redmi ausente no ADB nesta tarefa; falta ensaio físico de foco e reabertura em EPUB/PDF Original/Leitura Livre. Agrupamento completo de ajustes, organização coletiva, painel privado de metas e seleção/revisão de deck de grifos seguem como próximos ciclos. Geração local determinística tem implementação, mas não foi encontrada integração consumidora em src; não anunciar IA funcional.
- Nenhum problema remoto de Auth/Drive/Sync previamente aberto foi declarado resolvido. Sem APK, migrations, deploy ou dados pessoais alterados. Matriz detalhada e limites no PROJECT_CONTEXT.md.
