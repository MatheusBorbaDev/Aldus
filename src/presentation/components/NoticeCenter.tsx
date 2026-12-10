import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { addEvent, currentNotices, markRead as markReadKeys, noticeEvents, noticeList, unreadCount, type Notice } from "@/src/domain/notices/notices";
import { localDayKey } from "@/src/domain/study/todayQueue";
import { NoticeCenterContext } from "@/src/presentation/contexts/NoticeCenterContext";
import { useLibrarySync } from "@/src/presentation/components/LibrarySyncControls";
import { usePublicSettings } from "@/src/presentation/contexts/PublicSettingsContext";
import type { StoredNotices } from "@/src/data/local/NoticeStore";

/**
 * Central de avisos (A3 do plano Bitlab, 10/12/2026): junta o que hoje aparece só em cada tela (sincronização na Conta, importação na
 * janela de importar, faixa do painel, revisões no Estudo) num lugar com lido/não lido. Por conta, no aparelho; sem push nem servidor.
 */
export interface NoticeCenterDependencies {
  store: { get(userId: string): Promise<StoredNotices>; save(userId: string, value: StoredNotices): Promise<void> };
  /** Flashcards que vencem hoje na conta; null quando não dá para saber. */
  reviewsDue(userId: string): Promise<number | null>;
  now(): number;
}

type Owned<T> = { owner: string | null; value: T };

export function NoticeCenterProvider({ children, enabled, userId, routeKey, dependencies }: {
  children: ReactNode;
  /** Falso na abertura, sem conta e no leitor (o sino não aparece lá). */
  enabled: boolean;
  userId: string | null;
  /** Muda a cada troca de tela: as revisões do dia são recontadas. */
  routeKey: string;
  dependencies: NoticeCenterDependencies;
}) {
  const deps = useRef(dependencies);
  deps.current = dependencies;
  const sync = useLibrarySync();
  const { notices: panel } = usePublicSettings();
  const [stored, setStored] = useState<Owned<StoredNotices>>({ owner: null, value: { events: [], read: [] } });
  const [reviews, setReviews] = useState<Owned<number | null>>({ owner: null, value: null });
  const storedRef = useRef(stored);
  storedRef.current = stored;
  const pending = useRef<Notice[]>([]);

  const persist = useCallback((owner: string, value: StoredNotices) => {
    setStored(previous => previous.owner === owner ? { owner, value } : previous);
    void deps.current.store.save(owner, value);
  }, []);

  // Troca de conta: nada da anterior aparece; os eventos chegados antes da leitura entram depois dela, sem gravar por cima.
  useEffect(() => {
    let current = true;
    pending.current = [];
    if (userId) void deps.current.store.get(userId).then(value => {
      if (!current) return;
      const events = pending.current.reduce((list, notice) => addEvent(list, notice), value.events);
      const queued = pending.current.length;
      pending.current = [];
      setStored({ owner: userId, value: { ...value, events } });
      if (queued) void deps.current.store.save(userId, { ...value, events });
    });
    return () => { current = false; };
  }, [userId]);

  useEffect(() => noticeEvents.subscribe(notice => {
    if (!userId) return;
    const latest = storedRef.current;
    if (latest.owner !== userId) { pending.current.push(notice); return; }
    const value = { ...latest.value, events: addEvent(latest.value.events, notice) };
    storedRef.current = { owner: userId, value };
    persist(userId, value);
  }), [userId, persist]);

  const refresh = useCallback(() => {
    if (!userId || !enabled) return;
    const owner = userId;
    void deps.current.reviewsDue(owner).then(value => setReviews({ owner, value }), () => setReviews({ owner, value: null }));
  }, [userId, enabled]);
  useEffect(() => { refresh(); }, [refresh, routeKey]);

  const day = localDayKey(deps.current.now());
  const conflicts = sync.engine.status.conflicts;
  const overLimit = !!sync.engine.quota?.overLimit;
  const syncError = sync.status.error || sync.engine.status.error || null;
  const ownStored = stored.owner === userId ? stored.value : null;
  const reviewsDue = reviews.owner === userId ? reviews.value : null;
  const list = useMemo(() => {
    if (!ownStored) return [];
    const current = currentNotices({ sync: { error: syncError, conflicts, overLimit }, reviewsDue, panel, day });
    return noticeList(current, ownStored.events);
  }, [ownStored, syncError, conflicts, overLimit, reviewsDue, panel, day]);

  const markRead = useCallback((keys: readonly string[]) => {
    if (!userId || !keys.length) return;
    const latest = storedRef.current;
    if (latest.owner !== userId) return;
    const value = { ...latest.value, read: markReadKeys(latest.value.read, keys) };
    storedRef.current = { owner: userId, value };
    persist(userId, value);
  }, [userId, persist]);

  const available = enabled && !!userId && !!ownStored;
  const read = ownStored?.read ?? EMPTY;
  const state = useMemo(() => ({
    available, unread: available ? unreadCount(list, read) : 0, notices: available ? list : [], read, refresh, markRead,
  }), [available, list, read, refresh, markRead]);
  return <NoticeCenterContext.Provider value={state}>{children}</NoticeCenterContext.Provider>;
}

const EMPTY: readonly string[] = [];
