# Importação de livros e OCR

> Módulo de referência. Ler ao mexer em importação, EPUB/PDF importers, Reflow cache ou OCR Android.
> Texto preservado do PROJECT_CONTEXT.md original (2192 linhas, escrito pelo Codex), movido sem reescrita em 06/11/2026. Trate como hipótese: confira Git/código antes de confiar. O estado atual e as pendências estão em [PROJECT_CONTEXT.md](../../PROJECT_CONTEXT.md).

## 4. Importação

Biblioteca → DocumentPicker → LocalBookImportService → EpubFileImporter/PdfFileImporter →
repositories existentes → Biblioteca/Reader. DownloadManager reutiliza esse pipeline.
Fases: selecting/preparing/copying/reading/validating/reading_metadata/persisting/finalizing →
success, error ou cancelled. Remoto acrescenta downloading e terminais equivalentes.
operationId, geração e AbortSignal impedem callbacks antigos e retry depois de cancelar.

Native copia content:// ou file:// para books/temp e move para books/imported com nome
único. Nunca persiste URI temporária como arquivo definitivo nem apaga a origem do usuário.
Web mantém Blob persistente. Falha/cancel limpa temporário/destino próprio, inclusive escrita
nativa tardia; falha de capítulos compensa livro anterior ou oculta o novo incompleto.
Persistência/finalização são deliberadamente não canceláveis. importComplete só é publicado
depois do conteúdo durável. Importar deliberadamente de novo gera outro UUID, sem merge por título.
Desde 11/11/2026 a importação por arquivo calcula o SHA-256 antes e avisa se o mesmo arquivo já está na biblioteca
(índice local por conta `@aldus/import-hashes.v1:<user>`, só importações a partir dessa versão; não usa `fileHash`, que é do Sync).
"Importar outra cópia" segue gerando outro UUID, sem merge.

EPUB valida ZIP/mimetype/container/OPF; preserva metadata, manifest, spine, CSS, fontes,
imagens/SVG/srcset e links internos, com sanitização do HTML. Cache de CSS e resource→data URI
pertence a um único parse. Capítulos/recursos são processados com concorrência limitada e
yield cooperativo; cancelamento chega ao validador e às leituras ZIP. A API de ZIP corrente
pode terminar seu trabalho interno, mas não inicia etapas posteriores após abort.

O Reader já combina os capítulos em um documento: regras @font-face idênticas são
persistidas apenas na última posição original, preservando ordem e condições CSS.
Não descartar CSS/fontes nem remover recursos para reduzir memória. Fixture de 91 capítulos:
127.262.661 → 1.422.501 bytes de HTML, fontes 182→2 leituras, CSS 91→1, concorrência 182→1.
Amêndoas real e Android continuam pendentes; a fixture não é o arquivo pessoal.
PDF valida assinatura %PDF e usa o fluxo existente; importação não processa Reflow/OCR.
Percentual existe somente com total de bytes conhecido; demais etapas são indeterminadas.
Native EPUB lê Uint8Array pela API assíncrona File.bytes do Expo instalado, sem intermediários
Base64/atob/Uint8Array.from na thread JS. A leitura nativa em curso não é interrompível;
abort impede iniciar parse/publicação de seu retorno tardio. O ZIP e o documento completos
ainda precisam caber em memória; isto não demonstra capacidade ilimitada ou Amêndoas físico.


### 4.1. Livros do aparelho (30/11/2026, só Android)

**Acesso:** seletor de pastas do sistema (`modules/aldus-folders`, `ACTION_OPEN_DOCUMENT_TREE`), guardado **só para leitura**, sem permissão nova
no manifesto. O seletor do Expo também guardaria a permissão de escrita. O Android 11+ **não deixa escolher Download inteira**, nem a raiz da memória
ou do cartão (documentação oficial); para esses arquivos há "Escolher vários arquivos". Pasta movida ou apagada perde o acesso: aparece
"Sem acesso" e nada é esquecido.

**Novos e repetidos** (`DeviceBooksService`, `deviceBooks.ts`): o registro por conta guarda endereço, tamanho, data e SHA-256 do original. Mesmo
endereço, tamanho e data = conhecido, sem ler. Senão, só lê o arquivo se o tamanho for igual ao de um livro ou arquivo conhecido. Na importação
compara o original e depois o resultado convertido. `ImportDuplicateService.find` agora também usa o `fileHash` do Sync (vale para a
importação normal): reconhece livros de outro aparelho. Repetido é pulado. Removido da Biblioteca e "Não mostrar mais" não voltam como novos.

