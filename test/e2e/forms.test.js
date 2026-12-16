import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { PDFDocument, PDFName } from 'pdf-lib';
import { buildCombForm, buildInteractiveForm, buildPlain } from '../fixtures/buildFixtures.mjs';

/**
 * Test „czy to naprawdę działa jak w Acrobacie”: skrypty z PDF muszą się wykonać w aplikacji
 * (obliczenia, formatowanie, walidacja, akcja przycisku), a zapisany plik musi mieć wartości
 * w ORYGINALNYCH polach, z zachowanymi skryptami.
 */

let server;
let browser;
let page;
let dir;
let dialogs;

const field = (name) => page.locator(`.annotationLayer [name="${name}"]`);

async function openFixture(bytes, name = 'formularz.pdf') {
  const file = path.join(dir, name);
  await fs.writeFile(file, bytes);
  await page.locator('#hidden-open-input').setInputFiles(file);
}

async function typeInto(name, text) {
  await field(name).click();
  await expect.poll(() => field(name).evaluate((element) => element === document.activeElement)).toBe(true);
  await page.keyboard.type(text, { delay: 20 });
  await page.keyboard.press('Tab');
}

async function downloadSaved() {
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')]);
  const target = path.join(dir, `pobrany-${Date.now()}.pdf`);
  await download.saveAs(target);
  return new Uint8Array(await fs.readFile(target));
}

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pdf-studio-e2e-'));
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
  dialogs = [];
  page.on('dialog', async (dialog) => { dialogs.push(dialog.message()); await dialog.accept(); });
  await page.goto(server.resolvedUrls.local[0]);
});

