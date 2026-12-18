# Community, Flashcards/Battle e comunidade futura

> Módulo de referência. Ler somente quando Community, Estudo ou Battle estiver no escopo.
> Texto preservado do PROJECT_CONTEXT.md original (2192 linhas, escrito pelo Codex), movido sem reescrita em 06/11/2026. Trate como hipótese: confira Git/código antes de confiar. O estado atual e as pendências estão em [PROJECT_CONTEXT.md](../../PROJECT_CONTEXT.md).

## 11. Community

Community v0.1 preservada em src/community/ e app/community/, entrada em Ajustes.
Modelos: LiteraryProfile, ReadingStats, ReadingActivity, LiteraryLevel, Achievement,
Progression e contratos Follow, BookClub, DiscussionThread, CommunityPost/Comment/spoilers.
Home/perfil/editor/meta/timeline/prévia de privacidade e foundations de clubes/fóruns/pessoas
existem. Empty states não representam rede social publicada; não iniciar Etapa 2 implicitamente.

LocalCommunityRepository: chave @aldus/community.v1:<userId codificado>, revisão,
serialização v1, filas por storage/conta, corrupção/falha preservando dados. Web exige
Web Locks para escrita entre abas; Native usa AsyncStorage/fila. Provider esconde resultado
de outra identidade e usa Auth apenas na borda; domínio/application não dependem de Supabase.

LegacyReadingDataSource é somente leitura e continua declarando scope=device/userId=null,
com inclusão opt-in por conta e desligada por padrão. Repository da Library ser account-scoped
não autoriza inventar histórico medido. Ausente é null, não zero; última página não é páginas
lidas e última abertura não é sessão. Interrompido não significa abandonado. Sem data real,
occurredAt=null. Não inferir gêneros/tempo/streak/conclusões anuais.

Progressão interna: início 10, conclusão 100, dia medido 5; chaves semânticas impedem pontos
duplicados em refresh/toggle. Releitura exige identidade confiável do evento, não UUID da UI.
Perfil privado por padrão. FOLLOWERS falha fechado sem relação verificada. PUBLIC é prévia local,
não publicação real. XP local não é pontuação autoritativa para enviar ao servidor.

Migration 202610130001_community_foundation.sql prepara profiles/stats/activities/awards/
achievements com auth.users, owner e privacidade. Derivados não aceitam escrita cliente;
atividade pública exige perfil público. Testada em PostgreSQL/PGlite local, não aplicada
remotamente. Não existe SupabaseCommunityRepository nesta entrega. Social graph depende
de servidor/eventos confiáveis, sync/conflitos e testes A/B/anon antes de habilitar publicação.

## 12. Flashcards

Termos da UI: deck/decks e flashcard/flashcards. Editor completo: deck, título centralizado,
afirmação multilinha, true/false explícito, explicação no verso e imagem/desenho opcionais;
frente sem gabarito, verso após resposta, sem área vazia quando não há visual.
Criação/edição preserva rascunho em falha, previne toque duplicado e confirma saída alterada.
PNG/JPEG/WebP até 3 MB; desenho local com traço/apagar/desfazer/limpar e limite 2.500 pontos.
Título até 240, afirmação 20.000, explicação 30.000 caracteres; não definir gabarito silencioso.

| Resposta | Julgamento | Confiança | Acerto / erro |
| --- | --- | --- | --- |
| XX | Falso | Alta | +10 / -10 |
| X | Falso | Baixa | +5 / -5 |
| ✓ | Verdadeiro | Baixa | +5 / -5 |
| ✓✓ | Verdadeiro | Alta | +10 / -10 |

Zero inicial, negativos permitidos, verde=acerto e vermelho=erro, inclusive gabarito falso.
Mesma regra versionada no Study e Battle; sem bônus/cronômetro. Resposta/avanço e conteúdo
congelado são duráveis/idempotentes antes de revelar. Resumo mostra pontos/acertos/erros/
explicações; retomar não reinicia a sessão. SRS SM-2 existente é preservado, separado do placar.

Persistência por conta @kindle/flashcards.v1:<UUID>, SQLite kv-store kindle-flashcards.db
no Native e IndexedDB kindle-flashcards/snapshots na Web. Migração copia legado da mesma
conta sem apagá-lo/sobrescrever o novo. Quota falha explicitamente; oncomplete confirma Web.
Tipos (07/12/2026, Estudo 2.0 fase 1): `kind` = `question` | `cloze` | `true-false` | `multiple-choice`; sem `kind` é V/F (tudo o que já
existia), por isso não houve migração nem chave nova. Pergunta e lacuna: "Mostrar resposta" só vira a ficha na tela (nada gravado) e
a autoavaliação (Não lembrei / Lembrei em parte / Lembrei com esforço / Lembrei fácil = notas 1–4) é a resposta gravada, sem pontos.
Alternativas (2–5, embaralhadas uma vez por sessão e guardadas): escolher e confirmar "Tenho certeza" (±10) ou "Talvez" (±5), a
mesma regra versionada. Lacuna: até 2.000 caracteres e 20 trechos, marcados por toque nas palavras. Tipo desconhecido fica fora do
estudo. Batalha só recebe V/F (`isBattleReadyFlashcard`). Cartões incompletos exigem revisão antes de uso. Geração local por capítulos/grifos cria
rascunhos editáveis com origem, sem IA remota/gabarito inventado. Origem exata pelo Reader,
Anki e sync de cartões/revisões ainda são evoluções, não parte do engine da Library.

Batalha: cliente Supabase e RPC public.flashcard_battle(action,payload), auth.uid,
schema flashcard_private, snapshots/filas/gabaritos privados e pontuação no servidor.
N=3/5/10/15; dois usuários distintos escolhem decks suficientes e confirmam.
A fornece N para B e B fornece N para A, sorteio sem repetição e sem mudar propriedade.
Cada um avança independentemente; primeiro a terminar espera; maior pontuação vence, empate
por igualdade. Sem derrota por desconexão, expiração ou abandono presumido.
Retomada consulta partida; polling de 3s só na tela ativa/foreground. Deck de batalha até
500 cartões/16 MB; gabarito/explicação não são enviados antes da resposta aceita.

Cliente Battle congela UUID/epoch/JWT para toda operação upload→join, usa HTTP autenticado
com cancelamento ao trocar conta e rejeita resposta A→B→A. UI remonta somente o conteúdo
da batalha ao mudar UUID e ignora load/resultado após blur. Não altera estudo/SRS local.
Testes test-battle-account.cjs e PostgreSQL real test-flashcard-battles.cjs não equivalem
a duas sessões Supabase autenticadas independentes.

