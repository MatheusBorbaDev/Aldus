// Deterministic suites only. Browser/physical/remote QA are separate, never silently claimed.
const { spawnSync } = require('node:child_process');
const tests = [
  'bundled-catalog', 'legacy-reattach',
  'app-design', 'ui-primitives', 'discover-ui', 'reader-search', 'desktop-layout', 'error-boundary', 'source-presentation', 'preference-persistence', 'book-display', 'study-review', 'highlight-flashcard', 'reading-shelves', 'reader-theme-auto', 'review-history', 'first-steps', 'release-notes', 'native-brightness', 'reader-last-page', 'epub-language', 'reading-pace', 'review-reminder', 'open-with', 'pdfjs-lazy',
  'library-bulk',
  'beta-preparation', 'signing-key', 'metro-test-isolation', 'pt-br', 'marketing', 'admin-security', 'admin-client', 'admin-presentation', 'admin-authenticator', 'public-settings', 'account-theme', 'admin-layout', 'account-moderation', 'account-panel',
  'saas-quotas', 'saas-quota-client', 'saas-quota-driver',
  'saas-schema', 'saas-client', 'saas-compatibility', 'saas-experience', 'saas-ui',
  'auth', 'auth-flows', 'auth-callback', 'auth-native-callback', 'username-login', 'account-delete', 'account-delete-ui', 'integrated-security', 'battle-account',
  'vestibular-readings', 'vestibular-schema', 'vestibular-ui', 'vestibular-admin', 'vestibular-download', 'email-templates', 'flashcards', 'flashcard-scoring', 'deck-csv', 'vocabulary', 'book-entities', 'figure-occlusion', 'study-exam', 'flashcard-storage', 'flashcard-sessions', 'flashcard-ui', 'flashcard-kinds', 'study-today', 'book-notebook', 'flashcard-battles',
  'library-account', 'library-sync', 'library-remote', 'library-cancellation', 'library-files', 'library-reading-sync', 'library-coordinator', 'library-restart', 'library-rls', 'library-ui', 'library-organization', 'library-last-read',
  'google-drive', 'drive-tree', 'drive-download', 'source-catalog', 'source-library-actions', 'source-indexing', 'source-ownership', 'source-preparation', 'source-performance', 'source-ui', 'auth-native-pkce',
  'book-covers', 'catalog', 'catalog-records', 'file-hash', 'book-organization-modal', 'goodreads-import', 'record-books-sql', 'reflow-assembly-scaling', 'reflow-preview', 'cover-thumbnails', 'epub-resources', 'epub-native-read', 'epub-image-readiness', 'book-import', 'import-duplicates', 'download-import', 'catalogs', 'reading-anchors', 'study-storage',
  'settings-navigation', 'text-lookup', 'book-formats', 'device-books', 'collections', 'highlight-export', 'highlight-document', 'community-moderation', 'community-latest-messages', 'community-edit-club', 'school-file-report', 'sync-two-devices', 'sync-status', 'reading-sessions-sync', 'study-sync', 'reader-desktop', 'reader-navigation', 'reader-native', 'reader-bytecode', 'book-html-security', 'platform-security', 'release-features', 'pinned-highlights', 'all-annotations', 'reading-diary', 'reading-goal', 'reading-stats', 'reader-fonts', 'support-and-store', 'pdf-failure', 'pdf-notice-theme', 'auth-brand', 'design-adoption', 'pdf-webview-transfer', 'app-update', 'command-palette', 'screen-help', 'workspace-places', 'notice-center', 'study-low-bugs', 'reader-low-bugs', 'library-low-bugs', 'account-low-bugs', 'failure-messages', 'diagnostics', 'export-hub', 'saved-views', 'update-banner', 'today-panel', 'frame-accessibility', 'data-grid', 'screen-tips', 'admin-operations', 'storage-history', 'school-teachers', 'school-classes', 'school-classes-ui', 'school-upload', 'flashcard-delete', 'single-flight', 'study-panels', 'opds-next-page', 'focus-card', 'paper-texture', 'highlight-popup', 'quote-card', 'quote-card-modal', 'page-turn', 'pdf-scroll', 'reader-location', 'reader-screen', 'reader-settings', 'reader-settings-categories', 'reading-session', 'reading-milestones', 'reader-concentration', 'reader-preferences-layout', 'reflow-native-scheduling', 'reflow-finalization', 'reflow-native-lifecycle', 'pdf-reflow',
  'community-domain', 'community-data', 'community-provider', 'community-ui', 'community-schema', 'community-social-schema', 'community-clubs-schema', 'community-social', 'community-clubs', 'reading-together', 'route-query', 'reflow-words', 'pdf-compat', 'pdf-reflow-images', 'pdf-reflow-precision', 'pdf-reflow-formulas', 'pdf-reflow-native', 'legal', 'web-build', 'android-build-command',
];
let failures = 0;
for (const name of tests) {
  const start = Date.now();
  const result = spawnSync(process.execPath, [`scripts/test-${name}.cjs`], { encoding: 'utf8', timeout: 180000, maxBuffer: 4 * 1024 * 1024 });
  const ok = !result.error && result.status === 0;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name} (${Date.now() - start}ms)`);
  if (!ok) { failures++; console.error((result.error?.message ?? '') + '\n' + (result.stdout ?? '').slice(-4000) + '\n' + (result.stderr ?? '').slice(-4000)); }
}
console.log(`${tests.length - failures}/${tests.length} critical suites passed. Remote/Android/browser results are separate.`);
process.exitCode = failures ? 1 : 0;
