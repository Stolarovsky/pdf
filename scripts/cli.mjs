#!/usr/bin/env node
/**
 * PDF Studio z wiersza poleceń: wypełnianie formularzy bez okna aplikacji.
 *
 * Działa na tej samej aplikacji co okno (dist/, otwarte w niewidocznym Chromium), więc skrypty formularza
 * (formatowanie, obliczenia, walidacja) wykonują się tak samo, a zapis trafia do oryginalnych pól.
 *
 *   npm run cli -- fields wniosek.pdf [--json]
 *   npm run cli -- fill wniosek.pdf -o wynik.pdf --set "Imię=Jan" --set "zgoda=tak" [--values dane.json]
 *   npm run cli -- render wynik.pdf --page 1 -o strona1.png [--dpi 110]
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { build, preview } from 'vite';
import { PDFCheckBox, PDFDocument, PDFDropdown, PDFOptionList, PDFRadioGroup, PDFTextField } from 'pdf-lib';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const HELP = `PDF Studio CLI

  fields <plik.pdf> [--json]
      Lista pól: nazwa, typ, strona, wartość, opcje i podpis z dokumentu.

  fill <plik.pdf> -o <wynik.pdf> [--set "nazwa=wartość"]... [--values dane.json] [--in-place]
      Wypełnia pola jak użytkownik (działają skrypty formularza) i zapisuje wynik.
      Pole tekstowe: dowolny tekst. Pole wyboru: tak/nie. Przycisk opcji: wartość opcji
      (jak w kolumnie „opcje” z komendy fields). Lista: tekst opcji.
      dane.json: {"nazwa pola": "wartość", ...}

  render <plik.pdf> --page <n> -o <obraz.png> [--dpi 110]
      Obraz strony tak, jak wyjdzie z drukarki (z wartościami pól).

  Wspólne: --password <hasło> dla plików chronionych hasłem.`;

function parseArgs(argv) {
  const args = { _: [], set: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = () => {
      const value = argv[++index];
      if (value === undefined) throw new Error(`Brak wartości dla ${arg}.`);
      return value;
    };
    if (arg === '-o' || arg === '--output') args.output = next();
    else if (arg === '--set') args.set.push(next());
    else if (arg === '--values') args.values = next();
    else if (arg === '--page') args.page = Number(next());
    else if (arg === '--dpi') args.dpi = Number(next());
    else if (arg === '--password') args.password = next();
    else if (arg === '--json') args.json = true;
    else if (arg === '--in-place') args.inPlace = true;
    else if (arg === '-h' || arg === '--help') args.help = true;
    else if (arg.startsWith('-')) throw new Error(`Nieznana opcja ${arg}.`);
    else args._.push(arg);
  }
  return args;
}

async function ensureBuilt() {
  try {
    await fs.access(path.join(root, 'dist', 'index.html'));
  } catch {
    console.error('Brak dist/: budowanie aplikacji (jednorazowo)…');
    await build({ root, logLevel: 'error' });
  }
}

/** Otwiera plik w aplikacji (niewidoczne Chromium) i zwraca stronę z gotowym dokumentem. */
async function openSession(file, password) {
  await ensureBuilt();
  const server = await preview({ root, preview: { port: 0, strictPort: false }, logLevel: 'silent' });
  const browser = await chromium.launch();
  const page = await browser.newPage({ acceptDownloads: true, viewport: { width: 1400, height: 1000 } });
  const alerts = [];
  page.on('dialog', async (dialog) => { alerts.push(dialog.message()); await dialog.accept(); });
  const close = async () => {
    await browser.close();
    await new Promise((resolve) => server.httpServer.close(resolve));
  };
  try {
    await page.goto(`${server.resolvedUrls.local[0]}?automation`);
    await page.locator('#hidden-open-input').setInputFiles(file);
    const passwordInput = page.locator('#pdf-password');
    await Promise.race([
      page.waitForFunction(() => window.pdfStudioAutomation?.isReady(), null, { timeout: 60_000 }),
      passwordInput.waitFor({ timeout: 60_000 }),
    ]);
    if (await passwordInput.isVisible().catch(() => false)) {
      if (!password) throw new Error('Plik jest chroniony hasłem: podaj --password.');
      await passwordInput.fill(password);
      await page.getByRole('dialog').getByRole('button', { name: 'Otwórz' }).click();
      await page.waitForFunction(() => window.pdfStudioAutomation?.isReady(), null, { timeout: 30_000 })
        .catch(() => { throw new Error('Nieprawidłowe hasło.'); });
    }
    // Piaskownica skryptów formularza (gdy dokument ma skrypty) startuje chwilę po wczytaniu.
    await page.locator('[data-scripting="ready"]').waitFor({ timeout: 10_000 }).catch(() => undefined);
    return { page, alerts, close };
  } catch (error) {
    await close();
    throw error;
  }
}

