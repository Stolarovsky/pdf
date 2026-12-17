/**
 * Generuje testowe PDF-y z prawdziwym formularzem AcroForm i skryptami JavaScript (jak formularze z Acrobata):
 * obliczenia (AFSimple_Calculate), formatowanie liczb (AFNumber_Format), walidacja, przycisk z akcją JS.
 * Uruchom: node test/fixtures/buildFixtures.mjs
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, PDFName, PDFString, StandardFonts } from 'pdf-lib';

const here = path.dirname(fileURLToPath(import.meta.url));

function js(context, code) {
  return context.obj({ S: PDFName.of('JavaScript'), JS: PDFString.of(code) });
}

/** Dodaje akcje dodatkowe (/AA) do pola: K/F/V/C jak w Acrobacie. */
function setActions(field, context, actions) {
  const aa = {};
  for (const [key, code] of Object.entries(actions)) aa[key] = js(context, code);
  field.acroField.dict.set(PDFName.of('AA'), context.obj(aa));
}

export async function buildInteractiveForm() {
  const doc = await PDFDocument.create();
  doc.setTitle('Formularz testowy');
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const form = doc.getForm();
  const { context } = doc;

  const page = doc.addPage([595, 842]);
  const label = (text, y) => page.drawText(text, { x: 40, y: y + 6, size: 11, font });

  label('Cena', 760);
  const cena = form.createTextField('cena');
  cena.addToPage(page, { x: 160, y: 755, width: 150, height: 22 });
  label('Ilosc', 720);
  const ilosc = form.createTextField('ilosc');
  ilosc.addToPage(page, { x: 160, y: 715, width: 150, height: 22 });
  label('Suma', 680);
  const suma = form.createTextField('suma');
  suma.addToPage(page, { x: 160, y: 675, width: 150, height: 22 });
  suma.enableReadOnly();

  // Formatowanie i walidacja jak w formularzach Acrobata.
  setActions(cena, context, {
    K: 'AFNumber_Keystroke(2, 0, 0, 0, "", true);',
    F: 'AFNumber_Format(2, 0, 0, 0, "", true);',
  });
  setActions(ilosc, context, {
    V: 'if (event.value !== "" && Number(event.value) > 100) { app.alert("Maksymalnie 100 sztuk."); event.rc = false; }',
  });
  setActions(suma, context, {
    C: 'AFSimple_Calculate("PRD", new Array("cena", "ilosc"));',
    F: 'AFNumber_Format(2, 0, 0, 0, " zl", false);',
  });

  label('Zgoda', 640);
  const zgoda = form.createCheckBox('zgoda');
  zgoda.addToPage(page, { x: 160, y: 637, width: 16, height: 16 });

  label('Dostawa', 600);
  const dostawa = form.createRadioGroup('dostawa');
  dostawa.addOptionToPage('kurier', page, { x: 160, y: 597, width: 16, height: 16 });
  dostawa.addOptionToPage('odbior', page, { x: 230, y: 597, width: 16, height: 16 });

  label('Kraj', 560);
  const kraj = form.createDropdown('kraj');
  kraj.addOptions(['Polska', 'Niemcy', 'Czechy']);
  kraj.select('Polska');
  kraj.addToPage(page, { x: 160, y: 555, width: 150, height: 22 });

  label('Uwagi', 500);
  const uwagi = form.createTextField('uwagi');
  uwagi.enableMultiline();
  uwagi.addToPage(page, { x: 160, y: 460, width: 300, height: 60 });

  const przycisk = form.createButton('wypelnij');
  przycisk.addToPage('Wypelnij uwagi', page, { x: 160, y: 420, width: 120, height: 24 });
  // Akcja przycisku: /A na widgecie.
  przycisk.acroField.getWidgets()[0].dict.set(PDFName.of('A'), js(context, 'this.getField("uwagi").value = "Uzupelnione przez skrypt";'));

  // Kolejność obliczeń (/CO) jest wymagana, żeby przeglądarka przeliczała pole „suma”.
  form.acroForm.dict.set(PDFName.of('CO'), context.obj([suma.acroField.ref]));

  const second = doc.addPage([595, 842]);
  second.drawText('Strona 2 bez formularza', { x: 40, y: 780, size: 14, font });
  const third = doc.addPage([595, 842]);
  third.drawText('Strona 3', { x: 40, y: 780, size: 14, font });

  return doc.save({ updateFieldAppearances: true });
}

