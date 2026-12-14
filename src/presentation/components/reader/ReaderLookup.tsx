import type { ComponentProps } from "react";
import { flashcardsForUser } from "@/src/data/local/FlashcardRepository";
import type { LookedUpWord } from "@/src/domain/study/vocabulary";
import { useAuth } from "@/src/presentation/contexts/AuthContext";
import { LookupActions } from "./LookupActions";

/**
 * "Definir" e "Traduzir" dentro do leitor, com o Vocabulário (Estudo 2.0, fase 5): a palavra definida fica guardada com a frase do
 * livro, na conta de quem lê. Guardar nunca atrapalha a consulta: uma falha só deixa de mostrar o aviso.
 */
export function ReaderLookup({ passage, ...props }: Omit<ComponentProps<typeof LookupActions>, "onDefine"> & { passage: Omit<LookedUpWord, "word"> | null }) {
  const { user, canUse } = useAuth();
  const remember = user && passage && canUse("flashcards")
    ? (word: string) => flashcardsForUser(user.id).rememberWord({ ...passage, word }).catch(() => false)
    : undefined;
  return <LookupActions {...props} onDefine={remember} />;
}