async function listFields(page) {
  return page.evaluate(() => window.pdfStudioAutomation.fields());
}

function printFields(fields) {
  const groups = new Map();
  for (const field of fields) {
    const group = groups.get(field.name);
    if (group) {
      if (field.exportValue) group.options.push(field.exportValue);
      if (field.type === 'radio' && field.value && field.value !== 'Off') group.value = field.value;
    } else {
      groups.set(field.name, { ...field, options: field.options ? [...field.options] : field.exportValue && field.type === 'radio' ? [field.exportValue] : [] });
    }
  }
  for (const field of groups.values()) {
    const value = field.type === 'checkbox' ? (field.value && field.value !== 'Off' ? 'tak' : 'nie') : field.value ?? '';
    const details = [
      `str. ${field.page}`,
      field.type + (field.comb ? `, ${field.maxLength} kratek` : field.maxLength ? `, max ${field.maxLength} znaków` : ''),
      field.readOnly && 'tylko do odczytu',
      field.required && 'wymagane',
    ].filter(Boolean).join(' · ');
    console.log(`• ${field.name}  [${details}]`);
    const description = [field.label, field.tooltip && field.tooltip !== field.label ? `(${field.tooltip})` : ''].filter(Boolean).join(' ');
    if (description) console.log(`    opis: ${description}`);
    if (field.options.length) console.log(`    opcje: ${field.options.join(' | ')}`);
    if (value !== '' && value !== 'Off') console.log(`    wartość: ${value}`);
  }
}

const YES = new Set(['tak', 'yes', 'true', '1', 'on', 'x']);
const NO = new Set(['nie', 'no', 'false', '0', 'off', '']);

/** Wpisuje wartość przez kontrolkę na stronie, jak użytkownik, i zatwierdza pole. */
async function setField(page, fields, name, value) {
  const matches = fields.filter((field) => field.name === name);
  if (!matches.length) throw new Error(`Nie ma pola „${name}”. Sprawdź nazwy komendą fields.`);
  const field = matches[0];
  if (field.readOnly) throw new Error(`Pole „${name}” jest tylko do odczytu.`);
  await page.evaluate((number) => window.pdfStudioAutomation.goToPage(number), field.page);
  const controls = page.locator(`.annotationLayer [name="${name.replace(/"/g, '\\"')}"]`);
  await controls.first().waitFor({ timeout: 15_000 });
  const text = String(value);

  if (field.type === 'checkbox') {
    const wanted = text.toLowerCase();
    if (!YES.has(wanted) && !NO.has(wanted)) throw new Error(`Pole wyboru „${name}”: użyj tak albo nie.`);
    const control = controls.first();
    if ((await control.isChecked()) !== YES.has(wanted)) await control.click();
  } else if (field.type === 'radio') {
    const index = matches.findIndex((option) => option.exportValue === text);
    if (index < 0) throw new Error(`Przycisk opcji „${name}”: dostępne opcje to ${matches.map((option) => option.exportValue).join(', ')}.`);
    await controls.nth(index).check();
  } else if (field.type === 'select' || field.type === 'list') {
    await controls.first().selectOption({ label: text }).catch(() => controls.first().selectOption(text));
  } else if (field.type === 'text' || field.type === 'textarea') {
    const control = controls.first();
    await control.click();
    // Fokus musi dotrzeć do piaskownicy skryptów, zanim zaczniemy pisać; inaczej pierwsze znaki giną.
    await page.waitForFunction((element) => element === document.activeElement, await control.elementHandle());
    await page.waitForTimeout(150);
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Delete');
    // Znak po znaku, jak na klawiaturze: skrypty Keystroke (np. AFNumber_Keystroke) sprawdzają każdy znak.
    if (text) await page.keyboard.type(text, { delay: 20 });
  } else {
    throw new Error(`Pola typu ${field.type} („${name}”) nie da się wypełnić z CLI.`);
  }
  // Zatwierdzenie: fokus na widok dokumentu (jak kliknięcie obok pola) uruchamia skrypty formatowania.
  await page.locator('.pdf-viewer-container').focus();
  await page.waitForTimeout(80);
}

/** Wartości pól zapisane w pliku (pdf-lib). Pliki z hasłem: bez odczytu (pdf-lib nie odszyfrowuje). */
async function savedValues(bytes, password) {
  const values = new Map();
  if (password) return values;
  // pdf-lib wypisuje ostrzeżenia o każdym nietypowym obiekcie w pliku: tu są zbędne.
  const { log, warn } = console;
  console.log = () => {};
  console.warn = () => {};
  try {
    const form = (await PDFDocument.load(bytes, { updateMetadata: false })).getForm();
    for (const field of form.getFields()) {
      let value;
      if (field instanceof PDFTextField) value = field.getText() ?? '';
      else if (field instanceof PDFCheckBox) value = field.isChecked() ? 'tak' : 'nie';
      else if (field instanceof PDFRadioGroup) value = field.getSelected() ?? '';
      else if (field instanceof PDFDropdown || field instanceof PDFOptionList) value = field.getSelected().join(', ');
      else continue;
      values.set(field.getName(), value);
    }
  } catch {
    // Pliki zaszyfrowane albo takie, których pdf-lib nie odczyta: wartości poda aplikacja (displayValues).
  } finally {
    console.log = log;
    console.warn = warn;
  }
  return values;
}

