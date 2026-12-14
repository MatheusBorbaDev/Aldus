# Aldus Reader — Contexto do Projeto

**Para que serve:** ser a ÚNICA leitura de entrada de qualquer tarefa. Em vez de explorar o projeto, leia este arquivo, ache a área
no **mapa (§5)** e abra direto os arquivos indicados. Se o mapa estiver errado ou faltar uma área, corrija-o na mesma tarefa.
Reescrito em 25/11/2026 (HEAD `e6a1429`) a pedido do dono; o texto anterior (estado de 06/11, matriz, log até 23/11) está
integral em `docs/context/historico/2026-11-25-project-context-ate-23-11.md`.

Bugs ativos: [BUGS_ATUAIS.md](BUGS_ATUAIS.md). Regras e limites: [AGENTS.md](AGENTS.md). Detalhes por área: `docs/context/*.md`
(só a seção que o mapa citar). Confiança: código/Git > este arquivo > `docs/context/*` > `docs/context/referencias/` (hipótese).

## 1. Protocolo de cada tarefa (economia de leitura)

1. `git status --short` e `git log --oneline -3`. Preserve o que não é seu; stage só por caminho.
2. Leia este arquivo. Ache a linha do mapa (§5) e abra **só** os arquivos dela. Arquivo grande (> 500 linhas, marcados com ⚠ no
   mapa): `rg -n "<símbolo>"` primeiro e leia só o bloco. Não use `find`/listagens amplas, nem abra `docs/context/` inteiro.
3. Edite o mínimo; valide (§6). Nunca declare PASS sem ter executado.
4. **Atualize este arquivo em TODA alteração de código, no mesmo commit:**
   - arquivo novo, removido, renomeado ou recurso novo → linha do mapa §5 (caminho + símbolo de entrada + teste);
   - mudou o estado (versão, produção, APK, pendência) → §3 e §7;
   - uma entrada no topo do log §9, **no máximo 3 linhas**; ao passar de 5 entradas, mova a mais antiga para
     `docs/context/historico/AAAA-MM-DD-<tema>.md` (sem editar). Detalhe longo vai para o módulo da área em `docs/context/`.
   - Bug novo/resolvido → BUGS_ATUAIS.md.
5. Resposta em pt-BR com IMPLEMENTADO / VALIDADO / PARCIAL / PENDENTE / NÃO TESTADO / INCONCLUSIVO / BLOQUEADO.

Não criar outros arquivos de contexto/handoff. `scripts/test-legal.cjs` exige que este arquivo mantenha o tratamento técnico de
Batalha + Supabase (§4). `node scripts/validate-ai-instructions.cjs` ao editar AGENTS.md/skills.

## 2. Produto e stack

Leitor EPUB/PDF e estudo, Android + Web (PC e celular), pt-BR. `aldus-reader` 1.0.0-beta.2, Android `com.aldus.reader`,
**versionCode 22** (`app.json` e `android/app/build.gradle`). Expo ~57, React Native 0.86, React 19, expo-router, Zustand,
expo-sqlite, WebView, pdfjs-dist, jszip; UI com StyleSheet + `src/ui` + `src/theme`. TypeScript ~6, Node 24. iOS não é alvo.
Backend: Supabase (Auth, Postgres/RLS, Storage, Edge Functions `username-login` e `account-delete`). Web (landing + app Web, um só
export estático em `dist/`): Cloudflare Worker `aldus-reader` (só arquivos estáticos, `wrangler.jsonc`, deploy automático a cada push
em `main`) em https://aldusreader.com.br. A Vercel (`kindle-reader`) foi excluída em 25/11 a pedido do dono; `vercel.json` segue no
repositório só como fonte dos cabeçalhos/rotas que `write-cloudflare-assets.cjs` traduz. Git: `origin` = `MatheusBorbaDev/Aldus`, `main`
(transferido de `matheusbitlab` em 25/11 a pedido do dono, junto com `aldus-downloads`; o Aldus não usa mais a conta bitlab).
Persistência (não renomear `kindle-*`/`@kindle/*`): SQLite `kindle-reader.db` (migrations em
`src/data/database/migrations/MigrationRunner.ts`), IndexedDB `kindle-reader-web` (`src/data/database/connection/webLibraryStore.ts`),
AsyncStorage; flashcards `@kindle/flashcards.v1:<UUID>` / `kindle-flashcards.db` / IndexedDB `kindle-flashcards`.

## 3. Estado atual (25/11/2026)

