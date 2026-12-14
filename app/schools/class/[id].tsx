import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { AuthGuard } from '@/src/presentation/components/AuthGuard';
import { SettingsLayout } from '@/src/presentation/components/SettingsLayout';
import { SchoolBox, SchoolButton, SchoolCheck, SchoolChoice, SchoolConfirmButton, SchoolField, SchoolText } from '@/src/presentation/components/schools/SchoolUi';
import { schoolClasses } from '@/src/data/schools/SchoolClassRepository';
import { appDependencies } from '@/src/presentation/services/dependencies';
import { importClassBook } from '@/src/presentation/services/classBookImport';
import { readableBookTitle } from '@/src/presentation/services/bookDisplay';
import { bookReportText, ClassDeck, ClassDetail, DeckCard, deckProblem, FILE_REPORT_REASONS, FileReportReason, StudentReport } from '@/src/domain/schools/classes';
import { formatActiveTime } from '@/src/domain/reader/readingDiary';
import { LibraryBook } from '@/src/domain/entities/LibraryBook';
import { SCHOOL_CLASSES_ENABLED, SCHOOL_FILE_REPORTS_ENABLED } from '@/src/domain/schools/schoolsFeature';
import { failureMessage } from '@/src/domain/errors/failure';

/** Uma turma (03/12/2026, Escolas etapas 2 a 6): livros, decks e campeonatos; o professor vê também os alunos, só com números. */
export function ClassScreen({ id }: { id: string }) {
  const [detail, setDetail] = useState<ClassDetail | null>(null), [report, setReport] = useState<StudentReport[] | null>(null);
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setError('');
    try {
      const found = await schoolClasses.detail(id); setDetail(found);
      setReport(found.role === 'teacher' ? await schoolClasses.report(id) : null);
    } catch (failure) { setError(failureMessage(failure, 'Não foi possível abrir a turma.')); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  const run = async (work: () => Promise<string | void>) => {
    setBusy(true); setError(''); setNotice('');
    try { const done = await work(); if (done) setNotice(done); await load(); }
    catch (failure) { setError(failureMessage(failure, 'Não foi possível concluir.')); }
    finally { setBusy(false); }
  };
  if (!detail) return <SettingsLayout title="Turma">{error ? <SchoolText role="alert">{error}</SchoolText> : <SchoolText muted>Carregando…</SchoolText>}</SettingsLayout>;
  const teacher = detail.role === 'teacher';
  return <SettingsLayout title={detail.name}>
    <SchoolText muted>{teacher ? `Código para os alunos entrarem: ${detail.inviteCode}` : `Professor: ${detail.teacher}`}</SchoolText>
    {error ? <SchoolText role="alert">{error}</SchoolText> : null}
    {notice ? <SchoolText>{notice}</SchoolText> : null}
    <Books detail={detail} busy={busy} run={run} />
    <Decks detail={detail} busy={busy} run={run} />
    <Championships detail={detail} busy={busy} run={run} />
    {teacher && report ? <Students detail={detail} report={report} busy={busy} run={run} /> : null}
    <SchoolBox>
      {teacher ? <SchoolConfirmButton label="Excluir a turma" confirmLabel="Sim, excluir a turma" disabled={busy}
          warning="Excluir a turma para todos? Saem os livros, os arquivos enviados, os decks, os campeonatos e os resultados dos alunos. Não dá para desfazer."
          onConfirm={() => void run(async () => { await schoolClasses.remove(id); router.replace('/schools' as never); })} />
        : <SchoolConfirmButton label="Sair da turma" confirmLabel="Sim, sair da turma" disabled={busy}
          warning="Sair da turma? Seus resultados e respostas nesta turma são apagados, e o professor deixa de ver sua leitura. Os livros continuam na sua biblioteca. Para voltar, você vai precisar do código da turma."
          onConfirm={() => void run(async () => { await schoolClasses.leave(id); router.replace('/schools' as never); })} />}
      <SchoolText muted>{teacher ? 'Excluir apaga livros, decks, campeonatos e os arquivos enviados.' : 'Ao sair, o professor deixa de ver seus dados nesta turma.'}</SchoolText>
    </SchoolBox>
  </SettingsLayout>;
}

type Run = (work: () => Promise<string | void>) => Promise<void>;

function Books({ detail, busy, run }: { detail: ClassDetail; busy: boolean; run: Run }) {
  const teacher = detail.role === 'teacher';
  const [title, setTitle] = useState(''), [author, setAuthor] = useState(''), [rights, setRights] = useState(false);
  const [file, setFile] = useState<{ name: string; uri: string | null; body: Blob | null; extension: 'epub' | 'pdf' } | null>(null);
  const [library, setLibrary] = useState<LibraryBook[] | null>(null), [picking, setPicking] = useState<string | null>(null), [reporting, setReporting] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  const pick = async () => {
    const result = await DocumentPicker.getDocumentAsync({ type: ['application/epub+zip', 'application/pdf'], copyToCacheDirectory: true });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0], extension = asset.name.toLowerCase().endsWith('.pdf') ? 'pdf' : 'epub';
    // O site traz o próprio arquivo; no Android ele é enviado do aparelho pelo endereço, sem Blob (auditoria 08/12, G4).
    const chosen = (asset as { file?: Blob }).file ?? null;
    setFile({ name: asset.name, uri: chosen ? null : asset.uri, body: chosen, extension });
  };
  const openLibrary = async (bookId: string) => { setPicking(bookId); setLibrary((await appDependencies.bookRepository.listActive()).filter(book => !book.isDeleted)); };
  return <SchoolBox title="Livros da turma">
    {detail.books.length === 0 ? <SchoolText muted>Nenhum livro ainda.</SchoolText> : null}
    {detail.books.map(book => <View key={book.id} style={{ gap: 6 }}>
      <SchoolText>{`${book.title}${book.author ? ` — ${book.author}` : ''}`}</SchoolText>
      <SchoolText muted>{book.source === 'upload' ? 'Arquivo enviado pelo professor' : 'Do acervo: procure o livro e ponha na sua biblioteca'}</SchoolText>
      {book.hidden ? <SchoolText muted>{teacher ? 'Retirado pela moderação do Aldus: os alunos não conseguem mais baixar este arquivo.' : 'Este arquivo foi retirado pela moderação do Aldus.'}</SchoolText> : null}
      {teacher ? <SchoolConfirmButton label={`Tirar ${book.title} da turma`} kind="secondary" confirmLabel={`Sim, tirar ${book.title} da turma`} disabled={busy}
        warning={`Tirar ${book.title} da turma? Os alunos deixam de vê-lo e o acompanhamento de leitura dele sai do painel.${book.filePath ? ' O arquivo enviado é apagado.' : ''} Quem já tem o livro na biblioteca continua com ele.`}
        onConfirm={() => void run(async () => { await schoolClasses.removeBook(book.id, book.filePath); return 'Livro tirado da turma.'; })} /> : <>
        <SchoolText muted>{book.linkedBookId ? 'Na sua biblioteca: o professor acompanha este livro.' : 'Ainda não está na sua biblioteca.'}</SchoolText>
        {book.filePath && !book.linkedBookId ? <SchoolButton label={`Baixar ${book.title} para a biblioteca`} disabled={busy} onPress={() => void run(async () => {
          abort.current = new AbortController();
          const imported = await importClassBook(book.filePath as string, book.title, abort.current.signal);
          await schoolClasses.linkBook(book.id, imported.id); return 'Livro na sua biblioteca.';
        })} /> : null}
        <SchoolButton label={book.linkedBookId ? `Trocar o livro de ${book.title}` : `Escolher na biblioteca para ${book.title}`} kind="secondary" disabled={busy} onPress={() => void openLibrary(book.id)} />
        {SCHOOL_FILE_REPORTS_ENABLED && book.source === 'upload' && !book.hidden ? reporting === book.id
          ? <FileReport title={book.title} busy={busy} onCancel={() => setReporting(null)} onSend={(reason, details) => run(async () => { await schoolClasses.reportBook(book.id, reason, details); setReporting(null); return 'Denúncia enviada. O Aldus vai analisar o arquivo.'; })} />
          : <SchoolButton label={`Denunciar o arquivo ${book.title}`} kind="secondary" disabled={busy} onPress={() => setReporting(book.id)} /> : null}
        {book.linkedBookId ? <SchoolButton label={`Desligar ${book.title}`} kind="secondary" disabled={busy} onPress={() => void run(async () => { await schoolClasses.linkBook(book.id, null); return 'O professor deixa de acompanhar este livro.'; })} /> : null}
        {picking === book.id && library ? <View style={{ gap: 6 }}>
          {library.length === 0 ? <SchoolText muted>Sua biblioteca está vazia.</SchoolText> : library.slice(0, 50).map(item => <SchoolButton key={item.id} label={readableBookTitle(item)} kind="secondary" disabled={busy}
            onPress={() => void run(async () => { setPicking(null); await schoolClasses.linkBook(book.id, item.id); return 'Livro ligado à turma.'; })} />)}
        </View> : null}
      </>}
    </View>)}
    {teacher ? <View style={{ gap: 8 }}>
      <SchoolField label="Título do livro" value={title} onChange={setTitle} maxLength={200} />
      <SchoolField label="Autor" value={author} onChange={setAuthor} maxLength={200} />
      <SchoolButton label={file ? `Arquivo: ${file.name}` : 'Enviar arquivo (EPUB ou PDF, opcional)'} kind="secondary" disabled={busy} onPress={() => void pick()} />
      {file ? <SchoolCheck label="Tenho o direito de distribuir este arquivo para a turma (por exemplo, é de domínio público, é meu ou tenho licença)." value={rights} onChange={setRights} /> : null}
      <SchoolText muted>Sem arquivo, o livro entra como do acervo: os alunos o buscam e põem na biblioteca.</SchoolText>
      <SchoolButton label="Adicionar livro" disabled={busy || title.trim().length < 1 || (!!file && !rights)} onPress={() => void run(async () => {
        await schoolClasses.addBook(detail.id, { title: title.trim(), author: author.trim(), file: file ? { uri: file.uri, body: file.body, extension: file.extension } : null, declaredRights: rights });
        setTitle(''); setAuthor(''); setFile(null); setRights(false); return 'Livro adicionado.';
      })} />
    </View> : null}
  </SchoolBox>;
}

