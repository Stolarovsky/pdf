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

export async function buildPlain(pages = 2, title = 'Inny dokument') {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let index = 0; index < pages; index += 1) {
    doc.addPage([595, 842]).drawText(`${title} - strona ${index + 1}`, { x: 40, y: 780, size: 14, font });
  }
  return doc.save();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await fs.writeFile(path.join(here, 'formularz-interaktywny.pdf'), await buildInteractiveForm());
  await fs.writeFile(path.join(here, 'zwykly.pdf'), await buildPlain());
  console.log('Zapisano test/fixtures/*.pdf');
}
