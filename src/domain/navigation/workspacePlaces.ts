import { PALETTE_DESTINATIONS, type PaletteDestination } from "./commandPalette";

/**
 * Retomada no PC (A4 do plano Bitlab, 10/12/2026): "Últimos lugares" e até cinco telas fixadas na barra lateral do PC.
 * Só telas do app que qualquer conta abre por um caminho fixo; nunca o leitor, telas com id na rota, Admin ou telas só do Android.
 * As visitas entram nos mesmos recentes da paleta (Ctrl+K), então no celular os recentes aparecem na paleta.
 */
export const WORKSPACE_PLACES_ENABLED = true;
export const PINNED_PLACES_LIMIT = 5;
export const RECENT_PLACES_SHOWN = 5;
/** As abas principais já estão na barra lateral; não se repetem em "Últimos lugares". */
export const SIDEBAR_TAB_PLACES: readonly string[] = ["library", "discover", "study", "community", "account-hub"];

const placeByPath = new Map(
  PALETTE_DESTINATIONS
    .filter(destination => !destination.requires && !destination.href.includes("?"))
    .map(destination => [destination.href, destination] as const),
);

/**
 * O lugar seguro da rota atual, ou null. Ignora os grupos "(tabs)". Só um caminho fixo de destino vira lugar, então o leitor
 * e as rotas com id ("[bookId]", "[deckId]") nunca entram: nenhum destino tem esses caminhos (o teste confere).
 */
export function placeForRoute(segments: readonly string[]): string | null {
  const parts = segments.filter(segment => !/^\(.*\)$/.test(segment));
  return placeByPath.get("/" + parts.join("/"))?.id ?? null;
}

export const isWorkspacePlace = (id: string) => [...placeByPath.values()].some(destination => destination.id === id);
export const placeDestination = (id: string): PaletteDestination | null => [...placeByPath.values()].find(destination => destination.id === id) ?? null;

/** Fixar ou desafixar; com cinco fixados, fixar outro não faz nada (a tela avisa). */
export function togglePinnedPlace(pins: readonly string[], id: string): string[] {
  if (pins.includes(id)) return pins.filter(other => other !== id);
  if (!isWorkspacePlace(id) || pins.length >= PINNED_PLACES_LIMIT) return [...pins];
  return [...pins, id];
}

/** Os lugares de "Últimos lugares": recentes válidos, sem as abas principais e sem os fixados. */
export function recentPlaces(recentIds: readonly string[], pins: readonly string[]): PaletteDestination[] {
  return recentIds
    .filter(id => !SIDEBAR_TAB_PLACES.includes(id) && !pins.includes(id))
    .map(placeDestination)
    .filter((destination): destination is PaletteDestination => !!destination)
    .slice(0, RECENT_PLACES_SHOWN);
}

export function pinnedPlaces(pins: readonly string[]): PaletteDestination[] {
  return pins.map(placeDestination).filter((destination): destination is PaletteDestination => !!destination).slice(0, PINNED_PLACES_LIMIT);
}

/** Lixo, ids que deixaram de existir e repetidos são descartados; nunca quebra a barra lateral. */
export function cleanPins(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((id): id is string => typeof id === "string" && isWorkspacePlace(id)))].slice(0, PINNED_PLACES_LIMIT);
}