Migration 202610090001_flashcard_battles.sql e supabase/tests/flashcard_battles_manual.sql
passaram historicamente em PostgreSQL isolado; usuário informou deploy real como versão
20261015144958=flashcard_battles. Não reaplicar. Duas sessões reais continuam pendentes.
Verificar Auth/ledger antes de aplicar. O projeto doador C:/Flashcards não é o backend do Aldus:
JWT distinto, gateway com isCorrect do cliente e regras de HP/velocidade não são reutilizados.
Nenhuma geração por IA/cobrança/serviço doador deve ser anunciada como concluída.

### 12.1 Estudo 2.0 — plano em três etapas (07/12/2026; planejamento, nada implementado)

Pedido do dono (07/12): aprimorar a parte educacional, em três etapas: funcionalidades (necessárias, importantes, legais),
design (inteligente, bonito e fácil de usar) e plano de implementação. Pesquisa: Anki/FSRS, Readwise Mastery, Kindle
Vocabulary Builder, Quizlet Learn, Brainscape, Google Classroom, Árvore e Elefante Letrado, ML Kit GenAI e IA embutida do Chrome,
evidência sobre prática de recuperação e espaçamento, e o guia de prompts de Andy Matuschak.

**Ponto de partida (código em 07/12).** Existe: grifos e notas, exportar (Markdown, CSV do Readwise, Word, PDF), definir e
traduzir palavra, decks com cartão só Verdadeiro/Falso (afirmação, explicação, imagem ou desenho), placar XX/X/✓/✓✓, SM-2,
"Para revisar hoje", histórico de 4 semanas, "os que você mais erra", lembrete diário (Android), "Gerar do livro" (frases do
capítulo com pergunta fixa, sem IA), Batalha 1×1, leituras de vestibular, Diário/meta/estatísticas e Turmas (livros, painel só
com números, decks V/F, campeonatos). Falta: decks só no aparelho (sem sincronizar), um único tipo de cartão, grifo que não vira
cartão em um toque, cartão que não volta ao trecho, importar/exportar decks, guardar o vocabulário consultado, e um Estudo
organizado por livro (hoje é por deck).

**Base pedagógica.** O ciclo é ler → marcar → perguntar-se → revisar no tempo certo → voltar ao texto. A evidência mais forte é
para testar-se (prática de recuperação) e espaçar as revisões; intercalar é condicional. Um cartão = uma ideia, com contexto
próprio e resposta que se consegue dar (Matuschak). Pergunta e resposta tende a gerar mais compreensão que lacuna; lacuna é
mais rápida de criar. Por isso o Aldus oferece os dois, partindo do grifo.

#### Etapa 1 — Funcionalidades

Necessárias (sem elas o ciclo não fecha):
- **N1 Do grifo ao cartão:** ação "Estudar" no pop-up do grifo; o cartão guarda livro, capítulo e trecho, e "Ver no livro" volta
  ao trecho (âncora `missing`/`ambiguous` mostra aviso, nunca navega calada).
- **N2 Tipos de cartão:** Pergunta e resposta; Lacuna (tocar nas palavras do trecho para escondê-las); Verdadeiro/Falso (atual);
  Múltipla escolha (2 a 5 alternativas). Pontos só onde há gabarito objetivo (V/F e múltipla escolha); pergunta e lacuna usam
  autoavaliação e alimentam só a repetição espaçada. Placar versionado e regras do §12 preservados.
- **N3 Hoje:** uma fila única com o que vence em todos os decks, limite diário ajustável, sessão retomável; tempo estimado só
  a partir de revisões medidas.
- **N4 Caderno do livro:** por livro e capítulo, grifos, notas, cartões e vocabulário, com "o capítulo em uma frase" escrito
  pelo leitor; exporta pelos formatos que já existem.
- **N5 Sincronizar decks, cartões e revisões** entre aparelhos pela conta (hoje ficam só no aparelho). O conteúdo dos cartões
  passa a sair do aparelho: decisão do dono e Política antes.
- **N6 Importar e exportar** decks em CSV (planilha, Anki, Quizlet); exportar `.apkg` depois.

Importantes:
- **I1 Vocabulário:** palavras consultadas em "Definir" ficam com a frase do livro (desligável) e viram cartão em um toque.
- **I2 FSRS** no lugar do SM-2 (código aberto, no Anki desde 23.10; o benchmark do próprio projeto indica menos revisões para a
  mesma retenção), migrando o histórico; o placar segue separado.
- **I3 Fim de capítulo:** faixa discreta (nunca modal) para revisar os cartões novos do capítulo; nas turmas, perguntas do
  professor por capítulo (localizar, inferir, interpretar) com acertos agregados.
- **I4 Tarefas na turma:** "ler capítulos 1 a 3 até tal dia" + deck + perguntas; o aluno vê em "Para fazer"; o painel continua só
  com números (nunca o trecho grifado).
- **I5 Simulado de vestibular:** sessão de múltipla escolha a partir dos decks da obra, cronômetro opcional, sem ranking.
- **I6 Decks prontos das leituras obrigatórias** em domínio público, escritos por pessoas (dono, professores convidados), com fonte.

Legais (depois):
- **L1 Sugestões de perguntas por IA no aparelho** (Gemini Nano pelo ML Kit GenAI em Android compatível; IA embutida do Chrome no
  computador): sempre rascunho editável, nada sai do aparelho; sem aparelho compatível, o recurso não aparece. Decisão do dono.
- **L2 Personagens e conceitos:** fichas do leitor ligadas a trechos (literatura de vestibular).
- **L3 Oclusão de imagem** em PDF (esconder partes de um diagrama).
- **L4 Deck do clube** na Comunidade.
- **L5 Resumo semanal de estudo** privado, só medidas reais e ocultável.
- **L6 Campeonatos de turma** com múltipla escolha e perguntas de capítulo.

Fora, pelas regras do dono: ranking ou comparação fora das turmas, sequência punitiva, leitura em voz alta, envio de livro a IA
externa sem pedido explícito, número sem medição.

#### Etapa 2 — Design

- **Fácil:** uma ação principal por tela; do grifo ao cartão em até três toques; estado vazio que ensina o próximo passo; nomes
  simples ("Revisar", "Estudar este trecho", "Caderno", "Ver no livro").
- **Inteligente:** o app escolhe o próximo passo e diz por quê ("volta hoje porque você errou na terça"); sugere transformar
  grifos sem cartão; começa por reconhecer (múltipla escolha) e passa a lembrar sozinho (pergunta aberta) conforme acerta.