/** Denunciar um arquivo enviado à turma: nenhum motivo vem marcado, e a falha ao enviar não apaga o que foi escrito. */
function FileReport({ title, busy, onSend, onCancel }: { title: string; busy: boolean; onSend(reason: FileReportReason, details: string): Promise<void>; onCancel(): void }) {
  const [reason, setReason] = useState<FileReportReason | null>(null), [details, setDetails] = useState('');
  return <View style={{ gap: 8 }}>
    <SchoolText>{`Por que denunciar ${title}?`}</SchoolText>
    <SchoolChoice<FileReportReason> label={`Por que denunciar ${title}?`} value={reason} onChange={setReason} options={FILE_REPORT_REASONS} />
    <SchoolField label="Detalhes (opcional)" value={details} onChange={setDetails} multiline maxLength={1000} editable={!busy} />
    <SchoolText muted>Quem analisa é o Aldus. O professor não fica sabendo quem denunciou.</SchoolText>
    <SchoolButton label="Enviar denúncia" disabled={busy || !reason} onPress={() => { if (reason) void onSend(reason, details); }} />
    <SchoolButton label="Cancelar denúncia" kind="secondary" disabled={busy} onPress={onCancel} />
  </View>;
}

function Decks({ detail, busy, run }: { detail: ClassDetail; busy: boolean; run: Run }) {
  const teacher = detail.role === 'teacher';
  const [title, setTitle] = useState(''), [cards, setCards] = useState<DeckCard[]>([]);
  const [statement, setStatement] = useState(''), [truth, setTruth] = useState<'V' | 'F' | null>(null), [explanation, setExplanation] = useState('');
  const [studying, setStudying] = useState<ClassDeck | null>(null);
  const problem = deckProblem(title, cards);
  return <SchoolBox title="Decks da turma">
    {detail.decks.length === 0 ? <SchoolText muted>Nenhum deck ainda.</SchoolText> : null}
    {detail.decks.map(deck => <View key={deck.id} style={{ gap: 6 }}>
      <SchoolText>{`${deck.title} · ${deck.size} ${deck.size === 1 ? 'afirmação' : 'afirmações'}`}</SchoolText>
      {teacher ? <SchoolConfirmButton label={`Excluir o deck ${deck.title}`} kind="secondary" confirmLabel={`Sim, excluir o deck ${deck.title}`} disabled={busy}
        warning={`Excluir o deck ${deck.title}? Saem também os resultados dos alunos e os campeonatos com este deck. Não dá para desfazer.`}
        onConfirm={() => void run(async () => { await schoolClasses.removeDeck(deck.id); return 'Deck excluído.'; })} />
        : deck.cards ? <SchoolButton label={`Estudar ${deck.title}`} kind="secondary" disabled={busy} onPress={() => setStudying(deck)} />
        : <SchoolText muted>Há um campeonato com este deck: ele volta depois que o campeonato terminar.</SchoolText>}
    </View>)}
    {/* Chave por deck (auditoria 08/12, M32): trocar de deck no meio do estudo recomeça a contagem em vez de levar a do anterior. */}
    {studying && studying.cards ? <DeckStudy key={studying.id} deck={studying} onDone={(correct, total) => { setStudying(null); void run(async () => { await schoolClasses.submitResult(studying.id, correct, total); return `Você acertou ${correct} de ${total}.`; }); }} /> : null}
    {teacher ? <View style={{ gap: 8 }}>
      <SchoolField label="Título do deck" value={title} onChange={setTitle} maxLength={80} />
      <SchoolField label="Afirmação" value={statement} onChange={setStatement} maxLength={300} multiline />
      <SchoolChoice<'V' | 'F'> label="A afirmação é" value={truth} onChange={setTruth} options={[['V', 'Verdadeira'], ['F', 'Falsa']]} />
      <SchoolField label="Explicação (opcional)" value={explanation} onChange={setExplanation} maxLength={500} />
      <SchoolButton label="Pôr a afirmação no deck" kind="secondary" disabled={statement.trim().length < 3 || !truth || cards.length >= 100}
        onPress={() => { setCards(current => [...current, { statement: statement.trim(), isTrue: truth === 'V', explanation: explanation.trim() }]); setStatement(''); setTruth(null); setExplanation(''); }} />
      {cards.map((card, index) => <SchoolText key={index} muted>{`${index + 1}. ${card.statement} (${card.isTrue ? 'V' : 'F'})`}</SchoolText>)}
      {problem && cards.length ? <SchoolText muted>{problem}</SchoolText> : null}
      <SchoolButton label="Criar deck" disabled={busy || !!problem} onPress={() => void run(async () => { await schoolClasses.addDeck(detail.id, title.trim(), cards); setTitle(''); setCards([]); return 'Deck criado.'; })} />
    </View> : null}
  </SchoolBox>;
}

