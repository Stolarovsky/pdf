import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PDFDocument, PDFName } from 'pdf-lib';
import { createQpdf } from '@mssio/qpdf-wasm';
import { buildInteractiveForm } from '../fixtures/buildFixtures.mjs';

/**
 * Ten sam mechanizm zapisu co w aplikacji (PDFDocumentProxy.saveDocument), uruchomiony w Node:
 * wartości trafiają do oryginalnych pól jako aktualizacja przyrostowa pliku.
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const standardFontDataUrl = `${path.join(root, 'node_modules/pdfjs-dist/standard_fonts')}/`;

async function open(bytes, password) {
  return pdfjs.getDocument({ data: bytes.slice(), password, standardFontDataUrl, verbosity: 0 }).promise;
}
async function widgets(doc) {
  const annotations = await (await doc.getPage(1)).getAnnotations();
  return Object.fromEntries(annotations.filter((item) => item.fieldName).map((item) => [`${item.fieldName}${item.buttonValue ? `:${item.buttonValue}` : ''}`, item]));
}

describe('zapis formularza przez PDF.js', () => {
  it('zapisuje wartości do istniejących pól, nie przebudowując dokumentu', async () => {
    const original = await buildInteractiveForm();
    const doc = await open(original);
    const fields = await widgets(doc);
    doc.annotationStorage.setValue(fields.cena.id, { value: '12.50' });
    doc.annotationStorage.setValue(fields.zgoda.id, { value: true });
    doc.annotationStorage.setValue(fields['dostawa:odbior'].id, { value: true });
    doc.annotationStorage.setValue(fields.kraj.id, { value: ['Czechy'] });
    const saved = await doc.saveDocument();
    await doc.loadingTask.destroy();

    // Aktualizacja przyrostowa: oryginalne bajty są początkiem nowego pliku (podpisy cyfrowe pozostają ważne).
    expect(Buffer.from(saved.subarray(0, original.length)).equals(Buffer.from(original))).toBe(true);

    const form = (await PDFDocument.load(saved)).getForm();
    expect(form.getTextField('cena').getText()).toBe('12.50');
    expect(form.getCheckBox('zgoda').isChecked()).toBe(true);
    expect(form.getRadioGroup('dostawa').getSelected()).toBe('odbior');
    expect(form.getDropdown('kraj').getSelected()).toEqual(['Czechy']);
    expect(String(form.getTextField('cena').acroField.dict.get(PDFName.of('AA')))).toContain('AFNumber_Format');
  });

  it('zapis zaszyfrowanego dokumentu zachowuje szyfrowanie i hasło', async () => {
    const qpdf = await createQpdf();
    try {
      const { output: encrypted } = await qpdf.encrypt(await buildInteractiveForm(), { userPassword: 'abc', ownerPassword: 'owner' });
      const doc = await open(encrypted, 'abc');
      doc.annotationStorage.setValue((await widgets(doc)).cena.id, { value: '99' });
      const saved = await doc.saveDocument();
      await doc.loadingTask.destroy();
      await expect(open(saved)).rejects.toMatchObject({ name: 'PasswordException' });
      const reopened = await open(saved, 'abc');
      expect((await widgets(reopened)).cena.fieldValue).toBe('99');
      await reopened.loadingTask.destroy();
    } finally {
      qpdf.terminate();
    }
  });
});