- **Bonito:** literário e calmo; a ficha de estudo usa o papel e a tipografia do leitor, a capa marca o livro; virada curta da
  ficha (respeita "reduzir movimento"); sem confete nem medalhas.

Aba Estudo, de cima para baixo: **Hoje** (quantos vencem e "Revisar") → **Seus livros** (cadernos com o que revisar em cada um) →
**Turmas** ("Para fazer") → **Vestibular** → **Decks e ferramentas** (Batalha, Importar/Exportar, Gerar).
Telas-chave: Hoje; folha "Estudar este trecho" no leitor (tipo em botões, lacuna por toque, prévia); revisão (ficha grande,
resposta embaixo, quatro botões no alcance do polegar, "Ver no livro"); Caderno do livro; faixa de fim de capítulo.
Acessibilidade: 320 px e texto a 200%, leitor de tela lê frente e depois verso, sem cronômetro por padrão, alvos de 44 px,
contraste AA nas seis paletas e no escuro.

#### Etapa 3 — Plano de implementação (P/M/G)

- **Fase 0 — decisões do dono:** pontuação só em V/F e múltipla escolha; sincronizar decks (Política); FSRS como padrão; IA no
  aparelho; dependências novas (`ts-fsrs`, biblioteca de `.apkg`).
- **Fase 1 (M) Cartão v2 — FEITA em 07/12:** tipos no domínio, editor com tipos, revisão por tipo, placar só nos objetivos.
  Diferença do plano: sem armazenamento v2 — o `kind` é opcional e ausente = V/F, então nada migra (ver §12). `test-flashcard-kinds`;
  capturas em 320/390 px e 568 px de altura. NÃO TESTADO: Android (só num APK novo).
- **Fase 2 (M) Do grifo ao cartão — FEITA em 07/12:** "Estudar" no pop-up do trecho (EPUB e Leitura Livre) e "Criar flashcard" do
  grifo abrem o editor com o trecho como lacuna (acima de 2.000 caracteres, pergunta com o trecho como resposta), origem com a âncora
  (`FlashcardSource.anchor`) e o deck "Grifos: livro", criado só ao salvar (nova tentativa não duplica). Sai o V/F automático
  "representa fielmente" do grifo; o mesmo trecho pode gerar mais de um cartão (lacunas diferentes). "Ver no livro" no verso: pedido
  só na memória (`readerJump`), o leitor vai ao trecho depois de restaurar a posição salva, pelo mesmo caminho do painel; `missing` e
  `ambiguous` avisam e não movem. Cartões antigos (sem âncora) ficam sem o botão. Lacuna por toque direto no texto do leitor ficou no
  editor (toque nas palavras), não no documento. Composer montado só quando aberto. NÃO TESTADO: Android.
- **Fase 3 (M) Hoje e Caderno do livro:** fila entre decks, limite diário, sessão retomável; caderno por capítulo.
  **Hoje — FEITO em 07/12** (`dom/study/todayQueue.ts`, rota `/study/today`): vence "hoje" o que vence até o fim do dia local, em
  qualquer deck, atrasados primeiro; o limite (10/20/30/50/100, padrão 20, gravado no snapshot como `dailyLimit`) conta as revisões
  do dia em qualquer deck; passar dele é "Revisar mais", botão secundário. Sessão `@hoje` com `dayKey`: retomada no mesmo dia e
  refeita no seguinte (as respostas já viraram revisões). Linha "deck · porquê" a partir da última revisão gravada. Cada resposta
  grava o tempo medido na tela (`durationMs`; antes era 0); a estimativa usa a mediana das últimas 30 medidas de 1 s a 5 min e só
  aparece com 10 ou mais. Com `?bookId=`, fila só de um livro (origem ou deck ligado), sem limite.
  **Caderno do livro — FEITO em 07/12** (`dom/study/bookNotebook.ts`, rota `/notebook/[id]`): seções pela ordem dos capítulos
  guardados (fora da lista, pela primeira anotação; "Sem capítulo" por último), trechos na ordem do texto, flashcards do livro,
  frase do capítulo (`chapterSentences`, 300 caracteres, vazia apaga); exporta pelo modal existente; desde 14/12, com as
  frases dos capítulos antes dos grifos (menos no CSV do Readwise e em Exportar tudo). Vocabulário entra na fase 5. NÃO TESTADO: Android.
- **Fase 4 (P) Importar e exportar CSV.** FEITA em 14/12: a planilha do Aldus guarda os quatro tipos e volta igual (lacuna com a marca `{{c1::…}}` do
  Anki); o texto por tabulação leva só frente e verso ao Anki e ao Quizlet. A entrada aceita os dois e tabelas de duas colunas, com revisão,
  repetidos e linhas ruins contados, até 2.000 por arquivo. Não vão nem vêm desenhos, imagens, sons e datas de revisão; `.apkg` não é aceito.
- **Fase 5 (P) Vocabulário.** FEITA em 14/12: Definir guarda a palavra com a frase inteira do livro (o documento do leitor a manda na captura; no PDF
  Original sai do texto em volta, e só quando a palavra aparece uma vez nele), depois de abrir o dicionário e sem atrapalhar se a gravação falhar.
  Repetida no mesmo livro conta em vez de duplicar; até 2.000, saindo a mais antiga. Desligável na própria tela. O flashcard é a lacuna da palavra na
  frase, no deck do livro; a definição não passa pelo app e não é inventada. Traduzir não guarda. Fica no estudo da conta, só neste aparelho.
- **Fase 6 (G) Sincronizar decks, cartões, revisões e vocabulário.** FEITA em 18/12 (decisões do dono: as figuras levam a imagem; edição nos
  dois aparelhos guarda as duas; Política 0.24 aprovada). Motor `data/library/StudySync.ts` com a regra `dom/study/studySync.ts`, rodado pelo
  coordenador da biblioteca depois do diário (e 20 s depois da última gravação no Estudo); tabelas `user_study_items` e `user_study_reviews` e a
  função `study_sync` (`20261218120000_study_sync.sql`, aplicada no banco em 18/12 como `20261218122028`), sem acesso direto, só a própria conta ativa. Vão decks, flashcards, palavras, fichas,
  frases de capítulo e ajustes (limite, agendador, Vocabulário pausado), cada um com a revisão do servidor (CAS); a sessão em andamento e o
  simulado ficam no aparelho. Revisões só se somam e a data do flashcard revisto é refeita pelo histórico todo (SM-2 desde o começo, ou FSRS):
  estudar nos dois aparelhos não conflita. Editado nos dois: fica a versão da conta e a deste aparelho vira cópia "(cópia deste aparelho)"
  (deck, flashcard, ficha); apagado lá e editado aqui também; palavra soma as consultas; frase de capítulo fica com a escrita por último; ajustes
  ficam com os da conta. Exclusão de deck, flashcard, palavra e ficha é permanente. Teto por conta: 30 MB (o que não cabe fica no aparelho, com
  aviso, e só é tentado de novo no dia seguinte), 60 mil itens, 500 mil revisões. Deck apagado lá com flashcard deste aparelho ainda não enviado (ou enviado antes de saber da exclusão) volta como cópia
  com esses flashcards, e nenhum fica sem deck (18/12). Limites: erro do servidor no Estudo fala do Estudo e o teto de itens tem aviso próprio (18/12); "Trazer para hoje" de um flashcard se perde se chegar revisão dele de outro aparelho; a cópia de deck leva só o nome.
