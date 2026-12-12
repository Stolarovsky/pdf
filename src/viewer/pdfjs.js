/**
 * Konfiguracja PDF.js. pdf_viewer.mjs oczekuje biblioteki w globalThis.pdfjsLib, więc ten moduł
 * musi być zaimportowany przed nim.
 */
import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import sandboxUrl from 'pdfjs-dist/build/pdf.sandbox.min.mjs?url';

globalThis.pdfjsLib = pdfjsLib;
pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

const base = new URL(`${import.meta.env.BASE_URL}pdfjs/`, window.location.href).href;

export const pdfjsAssets = {
  cMapUrl: `${base}cmaps/`,
  standardFontDataUrl: `${base}standard_fonts/`,
  wasmUrl: `${base}wasm/`,
  iccUrl: `${base}iccs/`,
  sandboxUrl: new URL(sandboxUrl, window.location.href).href,
};

/** Otwiera dokument tak jak przeglądarka PDF w Firefoksie: formularze, skrypty, XFA. */
export function openPdf(bytes, password) {
  return pdfjsLib.getDocument({
    data: bytes.slice(),
    password: password || undefined,
    cMapUrl: pdfjsAssets.cMapUrl,
    cMapPacked: true,
    standardFontDataUrl: pdfjsAssets.standardFontDataUrl,
    wasmUrl: pdfjsAssets.wasmUrl,
    iccUrl: pdfjsAssets.iccUrl,
    enableXfa: true,
  });
}

export { pdfjsLib };
