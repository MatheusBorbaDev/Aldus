// Sistema de design, tela por tela (item 3 do levantamento de 18/12, iniciado em 21/12/2026): as telas já migradas usam os papéis de
// `typography` (src/ui/tokens.ts) e não voltam a ter tamanho de letra solto. Cada tela nova migrada entra nesta lista no mesmo commit.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const MIGRATED = [
  'app/auth/login.tsx', 'app/auth/signup.tsx', 'src/presentation/components/AuthForm.tsx',
  'app/sources/index.tsx',
  'src/presentation/components/legal/LegalDocumentScreen.tsx', 'app/legal/licenses.tsx',
  'src/presentation/components/LibrarySyncControls.tsx',
  'src/presentation/components/flashcards/FlashcardCardView.tsx', 'src/presentation/components/flashcards/FlashcardCreateModal.tsx',
  'src/presentation/components/SourceManagerModal.tsx', 'src/presentation/components/BookImportModal.tsx',
  'src/presentation/components/ReaderSettingsPanel.tsx', 'src/presentation/components/reader/ReaderSidePanel.tsx', 'src/presentation/components/reader/HighlightSelectionPopup.tsx',
  'src/community/presentation/components.tsx', 'src/presentation/components/reader/QuoteCardModal.tsx', 'src/presentation/components/ReleaseNotesModal.tsx', 'src/presentation/components/PdfPasswordPrompt.tsx',
  'src/presentation/components/flashcards/FigureCardComposer.tsx', 'src/presentation/components/reader/PdfReflowPreviewReader.tsx', 'src/presentation/components/reader/FocusCardModal.tsx', 'src/presentation/components/PdfModeChooser.tsx',
  'src/presentation/components/StudyBookmarksPanel.tsx', 'src/presentation/components/StudyHighlightsPanel.tsx', 'src/presentation/components/reader/ReaderShortcutsModal.tsx', 'src/presentation/components/reader/LookupActions.tsx',
];
const loose = [];
for (const file of MIGRATED) {
  const source = fs.readFileSync(file, 'utf8');
  for (const [index, line] of source.split(/\r?\n/).entries()) if (/fontSize\s*:\s*\d/.test(line)) loose.push(`${file}:${index + 1}`);
}
assert.deepEqual(loose, [], `tamanho de letra solto em tela migrada; use um papel de typography:\n${loose.join('\n')}`);
// Os papéis continuam sendo os nove do contrato, todos com tamanho e entrelinha.
const tokens = fs.readFileSync('src/ui/tokens.ts', 'utf8');
for (const role of ['display', 'title', 'heading', 'subheading', 'body', 'bodySmall', 'label', 'caption', 'overline'])
  assert.match(tokens, new RegExp(`\\b${role}: \\{[^}]*fontSize: \\d+, lineHeight: \\d+`), role);
console.log(`PASS design adoption: ${MIGRATED.length} telas migradas sem tamanho de letra solto`);