- **Fase 7 (M) FSRS.** FEITA em 14/12: FSRS-5 escrito à mão (`dom/study/fsrs.ts`) da descrição pública, com os pesos padrão; nada treinado nem baixado.
  A memória não é gravada: sai do histórico de revisões, que já existe, e os campos do SM-2 seguem atualizados; trocar e voltar não perde nada. Notas 1 e
  2 contam como erro nos dois e voltam amanhã. A escolha fica em Hoje, com quantos vencem em 7 e 30 dias em cada um. O padrão continua o SM-2: o dono
  decidiu mantê-lo em 15/12 (o FSRS segue como opção em Hoje). Conferido contra as fórmulas, NÃO contra a implementação de referência.
- **Fase 8 (G) Turmas 2:** tarefas com prazo, perguntas de capítulo, múltipla escolha nos campeonatos; migration e, se mudar o
  que o professor vê, Política seção 12 e Termos item 16 antes.
- **Fase 9 (M) Simulado e decks prontos de vestibular.** Simulado FEITO em 14/12: alternativas e V/F, de um deck ou de todos, até 40, tempo opcional por
  questão; correção só no fim; um por conta, gravado a cada resposta, o relógio corre com o app fechado. Não grava revisão nem pontos; trazer os não
  acertados para hoje é um botão. Decks prontos: PENDENTE (conteúdo escrito por pessoas).
- **Fase 10 (G, opcional) Sugestões por IA no aparelho.**
- **Fase 11 (M cada) Personagens e conceitos; oclusão de imagem; deck do clube.** O dono pediu as duas primeiras em 15/12, só no aparelho.
  Personagens e conceitos FEITA em 15/12: fichas por livro (personagem ou conceito, nome, descrição do leitor e até 30 trechos grifados ligados),
  campo `entities` do estudo da conta (`dom/study/bookEntities.ts`), só neste aparelho; nome não repete no mesmo livro e tipo; até 200 por livro e
  2.000 no total. O flashcard da ficha é uma pergunta ("Quem é X em Livro?" ou "O que é “X” em Livro?") com a descrição como resposta, no deck do
  livro; sem descrição, não cria. Abre pelo Caderno, por Ferramentas e pela paleta. Ligar direto do pop-up do leitor ficou de fora, para não mexer no
  Reader. Capturas em 320/390 px, escuro e zoom 150% sem transbordar; Android NÃO TESTADO.
  Oclusão de imagem FEITA em 17/12: no PDF Original, Marcações → "Criar com esta página" abre o editor na página da leitura. Três passos: recortar (ou
  usar a página inteira), cobrir até 20 partes, pergunta (até 240 caracteres; padrão "O que está coberto na figura?") e nota no verso (até 2.000).
  A página é desenhada num canvas à parte pelo mesmo código no site e na WebView do Android (`dom/reader/pdfFigure.ts`; pedido e resposta por número,
  como a palavra sob o dedo): a página na tela, a posição e o zoom não mudam. O recorte vira JPEG de até 1.280 px e 900 mil caracteres, guardado uma
  vez no estudo da conta, só neste aparelho; até 40 cartões de figura e 12 milhões de caracteres por conta. Cartão `kind: "occlusion"`, autoavaliado
  (1 a 4): frente com as partes cobertas, verso com tudo à mostra e a nota. Na frente, o número fica no meio da parte coberta; no verso e no editor,
  fica fora da parte, num lugar livre (`figureBadgePositions`), porque dentro escondia o começo da resposta. Não vai em arquivo de deck (a imagem fica
  no aparelho; a exportação diz quantos ficaram de fora). Ensaios no Chromium com o pdf.js do site e com o 3.11.174 do APK: recorte, metades e página
  girada batem pixel a pixel com a página. Editor e cartão vistos no Chromium em 320/390 px, escuro e zoom 150%, sem transbordar. Android NÃO TESTADO.

Ordem: as fases 1 a 5 fecham o ciclo no aparelho sem servidor nem texto legal novo; a 6 vem depois por mexer em Política e banco;
a 8 depende dos tipos da fase 1. Cada fase: item em `verify-release-features`, `test-*.cjs` no crítico, capturas em 320/390 px;
Android NÃO TESTADO até um APK novo.

## 13. Comunidade futura

Sequência real: Social Graph/perfis públicos → feed → clubes/leitura conjunta → fóruns/
teorias/spoilers → desafios/achievements ampliados → moderação/denúncias/bloqueios.
Relações/verificações, acesso a clubes, autoria e eventos/XP devem ser autoritativos no servidor.
Sem criar followers/clubes/posts falsos, ativar FOLLOWERS ou enviar livros privados por padrão.

### 13.1 Plano de mercado — FASE 5a: leitura conjunta (planejamento, 11/11/2026; nada implementado)

Ideia: pessoas lendo o mesmo título no mesmo ritmo, com comentários que só aparecem para quem já passou daquele ponto. Cada pessoa
usa a **própria cópia**; o Aldus nunca envia, empresta ou hospeda o arquivo do livro para outra pessoa, e cópias com DRM de loja
podem não abrir no app (aviso obrigatório na entrada do clube). Sem ranking, sem "quem leu mais", sem comparação de ritmo.

- **Âncora entre edições:** posições do Reader (âncora EPUB, página do PDF, Leitura Livre) dependem do arquivo de cada um e não valem
  entre edições. Comentário e spoiler ancoram em **marcos do clube** (capítulo ou trecho combinado, p.ex. "até o fim do cap. 7"), e
  cada pessoa marca "cheguei ao marco" (ou o app sugere pelo título do capítulo do próprio arquivo, sem afirmar quando não reconhecer).
