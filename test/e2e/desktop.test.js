import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { _electron as electron } from 'playwright';
import { PDFDocument } from 'pdf-lib';
import { buildInteractiveForm } from '../fixtures/buildFixtures.mjs';

/** Aplikacja desktopowa: otwarcie pliku z linii poleceń (jak dwuklik w Eksploratorze), zapis do oryginału. */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let app;
let dir;
let file;
let userData;

async function launch(...args) {
  app = await electron.launch({ args: [root, ...args], env: { ...process.env, PDF_STUDIO_HIDDEN: '1', PDF_STUDIO_USER_DATA: userData } });
  const window = await app.firstWindow();
  // Ukryte okno nie dostaje fokusu; emulacja przywraca zdarzenia focus/blur, od których zależą skrypty pól.
  const cdp = await window.context().newCDPSession(window);
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  return window;
}

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pdf-studio-desktop-'));
  // Osobny katalog danych: lista ostatnich plików i zapamiętane pozycje nie trafiają do prawdziwej instalacji.
  userData = await fs.mkdtemp(path.join(os.tmpdir(), 'pdf-studio-userdata-'));
  file = path.join(dir, 'wniosek.pdf');
  await fs.writeFile(file, await buildInteractiveForm());
});
afterEach(async () => {
  // app.exit pomija pytanie o niezapisane zmiany.
  await app?.evaluate(({ app: electronApp }) => electronApp.exit(0)).catch(() => undefined);
  app = undefined;
  await fs.rm(dir, { recursive: true, force: true });
  // Na Windowsie zamknięty Electron jeszcze chwilę trzyma pliki w katalogu danych.
  await fs.rm(userData, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }).catch(() => undefined);
});

/**
 * Wpisuje jak użytkownik i zatwierdza Tabem. Okno testowe jest ukryte, a w nim aktualizacje z piaskownicy
 * skryptów docierają wolniej (brak klatek animacji), dlatego klawisze idą co 150 ms; element.blur() nie
 * zatwierdza pola bez prawdziwego fokusu okna.
 */
async function typeField(page, name, text) {
  const input = page.locator(`.annotationLayer [name="${name}"]`);
  await input.focus();
  await page.waitForTimeout(200);
  for (const character of text) {
    await page.keyboard.press(character);
    await page.waitForTimeout(150);
  }
  await page.keyboard.press('Tab');
}

const sendCommand = (command) => app.evaluate(({ BrowserWindow }, name) => BrowserWindow.getAllWindows()[0].webContents.send('pdf:command', name), command);