describe('formularz interaktywny (AcroForm + JavaScript)', () => {
  beforeEach(async () => {
    await openFixture(await buildInteractiveForm());
    await field('cena').waitFor();
    await page.locator('[data-scripting="ready"]').waitFor();
  });

  it('pokazuje natywne kontrolki dla wszystkich typów pól', async () => {
    const names = await page.locator('.annotationLayer [name]').evaluateAll((elements) =>
      elements.map((element) => `${element.getAttribute('name')}:${element.tagName.toLowerCase()}:${element.type}`));
    expect(names).toEqual(expect.arrayContaining([
      'cena:input:text', 'ilosc:input:text', 'suma:input:text', 'zgoda:input:checkbox',
      'dostawa:input:radio', 'kraj:select:select-one', 'uwagi:textarea:textarea',
    ]));
    expect(await field('suma').isDisabled() || await field('suma').getAttribute('readonly') !== null).toBe(true);
  });

  it('wykonuje skrypty: formatowanie, obliczenie sumy i walidację', async () => {
    await typeInto('cena', '12.5');
    await typeInto('ilosc', '3');
    await expect.poll(() => field('cena').inputValue()).toBe('12.50');
    await expect.poll(() => field('suma').inputValue()).toBe('37.50 zl');

    // Walidacja z PDF: app.alert + odrzucenie wartości.
    await field('ilosc').fill('');
    await typeInto('ilosc', '150');
    await expect.poll(() => dialogs).toContain('Maksymalnie 100 sztuk.');
    await expect.poll(() => field('ilosc').inputValue()).not.toBe('150');
  });

  it('wykonuje akcję JavaScript przycisku', async () => {
    await page.locator('.annotationLayer .buttonWidgetAnnotation.pushButton').click();
    await expect.poll(() => field('uwagi').inputValue()).toBe('Uzupelnione przez skrypt');
  });

  it('zapisuje wartości do oryginalnych pól i zachowuje skrypty', async () => {
    await typeInto('cena', '12.5');
    await typeInto('ilosc', '3');
    await field('zgoda').check();
    await field('dostawa').nth(1).check();
    await field('kraj').selectOption('Niemcy');
    await field('uwagi').fill('Dzień dobry, zażółć gęślą jaźń');
    await expect.poll(() => field('suma').inputValue()).toBe('37.50 zl');

    const saved = await downloadSaved();
    const pdf = await PDFDocument.load(saved);
    const form = pdf.getForm();
    expect(form.getFields().map((item) => item.getName()).sort()).toEqual(['cena', 'dostawa', 'ilosc', 'kraj', 'suma', 'uwagi', 'wypelnij', 'zgoda']);
    expect(Number(form.getTextField('cena').getText())).toBe(12.5);
    expect(form.getTextField('ilosc').getText()).toBe('3');
    expect(Number(form.getTextField('suma').getText())).toBe(37.5);
    expect(form.getCheckBox('zgoda').isChecked()).toBe(true);
    expect(form.getRadioGroup('dostawa').getSelected()).toBe('odbior');
    expect(form.getDropdown('kraj').getSelected()).toEqual(['Niemcy']);
    expect(form.getTextField('uwagi').getText()).toBe('Dzień dobry, zażółć gęślą jaźń');
    // Skrypty zostają w pliku (inny program, np. Acrobat, dalej będzie liczył sumę).
    const actions = form.getTextField('suma').acroField.dict.get(PDFName.of('AA'));
    expect(String(actions)).toContain('AFSimple_Calculate');
    expect(pdf.getPageCount()).toBe(3);
  });

  it('wartości przetrwają ponowne otwarcie zapisanego pliku', async () => {
    await typeInto('cena', '7');
    await typeInto('ilosc', '2');
    await expect.poll(() => field('suma').inputValue()).toBe('14.00 zl');
    const saved = await downloadSaved();
    await openFixture(saved, 'ponownie.pdf');
    await expect.poll(() => field('cena').inputValue()).toBe('7.00');
    await expect.poll(() => field('suma').inputValue()).toBe('14.00 zl');
  });

  it('usunięcie i przestawienie stron zachowuje formularz i wpisane wartości', async () => {
    await typeInto('cena', '5');
    await page.getByRole('button', { name: 'Usuń stronę 2' }).click();
    await expect.poll(() => page.locator('.thumbnail-item').count()).toBe(2);
    await field('cena').waitFor();
    await expect.poll(() => field('cena').inputValue()).toBe('5.00');
    // Skrypty działają też po przebudowie dokumentu.
    await typeInto('ilosc', '4');
    await expect.poll(() => field('suma').inputValue()).toBe('20.00 zl');

    const saved = await downloadSaved();
    const pdf = await PDFDocument.load(saved);
    expect(pdf.getPageCount()).toBe(2);
    expect(Number(pdf.getForm().getTextField('suma').getText())).toBe(20);
  });

  it('„Wyczyść formularz” przywraca wartości domyślne (po potwierdzeniu)', async () => {
    await typeInto('cena', '12.5');
    await field('zgoda').check();
    await field('kraj').selectOption('Niemcy');
    await page.getByRole('button', { name: 'Wyczyść formularz' }).click();
    const question = page.getByRole('alertdialog', { name: 'Wyczyścić formularz?' });
    await question.getByRole('button', { name: 'Anuluj' }).click();
    expect(await field('cena').inputValue()).toBe('12.50');
    await page.getByRole('button', { name: 'Wyczyść formularz' }).click();
    await question.getByRole('button', { name: 'Wyczyść' }).click();
    await expect.poll(() => field('cena').inputValue()).toBe('');
    expect(await field('zgoda').isChecked()).toBe(false);
    await expect.poll(() => field('kraj').inputValue()).toBe('Polska');
  });

  it('obraca stronę i zachowuje wpisane wartości', async () => {
    await typeInto('cena', '5');
    await page.getByRole('button', { name: 'Obróć stronę 1' }).click();
    // Po przebudowie miniatura pierwszej strony jest pozioma.
    await expect.poll(() => page.locator('.thumbnail-canvas').first().evaluate((canvas) => canvas.width > canvas.height), { timeout: 20_000 }).toBe(true);
    await field('cena').waitFor();
    await expect.poll(() => field('cena').inputValue()).toBe('5.00');
    const pdf = await PDFDocument.load(await downloadSaved());
    expect(pdf.getPage(0).getRotation().angle).toBe(90);
    expect(Number(pdf.getForm().getTextField('cena').getText())).toBe(5);
  });

  it('wstawia pustą stronę i strony z innego PDF', async () => {
    await page.getByRole('button', { name: 'Wstaw pustą stronę' }).click();
    await expect.poll(() => page.locator('.thumbnail-item').count()).toBe(4);
    const other = path.join(dir, 'inny.pdf');
    await fs.writeFile(other, await buildPlain(2));
    await page.locator('#hidden-insert-input').setInputFiles(other);
    await expect.poll(() => page.locator('.thumbnail-item').count()).toBe(6);
  });

  it('zapis z hasłem: plik jest zaszyfrowany i otwiera się po podaniu hasła', async () => {
    await typeInto('cena', '3');
    await page.getByRole('button', { name: /Ustaw hasło/ }).click();
    await page.locator('#pdf-password').fill('tajne123');
    await page.locator('#pdf-password-confirm').fill('tajne123');
    await page.getByRole('dialog').getByRole('button', { name: 'Ustaw hasło' }).click();
    const saved = await downloadSaved();
    await expect(PDFDocument.load(saved)).rejects.toThrow(/encrypt/i);

    await openFixture(saved, 'zaszyfrowany.pdf');
    await page.locator('#pdf-password').fill('zle');
    await page.getByRole('dialog').getByRole('button', { name: 'Otwórz' }).click();
    await expect.poll(() => page.locator('.password-error').textContent()).toContain('Nieprawidłowe hasło');
    await page.locator('#pdf-password').fill('tajne123');
    await page.getByRole('dialog').getByRole('button', { name: 'Otwórz' }).click();
    await expect.poll(() => field('cena').inputValue()).toBe('3.00');
  });
});

