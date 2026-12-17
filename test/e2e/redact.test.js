import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { buildSensitive, SENSITIVE } from '../fixtures/buildFixtures.mjs';

/**
 * Zamazywanie danych: eksport „do udostępnienia” nie może zawierać zamazanych danych w żadnej postaci
 * (tekst strony, wartość pola, metadane), a zamazane miejsce na obrazie strony ma być czarne.
 */

let server;
let browser;
let page;
let dir;

const PAGE_HEIGHT = 842;
const PAGE_WIDTH = 595;

/** Przeciąga myszą po prostokącie [x1, y1, x2, y2] w punktach PDF strony 1. */
async function dragOver(rect) {
  // Dane testowe są u góry strony 1; Tab po wpisaniu wartości mógł przewinąć widok.
  await page.locator('.pdf-viewer-container').evaluate((element) => { element.scrollTop = 0; });
  const box = await page.locator('.pdfViewer .page[data-page-number="1"]').boundingBox();
  const toScreen = (x, y) => [box.x + (x / PAGE_WIDTH) * box.width, box.y + ((PAGE_HEIGHT - y) / PAGE_HEIGHT) * box.height];
  const [x1, y1] = toScreen(rect[0], rect[3]);
  const [x2, y2] = toScreen(rect[2], rect[1]);
  await page.mouse.move(x1, y1);
  await page.mouse.down();
  await page.mouse.move((x1 + x2) / 2, (y1 + y2) / 2, { steps: 4 });
  await page.mouse.move(x2, y2, { steps: 4 });
  await page.mouse.up();
}

async function download(trigger) {
  const [file] = await Promise.all([page.waitForEvent('download'), trigger()]);
  const target = path.join(dir, `${Date.now()}-${file.suggestedFilename()}`);
  await file.saveAs(target);
  return { name: file.suggestedFilename(), bytes: new Uint8Array(await fs.readFile(target)) };
}

/** Tekst, adnotacje i najjaśniejszy piksel w środku prostokątów (punkty PDF) wyeksportowanej strony 1. */
function inspectExport(bytes, rects) {
  return page.evaluate(async ({ data, rects: areas, height }) => {
    const pdf = await globalThis.pdfjsLib.getDocument({ data: new Uint8Array(data) }).promise;
    const first = await pdf.getPage(1);
    const texts = [];
    let annotations = 0;
    for (let number = 1; number <= pdf.numPages; number += 1) {
      const current = await pdf.getPage(number);
      texts.push(...(await current.getTextContent()).items.map((item) => item.str));
      annotations += (await current.getAnnotations()).length;
    }
    const viewport = first.getViewport({ scale: 1 });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await first.render({ canvas, viewport }).promise;
    const context = canvas.getContext('2d');
    // Środek obszaru (bez krawędzi z artefaktami JPEG): najjaśniejszy kanał ze wszystkich pikseli.
    const brightest = areas.map(([x1, y1, x2, y2]) => {
      const pixels = context.getImageData(x1 + 4, height - y2 + 4, x2 - x1 - 8, y2 - y1 - 8).data;
      let max = 0;
      for (let index = 0; index < pixels.length; index += 4) max = Math.max(max, pixels[index], pixels[index + 1], pixels[index + 2]);
      return max;
    });
    const darkest = areas.map(([x1, y1, x2, y2]) => {
      const pixels = context.getImageData(x1, height - y2, x2 - x1, y2 - y1).data;
      let min = 255;
      for (let index = 0; index < pixels.length; index += 4) min = Math.min(min, pixels[index]);
      return min;
    });
    const info = (await pdf.getMetadata()).info;
    return { pages: pdf.numPages, texts, annotations, brightest, darkest, title: info.Title ?? null, author: info.Author ?? null };
  }, { data: Array.from(bytes), rects, height: PAGE_HEIGHT });
}

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pdf-studio-redact-'));
  server = await preview({ preview: { port: 0, strictPort: false }, logLevel: 'silent' });
  browser = await chromium.launch();
});

afterAll(async () => {
  await browser?.close();
  await new Promise((resolve) => server?.httpServer.close(resolve));
  await fs.rm(dir, { recursive: true, force: true });
});

beforeEach(async () => {
  page = await browser.newPage({ acceptDownloads: true, viewport: { width: 1400, height: 1000 } });
  await page.goto(server.resolvedUrls.local[0]);
  const file = path.join(dir, 'dane.pdf');
  await fs.writeFile(file, await buildSensitive());
  await page.locator('#hidden-open-input').setInputFiles(file);
  await page.locator('.annotationLayer [name="konto"]').waitFor();
});