describe('aplikacja desktopowa', () => {
  it('otwiera plik podany przy uruchomieniu, wypełnia go i zapisuje w miejscu (Ctrl+S)', async () => {
    const page = await launch(file);
    const cena = page.locator('.annotationLayer [name="cena"]');
    await cena.waitFor({ timeout: 30_000 });
    await page.locator('[data-scripting="ready"]').waitFor();
    expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle())).toBe('wniosek.pdf – PDF Studio');

    await typeField(page, 'cena', '10');
    await typeField(page, 'ilosc', '2');
    await expect.poll(() => page.locator('.annotationLayer [name="suma"]').inputValue()).toBe('20.00 zl');
    await expect.poll(() => page.locator('.status-bar').textContent()).toContain('Niezapisane zmiany');

    await sendCommand('save');
    await expect.poll(() => page.locator('.status-bar').textContent()).toContain('Zapisano');
    const form = (await PDFDocument.load(await fs.readFile(file))).getForm();
    expect(Number(form.getTextField('cena').getText())).toBe(10);
    expect(Number(form.getTextField('suma').getText())).toBe(20);
    // Zapis atomowy nie zostawia plików tymczasowych.
    expect(await fs.readdir(dir)).toEqual(['wniosek.pdf']);
  });

  it('zamknięcie z niezapisanymi zmianami pyta o zapis; „Anuluj” zostawia okno', async () => {
    const page = await launch(file);
    await page.locator('.annotationLayer [name="uwagi"]').waitFor({ timeout: 30_000 });
    await page.locator('[data-scripting="ready"]').waitFor();
    await typeField(page, 'uwagi', 'zmiana');
    await expect.poll(() => page.locator('.status-bar').textContent()).toContain('Niezapisane zmiany');

    // Pytanie w oknie aplikacji (nie systemowe). „Anuluj” zostawia okno.
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
    const question = page.getByRole('alertdialog', { name: 'Zapisać zmiany w „wniosek.pdf”?' });
    await question.waitFor();
    await question.getByRole('button', { name: 'Anuluj' }).click();
    await expect.poll(() => question.count()).toBe(0);
    expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1);

    // „Nie zapisuj”: okno się zamyka, plik bez zmian.
    const before = await fs.readFile(file);
    const closed = app.waitForEvent('close');
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
    await question.getByRole('button', { name: 'Nie zapisuj' }).click();
    await closed;
    app = undefined;
    expect((await fs.readFile(file)).equals(before)).toBe(true);
  });

  it('ekran startowy pokazuje ostatnio otwierane pliki i otwiera je na zapamiętanej stronie', async () => {
    let page = await launch(file);
    await page.locator('.annotationLayer [name="cena"]').waitFor({ timeout: 30_000 });
    await page.getByLabel('Numer strony').fill('3');
    await expect.poll(() => page.getByLabel('Numer strony').inputValue()).toBe('3');
    await page.waitForTimeout(600);
    await app.evaluate(({ app: electronApp }) => electronApp.exit(0));

    page = await launch();
    const recentFile = page.getByRole('navigation', { name: 'Ostatnio otwierane' }).getByRole('button', { name: /wniosek\.pdf/ });
    await recentFile.waitFor({ timeout: 30_000 });
    await recentFile.click();
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle()), { timeout: 30_000 }).toBe('wniosek.pdf – PDF Studio');
    await expect.poll(() => page.getByLabel('Numer strony').inputValue(), { timeout: 15_000 }).toBe('3');
  });

  it('zamknięcie przejrzanego, niezmienionego formularza nie pyta o zapis', async () => {
    const page = await launch(file);
    await page.locator('.annotationLayer [name="cena"]').waitFor({ timeout: 30_000 });
    await page.locator('[data-scripting="ready"]').waitFor();
    // Przewinięcie przez wszystkie strony: PDF.js zapisuje wtedy do storage nieruszone wartości pól.
    for (const number of ['2', '3', '1']) {
      await page.getByLabel('Numer strony').fill(number);
      await page.getByLabel('Numer strony').press('Enter');
      await page.waitForTimeout(400);
    }
    await page.locator('.annotationLayer [name="uwagi"]').click();
    await page.locator('.pdf-viewer-container').click({ position: { x: 5, y: 5 } });
    await page.waitForTimeout(400);
    expect(await page.locator('.status-bar').textContent()).toContain('Zapisano');
    const closed = app.waitForEvent('close');
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
    await closed;
    app = undefined;
  });

  it('zamknięcie z niewyeksportowanymi zamazaniami pyta o eksport i zapisuje nowy plik obok oryginału', async () => {
    const page = await launch(file);
    await page.locator('.annotationLayer [name="cena"]').waitFor({ timeout: 30_000 });
    await page.getByRole('radio', { name: 'Zamaż dane wrażliwe' }).click();
    // Prostokąt na etykiecie „Cena” (punkty PDF 36–100 × 755–785 na stronie 595 × 842).
    const box = await page.locator('.pdfViewer .page[data-page-number="1"]').boundingBox();
    const at = (x, y) => [box.x + (x / 595) * box.width, box.y + ((842 - y) / 842) * box.height];
    await page.mouse.move(...at(36, 785));
    await page.mouse.down();
    await page.mouse.move(...at(100, 755), { steps: 5 });
    await page.mouse.up();
    await expect.poll(() => page.locator('.redaction-count').textContent()).toBe('1 zamazanie na 1 stronie');

    const target = path.join(dir, 'wniosek (do udostępnienia).pdf');
    await app.evaluate(({ dialog }, filePath) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath }); }, target);
    const before = await fs.readFile(file);
    const closed = app.waitForEvent('close');
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
    const question = page.getByRole('alertdialog', { name: 'Wyeksportować PDF z zamazaniami?' });
    await question.waitFor();
    await question.getByRole('button', { name: 'Eksportuj…' }).click();
    await closed;
    app = undefined;

    const exported = await PDFDocument.load(await fs.readFile(target));
    expect(exported.getPageCount()).toBe(3);
    expect(exported.getForm().getFields()).toHaveLength(0);
    expect((await fs.readFile(file)).equals(before)).toBe(true);
  });

  it('bez argumentu pokazuje ekran startowy', async () => {
    const page = await launch();
    await expect.poll(() => page.locator('h1').textContent()).toContain('PDF');
  });
});