/**
 * Formularz z polami z kratkami (comb), jak we wnioskach urzędów i dostawców energii: każdy znak w osobnej
 * kratce, skrypt formatowania zamienia tekst na wielkie litery. Pole „nazwisko” ma już wartość
 * „Jan Kowalski”, a wygląd zapisany w pliku pokazuje „JAN KOWALSKI” (tak jak po zapisie w Acrobacie).
 */
export async function buildCombForm() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const form = doc.getForm();
  const { context } = doc;
  const page = doc.addPage([595, 842]);
  const label = (text, y) => page.drawText(text, { x: 40, y: y + 6, size: 11, font });

  label('Nazwisko', 760);
  const nazwisko = form.createTextField('nazwisko');
  nazwisko.setMaxLength(20);
  nazwisko.enableCombing();
  nazwisko.setText('JAN KOWALSKI');
  nazwisko.addToPage(page, { x: 130, y: 755, width: 400, height: 20 });

  label('Kod', 720);
  const kod = form.createTextField('kod');
  kod.setMaxLength(6);
  kod.enableCombing();
  kod.addToPage(page, { x: 130, y: 715, width: 120, height: 20 });

  const upper = 'if (event.value) event.value = event.value.toUpperCase();';
  setActions(nazwisko, context, { F: upper });
  setActions(kod, context, { F: upper });

  // Zasoby czcionek formularza (/DR), jak w formularzach z Acrobata: bez nich PDF.js nie narysuje polskich
  // znaków w polu (pdf-lib ich nie tworzy, wstawia czcionkę tylko do wyglądu pól).
  form.acroForm.dict.set(PDFName.of('DR'), context.obj({ Font: context.obj({ Helvetica: font.ref }) }));

  // Wygląd z wielkimi literami, a wartość pola zapisana tak, jak ją wpisano.
  const withAppearance = await PDFDocument.load(await doc.save({ updateFieldAppearances: true }));
  withAppearance.getForm().getTextField('nazwisko').acroField.dict.set(PDFName.of('V'), PDFString.of('Jan Kowalski'));
  return withAppearance.save({ updateFieldAppearances: false });
}

export async function buildPlain(pages = 2, title = 'Inny dokument') {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let index = 0; index < pages; index += 1) {
    doc.addPage([595, 842]).drawText(`${title} - strona ${index + 1}`, { x: 40, y: 780, size: 14, font });
  }
  return doc.save();
}

/**
 * Dokument z danymi wrażliwymi do testów zamazywania: PESEL w treści strony, numer konta wpisany w pole
 * formularza i dane w metadanych. Współrzędne (punkty PDF) są eksportowane, żeby test trafił w dane.
 */
export const SENSITIVE = {
  pesel: '85010112345',
  account: 'PL61109010140000071219812874',
  name: 'Jan Kowalski',
  peselRect: [40, 700, 260, 722],
  accountRect: [160, 640, 470, 666],
  nameRect: [40, 760, 260, 782],
};

export async function buildSensitive() {
  const doc = await PDFDocument.create();
  doc.setTitle(`Dane: ${SENSITIVE.name}`);
  doc.setAuthor(SENSITIVE.name);
  doc.setSubject(`PESEL ${SENSITIVE.pesel}`);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  page.drawText(`Imie i nazwisko: ${SENSITIVE.name}`, { x: 44, y: 766, size: 12, font });
  page.drawText(`PESEL: ${SENSITIVE.pesel}`, { x: 44, y: 706, size: 12, font });
  page.drawText('Konto', { x: 44, y: 650, size: 12, font });
  const konto = doc.getForm().createTextField('konto');
  konto.addToPage(page, { x: 164, y: 644, width: 300, height: 20 });
  doc.addPage([595, 842]).drawText('Strona 2 bez danych wrazliwych', { x: 44, y: 780, size: 12, font });
  return doc.save();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await fs.writeFile(path.join(here, 'dane-wrazliwe.pdf'), await buildSensitive());
  await fs.writeFile(path.join(here, 'formularz-interaktywny.pdf'), await buildInteractiveForm());
  await fs.writeFile(path.join(here, 'zwykly.pdf'), await buildPlain());
  await fs.writeFile(path.join(here, 'formularz-kratki.pdf'), await buildCombForm());
  console.log('Zapisano test/fixtures/*.pdf');
}