- **Ordem (a mesma do §13):** (1) grafo social e perfis públicos (**G**: `SupabaseCommunityRepository`, migration
  `202610130001` aplicada com autorização, RLS, testes A/B/anônimo); (2) clubes e participação (**G**: convite por link, dono,
  saída, exclusão, limite de membros; tudo autoritativo no servidor); (3) comentários ancorados em marco (**M/G**: visíveis só para
  membros que marcaram o marco; edição/exclusão pelo autor; nada de feed global); (4) moderação (**G**, pré-requisito para abrir a
  clubes públicos: denunciar, bloquear, remover, fila do dono, termos de conduta e canal legal). Clubes só por convite até (4) existir.
- **Dados e privacidade:** progresso compartilhado é só "marco N alcançado" com data, opt-in por clube; nunca porcentagem, tempo de
  leitura ou sessões medidas (FASE 2 continua só no aparelho). Sair do clube apaga as marcações dele no servidor.
- **Riscos:** spoiler por marco mal definido; conteúdo ilegal em comentário (moderação antes de abrir); pressão social (nada de
  lembretes de "você está atrasado"). Dependências remotas exigem autorização específica (schema/Auth/RLS).

A FASE 5b é a parte **local** disso, sem servidor: marcos de um livro, cartão-cronograma e "marco 2 de 3" (ver log do PROJECT_CONTEXT).

### 13.2 Etapa 2 — grafo social (12/11/2026; código pronto; servidor aplicado em 12/11, sem homologação autenticada)

- **Servidor** (`supabase/migrations/20261112120000_community_social_graph.sql`, depende de `202610060001` e `202610130001`): identidade do
  perfil publicado copiada da conta por trigger; `community_follows` (pending/accepted), `community_blocks`, `community_reports`; função
  `community_can_view(owner, privacy)` usada nas políticas de perfil e atividade; RPCs `community_find_reader`, `community_search_readers`,
  `community_follow`/`unfollow`, `community_respond_follow`, `community_remove_follower`, `community_list_follows`, `community_block`/
  `unblock`, `community_list_blocked`, `community_report`. Erros `community:<motivo>`. Nenhum grant de escrita nas três tabelas novas.
- **App**: `domain/social.ts` (tipos, validação do contrato, textos), `data/SupabaseCommunityGateway.ts`, telas `CommunityPeopleScreen` e
  `CommunityReaderScreen` (rotas `/community/people` e `/community/reader/[username]`). Publicar é ato explícito na tela Pessoas; salvar o
  perfil não publica. Só sai do aparelho: nome de exibição, @usuário, avatar, bio, favoritos, meta anual e privacidade.
- **Decisões**: sem contagem de seguidores, ranking ou comparação; busca só entre perfis públicos e em ordem alfabética; quem segue aparece
  para o seguido pelo @usuário da conta; bloqueio não avisa a pessoa; denúncia não é legível pelo cliente (tratamento manual via service role
  até existir painel no Admin). Atividades, estatísticas e XP continuam sem publicação (não há fonte confiável no servidor).
- **Servidor**: as duas migrations foram aplicadas em 12/11/2026 pelo editor SQL do painel (autorização do dono; evidência no log do
  PROJECT_CONTEXT). Não constam no ledger `supabase_migrations.schema_migrations`: quem usar CLI/conector depois deve tratá-las como já
  existentes, sem `db push`. Falta: conferir com duas contas reais (publicar, pedir para seguir, aceitar, bloquear, denunciar), publicar o
  app com o código novo e aprovar o texto de privacidade sobre o perfil publicado.
- **Próximo** (§13.1): clubes por convite e comentários ancorados em marco; moderação (fila de denúncias, termos de conduta) antes de clube público.

### 13.3 Etapa 3 — clubes e fóruns (16/11/2026; código pronto; servidor aplicado em 16/11, sem homologação autenticada)

- **Servidor** (`supabase/migrations/20261116120000_community_clubs_forums.sql`, depende das migrations de 13/10 e 12/11): tabelas
  `community_clubs`, `community_club_members`, `community_club_comments`, `community_threads`, `community_posts`,
  `community_content_reports`, com RLS ligado e **nenhum grant**: tudo por RPC `security definer` que responde só sobre quem chama
  (`community_create_club`, `join_club`, `leave_club`, `delete_club`, `list_my_clubs`, `club_detail`, `set_club_milestone`,
  `add_club_comment`, `list_club_comments`, `remove_club_comment`, `remove_club_member`, `regenerate_invite`, `create_thread`,
  `list_threads`, `thread_detail`, `add_post`, `remove_thread`, `remove_post`, `report_content`). Erros `community:<motivo>`
  (`text`, `milestone`, `owner`, `report`, `limit`, `target`, `query`). Limites contra abuso: 20 clubes por dono, 50 membros por clube, 30 comentários e 60 respostas por hora, 10 tópicos e 20 denúncias por dia.
- **Regras**: clube só por código de convite (gerar outro invalida o antigo); 2 a 12 marcos definidos por quem cria; cada membro marca até
  onde leu (só "marco N", nunca porcentagem ou tempo); comentário só sobre marco já alcançado e visível só a quem chegou nele; sair apaga a
  marcação e a participação (o dono não sai: exclui o clube); o dono remove membros e comentários e pode excluir o clube. Fóruns: tópicos e respostas de quem está na conta, com
  marcação de spoiler escondida até o toque; o autor remove o que escreveu. Sem contagens de
  membros, respostas ou curtidas; sem feed global; nenhum arquivo de livro passa pelo servidor (aviso de DRM no clube e no convite).
- **App**: `src/community/domain/clubs.ts` (tipos, validação do contrato, marcos, código de convite), `SupabaseCommunityGateway`
  (implementa `CommunityClubsGateway`), telas `CommunityClubsScreen`, `CommunityClubScreen`, `CommunityForumsScreen`,
  `CommunityThreadScreen` e `ContentReport` (rotas `/community/clubs`, `/community/club/[id]`, `/community/forums`, `/community/thread/[id]`).
- **Moderação**: denúncia de comentário, tópico ou resposta grava em `community_content_reports` (não legível pelo cliente); tratamento
  manual via service role até existir fila no Admin. Clube público continua fora até haver fila, termos de conduta e canal legal.
- **Servidor**: aplicada em 16/11/2026 pelo editor SQL do painel, conferida por SHA-256, catálogo e sonda REST anônima (evidência no log do
  PROJECT_CONTEXT). Fora do ledger `supabase_migrations.schema_migrations`, como as de 12/11: tratar como já existente, sem `db push`.
  Falta conferir com duas contas reais (criar clube, entrar pelo código, marcar marco, comentar, tópico com spoiler, denúncia).
  Testes: `test-community-clubs-schema` (PGlite, contas A/B/C/anon) e `test-community-clubs` (telas simuladas).

