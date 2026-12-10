/**
 * Central de avisos (A3 do plano Bitlab, 10/12/2026). Tudo no aparelho, por conta: sem push, sem servidor novo, sem marketing.
 * Dois tipos: avisos do estado atual (sincronização, revisões do dia, avisos do painel), que existem enquanto a situação dura, e
 * eventos guardados (importação concluída ou falha). A chave deduplica: o mesmo problema nunca aparece duas vezes.
 */
export type NoticeKind =
  | "sync-error" | "sync-choices" | "sync-quota"
  | "import-done" | "import-failed"
  | "reviews-due"
  | "panel-maintenance" | "panel-update" | "panel-policy";

export interface Notice {
  key: string;
  kind: NoticeKind;
  title: string;
  detail: string;
  /** Para onde o link leva; null quando não há o que abrir. */
  href: string | null;
  linkLabel: string | null;
  /** Quando aconteceu (eventos); null para o estado atual. */
  at: number | null;
}

export const NOTICE_EVENT_LIMIT = 20;
export const NOTICE_READ_LIMIT = 200;
const TEXT_LIMIT = 240;

const clip = (text: string) => {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > TEXT_LIMIT ? clean.slice(0, TEXT_LIMIT - 1) + "…" : clean;
};
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export interface NoticeState {
  sync: { error: string | null; conflicts: number; overLimit: boolean };
  /** Flashcards que vencem hoje, contados no aparelho; null quando não se sabe (nada é mostrado). */
  reviewsDue: number | null;
  panel: ReadonlyArray<{ kind: "maintenance" | "update" | "policy"; text: string }>;
  /** Dia local (AAAA-MM-DD): as revisões de um dia novo são um aviso novo. */
  day: string;
}

/** Os avisos que valem agora, na ordem: problemas da sincronização, painel, revisões do dia. */
export function currentNotices(state: NoticeState): Notice[] {
  const list: Notice[] = [];
  if (state.sync.error) list.push({ key: `sync-error:${clip(state.sync.error)}`, kind: "sync-error", title: "A sincronização falhou", detail: clip(state.sync.error), href: "/preferences?section=sync", linkLabel: "Abrir a Sincronização", at: null });
  if (state.sync.conflicts > 0) list.push({ key: `sync-choices:${state.sync.conflicts}`, kind: "sync-choices", title: "Escolhas pendentes na sincronização", detail: `${plural(state.sync.conflicts, "item mudou", "itens mudaram")} em dois aparelhos. Escolha qual versão fica.`, href: "/preferences?section=sync", linkLabel: "Revisar escolhas pendentes", at: null });
  if (state.sync.overLimit) list.push({ key: "sync-quota", kind: "sync-quota", title: "Acima da franquia do plano", detail: "Seus dados estão preservados; novos envios ficam pendentes.", href: "/plan", linkLabel: "Abrir Meu Plano", at: null });
  for (const notice of state.panel) {
    const text = clip(notice.text);
    if (!text) continue;
    if (notice.kind === "maintenance") list.push({ key: `panel-maintenance:${text}`, kind: "panel-maintenance", title: "Manutenção", detail: text, href: null, linkLabel: null, at: null });
    else if (notice.kind === "update") list.push({ key: `panel-update:${text}`, kind: "panel-update", title: "Atualização", detail: text, href: null, linkLabel: null, at: null });
    else list.push({ key: `panel-policy:${text}`, kind: "panel-policy", title: "Aviso", detail: text, href: "/legal/privacy", linkLabel: "Ver a Política", at: null });
  }
  if (state.reviewsDue && state.reviewsDue > 0) list.push({ key: `reviews-due:${state.day}`, kind: "reviews-due", title: "Revisões de hoje", detail: `${plural(state.reviewsDue, "flashcard vence", "flashcards vencem")} hoje.`, href: "/study/today", linkLabel: "Abrir Revisões de hoje", at: null });
  return list;
}