**Privacidade:** pastas, nomes e registro ficam só no aparelho, por conta. Nada de uma pasta começa marcado (pode haver documentos pessoais, e o
importado vai para a nuvem privada). O acesso só é devolvido quando nenhuma conta do aparelho usa a pasta.

**Limites:** sem busca automática nem em segundo plano; procura ao abrir a tela e no botão. Até 5.000 arquivos, 5.000 subpastas e 24 níveis por
pasta; 50 pastas. Nomes iniciados por ponto e `.zip` comuns são ignorados. Convertido que veio de outro aparelho aparece como novo até a
importação, e não se repete se o resultado da conversão for igual (páginas de CBZ decodificadas pelo Android podem variar). Arquivo acima de
512 MiB só é reconhecido se já entrou por esta tela. Sair é bloqueado durante a importação; o sistema pode interromper o app em segundo plano
(o que já entrou fica). Cada livro é copiado uma vez para o cache e apagado em seguida: precisa desse espaço livre.

**Roteiro no Android (NÃO TESTADO num aparelho).** Use cópias de livros livres, numa conta de teste.
1. No gerenciador de arquivos, crie `Documentos/Teste Aldus` com um EPUB, um PDF e um TXT; dentro dela, a subpasta `Mais`, com outro EPUB e um
   FB2. Ponha também uma foto e um PDF que não seja livro.
2. Biblioteca → + → Livros do aparelho → Escolher pasta → `Teste Aldus` → Usar esta pasta → Permitir. Não deve surgir pedido de "acesso a todos os
   arquivos". Esperado: 6 novos, com formato, tamanho e subpasta; nenhum marcado; a foto não aparece.
3. Marque o PDF que não é livro → Não mostrar mais. Esperado: 5 novos.
4. Marcar todos → Importar 5 livros. Esperado: "Importando 1 de 5…" e depois "5 livros importados." Abra o EPUB, o PDF e o TXT.
5. Volte à tela e toque em Procurar livros novos. Esperado: 0 novos. Feche o app, reinicie o celular e repita: a pasta continua lá.
6. Renomeie um EPUB, copie o TXT com outro nome e ponha um EPUB novo na pasta. Procurar: só **1 novo**. Importe.
7. Remova um livro importado da Biblioteca. Procurar: ele não volta como novo; em Mostrar também, aparece "Removido da Biblioteca".
8. Toque em Escolher pasta e tente Download: o Android deve impedir. Use Escolher vários arquivos e marque dois livros de Download e um
   repetido. Esperado: os dois marcados e o repetido como "Já na Biblioteca".
9. Importe vários livros grandes e toque em Parar. Esperado: "Importação interrompida", e os que entraram continuam. O botão Voltar do Android
   não sai durante a importação.
10. Mova ou renomeie `Teste Aldus` e procure: "Sem acesso". Escolha a pasta de novo: os livros aparecem como "Já na Biblioteca", sem repetir.
11. No site, entre com a mesma conta: os livros chegam e "Livros do aparelho" não aparece no +. Importe no celular um arquivo que você tenha
    enviado primeiro pelo site, depois de sincronizar: não deve repetir.
12. Remova a pasta no Aldus. Esperado: arquivos e livros continuam. Com outra conta no mesmo celular, nenhuma pasta aparece.
Anote aparelho, Android, versão do app, passo e resultado. Não envie capturas com e-mail, nomes de arquivos pessoais ou documentos.

## 10. OCR

Android: aldus-pdf-ocr, PdfRenderer e ML Kit Text Recognition v2 latino empacotado 16.0.1.
Reconhecimento é local, página a página, com bitmap limitado e geometria no sistema PDF.
PDF híbrido reconhece somente páginas necessárias; usuário escolhe Reconhecer texto ou
continuar no Original. Web declara indisponibilidade; não simula OCR.

Estados: TEXT_VALID, OCR_REQUIRED, OCR_PROCESSING, OCR_VALID, OCR_INSUFFICIENT,
PROCESSING_ERROR. Cache/processador v12 valida proveniência text-extraction/ocr/hybrid,
engine/versão, páginas e qualidade; rejeita cache antigo/parcial/inconsistente.
Abort impede novas páginas/publicação; tarefa ML Kit corrente não expõe cancelamento e
seu retorno é descartado/liberado. Não inventar texto nem promover extração ilegível.
Temporários OCR têm nome único por operação. Escrita Native não interrompível que termina
após unmount/abort remove o próprio arquivo; escrita parcial com erro também tenta limpeza.
Não reutilizar o nome de outra operação nem apagar PDF de origem. Data URI exige staging,
não é um caminho de arquivo local para PdfRenderer.