/** Wartości pól według aplikacji (gdy pdf-lib nie odczyta pliku, np. zaszyfrowanego). */
function displayValues(fields) {
  const values = new Map();
  for (const field of fields) {
    if (field.type === 'checkbox') values.set(field.name, field.value && field.value !== 'Off' ? 'tak' : 'nie');
    else if (field.type === 'radio') {
      if (field.value === true || (typeof field.value === 'string' && field.value !== 'Off' && field.value === field.exportValue)) values.set(field.name, field.exportValue);
      else if (!values.has(field.name)) values.set(field.name, '');
    } else if (['text', 'textarea', 'select', 'list'].includes(field.type)) values.set(field.name, field.value ?? '');
  }
  return values;
}

async function readValues(args) {
  const values = {};
  if (args.values) Object.assign(values, JSON.parse(await fs.readFile(args.values, 'utf8')));
  for (const pair of args.set) {
    const split = pair.indexOf('=');
    if (split < 1) throw new Error(`--set "${pair}": użyj formatu "nazwa=wartość".`);
    values[pair.slice(0, split)] = pair.slice(split + 1);
  }
  return values;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const [command, file] = args._;
  if (args.help || !command) {
    console.log(HELP);
    return;
  }
  if (!file) throw new Error('Podaj plik PDF.');
  const input = path.resolve(file);
  await fs.access(input).catch(() => { throw new Error(`Nie ma pliku ${input}.`); });

  if (command === 'fields') {
    const session = await openSession(input, args.password);
    try {
      const fields = await listFields(session.page);
      if (args.json) console.log(JSON.stringify(fields, null, 2));
      else if (!fields.length) console.log('Ten dokument nie ma pól formularza.');
      else printFields(fields);
    } finally {
      await session.close();
    }
    return;
  }

  if (command === 'fill') {
    if (!args.output && !args.inPlace) throw new Error('Podaj plik wynikowy (-o wynik.pdf) albo --in-place.');
    const output = args.inPlace ? input : path.resolve(args.output);
    const values = await readValues(args);
    if (!Object.keys(values).length) throw new Error('Nic do wpisania: użyj --set albo --values.');
    const session = await openSession(input, args.password);
    try {
      const fields = await listFields(session.page);
      let initial = await savedValues(new Uint8Array(await fs.readFile(input)), args.password);
      if (!initial.size) initial = displayValues(fields);
      for (const [name, value] of Object.entries(values)) await setField(session.page, fields, name, value);
      const bytes = await session.page.evaluate(() => window.pdfStudioAutomation.bytes());
      const temporary = `${output}.tmp-${process.pid}`;
      await fs.writeFile(temporary, Uint8Array.from(bytes));
      await fs.rename(temporary, output);
      console.log(`Zapisano ${output}`);
      // Wartości odczytane z zapisanego pliku: to, co zobaczy każdy inny program.
      let saved = await savedValues(Uint8Array.from(bytes), args.password);
      if (!saved.size) saved = displayValues(await listFields(session.page));
      for (const name of Object.keys(values)) console.log(`  ${name} = ${saved.get(name) ?? '(nie odczytano)'}`);
      const changed = [...saved].filter(([name, value]) => !(name in values) && value !== (initial.get(name) ?? value));
      for (const [name, value] of changed) console.log(`  ${name} = ${value}  (przeliczone przez formularz)`);
      for (const alert of session.alerts) console.log(`  Komunikat formularza: ${alert}`);
    } finally {
      await session.close();
    }
    return;
  }

  if (command === 'render') {
    if (!args.output) throw new Error('Podaj plik obrazu (-o strona.png).');
    const session = await openSession(input, args.password);
    try {
      const count = await session.page.evaluate(() => window.pdfStudioAutomation.pageCount());
      const number = args.page || 1;
      if (number < 1 || number > count) throw new Error(`Dokument ma ${count} stron.`);
      const bytes = await session.page.evaluate(([page, dpi]) => window.pdfStudioAutomation.render(page, dpi), [number, args.dpi || 110]);
      await fs.writeFile(path.resolve(args.output), Uint8Array.from(bytes));
      console.log(`Zapisano ${path.resolve(args.output)} (strona ${number} z ${count})`);
    } finally {
      await session.close();
    }
    return;
  }

  throw new Error(`Nieznana komenda „${command}”.\n\n${HELP}`);
}

main().catch((error) => {
  console.error(`Błąd: ${error.message}`);
  process.exitCode = 1;
});
