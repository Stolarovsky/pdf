import { pdfjsLib } from './pdfjs.js';

const PRINT_DPI = 150;

/**
 * Drukuje dokument z bieżącymi wartościami pól i adnotacjami (jak PDFPrintService w Firefoksie):
 * każda strona jest renderowana w intencji „print” do obrazu, obrazy trafiają do ukrytego kontenera,
 * a CSS @media print pokazuje tylko je.
 */
export async function printDocument(pdfDocument, { onProgress } = {}) {
  const container = document.createElement('div');
  container.id = 'print-container';
  const printStorage = pdfDocument.annotationStorage.print;
  const urls = [];
  try {
    for (let number = 1; number <= pdfDocument.numPages; number += 1) {
      onProgress?.(number, pdfDocument.numPages);
      const page = await pdfDocument.getPage(number);
      const viewport = page.getViewport({ scale: PRINT_DPI / 72 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      await page.render({
        canvas,
        viewport,
        intent: 'print',
        annotationMode: pdfjsLib.AnnotationMode.ENABLE_STORAGE,
        printAnnotationStorage: printStorage,
      }).promise;
      const blob = await new Promise((resolve) => canvas.toBlob(resolve));
      const url = URL.createObjectURL(blob);
      urls.push(url);
      const wrapper = document.createElement('div');
      wrapper.className = 'print-page';
      const image = document.createElement('img');
      image.src = url;
      // Rozmiar strony w calach, żeby drukarka nie skalowała obrazu.
      image.style.width = `${(viewport.width * 72) / PRINT_DPI / 72}in`;
      wrapper.append(image);
      container.append(wrapper);
      page.cleanup();
    }
    document.body.append(container);
    document.body.classList.add('is-printing');
    await Promise.all([...container.querySelectorAll('img')].map((image) => image.decode().catch(() => undefined)));
    window.print();
  } finally {
    document.body.classList.remove('is-printing');
    container.remove();
    urls.forEach((url) => URL.revokeObjectURL(url));
  }
}