/** Estudo do deck da turma: verdadeiro ou falso, com a explicação depois de responder; o resultado vai para o professor. */
export function DeckStudy({ deck, onDone }: { deck: ClassDeck; onDone: (correct: number, total: number) => void }) {
  const cards = deck.cards ?? [];
  const [index, setIndex] = useState(0), [correct, setCorrect] = useState(0), [answered, setAnswered] = useState<boolean | null>(null);
  const card = cards[index];
  if (!card) return null;
  const answer = (value: boolean) => { if (answered !== null) return; const right = value === card.isTrue; setAnswered(right); if (right) setCorrect(n => n + 1); };
  const next = () => { if (index + 1 >= cards.length) onDone(correct, cards.length); else { setIndex(index + 1); setAnswered(null); } };
  return <SchoolBox title={`${deck.title} · ${index + 1} de ${cards.length}`}>
    <SchoolText>{card.statement}</SchoolText>
    {answered === null ? <View style={{ flexDirection: 'row', gap: 8 }}>
      <SchoolButton label="Verdadeira" onPress={() => answer(true)} /><SchoolButton label="Falsa" onPress={() => answer(false)} />
    </View> : <>
      <SchoolText>{answered ? 'Certo!' : `Não: a afirmação é ${card.isTrue ? 'verdadeira' : 'falsa'}.`}</SchoolText>
      {card.explanation ? <SchoolText muted>{card.explanation}</SchoolText> : null}
      <SchoolButton label={index + 1 >= cards.length ? 'Terminar' : 'Próxima'} onPress={next} />
    </>}
  </SchoolBox>;
}

