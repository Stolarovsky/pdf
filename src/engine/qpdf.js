import { PDFDocument } from 'pdf-lib';
import { qpdfPagesArgs } from './pages.js';

/**
 * Operacje na plikach przez qpdf (WebAssembly): składanie stron z zachowaniem formularzy, hasła.
 * `qpdf` to instancja z createQpdf(); wstrzykiwana, żeby działało tak samo w przeglądarce i w testach.
 */

export class PdfPasswordError extends Error {
  constructor(message, incorrect = false) {
    super(message);
    this.name = 'PdfPasswordError';
    this.incorrect = incorrect;
  }
}

let shared;
/** Jedna instancja qpdf na aplikację (ładowana leniwie). */
export async function getQpdf() {
  if (!shared) {
    shared = import('@mssio/qpdf-wasm').then(({ createQpdf }) => createQpdf());
    shared.catch(() => { shared = undefined; });
  }
  return shared;
}

const copy = (bytes) => (bytes instanceof Uint8Array ? bytes.slice() : new Uint8Array(bytes));

/**
 * Składa dokument ze stron wielu plików. `files`: nazwa → bajty; `pages`: [{ file, page }].
 * Wynik nie jest zaszyfrowany (hasło nakłada się przy zapisie).
 */
export async function assemblePages(qpdf, files, pages, passwords = {}) {
  const inputs = Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, copy(bytes)]));
  const result = await qpdf.run(qpdfPagesArgs(pages, 'out.pdf', passwords), { files: inputs });
  // 0 = sukces, 3 = sukces z ostrzeżeniami (typowe dla nieco uszkodzonych plików).
  if ((result.exitCode !== 0 && result.exitCode !== 3) || !result.files['out.pdf']) {
    if (/invalid password/i.test(result.stderr)) throw new PdfPasswordError('Nieprawidłowe hasło dokumentu.', true);
    throw new Error(`qpdf: ${result.stderr.trim() || `kod ${result.exitCode}`}`);
  }
  return result.files['out.pdf'];
}

/** AES-256 z hasłem do otwarcia; hasło właściciela jest losowe (pełne uprawnienia tylko dla znającego hasło). */
export async function encryptPdf(qpdf, bytes, password) {
  if (!password) throw new Error('Podaj hasło.');
  const ownerPassword = Array.from(crypto.getRandomValues(new Uint8Array(32)), (value) => value.toString(16).padStart(2, '0')).join('');
  const { output } = await qpdf.encrypt(copy(bytes), { userPassword: password, ownerPassword, bits: 256 });
  return output;
}

export async function decryptPdf(qpdf, bytes, password) {
  try {
    const { output } = await qpdf.decrypt(copy(bytes), { password });
    return output;
  } catch (error) {
    if (error?.code === 'INVALID_PASSWORD') throw new PdfPasswordError('Nieprawidłowe hasło dokumentu.', true);
    throw error;
  }
}

/** Pusty PDF z jedną stroną w podanym rozmiarze (punkty PDF; domyślnie A4). */
export async function blankPdf(width = 595.28, height = 841.89) {
  const doc = await PDFDocument.create();
  doc.addPage([width, height]);
  return doc.save();
}
