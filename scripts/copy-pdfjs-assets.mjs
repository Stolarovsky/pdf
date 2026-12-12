/**
 * Kopiuje zasoby PDF.js potrzebne w czasie działania (mapy znaków CJK, standardowe fonty, moduły wasm:
 * JBIG2, OpenJPEG, kolory ICC i QuickJS dla skryptów w formularzach) do public/pdfjs.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'node_modules', 'pdfjs-dist');
const target = path.join(root, 'public', 'pdfjs');

await fs.rm(target, { recursive: true, force: true });
for (const folder of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  await fs.cp(path.join(source, folder), path.join(target, folder), { recursive: true });
}
console.log('Zasoby PDF.js skopiowane do public/pdfjs');