### 13.4 Redesign da Comunidade (30/11/2026, tarefa 6 de 8; proposta aprovada pelo dono)

Substitui as telas descritas em 13.2 e 13.3; as regras do servidor delas continuam valendo.

**Navegação:** todas as páginas ficam em `app/(tabs)/community/*`, com a barra principal visível e os mesmos endereços
(`/community/clubs` leva a `/community`). Clubes (inicial), Fóruns e Pessoas são abas; as outras páginas têm um só Voltar, com
`router.dismissTo(parent)`. O perfil aceita `from` só para páginas da Comunidade (`communityParent`). Pontos, meta e estatísticas ficam em
Meu perfil literário e não aparecem na prévia para outros. No PC, clubes e perfil usam duas colunas (pedido de 23/11).

**Clubes:** primeiro uso em três passos; criação em três etapas (2 a 12 trechos, "Parte N" editável, sem inventar capítulos), enviada só no fim.
O topo usa azul-noite e creme (`brand`); o resto segue o tema. Conversa: trecho atual aberto, anteriores recolhidos. "Trecho" é a parte
combinada pelo clube, não uma citação do livro. Mudar de trecho mostra o efeito e pede confirmação; os nomes dos próximos ficam ocultos.
A lista de membros não mostra o trecho de ninguém (o servidor ainda o envia, e versões antigas do app mostram).
**Fóruns:** título e texto com spoiler ficam ocultos até o toque; em tópicos e respostas novos, a opção começa ligada. Sem contagens.
**Segurança:** `SafetyMenu` ("⋯") em mensagens, membros e perfis: denunciar (sem motivo marcado), bloquear (não depende de perfil publicado) e
remover (com confirmação). Rascunhos ficam ao fechar a janela ou falhar o envio. Nada pede texto novo na Política.

**Servidor (APLICADO e LIGADO em 30/11, com autorização do dono):** `20261130180000_community_moderation.sql`, no ledger como
`20261130202233 community_moderation`; o cabeçalho do arquivo ainda diz "NÃO APLICADA" porque ele fica igual ao que foi aplicado. Antes,
48/48 funções iguais às do repositório e tabelas de clubes, tópicos, mensagens e denúncias vazias; depois, 54/54, RLS e permissões conferidas,
e sete chamadas sem login recusadas (401). `COMMUNITY_MODERATION_ENABLED = true` (`domain/serverFeatures.ts`); desligar a chave só esconde a
interface nova e não desfaz a migration (a situação da conta vale em qualquer versão do app).
- **Fila no Admin** (`AdminReports`, `src/admin/domain/reports.ts`, `aldus_community_reports_read` e `aldus_community_moderate`):
  `users.write` e TOTP recente para ler e decidir. Mostra só o item denunciado, motivo e detalhes; nunca quem denunciou. Ocultar, restaurar
  ou encerrar, com motivo, revisão, pedido repetível e auditoria sem o texto. Denúncia nova reabre o caso (`reviewed_through`).
  Item de quem é da administração: só o OWNER. Pessoa: pela conta, em Usuários. Item apagado de vez não é reconstruído.
- **Clube:** membros denunciam nome, descrição e trechos. Oculto, o clube fica indisponível para todos, sem apagar nada.
- **Convite:** mostra só clube e livro antes de entrar.
- **Situação da conta:** tópicos, respostas e comentários acompanham a conta do autor, sem apagar; o que a moderação ocultou continua
  oculto. O clube criado por uma conta pausada continua para os membros; se preciso, oculte o clube.
- **Ordem (passos 1 a 4 feitos em 30/11; falta o 5):** (1) o dono autoriza e aprova textos, se mudarem; (2) aplicar só esta migration pelo conector, conferindo antes as anteriores
  (as de 12/11 e 16/11 não estão no ledger; nunca `db push`); (3) conferir funções, permissões e recusa a anônimo; (4) ligar a chave num commit
  próprio e publicar; (5) homologar com contas de teste. Apps antigos seguem funcionando: nomes, parâmetros e permissões não mudam.

**Editar o clube (14/12, LIGADO):** `20261214180000_community_edit_club.sql` cria só `community_update_club`; nenhuma tabela ou função
que já existe muda. Só quem cuida do clube edita, em Sobre: livro, nome, combinado e nomes dos trechos. Trechos gravados não saem nem mudam
de número (o ponto de cada pessoa e os comentários usam o número); os novos entram no fim, até 12. Aplicada e conferida em
14/12 (histórico `20261214175645`). O caso denunciado mostra ao Admin o texto atual do clube.

**Limites:** um clube não pode ser transferido por escolha; a lista traz os 50 tópicos mais recentes e cada conversa até 500 mensagens; fechar a
página apaga rascunhos; sem aviso de mensagem nova. Os testes não comprovam contas, RLS gerenciada, teclado ou TalkBack.

**Roteiro (duas contas de teste, A e B; textos fictícios). NÃO TESTADO com contas reais nem em celular.**
1. A: Comunidade → Clubes. Primeiro uso com três passos; a barra principal continua visível em todas as páginas.
2. A: Criar um clube → livro e nome → 4 trechos (renomeie um) → revisão → Criar. Voltar leva aos clubes, não ao formulário.
3. A: Sobre → Copiar convite e Compartilhar convite. B: Tenho um convite → um código errado (aviso, e o texto fica) → o certo.
4. B: sem trecho marcado, não há conversa nem Comentar. Mudar meu trecho → o primeiro → confirme → comente.
5. A: Mudar meu trecho → os próximos aparecem como "Trecho N de 4". Escolha o último: o aviso fala em avançar vários. Cancele: nada
   muda. Avance um: só a conversa dele aparece. Volte um: ela some e nada é apagado.
6. Escreva um comentário, feche a janela e abra de novo. Em modo avião, tente publicar: o texto fica. Com internet, publique.
7. "⋯" do comentário de B: Denunciar (nenhum motivo marcado) e Remover (pede confirmação). Membros não mostra o trecho de ninguém. B, sem
   perfil publicado, pode ser bloqueado; as mensagens somem dos dois lados. Desbloqueie em Pessoas.
8. Fóruns: novo tópico com a opção de spoiler ligada. A outra conta vê "Tópico com spoiler"; toque em Mostrar título e abra. O título e o texto
   continuam ocultos na página até o toque. Repita com uma resposta.