Sociedade/Manifesto têm extração textual inválida conhecida; Original continua disponível.
Gates controlados/compilação não demonstram OCR visual físico. Conteúdo/reconhecimento não
é enviado para OCR remoto; o SDK pode comunicar métricas técnicas/compatibilidade.
Revisão dos transitivos nativos/Data safety e validação no Android continuam necessárias.

### Conversores no site: falha corrigida em 30/11/2026

Entre a publicação dos formatos novos e esta correção, **nenhum formato convertido entrava pelo site** (TXT, FB2, DOCX, MOBI/AZW3 e CBZ): aparecia
"Não foi possível carregar o conversor. Confira a internet". EPUB e PDF não usam o conversor. Causa: na Web, o Metro usa a pdf-lib em módulos, e a
tslib 1.x dela lê um `default` que não existe; como todos os conversores ficam no mesmo arquivo (`readers-*.js`), todos caíam. O pacote
JavaScript do Android usa a pdf-lib em CommonJS e não tem esse padrão (pacote conferido; uso no celular NÃO TESTADO). Correção em
`metro.config.js`, só para a tslib da pdf-lib na Web. O teste de formatos usava outro empacotador e não via a falha; agora `test-web-build
--exported` (no CI) recusa esse padrão no export, e `npm run test:csp:web` importa TXT e CBZ no app exportado.

### "Abrir com Aldus" para os outros formatos (30/11/2026)

**Como funciona (Android):** `IncomingFileService` pergunta ao sistema o nome e o tipo do arquivo (`describeFile` em `modules/aldus-folders`: só
`content://`, sem ler o conteúdo). EPUB e PDF seguem direto ao importador, sem cópia extra. Os outros são copiados para o cache do app com um nome
gerado, convertidos pelo mesmo `BookConversionService` de "Importar arquivo" e importados. As cópias são apagadas no sucesso, no erro, ao
cancelar e na troca de conta (inclusive A → B → A); o original nunca é alterado. Sem permissão nova.

**Lista única:** `OPEN_WITH_MIME_TYPES` (`bookFormats.ts`), igual no manifesto e em `app.json` (conferido por `open-with`). Ficam de fora os tipos
genéricos (`octet-stream`, ZIP, XML e `*/*`) e os links do navegador.

**Limites:**
- Se o outro app só informar um tipo genérico, comum em MOBI, AZW3, FB2 e CBZ, o Aldus não aparece: use Biblioteca → + → Importar arquivo. O mesmo
  vale para `.fb2.zip`.
- O Aldus passa a aparecer para qualquer arquivo de texto simples, porque o Android não distingue um livro TXT de outros textos.
- TXT sem extensão só é reconhecido se o outro app informar `text/plain`.
- A conversão aceita até 150 MB. Não há aviso de livro repetido neste caminho (já era assim). Só chega ao celular num APK novo.

**Validado:** `open-with` (conversor real; Android e gravação simulados), 16/16 proteções desfeitas acusadas, Kotlin compilado e manifesto
final com 11 tipos na tela do app, nenhum genérico. **NÃO TESTADO:** celular e entrega por outros apps.

**Roteiro no celular (num APK novo, com conta de teste e livros fictícios ou de domínio público):**
1. No app Arquivos, toque em um TXT, um DOCX e, se o Aldus aparecer, em um MOBI, AZW3, FB2 e CBZ. Escolha Aldus: o nome verdadeiro aparece e o livro abre.
2. Abra um EPUB e um PDF do mesmo jeito: nada deve mudar. Repita com um anexo do WhatsApp, do Gmail e do Drive.
3. Abra um arquivo com DRM e um vazio: deve aparecer um aviso claro. Toque em Voltar durante a conversão: o livro não entra na Biblioteca.
4. Saia da conta, abra um TXT com o Aldus e entre: o livro só pode aparecer na conta em que você entrou.
5. Confira que os arquivos originais continuam no lugar e que fotos, ZIPs e links do navegador não oferecem o Aldus.
