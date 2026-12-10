import { createContext, useContext } from "react";
import type { Notice } from "@/src/domain/notices/notices";

/** Central de avisos (A3, 10/12/2026). Separado do provider para `src/ui/Screen.tsx` mostrar o sino sem importar a central. */
export interface NoticeCenterState {
  available: boolean;
  unread: number;
  notices: readonly Notice[];
  read: readonly string[];
  /** Relê o estado que muda fora da tela (revisões do dia). */
  refresh(): void;
  markRead(keys: readonly string[]): void;
}
export const NoticeCenterContext = createContext<NoticeCenterState>({ available: false, unread: 0, notices: [], read: [], refresh: () => undefined, markRead: () => undefined });
export const useNoticeCenter = () => useContext(NoticeCenterContext);
