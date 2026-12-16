import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createQpdf } from '@mssio/qpdf-wasm';
import { PDFDocument, PDFName, PDFString } from 'pdf-lib';
import { deletePage, documentPages, insertPages, movePage } from '../../src/engine/pages.js';
import { assemblePages, blankPdf, decryptPdf, encryptPdf, PdfPasswordError } from '../../src/engine/qpdf.js';
import { buildInteractiveForm, buildPlain } from '../fixtures/buildFixtures.mjs';

let qpdf;
let form;
beforeAll(async () => {
  qpdf = await createQpdf();
  // Dodatkowo JavaScript na poziomie dokumentu (Names/JavaScript), jak w formularzach z Acrobata.
  const doc = await PDFDocument.load(await buildInteractiveForm());
  const script = doc.context.obj({ S: PDFName.of('JavaScript'), JS: PDFString.of('var startowy = 1;') });
  doc.catalog.set(PDFName.of('Names'), doc.context.obj({ JavaScript: doc.context.obj({ Names: [PDFString.of('init'), script] }) }));
  form = await doc.save();
});
afterAll(() => qpdf?.terminate());

const pageTexts = async (bytes) => (await PDFDocument.load(bytes)).getPageCount();
const fieldNames = async (bytes) => (await PDFDocument.load(bytes)).getForm().getFields().map((field) => field.getName()).sort();

describe('assemblePages', () => {
  it('usunięcie strony zachowuje pola, skrypty, /CO i JavaScript dokumentu', async () => {
    const out = await assemblePages(qpdf, { 'current.pdf': form }, deletePage(documentPages(3), 1));
    const pdf = await PDFDocument.load(out);
    expect(pdf.getPageCount()).toBe(2);
    expect(await fieldNames(out)).toEqual(['cena', 'dostawa', 'ilosc', 'kraj', 'suma', 'uwagi', 'wypelnij', 'zgoda']);
    const acroForm = pdf.catalog.lookup(PDFName.of('AcroForm'));
    expect(acroForm.get(PDFName.of('CO'))).toBeDefined();
    expect(String(pdf.getForm().getTextField('suma').acroField.dict.get(PDFName.of('AA')))).toContain('AFSimple_Calculate');
    expect(String(pdf.catalog.lookup(PDFName.of('Names')))).toContain('JavaScript');
  });

  it('przestawienie stron zmienia kolejność', async () => {
    const out = await assemblePages(qpdf, { 'current.pdf': form }, movePage(documentPages(3), 0, 2));
    const pdf = await PDFDocument.load(out);
    // Pola formularza są na dawnej stronie 1, teraz ostatniej.
    const widgetPage = pdf.getForm().getTextField('cena').acroField.getWidgets()[0].P();
    expect(pdf.getPages().findIndex((page) => page.ref === widgetPage)).toBe(2);
  });

  it('wstawienie stron z innego PDF i pustej strony', async () => {
    const pages = insertPages(insertPages(documentPages(3), 1, documentPages(2, 'other.pdf')), 0, [{ file: 'blank.pdf', page: 1 }]);
    const out = await assemblePages(qpdf, { 'current.pdf': form, 'other.pdf': await buildPlain(2), 'blank.pdf': await blankPdf(300, 400) }, pages);
    const pdf = await PDFDocument.load(out);
    expect(pdf.getPageCount()).toBe(6);
    expect(pdf.getPage(0).getSize()).toEqual({ width: 300, height: 400 });
  });

  it('scalenie dwóch formularzy: duplikaty nazw dostają nowe nazwy (jak w Acrobacie)', async () => {
    const pages = [...documentPages(1), ...documentPages(1, 'second.pdf')];
    const out = await assemblePages(qpdf, { 'current.pdf': form, 'second.pdf': form }, pages);
    const names = await fieldNames(out);
    expect(names).toContain('cena');
    expect(names.filter((name) => name.startsWith('cena')).length).toBe(2);
  });

  it('zaszyfrowany dokument: składanie z hasłem, wynik bez szyfrowania', async () => {
    const encrypted = await encryptPdf(qpdf, form, 'abc');
    await expect(PDFDocument.load(encrypted)).rejects.toThrow(/encrypt/i);
    const out = await assemblePages(qpdf, { 'current.pdf': encrypted }, documentPages(2), { 'current.pdf': 'abc' });
    expect(await pageTexts(out)).toBe(2);
    await expect(assemblePages(qpdf, { 'current.pdf': encrypted }, documentPages(2), { 'current.pdf': 'zle' }))
      .rejects.toBeInstanceOf(PdfPasswordError);
  });
});

describe('hasła', () => {
  it('encrypt → decrypt zachowuje formularz', async () => {
    const encrypted = await encryptPdf(qpdf, form, 'tajne');
    const decrypted = await decryptPdf(qpdf, encrypted, 'tajne');
    expect(await fieldNames(decrypted)).toContain('suma');
  });

  it('złe hasło to PdfPasswordError', async () => {
    const encrypted = await encryptPdf(qpdf, form, 'tajne');
    await expect(decryptPdf(qpdf, encrypted, 'zle')).rejects.toMatchObject({ name: 'PdfPasswordError', incorrect: true });
  });

  it('puste hasło przy szyfrowaniu jest odrzucane', async () => {
    await expect(encryptPdf(qpdf, form, '')).rejects.toThrow('Podaj hasło');
  });
});

describe('obracanie stron (qpdf)', () => {
  it('obraca wybraną stronę po złożeniu i zachowuje formularz', async () => {
    const { rotatePage } = await import('../../src/engine/pages.js');
    const out = await assemblePages(qpdf, { 'current.pdf': form }, rotatePage(documentPages(3), 0, 90));
    const pdf = await PDFDocument.load(out);
    expect(pdf.getPages().map((page) => page.getRotation().angle)).toEqual([90, 0, 0]);
    expect(await fieldNames(out)).toContain('cena');
  });
});