function Championships({ detail, busy, run }: { detail: ClassDetail; busy: boolean; run: Run }) {
  const teacher = detail.role === 'teacher';
  const [deckId, setDeckId] = useState<string | null>(null), [mode, setMode] = useState<'period' | 'live' | null>(null), [days, setDays] = useState('7');
  const deckTitle = (id: string) => detail.decks.find(deck => deck.id === id)?.title ?? 'Deck';
  const status = { open: 'aberto', live: 'ao vivo', finished: 'encerrado' } as const;
  const validDays = /^\d{1,2}$/.test(days) && Number(days) >= 1 && Number(days) <= 60;
  return <SchoolBox title="Campeonatos">
    {detail.championships.length === 0 ? <SchoolText muted>Nenhum campeonato ainda.</SchoolText> : null}
    {detail.championships.map(item => <SchoolButton key={item.id} kind="secondary" label={`${deckTitle(item.deckId)} · ${item.mode === 'live' ? 'ao vivo' : 'por período'} · ${status[item.status]}`}
      onPress={() => router.push(`/schools/championship/${item.id}` as never)} />)}
    {teacher && detail.decks.length ? <View style={{ gap: 8 }}>
      <SchoolChoice label="Deck do campeonato" value={deckId} onChange={setDeckId} options={detail.decks.map(deck => [deck.id, deck.title] as const)} />
      <SchoolChoice<'period' | 'live'> label="Tipo" value={mode} onChange={setMode} options={[['period', 'Por período'], ['live', 'Ao vivo em sala']]} />
      {mode === 'period' ? <SchoolField label="Prazo em dias (1 a 60)" value={days} onChange={value => setDays(value.replace(/\D/g, '').slice(0, 2))} /> : null}
      <SchoolText muted>Por período: cada aluno responde quando puder até o prazo. Ao vivo: você mostra uma pergunta por vez, e a turma responde junto.</SchoolText>
      <SchoolButton label="Criar campeonato" disabled={busy || !deckId || !mode || (mode === 'period' && !validDays)} onPress={() => void run(async () => {
        const endsAt = mode === 'period' ? new Date(Date.now() + Number(days) * 86400000).toISOString() : null;
        const created = await schoolClasses.createChampionship(deckId as string, mode as 'period' | 'live', endsAt);
        router.push(`/schools/championship/${created}` as never);
      })} />
    </View> : null}
  </SchoolBox>;
}

