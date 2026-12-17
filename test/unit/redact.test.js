import { describe, expect, it } from 'vitest';
import { PDFDocument, PDFName, PDFString, StandardFonts } from 'pdf-lib';
import {
  brushMark, describeMarks, markBounds, markShape, paintMarks, rectMark, remapMarks, REDACTION_PADDING,
} from '../../src/redact/marks.js';
import { buildImagePdf, checkImagePdfStructure } from '../../src/redact/imagePdf.js';
import { deletePage, documentPages, insertPages, movePage, rotatePage } from '../../src/engine/pages.js';

// Najmniejszy poprawny JPEG (1×1 piksel).
const JPEG = Uint8Array.from(Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64'));

describe('zaznaczenia', () => {
  it('prostokąt jest normalizowany, a za mały odrzucany', () => {
    expect(rectMark(1, [100, 50], [20, 80]).rect).toEqual([20, 50, 100, 80]);
    expect(rectMark(1, [10, 10], [11, 40])).toBeNull();
  });

  it('pędzel pomija zbyt bliskie punkty, a jedno kliknięcie zostawia kropkę', () => {
    const mark = brushMark(2, [[0, 0], [0.1, 0.1], [5, 0], [5.2, 0]], 12);
    expect(mark.points).toEqual([[0, 0], [5, 0]]);
    expect(brushMark(1, [[3, 3]], 12).points).toEqual([[3, 3]]);
    expect(brushMark(1, [], 12)).toBeNull();
    expect(markBounds(mark)).toEqual([-6, -6, 11, 6]);
  });

  it('opis liczby zamazań po polsku', () => {
    expect(describeMarks([])).toBe('Brak zamazań');
    expect(describeMarks([rectMark(1, [0, 0], [9, 9])])).toBe('1 zamazanie na 1 stronie');
    const three = [1, 1, 2].map((page) => rectMark(page, [0, 0], [9, 9]));
    expect(describeMarks(three)).toBe('3 zamazania na 2 stronach');
    expect(describeMarks(Array.from({ length: 12 }, () => rectMark(1, [0, 0], [9, 9])))).toBe('12 zamazań na 1 stronie');
  });
});

describe('zaznaczenia po zmianie układu stron', () => {
  const marks = [rectMark(1, [0, 0], [9, 9]), rectMark(2, [0, 0], [9, 9]), rectMark(3, [0, 0], [9, 9])];
  const pagesOf = (result) => result.map((mark) => mark.page);

  it('idą za przesuniętą stroną', () => {
    expect(pagesOf(remapMarks(marks, movePage(documentPages(3), 0, 2)))).toEqual([3, 1, 2]);
  });

  it('znikają razem z usuniętą stroną', () => {
    const result = remapMarks(marks, deletePage(documentPages(3), 1));
    expect(pagesOf(result)).toEqual([1, 2]);
    expect(result.map((mark) => mark.id)).toEqual([marks[0].id, marks[2].id]);
  });

  it('przesuwają się za wstawionymi stronami, a obrót ich nie zmienia', () => {
    const layout = rotatePage(insertPages(documentPages(3), 1, [{ file: 'blank.pdf', page: 1 }]), 0, 90);
    const result = remapMarks(marks, layout);
    expect(pagesOf(result)).toEqual([1, 3, 4]);
    expect(result[0].rect).toEqual(marks[0].rect);
  });

  it('strona powtórzona w układzie dostaje zaznaczenie na każdej kopii', () => {
    const result = remapMarks([marks[0]], [{ file: 'current.pdf', page: 1 }, { file: 'current.pdf', page: 1 }]);
    expect(pagesOf(result)).toEqual([1, 2]);
    expect(new Set(result.map((mark) => mark.id)).size).toBe(2);
  });
});

describe('rysowanie zaznaczeń', () => {
  // Widok jak w PDF.js przy skali 2 bez obrotu: y odwrócone względem wysokości strony 100 pt.
  const toViewport = (x, y) => [x * 2, (100 - y) * 2];

  it('prostokąt z zapasem przykrywa obszar w układzie widoku', () => {
    const shape = markShape(rectMark(1, [10, 20], [30, 40]), toViewport, 2);
    const xs = shape.points.map((point) => point[0]);
    const ys = shape.points.map((point) => point[1]);
    expect(Math.min(...xs)).toBe((10 - REDACTION_PADDING) * 2);
    expect(Math.max(...xs)).toBe((30 + REDACTION_PADDING) * 2);
    expect(Math.min(...ys)).toBe((100 - 40 - REDACTION_PADDING) * 2);
    expect(Math.max(...ys)).toBe((100 - 20 + REDACTION_PADDING) * 2);
  });

  it('maluje pełnym, nieprzezroczystym kolorem i bez transformacji z renderowania', () => {
    const calls = [];
    const context = new Proxy({}, {
      get: (target, name) => (name in target ? target[name] : (...args) => calls.push([name, ...args])),
      set: (target, name, value) => { target[name] = value; calls.push([`=${String(name)}`, value]); return true; },
    });
    paintMarks(context, [rectMark(1, [10, 20], [30, 40]), brushMark(1, [[0, 0], [10, 0]], 12)], toViewport, 2);
    expect(calls).toContainEqual(['setTransform', 1, 0, 0, 1, 0, 0]);
    expect(calls).toContainEqual(['=globalAlpha', 1]);
    expect(calls).toContainEqual(['=fillStyle', '#000']);
    expect(calls.filter(([name]) => name === 'fill')).toHaveLength(3); // prostokąt + dwie kropki pędzla
    expect(calls).toContainEqual(['=lineWidth', (12 + 2 * REDACTION_PADDING) * 2]);
    expect(calls.filter(([name]) => name === 'stroke')).toHaveLength(1);
  });
});

describe('PDF z obrazów', () => {
  it('ma tylko strony z obrazem: bez metadanych, adnotacji i tekstu', async () => {
    const bytes = await buildImagePdf([{ jpeg: JPEG, width: 595, height: 842 }, { jpeg: JPEG, width: 842, height: 595 }]);
    expect(await checkImagePdfStructure(bytes)).toEqual([]);
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPages().map((page) => page.getSize())).toEqual([{ width: 595, height: 842 }, { width: 842, height: 595 }]);
    expect(Buffer.from(bytes).toString('latin1')).not.toMatch(/pdf-lib|\/Producer|\/Font|\/Annots/);
  });

  it('kontrola wykrywa tekst, formularz i metadane', async () => {
    const doc = await PDFDocument.create();
    doc.setTitle('PESEL 85010112345');
    const page = doc.addPage([200, 200]);
    page.drawText('Jan Kowalski', { x: 10, y: 10, font: await doc.embedFont(StandardFonts.Helvetica) });
    doc.getForm().createTextField('pesel').addToPage(page, { x: 10, y: 50, width: 100, height: 20 });
    doc.catalog.set(PDFName.of('OpenAction'), doc.context.obj({ S: 'JavaScript', JS: PDFString.of('1') }));
    const problems = (await checkImagePdfStructure(await doc.save())).join('\n');
    expect(problems).toMatch(/AcroForm/);
    expect(problems).toMatch(/OpenAction/);
    expect(problems).toMatch(/Info/);
    expect(problems).toMatch(/Font/);
    expect(problems).toMatch(/Annots/);
  });
});
