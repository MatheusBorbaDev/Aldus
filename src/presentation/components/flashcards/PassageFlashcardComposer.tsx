import { useEffect, useMemo, useRef, useState } from "react";
import { createFlashcardDeckId, createFlashcardId, flashcardsForUser } from "@/src/data/local/FlashcardRepository";
import { bookDeckFor, newBookDeck, passageFlashcardDraft, PassageBook } from "@/src/domain/study/passageFlashcard";
import { Flashcard, FlashcardDeck } from "@/src/domain/types/flashcards";
import { TextReadingAnchor } from "@/src/domain/types/readingAnchor";
import { useAppTheme } from "@/src/presentation/contexts/AppThemeContext";
import { useAuth } from "@/src/presentation/contexts/AuthContext";
import { FlashcardCreateModal } from "./FlashcardCreateModal";

export interface StudyPassage {
  anchor: TextReadingAnchor;
  text: string;
  chapterTitle: string | null;
}

/**
 * "Estudar este trecho" (Estudo 2.0, fase 2, 07/12/2026). Abre o editor de flashcards com o trecho já como lacuna e a origem
 * guardada. O deck do livro ("Grifos: <livro>") só é criado quando o flashcard é salvo; cancelar não deixa deck vazio para trás.
 * Montado só enquanto há um trecho escolhido.
 */
export function PassageFlashcardComposer({ passage, book, onClose, onDone }: {
  passage: StudyPassage;
  book: PassageBook;
  onClose: () => void;
  /** Aviso curto depois de salvar (ou de não poder abrir). */
  onDone: (message: string) => void;
}) {
  const { palette } = useAppTheme();
  const { user, canUse } = useAuth();
  const allowed = !!user && canUse("flashcards");
  const repository = useMemo(() => (allowed ? flashcardsForUser(user!.id) : null), [allowed, user?.id]);
  const [decks, setDecks] = useState<FlashcardDeck[] | null>(null);
  const virtualDeckId = useRef(createFlashcardDeckId());
  const cardId = useRef(createFlashcardId());
  const now = useRef(Date.now());

  useEffect(() => {
    if (!repository) {
      onDone("Flashcards não estão disponíveis para esta conta.");
      onClose();
      return;
    }
    let active = true;
    repository.load().then(
      (snapshot) => { if (active) setDecks(snapshot.decks); },
      () => { if (active) { onDone("Não foi possível abrir seus flashcards. Tente de novo."); onClose(); } },
    );
    return () => { active = false; };
  }, [repository]);

  const bookDeck = useMemo(
    () => (decks ? bookDeckFor(decks, book) ?? newBookDeck(book, virtualDeckId.current, now.current) : null),
    [decks, book.id, book.title],
  );
  const options = useMemo(
    () => (decks && bookDeck ? [bookDeck, ...decks.filter((deck) => deck.id !== bookDeck.id)] : []),
    [decks, bookDeck],
  );
  const draft = useMemo(
    () => (bookDeck ? passageFlashcardDraft({ id: cardId.current, deckId: bookDeck.id, bookId: book.id, chapterTitle: passage.chapterTitle, anchor: passage.anchor, text: passage.text, now: now.current }) : null),
    [bookDeck?.id, passage],
  );

  const save = async (card: Flashcard) => {
    if (!repository || !bookDeck) throw new Error("Flashcards não estão disponíveis para esta conta.");
    // O deck do livro nasce aqui, uma vez: numa nova tentativa depois de falha, confere antes de criar de novo.
    if (card.deckId === bookDeck.id && !(await repository.load()).decks.some((deck) => deck.id === bookDeck.id)) await repository.createDeck(bookDeck);
    await repository.createCards([card]);
    const deck = options.find((value) => value.id === card.deckId);
    onDone(`Flashcard criado no deck “${deck?.title ?? bookDeck.title}”.`);
  };

  if (!draft || !options.length) return null;
  return (
    <FlashcardCreateModal visible draft decks={options} initialDeckId={draft.deckId} initialCard={draft} palette={palette} onClose={onClose} onSave={save} />
  );
}