describe('pola z kratkami (comb)', () => {
  beforeEach(async () => {
    await openFixture(await buildCombForm(), 'kratki.pdf');
    await field('nazwisko').waitFor();
    await page.locator('[data-scripting="ready"]').waitFor();
  });

  it('przed kliknięciem pokazuje sformatowaną wartość z odstępami między słowami', async () => {
    await expect.poll(() => field('nazwisko').inputValue()).toBe('JAN KOWALSKI');
    await field('nazwisko').click();
    await expect.poll(() => field('nazwisko').inputValue()).toBe('Jan Kowalski');
    await page.keyboard.press('Tab');
    await expect.poll(() => field('nazwisko').inputValue()).toBe('JAN KOWALSKI');
  });

  it('po wpisaniu wszystkich znaków tekst nie przesuwa się względem kratek', async () => {
    await field('kod').click();
    await page.keyboard.type('ab1234', { delay: 20 });
    await expect.poll(() => field('kod').inputValue()).toBe('ab1234');
    expect(await field('kod').evaluate((element) => element.scrollLeft)).toBe(0);
    // Kliknięcie obok pola: Tab z ostatniego pola wychodzi poza stronę, a wtedy PDF.js celowo nie zatwierdza.
    const box = await page.locator('.pdfViewer .page').first().boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect.poll(() => field('kod').inputValue()).toBe('AB1234');
  });
});

describe('podgląd wydruku', () => {
  beforeEach(async () => {
    await openFixture(await buildCombForm(), 'kratki.pdf');
    await field('kod').waitFor();
    await page.locator('[data-scripting="ready"]').waitFor();
    // Zamiast systemowego okna drukowania: zapamiętaj, ile stron trafiło do wydruku i co na nich jest.
    await page.evaluate(() => {
      window.print = () => {
        const images = [...document.querySelectorAll('#print-container img')];
        window.printed = { pages: images.length, style: [...document.head.querySelectorAll('style')].map((s) => s.textContent).join('\n') };
      };
    });
  });

  it('Ctrl+P otwiera podgląd z wypełnionymi polami, potem drukuje wybrane strony', async () => {
    await field('kod').click();
    await page.keyboard.type('xy99');
    await page.keyboard.press('Control+p');
    const dialog = page.getByRole('dialog');
    await dialog.waitFor();
    // Pole zostało zatwierdzone przed podglądem: skrypt formatowania zadziałał.
    await expect.poll(() => field('kod').inputValue()).toBe('XY99');
    await expect.poll(() => dialog.locator('.print-preview img').count()).toBe(1);

    await dialog.getByRole('button', { name: /Drukuj \(1 str\.\)/ }).click();
    await expect.poll(() => page.evaluate(() => window.printed?.pages), { timeout: 20_000 }).toBe(1);
    expect(await page.evaluate(() => window.printed.style)).toContain('size: portrait');
    await expect.poll(() => dialog.count()).toBe(0);
  });

  it('błędny zakres stron blokuje drukowanie', async () => {
    await page.keyboard.press('Control+p');
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Zakres stron').fill('2-5');
    await expect.poll(() => dialog.getByRole('alert').textContent()).toContain('poza zakres');
    expect(await dialog.getByRole('button', { name: /^Drukuj/ }).isDisabled()).toBe(true);
    await page.keyboard.press('Escape');
    await expect.poll(() => dialog.count()).toBe(0);
  });
});

describe('adnotacje', () => {
  it('dodaje tekst na stronie i zapisuje go jako adnotację FreeText', async () => {
    await openFixture(await buildPlain(1, 'Bez formularza'));
    await page.locator('.pdfViewer .page').first().waitFor();
    await page.getByRole('radio', { name: 'Dodaj tekst' }).click();
    const box = await page.locator('.pdfViewer .page').first().boundingBox();
    await page.mouse.click(box.x + 150, box.y + 300);
    await page.keyboard.type('Podpisano: Jan');
    await page.keyboard.press('Escape');
    await page.getByRole('radio', { name: 'Wypełnij formularz' }).click();

    const saved = await downloadSaved();
    const pdf = await PDFDocument.load(saved);
    const annots = pdf.getPage(0).node.Annots();
    const subtypes = annots ? annots.asArray().map((ref) => String(pdf.context.lookup(ref).get(PDFName.of('Subtype')))) : [];
    expect(subtypes).toContain('/FreeText');
  });
});