9. Sobre → Gerar outro código (confirma; o antigo não entra). B: Sair do clube. A: Excluir o clube. Os dois pedem confirmação.
10. Abra no site um link direto de clube, tópico e perfil e toque em Voltar: clubes, fóruns e pessoas. Meu perfil literário mostra pontos e
    meta; a Prévia, não.
11. Android, só num APK novo: repita 2 a 9 com teclado aberto, botão Voltar do sistema, texto ampliado, celular deitado, tema escuro e TalkBack.
12. Servidor ligado desde 30/11: denuncie um comentário, um clube e um perfil. No Admin, confirme o TOTP e abra Denúncias:
    aparece só o item denunciado, sem quem denunciou. Oculte, restaure e encerre. Denuncie de novo: o caso reabre. Pause e reative a conta de
    teste: as mensagens somem e voltam, menos as ocultas pela moderação. Confira a Auditoria e as ações de conta de sempre.

### 13.5 Leitura em conjunto com duas contas (30/11/2026, tarefa 8 de 8)

**Teste:** `npm run test:reading-together:web`, depois do export e de `npm run setup:test-tools`. Usa Playwright (`playwright-core`, Apache-2.0, isolado em
`.expo`) com o Chrome instalado. A, B e Admin usam ao mesmo tempo navegadores separados e o formulário de login real. Faz duas rodadas seguidas
e para na primeira falha. Capturas em `.expo/reading-together-web`. Faz parte de `npm run verify:publish` e do CI.
- **Servidor local** (`scripts/reading-together-local.cjs`): PostgreSQL em memória (PGlite) com as migrations reais. Auth e REST são **simulados**, porque
  não há Docker nem Supabase local neste PC. O script não aceita endereço nem chave, e qualquer pedido para fora do computador reprova o teste.
- **Contas:** `leitor.a@teste.local` e `leitor.b@teste.local`, com senha aleatória só na memória. São criadas a cada rodada e apagadas no fim, mesmo
  quando o teste falha; depois, todas as colunas de todas as tabelas são conferidas. Nunca usa contas reais nem o projeto remoto.
- **Livro:** *Cinco Minutos* (José de Alencar, domínio público), que já vem no app. Cada pessoa lê a própria cópia no leitor real até o Capítulo II.
- **Roteiro:** A cria o clube com livro e trechos e passa o código; B vê o convite e entra; as duas leem e marcam o trecho; o progresso só
  aparece com permissão; B comenta no trecho seguinte e abre um tópico com spoiler, ocultos até A escolher ver; A responde e B recebe ao reabrir;
  B denuncia, e o Admin vê o comentário e o motivo, nunca quem denunciou; A sai e B continua com a conversa. Antes, confere o export como vai ao ar
  num servidor sem a migration.

**O que faltava:** (1) o servidor envia o trecho de todos os membros, a tela o esconde e não havia opção de permitir; (2) quem criou o clube não
podia sair, só excluir tudo.

**Migration `20261201120000_community_reading_together.sql`: APLICADA em 01/12/2026, com autorização do dono (ledger `20261201130533`). Chave
`COMMUNITY_READING_TOGETHER_ENABLED`: LIGADA, com os textos 0.17.** O cabeçalho do arquivo ainda diz "NÃO APLICADA" porque ele fica igual ao que foi
aplicado (mesmo MD5). Antes, 70/70 funções iguais às do projeto e nenhum clube, membro ou comentário; depois, 72/72, com colunas, gatilho, RLS e
permissões conferidos. Sem login: cinco funções e duas tabelas recusadas (401; a do gatilho nem é exposta, 404). Nenhuma conta real foi usada.
- **Progresso:** permissão por pessoa e por clube, desligada por padrão. Sem ela, o servidor envia 0 no lugar do trecho. O nome de um trecho que
  quem olha ainda não alcançou continua oculto. Versões antigas do app mostram "não começou" para quem não permitiu.
- **Saída:** o membro ativo mais antigo assume (contas pausadas não). Sem outro membro ativo, a saída é recusada; um clube ocultado pela moderação não
  passa adiante. Comentários e código do convite continuam iguais. `created_by` guarda quem criou: na fila de denúncias, é essa pessoa, e não
  quem cuida do clube agora, que aparece como autora do nome e da descrição. Sem a conta dela, o autor fica vazio.
- **Ordem seguida:** textos aprovados, migration conferida e aplicada, recusa sem login conferida; depois, textos e chave publicados juntos. Desligar a chave
  só esconde a interface; desfazer no servidor exige outra migration. A regra do progresso vale para todas as versões do app.

**Limites:** o marco é marcado à mão (o leitor não avisa o clube); não há aviso de mensagem nova (aparece ao reabrir ou voltar à página);
o convite é um código, não um convite direto; o livro é escolhido ao criar o clube e não muda. Quem sai não pode escolher quem assume.

**NÃO TESTADO:** Auth, API, RLS e TOTP reais; Sync do livro; internet instável; Firefox, Safari, leitor de tela e celular real.

**Roteiro manual (duas contas de teste do dono):** no site e no celular, siga os passos 1 a 10 e 12 da §13.4. No site (no celular, só
num APK novo): Membros → sem permissão, ninguém vê o trecho; ligue em B e confira em A; desligue. Com A e B no clube, A: Sobre → Sair do clube. B precisa
continuar com a conversa e ver "Cuida do clube". Use apenas livros e textos fictícios ou de domínio público e exclua as contas no fim.


### 13.6 Módulo Escolas: professor e aluno (planejamento, 03/12/2026; nada implementado)

**Pedido do dono (03/12):** uma "turma" estilo Google Classroom. O professor envia livros, vê a sala em lista e, por aluno, onde está, o
tempo de leitura e métricas; cria decks de flashcards, distribui e promove campeonatos. Plano gratuito para escolas públicas, também como
divulgação. Cobrança de escolas particulares e cursinhos só depois dos 50 primeiros usuários (decisão de monetização de 03/12).

**Decisões do dono (cards de 03/12):**
- **Professor:** só conta aprovada. A pessoa pede para ser professora e o dono aprova no Admin antes de criar turmas.
- **Idade:** turmas só para alunos de 13 anos ou mais; menores de 18 confirmam que o responsável sabe.
- **O que o professor vê de cada aluno:** onde está no livro da turma (porcentagem e capítulo), tempo de leitura nesse livro, acertos nos
  decks e posição nos campeonatos, e **se o aluno grifou e quantas vezes, nunca qual trecho** (nem o texto das notas).
- **Escola pública (plano grátis):** só a aprovação do dono, caso a caso, no Admin.
- **Livros da turma:** do acervo em domínio público do Aldus (e das leituras do vestibular) ou arquivo enviado pelo professor com a
  declaração de que tem direito de distribuí-lo à turma; o arquivo conta no espaço da turma.
