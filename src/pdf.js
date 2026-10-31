import { PDFDocument } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export class PdfPasswordError extends Error {
  constructor(message, incorrect = false) {
    super(message);
    this.name = 'PdfPasswordError';
    this.incorrect = incorrect;
  }
}

async function createQpdf() {
  const { createQpdf: startQpdf } = await import('@mssio/qpdf-wasm');
  return startQpdf();
}

export async function inspectPdf(file, password = '') {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let document;
  try {
    document = await pdfjs.getDocument({ data: bytes.slice(), password }).promise;
  } catch (error) {
    if (error?.name === 'PasswordException') {
      throw new PdfPasswordError(
        'Ten plik jest chroniony hasłem.',
        error.code === pdfjs.PasswordResponses.INCORRECT_PASSWORD,
      );
    }
    throw error;
  }
  const pages = [];

  try {
    for (let index = 0; index < document.numPages; index += 1) {
      const page = await document.getPage(index + 1);
      const viewport = page.getViewport({ scale: 1 });
      pages.push({
        id: `${crypto.randomUUID()}`,
        sourcePage: index,
        width: viewport.width,
        height: viewport.height,
      });
      page.cleanup();
    }
  } finally {
    await document.destroy();
  }

  const qpdf = await createQpdf();
  try {
    const { output } = await qpdf.decrypt(bytes.slice(), { password });
    return { bytes: output, pages, wasPasswordProvided: Boolean(password) };
  } catch (error) {
    if (error?.code === 'INVALID_PASSWORD') {
      throw new PdfPasswordError('Ten plik wymaga hasła.', Boolean(password));
    }
    throw error;
  } finally {
    qpdf.terminate();
  }
}

export async function renderPdfPage(bytes, pageIndex, scale) {
  const loadingTask = pdfjs.getDocument({ data: bytes.slice() });
  const document = await loadingTask.promise;
  try {
    const page = await document.getPage(pageIndex + 1);
    const viewport = page.getViewport({ scale });
    const canvas = globalThis.document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Nie można utworzyć kontekstu canvas.');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvasContext: context, viewport }).promise;
    page.cleanup();
    return canvas;
  } finally {
    await loadingTask.destroy();
  }
}

export async function exportPdf(pages, sources, password = '') {
  const output = await PDFDocument.create();
  const copiedDocuments = new Map();

  for (const page of pages) {
    if (page.blank) {
      output.addPage([page.width || 612, page.height || 792]);
      continue;
    }

    let sourceDocument = copiedDocuments.get(page.sourceId);
    if (!sourceDocument) {
      sourceDocument = await PDFDocument.load(sources.get(page.sourceId));
      copiedDocuments.set(page.sourceId, sourceDocument);
    }
    const [copiedPage] = await output.copyPages(sourceDocument, [page.sourcePage]);
    output.addPage(copiedPage);
  }

  const bytes = await output.save();
  if (!password) return bytes;

  const qpdf = await createQpdf();
  try {
    const ownerPassword = Array.from(crypto.getRandomValues(new Uint8Array(32)), (value) => value.toString(16).padStart(2, '0')).join('');
    const { output: protectedBytes } = await qpdf.encrypt(bytes, {
      userPassword: password,
      ownerPassword,
      bits: 256,
    });
    return protectedBytes;
  } finally {
    qpdf.terminate();
  }
}
