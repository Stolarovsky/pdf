import { pdfjsLib } from './pdfjs.js';

export const PRINT_DPI = 150;
export const PREVIEW_DPI = 72;

/**
 * Renderuje stronę tak, jak wyjdzie z drukarki: z bieżącymi wartościami pól i adnotacjami
 * (intencja „print”, jak PDFPrintService w Firefoksie). Zwraca adres obrazu i rozmiar strony w calach.
 */
export async function renderPrintPage(pdfDocument, number, dpi = PRINT_DPI) {
  const page = await pdfDocument.getPage(number);
  try {
    const viewport = page.getViewport({ scale: dpi / 72 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    await page.render({
      canvas,
      viewport,
      intent: 'print',
      annotationMode: pdfjsLib.AnnotationMode.ENABLE_STORAGE,
      printAnnotationStorage: pdfDocument.annotationStorage.print,
    }).promise;
    const blob = await new Promise((resolve) => canvas.toBlob(resolve));
    return {
      number,
      url: URL.createObjectURL(blob),
      widthIn: viewport.width / dpi,
      heightIn: viewport.height / dpi,
    };
  } finally {
    page.cleanup();
  }
}

/**
 * Drukuje wybrane strony. Obrazy stron trafiają do ukrytego kontenera, a CSS @media print pokazuje tylko je.
 * fit: 'actual' (rzeczywisty rozmiar, bez skalowania) albo 'fit' (dopasuj do papieru).
 * orientation: 'auto' (według pierwszej strony), 'portrait' albo 'landscape'.
 */
export async function printDocument(pdfDocument, { pages, fit = 'actual', orientation = 'auto', onProgress } = {}) {
  const numbers = pages?.length ? pages : Array.from({ length: pdfDocument.numPages }, (_, index) => index + 1);
  const container = document.createElement('div');
  container.id = 'print-container';
  container.dataset.fit = fit;
  const pageStyle = document.createElement('style');
  const rendered = [];
  try {
    for (const [index, number] of numbers.entries()) {
      onProgress?.(index + 1, numbers.length);
      const image = await renderPrintPage(pdfDocument, number);
      rendered.push(image);
      const wrapper = document.createElement('div');
      wrapper.className = 'print-page';
      const element = document.createElement('img');
      element.src = image.url;
      element.alt = '';
      // Rzeczywisty rozmiar: wymiary w calach, żeby drukarka nie skalowała obrazu.
      if (fit === 'actual') element.style.width = `${image.widthIn}in`;
      wrapper.append(element);
      container.append(wrapper);
    }
    const first = rendered[0];
    const resolved = orientation === 'auto' ? (first && first.widthIn > first.heightIn ? 'landscape' : 'portrait') : orientation;
    pageStyle.textContent = `@page { size: ${resolved}; margin: ${fit === 'fit' ? '6mm' : '0'}; }`;
    document.head.append(pageStyle);
    document.body.append(container);
    document.body.classList.add('is-printing');
    await Promise.all([...container.querySelectorAll('img')].map((image) => image.decode().catch(() => undefined)));
    window.print();
  } finally {
    document.body.classList.remove('is-printing');
    container.remove();
    pageStyle.remove();
    rendered.forEach((image) => URL.revokeObjectURL(image.url));
  }
}