function Students({ detail, report, busy, run }: { detail: ClassDetail; report: StudentReport[]; busy: boolean; run: Run }) {
  const bookTitle = (id: string) => detail.books.find(book => book.id === id)?.title ?? 'Livro';
  const deckTitle = (id: string) => detail.decks.find(deck => deck.id === id)?.title ?? 'Deck';
  return <SchoolBox title={`Alunos (${report.length})`}>
    <SchoolText muted>Só números do que o Aldus mediu nos livros e decks da turma. Nunca o trecho grifado nem as notas.</SchoolText>
    {report.length === 0 ? <SchoolText muted>{`Nenhum aluno ainda. Passe o código ${detail.inviteCode} para a turma.`}</SchoolText> : null}
    {report.map(student => <View key={student.userId} style={{ gap: 4, paddingVertical: 8 }}>
      <SchoolText>{student.name}</SchoolText>
      {student.books.map(book => <SchoolText key={book.classBookId} muted>{`${bookTitle(book.classBookId)}: ${bookReportText(book, formatActiveTime)}`}</SchoolText>)}
      {student.decks.map(deck => <SchoolText key={deck.deckId} muted>{`${deckTitle(deck.deckId)}: ${deck.attempts ? `melhor ${deck.best} de ${deck.total} (${deck.attempts} ${deck.attempts === 1 ? 'vez' : 'vezes'})` : 'ainda não estudou'}`}</SchoolText>)}
      {student.championships.filter(c => c.answered).map(c => <SchoolText key={c.championshipId} muted>{`Campeonato: ${c.correct} de ${c.answered} certas`}</SchoolText>)}
      <SchoolConfirmButton label={`Tirar ${student.name} da turma`} kind="secondary" confirmLabel={`Sim, tirar ${student.name} da turma`} disabled={busy}
        warning={`Tirar ${student.name} da turma? Os resultados, as respostas e o acompanhamento de leitura de ${student.name} nesta turma são apagados. Para voltar, é preciso o código da turma.`}
        onConfirm={() => void run(async () => { await schoolClasses.removeMember(detail.id, student.userId); return `${student.name} saiu da turma.`; })} />
    </View>)}
  </SchoolBox>;
}

export default function ClassRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <AuthGuard>{SCHOOL_CLASSES_ENABLED && typeof id === 'string' ? <ClassScreen id={id} /> : <SettingsLayout title="Turma"><SchoolText>As turmas estão chegando ao Aldus.</SchoolText></SettingsLayout>}</AuthGuard>;
}