/** Evento de importação concluída: o link abre o livro. Só o título vai no texto. */
export function importDoneNotice(operationId: string, bookId: string, title: string, at: number): Notice {
  return { key: `import:${operationId}`, kind: "import-done", title: "Livro importado", detail: clip(title) || "Livro sem título", href: `/reader/${encodeURIComponent(bookId)}`, linkLabel: "Abrir o livro", at };
}

/** Evento de importação que falhou: o motivo já é a mensagem amigável da importação; o link leva a tentar de novo. */
export function importFailedNotice(operationId: string, fileName: string, reason: string, at: number): Notice {
  const name = clip(fileName);
  return { key: `import:${operationId}`, kind: "import-failed", title: "A importação falhou", detail: clip(name ? `${name}: ${reason}` : reason), href: "/library", linkLabel: "Tentar de novo na Biblioteca", at };
}

/** Novo evento na frente; a mesma chave substitui o anterior (nunca duplica); no máximo 20 guardados. */
export function addEvent(events: readonly Notice[], notice: Notice): Notice[] {
  return [notice, ...events.filter(other => other.key !== notice.key)].slice(0, NOTICE_EVENT_LIMIT);
}

/** O que a central mostra: o estado atual primeiro, depois os eventos do mais novo ao mais antigo. */
export function noticeList(current: readonly Notice[], events: readonly Notice[]): Notice[] {
  const seen = new Set(current.map(notice => notice.key));
  return [...current, ...[...events].filter(notice => !seen.has(notice.key)).sort((a, b) => (b.at ?? 0) - (a.at ?? 0))];
}

export const unreadCount = (list: readonly Notice[], read: readonly string[]) => {
  const readSet = new Set(read);
  return list.filter(notice => !readSet.has(notice.key)).length;
};

/** Marca como lidos; guarda no máximo 200 chaves, as mais novas. */
export function markRead(read: readonly string[], keys: readonly string[]): string[] {
  const next = [...keys, ...read.filter(key => !keys.includes(key))];
  return [...new Set(next)].slice(0, NOTICE_READ_LIMIT);
}

/** "agora", "há 5 min", "há 3 h", "ontem", "há 4 dias" ou a data. */
export function relativeTime(at: number | null, now: number): string {
  if (at === null) return "agora";
  const minutes = Math.max(0, Math.floor((now - at) / 60000));
  if (minutes < 1) return "agora";
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "ontem";
  if (days < 7) return `há ${days} dias`;
  const date = new Date(at);
  return `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}`;
}

const KINDS: readonly NoticeKind[] = ["sync-error", "sync-choices", "sync-quota", "import-done", "import-failed", "reviews-due", "panel-maintenance", "panel-update", "panel-policy"];

/** Lixo ou versão antiga do armazenamento viram listas vazias; só eventos de importação são guardados. */
export function cleanStoredNotices(value: unknown): { events: Notice[]; read: string[] } {
  const raw = value && typeof value === "object" ? value as { events?: unknown; read?: unknown } : {};
  const events = Array.isArray(raw.events) ? raw.events.filter((item): item is Notice => {
    const notice = item as Partial<Notice> | null;
    return !!notice && typeof notice.key === "string" && KINDS.includes(notice.kind as NoticeKind) && (notice.kind === "import-done" || notice.kind === "import-failed")
      && typeof notice.title === "string" && typeof notice.detail === "string" && typeof notice.at === "number"
      && (notice.href === null || typeof notice.href === "string") && (notice.linkLabel === null || typeof notice.linkLabel === "string");
  }) : [];
  const read = Array.isArray(raw.read) ? raw.read.filter((key): key is string => typeof key === "string") : [];
  return { events: events.reduce<Notice[]>((list, notice) => list.some(other => other.key === notice.key) ? list : [...list, notice], []).slice(0, NOTICE_EVENT_LIMIT), read: [...new Set(read)].slice(0, NOTICE_READ_LIMIT) };
}

/** Eventos de importação saem das telas e do download sem conhecer a central: quem ouve (a central) guarda na conta atual. */
type Listener = (notice: Notice) => void;
const listeners = new Set<Listener>();
export const noticeEvents = {
  record(notice: Notice) { for (const listener of [...listeners]) listener(notice); },
  subscribe(listener: Listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
};