- **Campeonatos:** os dois modos. (a) por período: o professor abre com um deck e um prazo, cada aluno joga quando puder, ranking no fim;
  (b) ao vivo em sala: todos ao mesmo tempo, o professor controla as perguntas.

**O que reaproveitar (inventário de 03/12):**
- Clubes (`20261116120000_community_clubs_forums.sql`): convite por código (`community_join_club`), papéis (`community_club_role`),
  marcos, comentários, saída e exclusão. A turma segue o mesmo desenho de convite e papéis, mas em tabelas próprias (a turma não é pública,
  não aparece na Comunidade e tem regras de menores).
- Leitura junto (`20261201120000_community_reading_together.sql`): progresso de cada membro no livro do clube com permissão explícita. É a
  base de "onde o aluno está"; na turma a permissão é condição de entrada (aceita ao entrar, explicada no convite).
- Sessões de leitura sincronizadas (`user_reading_sessions`, desde 03/12): o tempo por livro já existe por conta; a turma só agrega o do
  livro da turma, sem ler as sessões de outros livros.
- Grifos (`user_library_items`, tipo de grifo): a contagem por livro sai no servidor sem expor `quote` nem nota.
- Flashcards e Batalha (`202610090001_flashcard_battles.sql`, `flashcard_battle`): decks, itens e partidas. O campeonato por período
  reutiliza o deck e a pontuação (`scoring_rules`); o ao vivo precisa de sala em tempo real (Realtime do Supabase), que hoje não existe.
- Vestibular (`20261125120000_vestibular_readings.sql`): listas oficiais prontas para virar "livros da turma".
- Planos e cotas (`src/domain/saas`): o plano "Escola pública" entra no catálogo existente (sem cobrança) e a cota de espaço da turma
  usa a mesma conta de `storage.objects`.
- Admin: aprovação de professor e de escola pública como novas ações auditadas (`aldus_admin_change`), como pausar/banir contas.

**Papéis e permissões (proposta):**
- **Professor aprovado:** cria turmas, convida por código, escolhe livros e decks, abre campeonatos, vê o painel da turma.
- **Aluno:** entra por código, confirma idade (13+) e, se menor, que o responsável sabe; aceita compartilhar com o professor só os dados
  acima, só do livro e dos decks da turma; pode sair a qualquer momento (o professor deixa de ver tudo dele, inclusive o histórico).
- **Escola:** registro com nome, rede (pública/particular), cidade e responsável; uma escola pode ter vários professores. O plano grátis
  vale para as turmas da escola pública aprovada.
- **Admin (dono):** aprova professores e escolas públicas; vê só agregados (número de turmas e alunos), nunca o painel de uma turma.

**Riscos e regras:**
- **LGPD e menores:** dados de adolescentes exigem o melhor interesse e informação clara; o texto do convite, da Política e dos Termos
  muda (versão nova, aprovação do dono e revisão jurídica antes de abrir). Nada de anúncios, ranking público ou perfil público de aluno.
  O professor nunca vê e-mail do aluno; o aluno nunca vê dados de outro aluno fora do ranking do campeonato.
- **NÃO INVENTAR DADOS:** o painel mostra "sem leitura medida" quando o aluno não abriu o livro no Aldus; tempo só de sessões medidas;
  porcentagem só da posição sincronizada.
- **Direitos autorais:** a declaração do professor fica registrada (quem, quando, arquivo); denúncia de conteúdo remove o livro da turma.
  O arquivo nunca vai para a biblioteca pública nem para outras turmas.
- **Custo:** arquivos da turma contam num espaço da turma (limite por plano); o Supabase gratuito tem limite de armazenamento e de
  conexões em tempo real; o campeonato ao vivo é o item mais caro e o último da fila.

**Fatias (na ordem domínio → dados → composição → tela → teste; cada uma com sua migração, aplicada só com autorização):**
1. Pedido e aprovação de professor e de escola pública (tabelas, RPCs, ações no Admin, plano "Escola pública").
2. Turma: criar, convidar por código, entrar com idade e consentimento, sair, excluir (RLS, sem aparecer na Comunidade).
3. Livros da turma: do acervo e do vestibular; envio com declaração e cota da turma.
4. Painel do professor: lista da sala e ficha do aluno (posição, tempo, grifos contados), tudo agregado no servidor.
5. Decks da turma: o professor cria ou escolhe e distribui; o aluno estuda no Estudo de sempre.
6. Campeonato por período (ranking no fim, reaproveitando a pontuação da Batalha).
7. Campeonato ao vivo em sala (Realtime; teste de carga antes).
8. Textos legais (versão nova), convite e página "Para escolas", com aprovação do dono antes de publicar.

**Fatia 1 — FEITA no código em 03/12** (`20261203170000_school_teachers.sql`; `src/domain/schools`, `src/data/schools`, `app/schools/teacher.tsx`, Admin → Professores;
`test-school-teachers`). Migration aplicada (ledger `20261203164635`). Política 0.22 aprovada pelo dono em 03/12: "Para professores" ligado em Conta (`SCHOOLS_ENABLED = true`).
**Fatias 2 a 8 — FEITAS em 03–04/12** (`20261203190000_school_classes.sql`, aplicada, ledger `20261204101306`; `app/schools/*`, `dom/schools/classes.ts`,
`data/schools/SchoolClassRepository.ts`; `test-school-classes` no PGlite e `test-school-classes-ui`). Textos aprovados pelo dono em 03/12: Política 0.23 seção 12,
Termos item 16 (e o item 7 passou a citar o envio à turma; a seção 11 da Política aponta para a 12), página "Para escolas". Diferenças do plano: uma
migração para as fatias 2 a 7; o ao vivo consulta o servidor a cada 2 s, sem Realtime; arquivos da turma são apagados pela API do Storage (o Supabase
recusa apagar direto na tabela, `protect_objects_delete`). NÃO TESTADO: contas reais (professor e alunos), celular (só num APK novo), carga de uma sala inteira
ao vivo. **Denúncia de arquivo da turma (14/12, LIGADA):** o aluno denuncia um arquivo enviado, o Admin decide na fila da Comunidade (título,
autor, formato e turma; o arquivo não é aberto por lá, nem se diz quem denunciou), e ocultar só tira o arquivo dos alunos. Migration `20261214190000`,
aplicada e conferida em 14/12 (histórico `20261214180115`), depois de o site com o Admin novo ir ao ar. O cabeçalho dos dois arquivos fica como foi aplicado.
