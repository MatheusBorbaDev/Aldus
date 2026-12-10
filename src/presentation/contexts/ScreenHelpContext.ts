import { createContext, useContext } from "react";
import type { HelpKey } from "@/src/help/screenHelp";

/** Abre a ajuda de uma tela (A2, 09/12/2026). Fica separado do painel para `src/ui` usar sem importar a interface do painel. */
export interface ScreenHelpState { open(key?: HelpKey): void; available: boolean }
export const ScreenHelpContext = createContext<ScreenHelpState>({ open: () => undefined, available: false });
export const useScreenHelp = () => useContext(ScreenHelpContext);
