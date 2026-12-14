import { PDFJS_LIBRARY, PDFJS_WORKER } from "./pdfjsAndroid.generated";

/**
 * O pdf.js 3.11.174 vai dentro do APK (M36): o PDF abre sem internet. Só os arquivos `.native` importam este módulo; o site usa o
 * `pdfjs-dist`. As tabelas de letras asiáticas (cMaps) seguem no cdnjs: só faltam, sem internet, em PDFs que dependem delas.
 * O worker fica na página como texto e nasce de um endereço `blob:`, criado uma vez por página.
 */
export const PDFJS_SCRIPTS = `<script>${PDFJS_LIBRARY}</script><script type="text/plain" id="pdfjs-worker">${PDFJS_WORKER}</script>`;

export const PDFJS_START_WORKER =
  'if(!pdfjsLib.GlobalWorkerOptions.workerSrc)pdfjsLib.GlobalWorkerOptions.workerSrc=URL.createObjectURL(new Blob([document.getElementById("pdfjs-worker").textContent],{type:"text/javascript"}));';