describe('zamazywanie danych wrażliwych', () => {
  it('eksport nie zawiera zamazanych danych: ani tekstu, ani wartości pola, ani metadanych', async () => {
    // Numer konta wpisany w formularz też jest daną do zamazania.
    await page.locator('.annotationLayer [name="konto"]').fill(SENSITIVE.account);
    await page.keyboard.press('Tab');

    await page.getByRole('radio', { name: 'Zamaż dane wrażliwe' }).click();
    await dragOver(SENSITIVE.peselRect);
    await dragOver(SENSITIVE.accountRect);
    await expect.poll(() => page.locator('.redaction-count').innerText()).toBe('2 zamazania na 1 stronie');

    const exported = await download(() => page.getByRole('button', { name: /Eksportuj do udostępnienia/ }).click());
    expect(exported.name).toBe('dane (do udostępnienia).pdf');

    const raw = Buffer.from(exported.bytes).toString('latin1');
    for (const secret of [SENSITIVE.pesel, SENSITIVE.account, 'Kowalski', '/AcroForm', '/Title', '/Author', '/Font']) {
      expect(raw).not.toContain(secret);
    }

    const result = await inspectExport(exported.bytes, [SENSITIVE.peselRect, SENSITIVE.accountRect, SENSITIVE.nameRect]);
    expect(result.pages).toBe(2);
    expect(result.texts.join('').trim()).toBe('');
    expect(result.annotations).toBe(0);
    expect(result.title).toBeNull();
    expect(result.author).toBeNull();
    // PESEL i konto: całe czarne. Imię i nazwisko (nie zamazane) widać na obrazie strony.
    expect(result.brightest[0]).toBeLessThan(40);
    expect(result.brightest[1]).toBeLessThan(40);
    expect(result.darkest[2]).toBeLessThan(120);
    expect(result.brightest[2]).toBeGreaterThan(200);
  });

  it('pędzel zamazuje dane, a zapis oryginału (Ctrl+S) zostaje bez zmian', async () => {
    await page.getByRole('radio', { name: 'Zamaż dane wrażliwe' }).click();
    await page.getByRole('radio', { name: /Pędzel/ }).click();
    await page.getByLabel('Grubość pędzla').selectOption('24');
    const [x1, y1, x2, y2] = SENSITIVE.peselRect;
    const middle = (y1 + y2) / 2;
    // Jedno pociągnięcie wzdłuż linii tekstu: pędzel 24 pt (z zapasem 27 pt) pokrywa 22 pt wysokości obszaru.
    await dragOver([x1 - 4, middle, x2 + 4, middle + 0.1]);

    const exported = await download(() => page.keyboard.press('Control+Shift+E'));
    const result = await inspectExport(exported.bytes, [[x1 + 6, y1, x2 - 6, y2]]);
    expect(result.brightest[0]).toBeLessThan(40);
    expect(Buffer.from(exported.bytes).toString('latin1')).not.toContain(SENSITIVE.pesel);

    // Oryginał: zamazania nie są jego częścią.
    const original = await download(() => page.keyboard.press('Control+s'));
    expect(original.name).toBe('dane.pdf');
    const text = await page.evaluate(async (data) => {
      const pdf = await globalThis.pdfjsLib.getDocument({ data: new Uint8Array(data) }).promise;
      return (await (await pdf.getPage(1)).getTextContent()).items.map((item) => item.str).join(' ');
    }, Array.from(original.bytes));
    expect(text).toContain(SENSITIVE.pesel);
  });

  it('zaznaczenie można usunąć i cofnąć, a po obrocie strony zostaje na niej', async () => {
    await page.getByRole('radio', { name: 'Zamaż dane wrażliwe' }).click();
    await dragOver(SENSITIVE.peselRect);
    await page.locator('.redaction-mark').first().click();
    await page.keyboard.press('Delete');
    await expect.poll(() => page.locator('.redaction-count').innerText()).toBe('Brak zamazań');
    await page.keyboard.press('Control+z');
    await expect.poll(() => page.locator('.redaction-count').innerText()).toBe('1 zamazanie na 1 stronie');

    // Obrót przebudowuje dokument (qpdf): zaznaczenie i narzędzie zostają.
    await page.getByRole('button', { name: 'Obróć stronę 1' }).click();
    await expect.poll(() => page.locator('.redaction-layer[data-page-number="1"] .redaction-mark').count()).toBe(1);
    await expect.poll(() => page.getByRole('radio', { name: 'Zamaż dane wrażliwe' }).getAttribute('aria-checked')).toBe('true');
  });
});
