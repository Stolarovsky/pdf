import { openPdf, pdfjsLib } from '../viewer/pdfjs.js';
import { paintMarks } from './marks.js';
import { buildImagePdf, checkImagePdfStructure } from './imagePdf.js';

export const EXPORT_DPI_OPTIONS = [150, 200, 300];
export const DEFAULT_EXPORT_DPI = 200;
const JPEG_QUALITY = 0.88;

/**
 * Strona jako obraz z zamazaniami „wypalonymi” w pikselach. Renderowanie jak do druku: z bieżącymi wartościami
 * pól i adnotacjami (więc wpisane dane też mogą być zamazane). Zamazanie jest malowane na płótnie przed
 * kompresją JPEG, więc pod nim nie zostaje nic z oryginału.
 */
async function renderPage(pdfDocument, number, marks, dpi) {
  const page = await pdfDocument.getPage(number);
  const canvas = document.createElement('canvas');
  try {
    const viewport = page.getViewport({ scale: dpi / 72 });
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({
      canvas,
      viewport,
      intent: 'print',
      annotationMode: pdfjsLib.AnnotationMode.ENABLE_STORAGE,
      printAnnotationStorage: pdfDocument.annotationStorage.print,
      background: '#ffffff',
    }).promise;
    const context = canvas.getContext('2d');
    paintMarks(context, marks, (x, y) => viewport.convertToViewportPoint(x, y), viewport.scale);
    const blob = await new Promise((resolve, reject) => canvas.toBlob(
      (value) => (value ? resolve(value) : reject(new Error(`Nie udało się utworzyć obrazu strony ${number}.`))),
      'image/jpeg',
      JPEG_QUALITY,
    ));
    return {
      jpeg: new Uint8Array(await blob.arrayBuffer()),
      width: (canvas.width * 72) / dpi,
      height: (canvas.height * 72) / dpi,
    };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    page.cleanup();
  }
}

/** Drugi zamek: wynik otwarty w PDF.js nie może mieć tekstu, adnotacji ani pól formularza. */
async function verifyExport(bytes) {
  const problems = await checkImagePdfStructure(bytes);
  const pdf = await openPdf(bytes).promise;
  try {
    for (let number = 1; number <= pdf.numPages; number += 1) {
      const page = await pdf.getPage(number);
      const [text, annotations] = await Promise.all([page.getTextContent(), page.getAnnotations()]);
      if (text.items.some((item) => item.str?.trim())) problems.push(`strona ${number}: w pliku został tekst`);
      if (annotations.length) problems.push(`strona ${number}: w pliku zostały adnotacje`);
      page.cleanup();
    }
  } finally {
    await pdf.loadingTask.destroy();
  }
  if (problems.length) throw new Error(`Kontrola wyniku nie przeszła (${problems.join('; ')}). Plik nie został zapisany.`);
}

/**
 * PDF do udostępnienia (np. w czacie AI): każda strona jako obraz z zamazaniami, bez tekstu, formularza,
 * skryptów i metadanych. Zwraca bajty dopiero po kontroli wyniku.
 */
export async function exportRedacted(pdfDocument, marks, { dpi = DEFAULT_EXPORT_DPI, onProgress } = {}) {
  const pages = [];
  for (let number = 1; number <= pdfDocument.numPages; number += 1) {
    onProgress?.(number, pdfDocument.numPages);
    pages.push(await renderPage(pdfDocument, number, marks.filter((mark) => mark.page === number), dpi));
  }
  const bytes = await buildImagePdf(pages);
  await verifyExport(bytes);
  return bytes;
}

/** „umowa.pdf” → „umowa (do udostępnienia).pdf”. */
export function exportFileName(name) {
  const base = (name || 'dokument').replace(/\.pdf$/i, '');
  return `${base} (do udostępnienia).pdf`;
}
