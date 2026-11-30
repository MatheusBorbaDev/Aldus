// Two simulated devices (the app's real repositories and sync engine over separate SQLite databases) against the real migrations on
// a local Postgres (PGlite): library_apply with CAS/receipts, row level security and the active-account fences. Fictitious accounts
// only; no network, no Supabase project, no personal data. Not proof of the managed service, a phone or a real session.
const fs = require('node:fs');
const { fixture, ids } = require('./admin-test-fixture.cjs');
const { device } = require('./test-library-reading-sync.cjs');

async function server() {
  const f = await fixture({ quota: true });
  await f.db.exec(fs.readFileSync('supabase/migrations/20261118120000_record_books.sql', 'utf8'));
  let offline = new Set(), queue = Promise.resolve(), loseResponse = false;
  // One database connection: each request switches to the caller's role and claims, as PostgREST does.
  const request = (owner, work) => { const job = queue.catch(() => undefined).then(async () => { await f.as(owner); return work(); }); queue = job; return job; };
  const clean = row => ({ ...row, revision: Number(row.revision), updated_at: new Date(row.updated_at).toISOString(), deleted_at: row.deleted_at ? new Date(row.deleted_at).toISOString() : null });
  const adapter = name => ({
    pull: (owner, signal) => request(owner, async () => {
      if (offline.has(name)) throw Error('offline'); if (signal.aborted) throw Error('aborted');
      return (await f.db.query('select * from public.user_library_items order by revision')).rows.map(clean);
    }),
    apply: (owner, e, signal) => request(owner, async () => {
      if (offline.has(name)) throw Error('offline'); if (signal.aborted) throw Error('aborted');
      const { rows } = await f.db.query('select public.library_apply($1,$2,$3,$4,$5,$6,$7) as r', [e.operationId, e.bookId, e.kind, e.id, e.baseRevision, JSON.stringify(e.payload), e.deleted]);
      if (loseResponse) { loseResponse = false; throw Error('lost response'); }
      return { accepted: rows[0].r.accepted, row: clean(rows[0].r.row) };
    }),
  });
  return {
    f, adapter, ids,
    offline: (name, value) => { if (value) offline.add(name); else offline.delete(name); },
    loseNextResponse: () => { loseResponse = true; },
    row: (kind, id, owner = ids.owner) => request(owner, async () => { const { rows } = await f.db.query('select * from public.user_library_items where kind=$1 and id=$2', [kind, id]); return rows[0] ? clean(rows[0]) : null; }),
    rows: (kind, owner = ids.owner) => request(owner, async () => (await f.db.query('select * from public.user_library_items where kind=$1 and book_id=$2 and deleted_at is null', [kind, BOOK])).rows.map(clean)),
    close: () => f.db.close(),
  };
}

/** `name` identifies the device when switching its connection on and off. */
async function pair(remote, options = {}) {
  const a = await device({ adapter: remote.adapter('a') }, options.a), b = await device({ adapter: remote.adapter('b') }, options.b);
  return { a, b, both: async () => { await a.synchronize(); await b.synchronize(); await a.synchronize(); await b.synchronize(); } };
}

const BOOK = 'livro-ficticio';
const chapter = n => ({ id: `${BOOK}:OEBPS/content.opf:${n}`, bookId: BOOK, chapterIndex: n, title: `Capítulo ${n + 1}`, startCfi: null, endCfi: null, characterCount: 9000, html: '<p>Texto</p>' });
const book = owner => ({ ownerUserId: owner, id: BOOK, title: 'Livro fictício', author: 'Autoria fictícia', fileName: 'x.epub', filePath: 'file:///local/x.epub', fileHash: null, mimeType: 'application/epub+zip', fileSize: 12, coverImagePath: null, totalChapters: 3, totalWords: 8, addedDate: 1, lastOpenedDate: null, isDeleted: false, progress: 0, importComplete: true });
/** Saved exactly as the reader does: percentage plus the text anchor of the page. */
const position = (percentage, n = Math.min(2, Math.floor(percentage * 3)), start = Math.round((percentage * 3 - n) * 9000)) => {
  const quote = `trecho ${n}.${start}`;
  return { id: `progress-${BOOK}`, bookId: BOOK, currentChapterId: chapter(n).id, percentage, pageNumber: Math.round(percentage * 100) + 1, updatedAt: Date.now(),
    cfiPosition: JSON.stringify({ format: 'aldus-reader-location', version: 1, mode: 'epub', anchor: { version: 1, kind: 'epub-text', chapterId: chapter(n).id, start, end: start + quote.length, quote, prefix: '', suffix: '', path: [0] } }) };
};
const highlight = (id, note = '', colorLabel = 'yellow') => {
  const quote = 'Ao verme que primeiro roeu', location = JSON.stringify({ format: 'kindle-study-highlight', version: 1, chapterTitle: 'Capítulo 1', note, anchor: { version: 1, kind: 'epub-text', chapterId: chapter(0).id, start: 10, end: 10 + quote.length, quote, prefix: '', suffix: '', path: [0] } });
  return { id, bookId: BOOK, chapterId: chapter(0).id, startCfi: location, endCfi: location, highlightedText: quote, colorLabel, createdAt: 1, pinned: false };
};
const bookmark = (id, note = null) => ({ id, bookId: BOOK, chapterId: chapter(0).id, cfiPosition: position(0.1).cfiPosition, textPreview: 'Prévia fictícia', note, createdAt: 1 });
const noteOf = item => item && JSON.parse(item.startCfi).note;

/** Both devices own the same book, fully synchronised. */
async function start(remote, options) {
  const devices = await pair(remote, options), { a, b } = devices;
  await a.books.save(book(remote.ids.owner)); await a.chapters.replaceForBook(BOOK, [0, 1, 2].map(chapter));
  await devices.both();
  await b.chapters.replaceForBook(BOOK, [0, 1, 2].map(chapter));
  return devices;
}

module.exports = { server, pair, start, BOOK, book, chapter, position, highlight, bookmark, noteOf };