- E-mail do domínio (25/11, grátis): Cloudflare Email Routing; `contato@`, `suporte@`, `financeiro@`, `adm@aldusreader.com.br` → `aldusreader@gmail.com` (destino verificado). MX nulo e SPF `-all` antigos removidos; MX/SPF/DKIM da Cloudflare ativos. Envio: conta Brevo grátis (login Google de `aldusreader@gmail.com`), domínio autenticado (TXT `brevo-code`, CNAME `brevo1/2._domainkey`, DMARC p=none); SMTP `smtp-relay.brevo.com:587`. Supabase Auth envia pela Brevo desde 25/11 (remetente `contato@`, `smtp-relay.brevo.com:587`; bloqueio por IP das chaves SMTP desligado na Brevo, mantido para chaves API); 1º teste (25/11 17:38): recuperação de senha enviada, entregue e aberta segundo o log da Brevo; modelos em português aplicados nos 6 e-mails do Auth em 25/11 (aprovados pelo dono; fonte `supabase/templates/`); teste "Redefina sua senha do Aldus" enviado, entregue e aberto às 17:56. PENDENTE (dono): "Enviar e-mail como" no Gmail.
- Contatos públicos só `@aldusreader.com.br` (25/11, dono): `EXPO_PUBLIC_LEGAL_CONTACT_EMAIL=contato@` e `EXPO_PUBLIC_CATALOG_CONTACT=mailto:contato@` na Cloudflare e no `.env.local`; padrão do código `contato@` (`src/legal/legalConfig.ts`, conferido em `test-legal`); contato do desenvolvedor no Google OAuth = `contato@`. E-mail de suporte da tela de consentimento do Google = `aldusreader@gmail.com` (25/11; essa conta é Editor do projeto `coral-antonym-393317`). Restam pessoais: login das contas Cloudflare/Google/Supabase e o subdomínio `*.matheusborbaifc.workers.dev`.
- Site no ar só em https://aldusreader.com.br e `www` (Cloudflare Worker `aldus-reader`, deploy automático a cada push em `main`;
  também em `aldus-reader.matheusborbaifc.workers.dev`). Vercel excluída em 25/11 (projeto e deploys; URL antiga responde 404). HTTPS ok; "Always Use HTTPS" ligado em 25/11 (http:// → 301 https). Drive no site configurado em 25/11, conexão NÃO TESTADA.
- Último APK: **v22** `474a2d4` (versionCode 22, 02/12), chave do dono (`CN=Aldus Reader`, `a8ee8ec1…`), em `G:\Meu Drive\Aldus APK\Aldus-1.0.0-beta.2-22-474a2d4.apk` (117.744.271 bytes, SHA-256 `3f8113fab09fcf98…`). Traz tudo desde a v21: chave colada no autenticador do Admin, tema na conta e azul-tinta padrão, configurações do painel, conversões revisadas, leitura em voz alta removida. Mesmas permissões da v21; 88/88 no APK; não instalado por mim. Só ARM (`arm64-v8a`, `armeabi-v7a`; `reactNativeArchitectures` em `android/gradle.properties`). Emulador ou Chromebook sem ARM: recolocar `x86,x86_64`.
  Lista de entrega: 88 recursos (`scripts/verify-release-features.cjs`). `test:critical`: 168 suítes.
- Aparelhos: Redmi 23117RA68G e Note 14 (Android 16), só por USB. Nada de v13 a v18 foi exercitado num aparelho por mim, salvo o
  toque longo nas bordas (v14, confirmado pelo dono no Note 14).
- Supabase "Kindle reader" (`cmivracxuihtmsbmtuec`): migrations aplicadas até `20261118120000`; mais as de vestibular (`20261125120000/120100`, 25/11, pelo SQL Editor com conferência por hash) (várias pelo SQL Editor,
  fora do ledger); `username-login` publicada com Upstash. Em 30/11, pelo conector Supabase: `20261129120000/120100` (no ledger com o nome do arquivo e a versão
  do dia da aplicação; não usar `db push`) e `20261130180000` (ledger `20261130202233`); em 01/12, `20261201120000` (ledger `20261201130533`), mais a função `account-admin-delete` (`verify_jwt=true`); em 08/12, `20261208120000` (ledger `20261208131224`; só troca `school_class_report`, auditoria M31). Acesso pelo conector ou pelo painel no Chrome, sempre com autorização.

## 4. Arquitetura e invariantes

Camadas: `app/` (rotas) → `src/presentation` (telas, componentes, hooks, contextos, stores) → `src/domain` (regras puras, tipos,
usecases) → `src/data` (SQLite/IndexedDB, importadores, Sync, Supabase, Drive, catálogo). Verticais: `src/community`, `src/admin`.
**Composição única:** `src/presentation/services/dependencies.ts` (repositórios por plataforma → escopo de conta → outbox →
`LibrarySyncService`). Não crie persistência/Sync paralelos. Arquivos `.web`/`.native` são implementações separadas: leia as duas.
Providers em `app/_layout.tsx`: AppTheme → SafeArea → Auth → ReaderSettings; `AuthGuard` protege as rotas privadas.

Invariantes (violar = regressão):
- EPUB, PDF Original e PDF Reflow ("Leitura Livre") têm posições próprias; controles/tema/fonte/brilho não remontam o documento
  nem salvam posição transitória. Restauração só após `layoutReady` + ACK. Mudar largura volta à âncora lógica, não ao nº da página.
- Âncora `missing`/`ambiguous` → aviso, nunca salto silencioso. IndexedDB: sucesso só em `transaction.oncomplete`.
- Preservar cancelamento/gerações, tombstones, CAS, recibos idempotentes e outbox durável; conta A≠B; A→B→A exige epoch.
- Helpers enviados à WebView são código literal (o `Function.toString` do Hermes não serve).
- Livro sem arquivo (`kind: "record"`) sincroniza só com a migration `20261118120000_record_books` (aplicada).
- Batalha de Flashcards só envia o deck escolhido ao Supabase quando habilitada (RPC `public.flashcard_battle`, pontuação e
  gabarito no servidor); estudo individual é local. Tratamento legal em `docs/context/legal-build-git.md`.
- NÃO INVENTAR DADOS (sem fonte → `null`). Sem instrumentação, serviço pago ou envio de livros a IA sem pedido.

## 5. Mapa: onde fica cada coisa

Caminhos conferidos no disco em 25/11/2026. `comp/` = `src/presentation/components/`; `dom/` = `src/domain/`; `data/` = `src/data/`.
Teste = `scripts/test-<nome>.cjs` (quais estão no `test:critical`: lista em `scripts/test-critical.cjs`). ⚠ = arquivo grande: use `rg -n`.

### Leitor
| Recurso | Comece por | Também | Teste |
| --- | --- | --- | --- |
| Tela do leitor (abre livro, restaura, controles, painéis) | `src/presentation/screens/ReaderScreen.tsx` ⚠ 1.4k | `comp/reader/DocumentReaderAdapter.tsx`, `comp/ReaderControls.tsx`, `comp/ReaderContent.tsx`, `app/reader/[bookId].tsx` | reader-screen, `test:reader:browser` |
| Documento EPUB/Reflow na WebView (paginação, colunas, toque, busca, seleção) | `comp/EpubReaderDocument.ts` ⚠ 1.2k (script literal) | `comp/EpubPageViewer.{web,native}.tsx`, `comp/EpubPageViewerProps.ts`, `comp/ReaderAnchorDocument.ts` | reader-browser, `test:reader:epub:web` |
| Âncoras e progresso | `dom/types/readingAnchor.ts`, `dom/types/readerLocation.ts` | `dom/usecases/UpdateReadingProgressUseCase.ts`, `dom/reader/readerNavigationPolicy.ts` | reading-anchors, reader-location |
| **Grifo**: toque longo, arrastar, pop-up de cores/nota/card/estudar | pop-up: `comp/reader/HighlightSelectionPopup.tsx` ("Estudar" abre o editor de flashcards, 07/12); gesto no documento: `EpubReaderDocument.ts` (`longPress`, `studyDragTo`) | zonas de toque `comp/reader/ReadingTouchZones.tsx` (`textGesture`), ligação em `ReaderScreen.tsx` (`rg -n "studyDragTo\|HighlightSelection"`) | highlight-popup, `test:reader:highlight:web`, `test:reader:reflow-highlight:web` |
| Definir e traduzir o texto selecionado (30/11); palavra sob o dedo no PDF Original | `comp/reader/LookupActions.tsx` (entra no pop-up do grifo por `lookup`; no PDF Original, `markable={false}`) | regras e endereços `dom/reader/textLookup.ts`; PDF `dom/reader/pdfWord.ts` (fonte literal `pdfWordAt`, `watchPdfPress`) e `locate` em `pdfScroll.ts`; `src/presentation/services/textLookup{,.native}.ts`; ML Kit `modules/aldus-translate`; idioma `translateTo` em Ajustes → Conforto | text-lookup, reader-screen, `test:reader:lookup:web`, `test:reader:pdf:web` |
| Grifos/marcadores salvos, painel de marcações | `comp/StudyPanelControls.tsx`, `comp/StudyHighlightsPanel.tsx`, `comp/StudyBookmarksPanel.tsx` | `dom/usecases/Study{Highlights,Bookmarks}.ts`, `data/repositories/Sqlite{Highlight,Bookmark}Repository.ts`, `IndexedDbRepositories.ts`, fixados `dom/study/pinnedHighlights.ts`; cópia de segurança no Android como arquivo (`services/exportFile`) | study-storage, pinned-highlights, study-panels, `test:reader:markings:web` |
| Exportar grifos e notas (30/11): Markdown, CSV do Readwise e texto, de um livro ou de todos; Word e PDF (03/12) | formatos `dom/study/highlightExport.ts`; Word/PDF `dom/study/highlightDocument.ts` (zip em `data/study/highlightDocxFile.ts`; PDF por `expo-print` no Android e janela de impressão no navegador, `services/exportFile*.ts`) | janela `comp/HighlightExportModal.tsx` (aberta por `LibrarySyncControls`, `Study{Highlights,Bookmarks}Panel` e Todas as anotações), dados `src/presentation/services/highlightExport.ts`, arquivo e cópia `services/exportFile{,.native}.ts` + `modules/aldus-export`; cores `dom/study/highlightColors.ts` | highlight-export, `test:highlight-export:web`; fontes, limites, APIs e roteiro no fim de `docs/context/reader.md` |
| Todas as anotações | `src/presentation/screens/AllAnnotationsScreen.tsx`, `app/annotations.tsx` | `dom/study/allAnnotations.ts` | all-annotations |
| Card de trecho (compartilhar imagem) | `comp/reader/QuoteCardModal.tsx` | `dom/reader/quoteCard.ts`, `comp/reader/QuoteCardCanvas.{web,native}.tsx`, `src/presentation/services/shareQuoteCard.{web,native}.ts` | quote-card, quote-card-modal |
| Cartão de foco / marcos de leitura | `comp/reader/FocusCardModal.tsx`, `comp/reader/ReadingMilestonesModal.tsx` | `dom/reader/focusCard.ts`, `dom/reader/readingMilestones.ts`, `data/local/ReadingMilestoneStore.ts` | focus-card, reading-milestones |
| Tempo por página e para terminar (rodapé) | `dom/reader/readingPace.ts` | `src/presentation/hooks/useChapterTimeLeft.ts`, `comp/BottomFooter.tsx` | reading-pace |
| Sessão de leitura / Diário e calendário | `src/presentation/hooks/useReadingSession.ts`, `src/presentation/screens/ReadingDiaryScreen.tsx` | `dom/reader/readingSession.ts`, `dom/reader/readingDiary.ts`, `comp/ReadingCalendar.tsx`, `data/local/ReadingSessionStore.ts`, `app/diary.tsx` | reading-session, reading-diary |
| Mensagens de PDF com senha, danificado ou sem internet no Android (03/12, PDF WEB 04; 14/12, M36) | `dom/reader/pdfFailure.ts` | usado por `PdfPageViewer.{web,native}.tsx`, `PdfReflowProcessor.web.tsx` e `ReaderScreen.tsx` (volta ao Original) | pdf-failure |
| Meta do ano e sequência de dias (03/12, grátis), no Diário | `src/presentation/components/ReadingGoalCard.tsx` | `dom/reader/readingGoal.ts`, `data/local/ReadingGoalStore.ts` (por conta), `completedAt` + `stampCompletion` em `dom/types/libraryOrganization.ts` (gravado por `AccountOrganizationRepository`); chegar ao fim ou reabrir já no fim grava “Concluído” (`finishedBookRecord`, `UpdateReadingProgressUseCase`, `OpenBookUseCase`) | reading-goal | `dom/reader/readingSession.ts`, `dom/reader/readingDiary.ts`, `comp/ReadingCalendar.tsx`, `data/local/ReadingSessionStore.ts`, `app/diary.tsx` | reading-session, reading-diary |
| Estatísticas de leitura (03/12; Pro, liberado no beta), menu ⋯ da Biblioteca | `app/stats.tsx`, `src/presentation/screens/ReadingStatsScreen.tsx` | `dom/reader/readingStats.ts` (só sessões medidas e concluídos com data) | reading-stats |
| Fontes extras do leitor (03/12; Pro, liberado no beta): Atkinson Hyperlegible, Lora, Literata, EB Garamond | arquivos OFL em `assets/fonts/reader` (licenças ao lado; avisos em `generate-third-party-notices.cjs`); `@font-face` embutido por `services/readerFonts.ts` (+ `readerFontData{,.native}.ts`), enviado à página por `updateFontFace` (`EpubReaderDocument.ts`, viewers) sem recarregar | `fontFamilies`/`PRO_READER_FONTS` em `tokens.ts`; painel `ReaderSettingsPanel.tsx` | reader-fonts |
| Escolas, etapas 2 a 8 (03–04/12): turmas, livros, painel do professor, decks, campeonatos | `app/schools/index.tsx`, `app/schools/class/[id].tsx`, `app/schools/championship/[id].tsx`, `app/schools/about.tsx`; peças em `components/schools/SchoolUi.tsx` (apagar só depois do aviso: `SchoolConfirmButton`); chave `SCHOOL_CLASSES_ENABLED` | `dom/schools/classes.ts`, `data/schools/SchoolClassRepository.ts` (arquivos apagados pela API do Storage; no Android o arquivo do professor sobe do aparelho em envio binário), `services/classBookImport{,.native}.ts`; migrations `20261203190000_school_classes.sql` (bucket `aldus-school-files`) e `20261208120000_school_report_progress.sql` (o painel lê a posição do item `progress`) | school-classes, school-classes-ui, school-upload |
| Escolas, etapa 1 (03/12): pedido de professor e aprovação | `app/schools/teacher.tsx` (em Conta → Escolas; chave `SCHOOLS_ENABLED` em `dom/schools/schoolsFeature.ts`, ligada com a Política 0.22); Admin `admin/presentation/AdminTeachers.tsx` (seção `teachers`) | `dom/schools/teacherRequest.ts`, `data/schools/SchoolTeacherRepository.ts`; migration `20261203170000_school_teachers.sql`; plano em `docs/context/community-estudo.md` §13.6 | school-teachers |
| Histórico do armazenamento no Admin (03/12) | `src/admin/presentation/AdminStorageHistory.tsx` (em `AdminMetrics.tsx`) | `admin/domain/storageHistory.ts`; RPC `aldus_admin_storage_history` e tabela `aldus_storage_daily` (`20261203150000_storage_history.sql`): retrato por dia na consulta do painel | storage-history |
| Apoio, selo e Comprar (03/12) | botão "Apoie o Aldus" em `SettingsScreen.tsx` (só com `app.support_url`); selo em `community/presentation/CommunityReaderScreen.tsx` (`isSupporter`, RPC `community_is_supporter`); Comprar em `BookOrganizationModal.tsx` | links `dom/catalog/storeLinks.ts`; chaves novas em `dom/settings/publicSettings.ts` e `admin/domain/settingEffects.ts`; migration `20261203120000_support_and_store.sql`; Política 0.21 | support-and-store |
| Busca no livro | `EpubReaderDocument.ts` (`rg -n "window.find"`) | botão em `comp/TopHeader.tsx` e `comp/ReaderSettingsPanel.tsx` | reader-search, `test:reader:browser` |
| Ajustes de leitura (fonte, tema, margens, "Ocultar porcentagem") | `comp/ReaderSettingsPanel.tsx` | `src/presentation/contexts/ReaderSettingsContext.tsx`, `comp/ReaderSettingsSlider.tsx`, tema automático `dom/reader/readerThemeAuto.ts` | reader-settings, `test:reader:settings:web` |
| Virar página (sem animação/deslizar/folhear) | `dom/reader/pageTurn.ts` | `updateMotion` em `EpubReaderDocument.ts`, `src/presentation/hooks/useReduceMotion.ts` | page-turn |
| Textura de papel e paletas (6; Vinho, Floresta e Âmbar são Pro, `PRO_APP_PALETTES`, 03/12) | `dom/reader/paperTexture.ts`, `src/theme/tokens.ts` (`appPalettes`, `readerChromePalette`); regra do Pro no beta em `dom/saas/proFeatures.ts` (`PRO_FREE_DURING_BETA`) | `updateSurface` em `EpubReaderDocument.ts`, `src/presentation/contexts/AppThemeContext.tsx`, `app/preferences.tsx` | paper-texture, app-design |
| Rolagem contínua (PDF Original) | `dom/reader/pdfScroll.ts` (`createPdfScroller`) | `comp/PdfPageViewer.{web,native}.tsx` | pdf-scroll, `test:reader:pdf:web` |
| Paleta de comandos (09/12, A1 do plano Bitlab): Ctrl/Cmd+K e "Ir para…" (barra do PC, aba Descobrir); 30 destinos curados, Admin só com o servidor, recentes por conta; fora do leitor | `comp/CommandPalette.tsx` (provider montado em `app/_layout.tsx`) | índice e busca `dom/navigation/commandPalette.ts`; recentes `data/local/PaletteRecentsStore.ts` (`@aldus/palette-recents.v1:<conta>`); botões em `comp/desktop/DesktopSidebar.tsx` e `screens/CatalogScreen.tsx` | command-palette, `test:desktop:web` |
| Retomada no PC (10/12, A4 do plano Bitlab): "Fixados" (até 5) e "Últimos lugares" na barra lateral do PC; visitas entram nos recentes da paleta (no celular, aparecem no Ctrl+K/Ir para); por conta, no aparelho; nunca o leitor, rota com id, Admin ou tela só do Android; interruptor `WORKSPACE_PLACES_ENABLED` | regra `src/domain/navigation/workspacePlaces.ts`; fixados `data/local/PinnedPlacesStore.ts` (`@aldus/pinned-places.v1:`) | estado no `CommandPaletteProvider` (prop `place`), barra `desktop/DesktopSidebar.tsx` | workspace-places, `test:desktop:web` |
| Central de avisos (10/12, A3 do plano Bitlab; escopo escolhido pelo dono): tela `/notices` com sincronização (erro, escolhas pendentes, franquia), importação concluída/falha (arquivo e download), revisões do dia e avisos do painel; lido/não lido; sino com número no topo das abas (cabeçalho grande) e "Avisos" na barra do PC; destino `notices` no Ir para. Por conta, no aparelho; sem push nem servidor | regra `src/domain/notices/notices.ts` (inclui o canal `noticeEvents`); guardado `data/local/NoticeStore.ts` (`@aldus/notices.v1:`); provider `comp/NoticeCenter.tsx` (em `app/_layout.tsx`) | tela `screens/NoticesScreen.tsx`, rota `app/notices.tsx`; contexto `contexts/NoticeCenterContext.ts` (sino em `src/ui/Screen.tsx`); eventos em `hooks/useBookImport.ts` e `data/downloads/DownloadManager.ts` | notice-center, `test:desktop:web` |
| Ajuda de cada tela (10/12, A2 do plano Bitlab; textos aprovados pelo dono): botão ? no cabeçalho (`ScreenHeader help=`) e F1 no PC; Biblioteca, Descobrir, Estudo, Todas as anotações, Conta e Admin; fora do leitor | textos `src/help/screenHelp.ts` (cada rótulo citado é conferido no teste); painel `comp/HelpPanel.tsx` (provider em `app/_layout.tsx`) | contexto `contexts/ScreenHelpContext.ts` (separado para `src/ui/Screen.tsx` não importar o painel) | screen-help, `test:desktop:web` |
| Erros com causa (10/12, B6 do plano Bitlab): rede, sessão, permissão, armazenamento, arquivo e cancelamento viram causa e ação em pt-BR; mensagem do próprio Aldus passa; texto técnico nunca vai à tela | `dom/errors/failure.ts` (`classifyFailure`, `failureMessage`), usado nas telas e em `dom/import/importErrors.ts`; teste `scripts/test-failure-messages.cjs` (também barra `error.message` cru em .tsx) |
| Diagnóstico (10/12, B5 do plano Bitlab): `/diagnostics` (Ajustes → Diagnóstico e Ctrl+K), sem conta e offline; versão/build/commit, aparelho, conta mascarada (…4 últimos), sync, espaço, notificações e recursos; Copiar/Compartilhar; "indisponível" sem medição | `dom/support/diagnosticReport.ts` (texto e `scrubReport`), `services/deviceDiagnostics(.native).ts`, `screens/DiagnosticsScreen.tsx`, `app/diagnostics.tsx`; teste `scripts/test-diagnostics.cjs` |
| Exportar (10/12, B3 do plano Bitlab): `/export` (Ajustes → Exportar e Ctrl+K) com grifos e notas de todos os livros (5 formatos, modal existente), lista da biblioteca (CSV Goodreads), tempo de leitura por dia e livro (CSV, 14/12; também pelo botão das Estatísticas) e organização (JSON em `/legal/data`), cada um com formato, contagem antes de gerar e motivo quando não dá | `dom/export/exportHub.ts`, `screens/ExportHubScreen.tsx`, `app/export.tsx`, `services/libraryCsvExport.ts` (também usado pelo Diário), `dom/export/readingTimeCsv.ts` e `services/readingTimeExport.ts`; teste `scripts/test-export-hub.cjs` |
| Vistas salvas (11/12, B1 do plano Bitlab): Biblioteca (busca, situação, coleção, formato, ordem, agrupamento) e Todas as anotações (busca e filtro); salvar, aplicar, renomear, excluir, "Abrir sempre nela"; até 12, por tela e por conta no aparelho (sem conta: "local"); coleção apagada avisa | regra `dom/views/savedViews.ts`; guarda `data/local/SavedViewsStore.ts` (`@aldus/saved-views.v1:<tela>:<conta>`); hook e barra `comp/SavedViewsBar.tsx`; teste `scripts/test-saved-views.cjs` |
| Nova versão do site (14/12, C2 do plano Bitlab): faixa "Nova versão do Aldus disponível" com Recarregar e Depois; confere ao voltar à aba e a cada 30 min (mín. 5), nunca recarrega sozinha, nada no leitor; commit do site no Diagnóstico | `comp/AppUpdateBanner.tsx` (montada em `app/_layout.tsx`), `checkForUpdate` e `pageRevision` em `src/core/utils/appUpdate.ts`; teste `scripts/test-update-banner.cjs` |
| Painel Hoje (14/12, B4 do plano Bitlab): tempo e sequência das sessões, flashcards que vencem, livros em andamento, com link direto; ilegível ≠ nunca medido ≠ zero; páginas por dia não existem (sessões não as guardam) | `src/domain/reader/todayPanel.ts`, `screens/TodayScreen.tsx`, rota `app/today.tsx`; entradas na Biblioteca ("Continue lendo" e ⋯) e na paleta; teste `scripts/test-today-panel.cjs` |
| Grade de dados (14/12, B2 do plano Bitlab): tabela no PC, cartões no celular; colunas, densidade e ordem por tela e conta no aparelho; marcar e exportar só o marcado. Em Todas as anotações e na lista de contas do Admin (sem lote nem exportação: dado pessoal) | `src/domain/grid/dataGrid.ts`, `src/data/local/GridStateStore.ts`, `comp/DataGrid.tsx`; teste `scripts/test-data-grid.cjs` |
| Dicas por tela (14/12, C4 do plano Bitlab; textos aprovados pelo dono): três em Descobrir, Estudo e Todas as anotações, dispensáveis, com link para a ajuda; "Mostrar as dicas de novo" em Conta traz de volta também os Primeiros passos; leitor sem dicas | `src/help/screenTips.ts`, `src/data/local/ScreenTipsStore.ts`, `comp/TipsCard.tsx`, `comp/FirstStepsCard.tsx`; teste `scripts/test-screen-tips.cjs` |
| Aba Operação do Admin (14/12, C3 do plano Bitlab; escolha do dono: só contadores com atalho): denúncias, professores, vestibular, contas pausadas e banidas e as últimas ações, por consultas que o servidor já tinha; só leitura, sem lote | `src/admin/domain/operations.ts`, `src/admin/presentation/AdminOperations.tsx`; teste `scripts/test-admin-operations.cjs` |
| Acessibilidade da moldura (14/12, C1 do plano Bitlab): título que não quebra no meio da palavra (encolhe ou desce os botões), nomes das abas que cabem, chip com alvo de 44 px, foco, reduzir movimento e chave na Web; texto dentro de forma fixa (capa, sino, iniciais) não passa dela | `src/ui/headerFit.ts`, `src/ui/Screen.tsx`, `src/ui/Chip.tsx`, `app/(tabs)/_layout.tsx`, `comp/AppWebStyles.web.tsx`; teste `scripts/test-frame-accessibility.cjs` |
| Aba do site de antes de uma publicação (09/12, M35): aviso para recarregar, com botão | `src/core/utils/appUpdate.ts` (`explainLoadFailure`, `workerFailure`) | `comp/pdfjsRuntime.web.ts`, `data/formats/BookConversionService.ts`, worker em `comp/PdfPageViewer.web.tsx` e `comp/PdfReflowProcessor.web.tsx`, botão em `comp/BookImportModal.tsx` e no PDF Original (zonas de toque tiradas em `comp/reader/DocumentReaderAdapter.tsx`) | app-update, `test-pdf-viewer-browser.cjs` |
| PDF Original | `comp/PdfPageViewer.{web,native}.tsx` | `comp/pdfjsRuntime.web.ts`, `comp/pdfjs.worker.ts`, `comp/pdfjsCompat.ts` (recursos que faltam em navegadores; antes do pdf.js, só no site), `comp/PdfModeChooser.tsx`; Android: `comp/pdfWebViewTransfer.ts` (entrega em pedaços, também na Leitura Livre) | `test:reader:pdf:web`, `test:reader:pdf:native-html` (HTML e componentes do Android no Chromium), pdf-webview-transfer, `test-pdf-compat.cjs`, `test:pdf:compat:web` |
| Leitura Livre (PDF Reflow), prévia, OCR | `comp/PdfReflowProcessor.{web,native}.tsx`, `data/local/PdfReflowDocumentBuilder.ts`, `data/local/pdfReflowLayout.ts` (colunas, linhas, notas, cabeçalhos e parágrafos; `test-pdf-reflow-precision.cjs`), `comp/pdfReflowFigures.ts` e `comp/pdfReflowImages.ts` (onde estão as figuras e a conversão delas, só no site; `test-pdf-reflow-images.cjs`, `test:pdf:compat:web`) | `comp/reader/PdfReflowPreviewReader.tsx`, `data/local/{pdfReflowPreview,pdfReflowQuality,reflowSerialization,pdfOcr.native}.ts`, `comp/reflowOperation.ts`, cache `data/repositories/*PdfReflowCacheRepository.ts`, `modules/aldus-pdf-ocr` | pdf-reflow, reflow-words (palavras de uma letra e títulos espaçados), reflow-preview, reflow-assembly-scaling, `test:reader:reflow:web` |
| **Leitor no PC** (30/11): mouse, roda, atalhos, ajuda, foco, painel lateral, linha e luz; não chega ao Android | documento `comp/ReaderDesktopDocument.ts` (só na Web, `desktopInput`); atalhos `dom/reader/readerShortcuts.ts` e `src/presentation/hooks/useReaderShortcuts.ts`; ações em `ReaderScreen.tsx` (`rg -n "runShortcut\|runDesktopInput"`) | roda `dom/reader/wheelTurn.ts`; `comp/reader/{ReaderShortcutsModal,ReaderSidePanel,ReaderFocusStyles}`; linha e luz em `desktopReaderFrame.ts`; PDF em dupla e com zoom em `PdfPageViewer.web.tsx`; detalhes e roteiro no fim de `docs/context/reader.md` | reader-desktop, `test:reader:desktop:web` (base `scripts/reader-pc-harness.cjs`: app exportado com conta fictícia) |
| Duas páginas, folha centralizada e painéis laterais no PC | `EpubReaderDocument.ts` (`reader-spread`, `updateTypography`) | `src/presentation/layout/{formFactor,desktopSheet,desktopReaderFrame}.ts`; escolha "Páginas na tela" em `ReaderSettingsPanel.tsx` (`desktopPages` no `ReaderSettingsContext`); moldura de celular do leitor (fora do PC) em `app/_layout.tsx` (`usePhoneFrame`) | desktop-layout, `test:desktop:web` |
| Brilho e motion cues | `src/presentation/hooks/useNativeReaderBrightness.ts`, `comp/MotionCues{Control,Overlay}.tsx` | `src/presentation/stores/motionCuesStore.ts` | native-brightness, motion-cues |
| **Proteções do site** (30/11): CSP e HSTS; fotos de perfil só do Google | `scripts/content-security-policy.cjs`, aplicada por `write-cloudflare-assets.cjs`; HSTS em `vercel.json`; `dom/auth/avatar.ts`; leitura dos endereços com a `decode-uri-component` corrigida (`metro.config.js` e `src/shims/decodeUriComponent.js`) | regras em `.agents/skills/aldus-web-delivery/SKILL.md` | platform-security, route-query, web-build, `test:csp:web` (`--live <site> <projeto>` confere o site no ar sem conta real) |
| HTML do livro (segurança, imagens) | `dom/reader/sanitizeBookHtml.ts`, `comp/ChapterRenderer.tsx` | | book-html-security |

### Biblioteca, catálogo e importação
| Recurso | Comece por | Também | Teste |
| --- | --- | --- | --- |
| Biblioteca (lista, filtros, busca vazia → catálogo, voltar ao topo) | `app/(tabs)/library.tsx` | `comp/BookCard.tsx`, `comp/BookCover.tsx`, `comp/bookCoverPresentation.ts`, `src/presentation/stores/libraryStore.ts`, `src/presentation/hooks/useLibrary.ts` | library-ui, `test:library:web` |
| Organizar, estantes, lote, "Quero ler", nota/resenha | `comp/BookOrganizationModal.tsx`, `comp/LibraryBulkModal.tsx` | `dom/usecases/OrganizeLibrarySelection.ts`, `dom/library/readingShelves.ts`, `data/local/LibraryOrganizationStore.ts` | book-organization-modal, library-organization, `test:library:bulk:web` |
| Coleções (criar, livros, renomear, excluir) e agrupar por autor ou formato (30/11) | `dom/usecases/EditCollection.ts`, `dom/library/collections.ts` | `comp/CollectionBooksModal.tsx`, painel e grupos em `app/(tabs)/library.tsx`, vazias em `data/local/EmptyCollectionsStore.ts`, renomear em `comp/LibraryBulkModal.tsx`; `docs/context/biblioteca-sync.md` §6.0.1 | collections, `test:library:bulk:web` |
| Biblioteca no PC (painel, Ctrl/Shift, soltar arquivo, barra lateral) | `comp/desktop/DesktopSidebar.tsx`, `comp/desktop/DesktopBookPanel.tsx` | `src/presentation/layout/desktopSelection.ts`, `comp/desktop/DesktopColumns.tsx` | desktop-layout, `test:desktop:web` |
| Catálogo / aba Descobrir (vitrine, sortear, ficha, Google Books) | `src/presentation/screens/CatalogScreen.tsx`, `app/(tabs)/search.tsx`, `app/catalog.tsx` | `dom/catalog/catalogShelves.ts` (`pickSurprise`), `data/catalog/{CatalogService,catalogSources,catalogLinking}.ts`, `comp/catalog/*` | catalog, catalog-records, discover-ui |
| Livro sem arquivo e progresso manual | `dom/catalog/recordBook.ts` | `dom/catalog/catalogLink.ts`, `comp/catalog/CatalogLinkPrompt.tsx` | catalog-records, record-books-sql |
| Importar EPUB/PDF (arquivo, "Abrir com", duplicados) | `data/imports/LocalBookImportService.ts`, `src/presentation/hooks/useBookImport.ts` | `comp/BookImportModal.tsx`, `data/epub/*`, `data/local/PdfFileImporter.ts`, `data/imports/ImportDuplicateService.ts`, "Abrir com": `data/imports/{IncomingFileService,incomingFiles.native}.ts` (converte; nome e tipo por `describeFile` em `modules/aldus-folders`; tipos em `OPEN_WITH_MIME_TYPES`), `dom/library/incomingFile.ts`, `app/open-file.tsx`, `app/+native-intent.tsx`, hash nativo `modules/aldus-file-hash` | book-import, import-duplicates, open-with, file-hash |
| Outros formatos (30/11): TXT, CBZ, MOBI/AZW3 sem DRM, FB2 e DOCX, **convertidos no aparelho antes da importação** para EPUB (CBZ → PDF); servidor, Sync e leitor seguem só com EPUB e PDF | `data/formats/BookConversionService.ts` (`prepare`, chamado por `useBookImport` e `DownloadManager`) | extensões, tipos do seletor, assinaturas e avisos `dom/import/bookFormats.ts`; conversores sob demanda `data/formats/readers.ts` (`txtBook`, `fb2Book`, `docxBook`, `mobiBook` + `mobiFile`, `comicPdf`), `epubBuilder.ts` (sempre o mesmo resultado), `markup.ts` (limpeza), `bytes.ts` (codificações; UTF-8 com bytes soltos lê só esses bytes como Windows-1252); TXT junta a palavra partida no fim da linha com `HyphenWords.drops` de `pdfReflowLayout.ts`; arquivos `conversionFiles{,.native}.ts`; imagens no Android `modules/aldus-image`; Drive pela extensão em `GoogleDriveService` | book-formats, google-drive, `test:formats:web` (amostras em `scripts/book-format-fixtures.cjs`) |
| Livros do aparelho (30/11, só Android): pastas, só os novos, importação em lote | `data/imports/DeviceBooksService.ts` | tela `src/presentation/screens/DeviceBooksScreen.tsx` (`app/import/device.tsx`), regras `dom/import/deviceBooks.ts`, mensagens `dom/import/importErrors.ts`, módulo só de leitura `modules/aldus-folders` + `data/imports/deviceFolders{,.native}.ts` | device-books, `test:device-books:web`; limites e roteiro em `docs/context/importacao-ocr.md` §4.1 |
| Importar Goodreads (CSV) | `src/presentation/screens/GoodreadsImportScreen.tsx`, `app/import/goodreads.tsx` | `dom/library/goodreads{Csv,Import}.ts`, `data/catalog/goodreadsImporter.ts` | goodreads-import |
| Capa padrão e capas | `dom/catalog/defaultCover.ts`, `comp/BookCover.tsx` | `src/utils/coverHelper.ts`, `src/presentation/services/PdfThumbnailGenerator.*` | book-covers, cover-thumbnails |
| Acervo embutido (domínio público) | `data/library/bundledCatalog.ts`, `data/library/bundledBookManifest.json` | `data/epub/BundledEpubCatalog.ts`, `data/imports/LegacyBundledReattachService.ts` | bundled-catalog, legacy-reattach |
| Sync da biblioteca / conta / outbox | `data/library/LibrarySyncService.ts` | `LibrarySyncCoordinator.ts`, `LibrarySyncPersistence.ts`, `LibraryLocalReplica.ts`, `AccountBookRepository.ts`, `SupabaseLibraryAdapter.ts`, `JournaledReadingData.ts`, `comp/LibrarySyncControls.tsx`, Web a cada 90 s `src/presentation/services/webPeriodicSync.ts` | `test:library:*`; ler `docs/context/biblioteca-sync.md` |
| Conflitos entre aparelhos (30/11): posição que não volta sozinha, escolhas, estado no leitor; diário sincronizado desde 03/12 | regra `dom/library/syncPosition.ts`; motor `LibrarySyncService.ts` (`receiveInto` para pull e resposta do push, `changeNow`, `resolvePosition`, `markPositionSeen`) | aviso e estado `comp/reader/ReaderSyncStatus.tsx` (camada em `app/reader/[bookId].tsx`; alturas em `stores/readerChromeStore.ts`), textos `dom/library/syncConflictText.ts`, escolhas em `LibrarySyncControls.tsx`; diário `data/library/ReadingSessionSync.ts` + `supabase/migrations/20261130120000_reading_sessions.sql` (aplicada em 03/12) | sync-two-devices (base `scripts/sync-two-devices-fixture.cjs`), sync-status, reading-sessions-sync, `test:sync:web`; roteiro em `docs/context/biblioteca-sync.md` §6.0 |

### Fontes, Drive, conta e demais telas
| Recurso | Comece por | Também | Teste |
| --- | --- | --- | --- |
| Google Drive pelo link público (sem conta Google; chave `EXPO_PUBLIC_GOOGLE_DRIVE_API_KEY`), atalhos | `data/drive/GoogleDriveService.ts` | `data/drive/{driveFolder,DriveDownloadResolver,DriveErrors,driveDependencies}.ts`, `comp/SourceManagerModal.tsx` | `test:drive`, source-ui, source-preparation; `docs/context/sources-drive.md` |
| Suas fontes / catálogos OPDS | `comp/SourceLibraryScreen.tsx`, `app/sources/*` | `data/sources/*`, `data/scraping/*`, `src/presentation/hooks/useSource*.ts`, `comp/catalog/YourSources.tsx`; busca e próxima página `dom/usecases/SearchBooksUseCase.ts` | source-ui, opds-next-page, `test:source-library:browser` |
| Login, cadastro, Google, username | `src/presentation/contexts/AuthContext.tsx`, `comp/AuthForm.tsx`; destino após entrar: `comp/AccountEntry.tsx` (Android em `/`, site em `/auth/continue`, via `homeAfterAuth` de `publicWebRoutes.ts`; volta ao arquivo do "Abrir com" pedida em `src/presentation/services/afterLogin.ts`); sair de senha/perfil: `services/leaveScreen.ts` | `data/remote/auth*.ts`, `dom/auth/authRules.ts`, `app/auth/*`, `supabase/functions/username-login` | auth, marketing, release-notes, open-with, account-low-bugs, `test:auth:web`; `docs/context/auth.md` |
| E-mails do Auth (cadastro, senha, link, troca, convite, código) | `scripts/write-email-templates.cjs` → `supabase/templates/*.html` + `subjects.json` | medalha `public/email/aldus-medalha.png`; APLICADOS 25/11 no painel Supabase → Auth → Emails (mudou o texto: rodar o script e colar de novo) | email-templates |
| Conta, excluir conta | `app/account/*` | `data/remote/accountDeletionService.ts`, `dom/account/accountDeletion.ts`, `supabase/functions/account-delete` | account-delete |
| Rota inexistente (página em português, 10/12) | `app/+not-found.tsx` | — | account-low-bugs |
| Baixos da auditoria de 08/12, testes por grupo (um bloco por item; o mapa B→teste está no topo de cada arquivo) | — | — | reader-low-bugs, study-low-bugs, library-low-bugs, account-low-bugs |
| Ajustes, preferências, versão | `src/presentation/screens/SettingsScreen.tsx`, `app/(tabs)/settings.tsx`, `app/preferences.tsx` | versão/commit `src/legal/appMetadata.ts` | settings-navigation, preference-persistence |
| Abertura do app (frases), aviso de boas-vindas da beta (guia "Como o Aldus funciona", antes novidades), página da beta | `comp/AppLoadingScreen.tsx`, `comp/ReleaseNotesModal.tsx`, `app/beta.tsx`; quais páginas do site abrem sem a frase: `src/presentation/services/publicWebRoutes.ts` (legal, beta, auth) | `dom/brand/releaseNotes.ts`, `src/legal/beta{Feedback,Limitations}.ts` | release-notes, beta-preparation |
| Navegação, abas, design system | `app/(tabs)/_layout.tsx`, `src/ui/*` (`Screen` com `StatusBarScrim`) | `src/theme/{tokens,appUi}.ts`, `comp/{AppUi,SettingsLayout,TopHeader}.tsx` | ui-primitives, app-design; `docs/context/design-system.md` |
| Flashcards, Estudo, Batalha; tipos pergunta/lacuna/V-F/alternativas (07/12); do trecho ao flashcard e "Ver no livro" (07/12); fila "Hoje" (07/12); excluir flashcard (na edição) e deck (na tela do deck), com confirmação (08/12) | `app/(tabs)/study.tsx`, `src/presentation/screens/FlashcardStudyScreen.tsx` (deck, ou `today` em `app/study/today.tsx`, com `?bookId=` para um livro), editor `comp/flashcards/FlashcardCreateModal.tsx`, editor aberto pelo trecho `comp/flashcards/PassageFlashcardComposer.tsx` (leitor e painel de grifos) | Caderno do livro `src/presentation/screens/BookNotebookScreen.tsx` (rota `app/notebook/[bookId].tsx`, "Seus livros" na aba Estudo) com `dom/study/bookNotebook.ts` (frase do capítulo em `chapterSentences` do snapshot), fila de hoje, limite diário, porquê e tempo previsto `dom/study/todayQueue.ts` (sessão `todaySession` no repositório local; o "agora" da tela muda na meia-noite por `pres/hooks/useLocalDayNow.ts`), rascunho do trecho, deck do livro e âncora `dom/study/passageFlashcard.ts`, ida ao trecho `src/presentation/services/readerJump.ts` (só memória; recebida no `ReaderScreen` depois de restaurar a posição, `rg -n "takeReaderJump"`), tipos e validação `dom/types/flashcards.ts`, lacunas `dom/study/flashcardCloze.ts`, respostas `dom/study/flashcardAnswers.ts`, botões `comp/flashcards/FlashcardAnswerControls.tsx`, `dom/study/*`, `comp/flashcards/*`, `data/local/Flashcard*`, `data/remote/FlashcardBattleRepository.ts`, `app/battle.tsx`, `app/decks`, `app/study`, lembrete `src/presentation/services/reviewReminder.ts`, trava de toque duplo `src/presentation/hooks/useSingleFlight.ts` ("Salvar rascunhos") | flashcards, flashcard-* (tipos e trecho: flashcard-kinds; apagar flashcard e deck: flashcard-delete), single-flight, study-today, book-notebook, highlight-flashcard, highlight-popup, reader-screen; skill study-flashcards |
| Leituras de vestibular (25/11) | tela `app/vestibular.tsx` (entrada em `app/(tabs)/study.tsx`, aba Estudo visível para todos); obra aberta no lugar: `comp/study/VestibularBookPanel.tsx` (primeiro a mesma obra já na Biblioteca da conta, depois domínio público via Gutendex + fontes da conta com "Baixar e adicionar", por fim a ficha do catálogo) | `dom/study/vestibularReadings.ts`, `data/study/{VestibularReadingsService,vestibularDependencies}.ts`, Admin `src/admin/presentation/AdminVestibular.tsx` (seção "Leituras de vestibular", só OWNER), `supabase/migrations/20261125120000_vestibular_readings.sql` (listas, sugestões, RPCs do Admin), `20261125120100_vestibular_watch.sql` (robô pg_net/pg_cron); APLICADAS 25/11 + carga `supabase/seed/vestibular-lists-2026-11-25.json` (`scripts/write-vestibular-seed.cjs`) | vestibular-readings, vestibular-schema, vestibular-ui, vestibular-admin, vestibular-download |
| Comunidade (perfil, pessoas, clubes, fóruns) | `src/community/presentation/*` (abas e janelas em `components.tsx`, denunciar/bloquear/remover em `SafetyMenu.tsx`), rotas só em `app/(tabs)/community/*` | `src/community/{domain,application,data}/*` (trechos e spoilers `domain/reading.ts`, chaves `domain/serverFeatures.ts`), convite `adapters/invite{,.native}.ts`, migrations `*community*` (a `20261130180000`, com a fila `src/admin/presentation/AdminReports.tsx`, está aplicada desde 30/11; a `20261201120000`, da leitura em conjunto, desde 01/12) | community-*, `test:community:web`; **duas contas:** reading-together, `test:reading-together:web` (servidor local e contas em `scripts/reading-together-local.cjs`); `docs/context/community-estudo.md` (telas, servidor e roteiro em §13.4; leitura em conjunto em §13.5) |
| Contas no Admin (29/11): painel, visão 360, pausar/banir/excluir, aviso da conta bloqueada | `src/admin/domain/accounts.ts`, `src/admin/presentation/{AdminAccounts,AdminAccount360,AccountActionDialog,panels}.tsx` | `src/admin/data/AdminRepository.ts`, `comp/BlockedAccount.tsx` (aberto por `AccountEntry`), `domain/auth/accountRestriction.ts`; servidor: `supabase/migrations/20261129120{000_account_moderation,100_account_pause_expiry}.sql` e `supabase/functions/account-admin-delete` | account-moderation, account-panel, `test:admin:web` |
| Código do autenticador do Admin (TOTP, 01/12): QR code, chave e recomeço; chave colada vira o código (02/12). **Desligado no servidor desde 02/12** (`20261202180000_admin_without_authenticator.sql`); o quadro só aparece se o servidor pedir | `src/admin/presentation/AdminMfa.tsx` (mostrado por `AdminScreen.tsx`) | `src/admin/domain/authenticator.ts`, `src/admin/domain/totp.ts` (RFC 6238, JS puro); a exigência fica no servidor (`recent_mfa`) | admin-authenticator, `test:admin:web` |
| Configurações do painel valendo no app (02/12): manutenção, versão mínima do APK, aviso de política, Comunidade ligada/desligada | `src/presentation/contexts/PublicSettingsContext.tsx`, `components/PublicNotices.tsx` (faixas em `app/(tabs)/_layout.tsx`; Comunidade desligada em `app/(tabs)/community/_layout.tsx`) | `src/domain/settings/publicSettings.ts`; servidor `aldus_public_settings` (`20261202120000_public_settings.sql`); painel `src/admin/domain/settingEffects.ts` | public-settings, `test:admin:web` |
| Tema do aplicativo na conta (02/12) | `src/presentation/components/AccountThemeSync.tsx` (montado em `app/_layout.tsx`) | `src/domain/theme/accountTheme.ts`, `contexts/AppThemeContext.tsx` (`choice`, `applyAccountTheme`); guarda em `user_metadata.aldus_app_theme` | account-theme, preference-persistence |
| Planos/cotas e Admin | `src/domain/saas/*`, `app/plan/*`, `src/admin/**`, `app/admin/index.tsx` | `data/saas/SupabaseAccountPlanRepository.ts` | saas-*, admin-* |
| Textos legais | `src/legal/legalContent.ts`, `app/legal/*` | `src/legal/{legalConfig,thirdPartyNotices.generated}.ts`, `comp/legal/LegalDocumentScreen.tsx` | legal (mostrar texto ao dono antes) |

### Site e entrega
| Recurso | Comece por | Também | Teste |
| --- | --- | --- | --- |
| Landing (abertura "A prensa", rolagem, medalha) | `src/marketing/LandingDocument.tsx`, `src/marketing/PressHero.tsx` | `pressStyles.ts`, `landingStyles.ts`, `AldusMedal.tsx`, `aldusProfilePath.ts`, `landingScrollEffects.ts`, `seo.ts`, `app/index.web.tsx`, fontes `public/fonts`, script do `<head>` em `scripts/write-public-web.cjs`; histórico `LANDING_PAGE_CONTEXT.md` | `test:marketing`, `test:marketing:web` |
| Redes sociais (Instagram, TikTok, X, Facebook) | `src/marketing/socialLinks.tsx` (rodapé da landing) | ícones PNG `public/email/social-*.png` nos e-mails (`write-email-templates.cjs`, `marketing/emails/convite-beta.html`) | email-templates |
| Build Web e deploy | `package.json` (`export:web`), `scripts/write-public-web.cjs` (landing pré-renderizada em `index.html`, app em `app.html`) | `scripts/{validate-web-env,write-build-metadata}.cjs`; Vercel: `vercel.json`, `.vercelignore`; Cloudflare: `wrangler.jsonc`, `scripts/write-cloudflare-assets.cjs` (gera `dist/_headers` a partir do `vercel.json` e `dist/_redirects` a partir de `app/`) | web-build; `test:marketing:web` aceita `LANDING_WEB_ORIGIN` (ex.: `wrangler dev`) |
| APK, AAB e versão | `scripts/build-apk-local.mjs` (`npm run build:apk:archive`; `build:aab:local` faz APK + AAB da Play) | `app.json` + `android/app/build.gradle` (versionCode), `scripts/{release-signing.cjs,archive-commit-apk.mjs,create-signing-key.ps1}` | signing-key, android-build-command |
| Lista de entrega (todo recurso pedido entra aqui) | `scripts/verify-release-features.cjs` (`markers`, `androidMarkers`, `webMarkers`) | | release-features |
| Supabase (migrations, funções) | `supabase/migrations/*` (imutáveis) | `supabase/functions/*`, `supabase/{admin,audit,tests}` | skill backend-operations; **só com pedido** |

Áreas frágeis: `ReaderScreen.tsx`/`EpubReaderDocument.ts` (âncoras, ACK, geometria), `data/library/*` (outbox/CAS/epoch),
`LibraryOrganizationStore`, cache do Reflow.

## 6. Validação

**Antes de todo push em `main` (a Cloudflare publica sem esperar o CI): `npm run verify:publish`** (todos os gates abaixo e as duas contas no navegador).
Gates: `npm run typecheck`; `npm run test:critical` (ler a linha `N/N critical suites passed`; nunca `| tail` numa cadeia `&&`);
`npm run export:web`; `node scripts/verify-release-features.cjs --source` (e `--dist` após o export); `git diff --check`.
Suíte da área: a coluna "Teste" do mapa (`node scripts/test-<nome>.cjs` ou o `npm run` indicado). Chromium: `npm run setup:test-tools`.
**CI (`.github/workflows/validate.yml`):** roda a cada push na `main`; confira com `gh run list --workflow validate.yml`. O typecheck deste PC
pode passar e falhar lá: `expo-env.d.ts` e `.expo/types` são gerados, ignorados pelo Git e acrescentam tipos (ex.: `hovered`). Para igualar
ao CI, use um clone limpo em pasta temporária (`git clone -c core.autocrlf=false`; sem isso o Windows troca as quebras de linha e
`email-templates` falha) com `npm ci` e siga a ordem do workflow.
Teste no PC não comprova Android físico, sessão real nem deploy.

## 7. Pendências
- **Plano Bitlab → Aldus (dossiê de 09/12 em `artifacts/`, referência, não ordem):** Onda 1 começou com o OK do dono. A1 (paleta de comandos) no site desde 09/12 (`75cabc3`);
  A2 (ajuda de cada tela) no site desde 10/12 (`320e9d7`);
  A4 (retomada no PC) no site desde 10/12 (`edf15cc`); A3 (central de avisos) no site desde 10/12 (`df520a1`).
  Onda 1 completa no site; todas NÃO TESTADAS no Android. Onda 2 começou com o OK do dono (10/12): B6, B5, B3, B1 e B2 no código, sem push (o dono adiou a publicação em 14/12). A fila de denúncias segue em cartões: quem modera precisa ler o texto inteiro. Admin sem vistas salvas e sem exportação; as Estatísticas exportam o tempo de leitura desde 14/12.
  Onda 3 (pedido do dono, 14/12): C2 (nova versão do site), B4 (painel Hoje, sem páginas por dia: não são medidas) e C1 (moldura) no código, sem push.
  Leitor de tela com pessoa: NÃO TESTADO (C1). C4 (dicas, textos aprovados em 14/12) no código. C3 (aba Operação) no código: só contadores com atalho; ações em lote recusadas pelo dono em 14/12. Plano completo no código; falta publicar e testar no aparelho.
  Nada de IA, telemetria, push ou servidor novo nessas iniciativas; o leitor fica de fora.

- **Auditoria de erros (08/12, pedido do dono):** 88 problemas confirmados no código e NÃO TESTADOS em aparelho, listados no topo do `BUGS_ATUAIS.md`
  (G = grave, M = médio, B = baixo). Graves G1 a G5 corrigidos no código em 08/12, um commit cada (sem push; NÃO TESTADOS no aparelho). Médios
  corrigidos no código em 08 e 09/12, um commit cada (no site desde 09/12, `1f07d16`; NÃO TESTADOS no aparelho; o M37 foi achado ao corrigir o M11), inclusive o M13 (14/12, sem push). M36 PARCIAL: o
  aviso é honesto e tem nova tentativa, mas o pdf.js do Android ainda vem do cdnjs; trazê-lo para o APK exige baixar a versão 3.11.174 (pedir ao dono).
  A fase do PDF no Android termina com teste no Redmi (decisão do dono).
  Baixos: os 47 corrigidos no código em 10/12, um commit cada (NÃO TESTADOS no aparelho). Os do Estudo (B2, B15, B38, B39, B41) estão no
  site desde 10/12 (`164a9e7`); os outros 42 desde 10/12 (`8042be0`). Falta: testar no aparelho (APK 25 no Drive).

- **Estudo 2.0 (07/12; plano aprovado pelo dono):** §12.1 de `docs/context/community-estudo.md`. Fase 1 FEITA (tipos de flashcard; site no push, Android só num APK novo,
  NÃO TESTADO no celular). Fase 2 FEITA (do trecho ao flashcard e "Ver no livro"; mesmo limite: site no push, Android NÃO TESTADO).
  Fase 3 (OK do dono 07/12): Hoje e Caderno do livro FEITOS (Android NÃO TESTADO). Caderno no site (`4306d20`).

- **Implantação dos recursos aprovados (03/12; sem cobrança):** decisões do dono A1 (recursos Pro liberados a todos no beta, marcados "Pro, grátis no beta"),
  B2 (estatísticas sincronizadas: exige o caminho do Diário — texto e migração `20261130120000` aprovados, migração aplicada, textos e
  `READING_SESSIONS_SYNC_ENABLED` juntos), C1 (link do apoio pelo painel, botão só depois de preenchido), D1 ("Comprar" abre a busca da loja; afiliado pelo
  painel; alerta de promoção depois). Ordem: (1) meta e sequência — no site `f27e5c8`; (2) exportar PDF/Word — no site `8d4d395` (`expo-print` novo: PDF no Android só no próximo APK); (3) paletas Vinho/Floresta/Âmbar — no site `b64c5d4`; fontes extras esperam o dono autorizar baixar os arquivos de fonte; (4) estatísticas — no site `9ab08bc`; sessões
  sincronizadas entre aparelhos desde 03/12 (Política 0.20); fontes: as quatro (Atkinson, Lora, Literata, EB Garamond) FEITAS no código, também no PDF
  Reflow (APK cresce ~4 MB; no Android NÃO TESTADO); apoio e selo; Comprar
  (Amazon e Estante Virtual, Política 0.21) — no site `c9612f3`. Migration `20261203120000` APLICADA (ledger
  `20261203131625`, com a permissão do dono) e conferida: leitura pública com as duas chaves vazias, selo executável sem conta, validação fechada.
  Código de afiliado `aldusreader-20` gravado em 03/12 pelo banco a pedido do dono (revisão 1; histórico sem autor, a auditoria do painel não registra).
  FALTA (dono): colar o link do apoio no painel. NÃO TESTADO com conta real. (3) temas e fontes; (4) estatísticas; (5) apoio e
  selo; (6) Comprar. Textos públicos novos (apoio, Política por afiliados e sessões) vão ao dono antes de publicar. Depois: módulo de escolas.
- **Monetização (decisões do dono, 03/12; nada implementado, nenhuma cobrança ligada):** só depois dos **50 primeiros usuários**; durante o beta, nada.
  Aprovados: (1) apoio voluntário (Pix/Apoia.se/Catarse) com "Apoiador fundador" ganhando o Pro pelo Admin; (2) assinatura Pro — **escolha do dono (03/12):** só no Pro: mais
  livros e espaço na nuvem (hoje 100 livros/500 MB × 2.000/10 GB, Pro sem preço), estatísticas de leitura detalhadas (novo), temas e fontes extras (novo) e
  selo de apoiador na Comunidade (novo). Free: sincronização entre aparelhos, Leitura Livre, exportar grifos e notas (novo), meta anual e sequência (novo); (3) módulo Professor e
  Aluno (PLANO ESCRITO em 03/12 em `docs/context/community-estudo.md` §13.6, com as decisões do dono; nada implementado): turma estilo Google Classroom, professor envia livros, vê a sala em lista e, por aluno, onde está, tempo de leitura e
  métricas; cria decks de flashcards, distribui e promove campeonatos (reaproveitar Flashcards/Batalha); **plano gratuito para escolas públicas**;
  (5) afiliados "Comprar" e alerta de promoção da lista de desejos; (6) autores independentes e editoras pequenas: válido, depois. Recusado: clubes
  premium (4). Não recomendados: anúncios e IA paga. Ler e importar continuam sempre grátis. Cobrança exige Termos/Política novos.
- **Cloudflare (painel do dono; decidido em 25/11: Worker só com arquivos estáticos, deploy automático pelo Git, Vercel até
  validar, já excluída):** (1) FEITO 25/11: zona na Cloudflare (Free; registros MX nulo/SPF/DMARC "sem e-mail" importados; "Bot Preference
  Sync" desligado para o `robots.txt` ficar igual) e nameservers no Registro.br; (2) FEITO: Worker importando `MatheusBorbaDev/Aldus`
  (app da Cloudflare só nesse repositório). Nome `aldus-reader`, build `npm run build`, deploy `npx wrangler@4.160.1 deploy`; (3) build
  variables: FEITO `SUPABASE_URL`, `LEGAL_CONTROLLER_NAME`, `LEGAL_CONTACT_EMAIL`, `SITE_URL=https://aldusreader.com.br`; dono colou as 3 restantes (7/7); (4) FEITO: `*.workers.dev` testado; (5) FEITO: domínio raiz e `www` no Worker, à espera da
  delegação .br; (6) FEITO: Supabase Auth com as 4 URLs de retorno de `aldusreader.com.br` e `www` (8→12; Site URL intacta); (7) FEITO 25/11: cliente Web OAuth com as origens JS do domínio, www e workers.dev e `EXPO_PUBLIC_GOOGLE_DRIVE_WEB_CLIENT_ID` na Cloudflare (Drive no site nunca tinha sido configurado); domínio já na marca do OAuth (confirmado 25/11); (8) FEITO 25/11: Vercel excluída; URLs dela tiradas do Supabase Auth (14→8), da origem OAuth e dos domínios autorizados; links de início/privacidade/termos da tela de consentimento do Google trocados para `aldusreader.com.br`.
- **Leituras de vestibular:** no ar (Fuvest 2026–29, Unicamp 2027–29, UFRGS 2027, UFPR 2027, fontes oficiais). PENDENTE: UEL
  inativa (lista oficial só em PDF que não abriu; dono confere e publica pelo Admin, depois `active=true`); UFPR sem `watch_url`; robô
  não obteve resposta da página da UFRGS na 1ª leitura (rever em alguns dias); NÃO TESTADO logado no app nem no Android (precisa APK).
- **Convite da beta:** `marketing/emails/convite-beta.html` na Brevo (atributo `contact.NOME`; remetente contato@). 25/11 teste a 3 contas: entregue, mas caiu no Spam (domínio novo). 26/11: domínio verificado no Google Postmaster Tools (TXT na Cloudflare); envio em levas de 10 aprovado pelo dono: leva 1 enviada 26/11 (campanha #2); Um dia de intervalo entre levas, conferindo Spam/Postmaster. 01/12: leva 1 com 10/10 entregues, 3 aberturas e 1 clique (podem incluir acessos automáticos), 0 devoluções; Postmaster: spam 0%, DKIM e DMARC 100% (dias com dados). Leva 2 ENVIADA em 01/12 às 08:11 (campanha #3, lista #7, texto novo; 10/10 enviados), autorizada pelo dono. PENDENTE: acompanhar a #3 e a leva 3 (10 pessoas, com outro sim). 07/12: a pedido do dono, campanha #4 (lista #8 "Beta - convite Play", 2 pessoas, consentimento marcado com autorização dele) com o botão da Play, enviada. 07/12: leva 3 (10 pessoas restantes da lista de 30, lista #9) enviada pela campanha #5, a pedido do dono; não há mais levas pendentes.
- **Google Play (04/12):** app criado (id 4976019747466482209), declarações e ficha prontas, faixa Alpha com a lista "Testadores Aldus" (35).
  v23 LIBERADA aos testadores em 04/12 15:39 (dono enviou). Próxima atualização: v24 (sem ACTIVITY_RECOGNITION), AAB gerado em 07/12 de `a049da1` (assinatura conferida), cópia em `D:\Dowloads\Aldus-1.0.0-beta.2-24.aab`; o dono envia na faixa Alpha. PENDENTE: 14 dias
  com 12+ testadores ativos antes de pedir produção. Conta pessoal; verificação de desenvolvedor não conferida. Conta de revisão sem professor aprovado.
- **Distribuição Android e Drive (26/11):** código pronto (Drive por link). (1) FEITO 26/11: variável `EXPO_PUBLIC_GOOGLE_DRIVE_API_KEY` na Cloudflare
  (site `6a259d1`; no navegador, a chave listou a pasta de referência, 200). DONO: (2) conta completa no Android Developer Console
  (US$ 25; decidido 26/11 — a limitada grátis recusou `com.aldus.reader` por já existir em aparelhos; manter o pacote) e registrar `com.aldus.reader` com o SHA-256 `a8ee8ec1…0f4a`; o arquivo de prova de posse vai
  em `android/app/src/main/assets/` e pede novo APK; (3) Play Console (US$ 25, 12 testadores por 14 dias). Marca do Google não
  verificável enquanto o login passar por `*.supabase.co` (domínio próprio na Supabase é pago).
- **Contas no Admin (29/11), SERVIDOR, SITE E APK v20 (30/11):** regras do dono: pausa com prazo opcional (volta sozinha; admins
  com `users.write`); banir, desfazer e excluir só o OWNER; excluir só conta pausada ou banida; a pessoa vê situação e mensagem.
  `test-admin-client` PASSOU (30/11): primeiro com o dono, depois no `test:critical` completo (152/152, clone limpo) e no CI. NÃO TESTADO: sessão real com
  código de segurança, ações e exclusão reais, e o token real na função (`verify_jwt`; se recusar, nada é excluído). Limite: conta excluída
  libera o e-mail para novo cadastro. Termos 0.16 (01/12), aprovados pelo dono: pausa, banimento e exclusão; quem está bloqueado pede a exclusão por `suporte@`, e o dono precisa responder. Revisão jurídica pendente.
- **Definir e traduzir (30/11, tarefa 1 de 8), no site e no APK v20:** Definir abre o Wikcionário; Traduzir abre o Google Tradutor no site e
  usa o ML Kit no Android (pt/en/es; baixa ~30 MB por idioma só após confirmar, inglês já vem; depois funciona offline). `PROCESS_TEXT` não aceita
  idioma de destino, por isso não foi usado. Só o texto selecionado sai do app (até 4 palavras para definir, 300 caracteres para traduzir); o
  contexto só adivinha o idioma no aparelho. PDF Original: uma palavra por vez, sem grifo; PDF digitalizado não tem texto. NÃO TESTADO: celular,
  ML Kit real (download e tradução) e sessão real no site. Como testar: segurar uma palavra → Definir / Traduzir; repetir em modo avião; no
  PDF, em Virar páginas (inclusive na primeira linha) e em rolagem; trocar Ajustes → Conforto → Traduzir para. Política 0.14
  (30/11) com o texto aprovado pelo dono (`LOOKUP_DISCLOSURE`, igual em "Privacidade e Dados"). FALTA: teste do dono no celular.
- **GitHub (30/11, autorizado pelo dono):** busca por segredos e bloqueio de envio ligados; um envio recusado por segredo nunca deve ser contornado.
- **Repositório público:** tudo o que vai para o GitHub pode ser lido por qualquer pessoa (30/11). Sem dados pessoais nem detalhes de falhas abertas.
- **Exportar grifos e notas (30/11, tarefa 5 de 8), gratuito; no site, APK NÃO:** sem migração, chave, serviço ou biblioteca nova; a
  Política não muda. FALTA (dono): roteiro no fim de `docs/context/reader.md` (NÃO TESTADO: celular, Notion, Obsidian e Readwise) e
  conferir as colunas em `readwise.io/import_bulk`, que pede login (CSV INFERIDO). Integração por API só documentada.
- **Livros do aparelho e coleções (30/11, tarefa 4 de 8), no APK v21; coleções e grupos também no site.** Sem migração.
  FALTA (dono): roteiro no celular (`docs/context/importacao-ocr.md` §4.1; NÃO TESTADO num Android). Textos legais 0.15 (30/11), com a
  frase da lista de pastas aprovada pelo dono em "Privacidade e Dados". Como testar no site: Biblioteca → ⋯ → Coleções → Nova coleção; Recentes → Agrupar.
- **Sincronização entre aparelhos (30/11, tarefa 3 de 8), no site e no APK v21:** regras, limites e roteiro em `docs/context/biblioteca-sync.md` §6.0.
  Só o aparelho com a versão nova segue as regras novas. FALTA (dono): fazer o roteiro real com uma conta de teste (NÃO TESTADO: celular, conta e
  Supabase reais; BUG 02 aberto). **Diário:** sincronização LIGADA em 03/12 (decisão B2 do dono): Política 0.20 aprovada, `20261130120000` aplicada
  (ledger `20261203115858`; RLS sem acesso direto, só a função para contas logadas), `READING_SESSIONS_SYNC_ENABLED = true`. NÃO TESTADO com conta real.
- **Revisão das conversões (02/12, pedido do dono: tudo importa certo, leitura fácil, espaços e símbolos corretos):** a mesma frase difícil (acentos, aspas,
  travessões, símbolos, emoji, espaço fixo) sai igual em TXT (UTF-8, BOM, UTF-16, Windows-1252), FB2, DOCX e MOBI. Corrigido: UTF-8 com um byte solto estragava todos os
  acentos; TXT: palavra partida no fim da linha, "--" → travessão, _itálico_; DOCX: símbolos Symbol/Wingdings, maiúsculas do Word, quebra de cena por linhas vazias,
  listas a) e I., hífen inseparável. Só no site até um APK novo. NÃO TESTADO: livros reais do dono e celular. CBZ não tem texto (fica como imagens).
- **Outros formatos de livro (30/11, tarefa 2 de 8), no site e no APK v21:** sem migração, chave, serviço ou biblioteca nova (JSZip, cheerio e
  pdf-lib, MIT; o leitor de MOBI/AZW3 é próprio). O arquivo original não é guardado: a conta recebe o EPUB ou PDF convertido. DRM recusado com aviso.
  Limite da conversão: 150 MB no Android, 300 MB no site. CBZ: só progresso, marcador e zoom; **nunca usar `embedPng` do pdf-lib** (laço
  infinito com PNG danificado). PENDENTE: CBR (a biblioteca usa WebAssembly e o código UnRAR tem licença própria; CBR que é ZIP abre), DJVU
  (DjVu.js é GPL v2+). Textos públicos sobre formatos aprovados e atualizados em 01/12 (landing, legais 0.16, beta, modelos de e-mail, ficha da Play e guia de boas-vindas, com o mesmo id; no Android, o guia só num APK novo); FALTA, com
  autorização, colar o convite no painel do Supabase. Fora da conversão: fontes embutidas, áudio/vídeo, MOBI só de imagens. NÃO TESTADO: celular (memória, seletor, WebP), conta real,
  pasta real do Drive. Como testar: Biblioteca → + → Importar arquivo com cada formato; ler, grifar, sair e voltar; importar o mesmo arquivo de novo
  (aviso de duplicado); no Drive, tocar em Atualizar na fonte.
- **Tema na conta (02/12):** texto da Política 0.19 aprovado pelo dono em 02/12 (item novo na seção 2; seção 3: o tema do app acompanha a conta) e aplicado. NÃO TESTADO: conta e
  servidor reais, Android. Limite: outro aparelho só recebe o tema novo ao abrir a conta ou quando ela é atualizada (acesso renovado).
- **Admin, melhorias pedidas (30/11):** o dono não listou ajustes; em 02/12 escolheu "Configurações valendo" e autorizou a função no banco. Valem: aviso de manutenção e de política (faixas no topo das abas), versão mínima do
  APK (número do APK, só aviso, nunca no site) e Comunidade ligada/desligada; as outras configurações dizem "Sem efeito no app". No celular, só a partir do próximo APK. Ainda em aberto: falhas nas Métricas (histórico do armazenamento feito em 03/12). **Código do autenticador desligado (02/12, pedido do dono: "tira por enquanto, mais pra frente vemos"):**
  o servidor não exige mais o código nas alterações do Admin; sessão, permissão, auditoria e limites continuam. Voltar a exigir: recriar `recent_mfa()` (ver `docs/context/biblioteca-sync.md`). **Código do autenticador (TOTP), 01/12:** o dono pediu para remover por não
  conseguir validar; a captura indicava a chave colada no campo do código (INFERIDO), e ele escolheu manter a proteção e facilitar. QR code do próprio Supabase (sem biblioteca nem
  serviço novo), chave escondida, campo só de números e recomeço que apaga só as configurações pela metade. No ar em `a97f5d6`. **As regras do servidor não mudaram.** FALTA (dono): tocar em "Começar de
  novo" (a chave da captura, se ainda pendente, deixa de valer) e confirmar um código real. NÃO TESTADO: conta, sessão e aplicativo reais, e Android. Autenticador perdido: só no
  painel do Supabase. **02/12, pedido do dono ("colar quando precisar"):** colar a chave longa no campo; o código sai dela no aparelho (`totp.ts`), a chave não aparece, não é
  guardada e é apagada antes da resposta. Na prática vira uma senha fixa do Admin: guardar em gerenciador de senhas e não usar a chave da captura. Servidor sem mudança.
- **Comunidade (30/11, tarefa 6 de 8), telas e moderação LIGADAS no código; APK NÃO:** redesign, fila de denúncias, denúncia de clube,
  prévia do convite e situação da conta, com a migration aplicada e conferida (`docs/context/community-estudo.md` §13.4). FALTA (dono), antes
  de divulgar: o roteiro da §13.4 com contas de teste e o próprio TOTP (NÃO TESTADO: sessões reais e celular). Depois: editar clube.
- **Leitura em conjunto (tarefa 8 de 8), LIGADA em 01/12; APK NÃO:** progresso no clube só com permissão e saída de quem cuida do clube (o membro ativo mais antigo
  assume, sem aviso). `20261201120000` aplicada e conferida, com autorização do dono, e textos 0.17 aprovados por ele (revisão jurídica pendente). Teste com duas
  contas artificiais, num servidor local, em `verify:publish` e no CI. FALTA (dono): roteiro da §13.5 de `docs/context/community-estudo.md` com contas de teste.
  NÃO TESTADO: contas e sessões reais e celular. Apps antigos (v21) mostram "não começou" para quem não permitiu.
- **"Abrir com" para TXT, FB2, DOCX, MOBI, AZW3 e CBZ (30/11), no código; APK NÃO:** FALTA (dono): pedir o APK e fazer o roteiro no fim de
  `docs/context/importacao-ocr.md` (NÃO TESTADO em celular). Com tipo genérico, o Aldus não aparece: usar Importar arquivo.
- **Leitor no PC (30/11, tarefa 7 de 8), só no site:** feito e testado no Chromium, sem mudar o Android nem o celular. FALTA (dono): roteiro no fim de
  `docs/context/reader.md` (Firefox 142 e WebKit 26 testados em 01/12: EPUB, atalhos e roda do mouse passaram; falhas de PDF corrigidas no site, ver PDF WEB 01 e 02. NÃO TESTADO: mouse e trackpad físicos, leitor de tela, Safari real e conta real). Fora: lista de resultados da busca.
  Achados à parte em BUGS_ATUAIS: REFLOW 03 (corrigido no código em 01/12) e GRIFO 03.
- **Aparelho (precisa de celular no cabo):** v13–v18 e a landing nunca vistas num celular; Drive não traz livros soltos fora de
  subpastas (não são atalhos; precisa de log); tocar na aba Biblioteca não volta ao topo no Android (`useScrollToTop` não rola).
- **Decisões do dono (30/11, por cards):** Comunidade e textos 0.15 no site em `0952367` (CI 46508414577, 159/159). Controlador da LGPD: o dono conferiu e disse que é definitivo; diário entre aparelhos continua
  DESLIGADO; nenhum APK novo até pedir; Skoob e leitor de ISBN: não fazer; Comunidade: moderar (ligada). Frase das pastas: nos textos legais 0.15.
  Tarefa 7 e "Abrir com" para os formatos novos: feitos (CBR e DJVU ficam de fora). Em 01/12: Termos e textos dos formatos
  aprovados; leva 2 enviada; Web Analytics da Cloudflare desligado; alertas das bibliotecas: o dono autorizou publicar as três correções (de 10 alertas para 3 moderados, de
  ferramentas de montagem; sem trocar o expo-router; Android só num APK novo). O `npm audit` pode mudar sem mudança no código. Em aberto: página de instruções e convite do beta; conta Android de
  distribuição limitada.
- **Planejado, sem pedido:** encaixe lateral que estreita a página no PC (exige redimensionar preservando a posição); catálogo A4/B3/D.
- **Bibliotecas da pasta principal atualizadas (01/12, `npm ci` autorizado pelo dono):** 774/774 versões iguais às do `package-lock.json`, e `verify:publish` completo
  nela (162/162). Depois de mudar o `package-lock.json`, rodar `npm ci` de novo antes de um APK. Se só `email-templates` falhar nesta pasta, veja se a troca de
  branch pôs CRLF nos modelos (`git ls-files --eol supabase/templates`); `node scripts/write-email-templates.cjs` os grava de novo com LF.
- **PDF no Firefox 142 e Leitura Livre no WebKit 26 (PDF WEB 01 e 02, 01/12):** corrigido e no ar em `e33c02f`, só no site. NÃO TESTADO: Firefox atual e Safari real.
- **Leitura Livre (01/12), revisão pedida pelo dono (rápida, sem perder imagens e o mais precisa possível):** texto (REFLOW 04 a 06) e imagens (PDF WEB 03, segunda parte)
  corrigidos e no ar em `0adfbee`; o texto e a montagem também mudam no Android, só num APK novo. Negrito e itálico: no ar em `0af0fe8`, só no site. FALTA: fórmulas, letra capitular, tabelas como tabela e PDF WEB 04; testar
  PDFs reais, OCR, Android, Firefox e Safari. Refazer os PDFs já preparados: decisão em aberto (o dono cancelou "manter como estão"). Versão 12 mantida.
- **Leitura em voz alta REMOVIDA (01/12, pedido do dono):** saíram o botão, o aviso, o teste e o `expo-speech`; no ar em `8d7de96` (conferido no site), com autorização do dono. No Android, só
  num APK novo (o v21 ainda tem a função). A ficha da Play (rascunho) não cita mais a função (frase aprovada pelo dono).
- Bugs ativos e bloqueios externos (PDF WEB 04, BUG 02, 03, 06, 08, 13, INSTALAÇÃO 01, GRIFO 01, GRIFO 03, REFLOW 03; falta testar com conta real: BUG 11): ver BUGS_ATUAIS.md.

## 8. Regras de proteção (resumo; completo em AGENTS.md)

- Git: preservar o que não é seu; sem reset/clean/stash/force push; stage por caminho.
- Rotina de entrega autorizada pelo dono (19/11): versionCode +1, `npm run build:apk:archive`, cópia em `G:\Meu Drive\Aldus APK`,
  varredura de segredos, push (o push em `main` publica o site na Cloudflare). Mudança só do site dispensa APK. Migrations, Auth, RLS e painéis remotos: só com pedido.
- Aparelho: não desinstalar, não limpar dados, não reduzir versionCode, não instalar assinatura incompatível por cima.
- Segredos: não ler `.env*` (só nomes de chave), keystores nem a senha da chave; nunca digitar senha/código; sem valores no chat/Git.

## 9. Log (mais recente primeiro; máx. 5 entradas de até 3 linhas)

- **14/12** — PDF no Android: o arquivo vai em pedaços para a WebView, sem pdf-lib nem o PDF inteiro no JS (M13); sem internet, o aviso
  diz isso e tem "Tentar de novo" (M36, parcial: o pdf.js ainda vem do cdnjs). Componentes reais exercitados no Chromium. Android NÃO TESTADO.
- **14/12** — Sobra do B2: Exportar ganhou a planilha do tempo de leitura (CSV por dia e livro), com atalho nas Estatísticas. Vista no
  site com conta e sessões fictícias (390, 320 e 1280 px), com o arquivo baixado e conferido. Excel e Android NÃO TESTADOS. Sem push.
- **14/12** — Texto ampliado (sobra do C1): o título desenhado na capa, o "✓" da seleção, o número do sino e as iniciais saíam da forma
  no Android. Medidas a 200% no site (15 telas sem rolagem lateral); o efeito no Android vem do código, NÃO TESTADO. Sem push.
- **14/12** — Plano Bitlab, Onda 3, C3: aba Operação do Admin, só contadores com atalho; servidor e permissões sem mudança.
  Vista no site com Admin fictício (1440 e 390 px). Ondas 1 a 3 completas no código. Sem push.
- **14/12** — Plano Bitlab, Onda 3, C4: dicas por tela com os textos aprovados pelo dono; Primeiros passos usa o mesmo cartão.
  Visto no site com conta fictícia (390 e 1280 px). Sem push; Android NÃO TESTADO.
