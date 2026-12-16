import { describe, expect, it } from 'vitest';
import {
  compressRanges, deletePage, documentPages, insertPages, isIdentity, movePage, qpdfPagesArgs,
} from '../../src/engine/pages.js';

const p = (file, page) => ({ file, page });

describe('układ stron', () => {
  it('documentPages', () => {
    expect(documentPages(3)).toEqual([p('current.pdf', 1), p('current.pdf', 2), p('current.pdf', 3)]);
  });

  it('movePage w obie strony i poza zakresem', () => {
    const pages = documentPages(4);
    expect(movePage(pages, 0, 2).map((entry) => entry.page)).toEqual([2, 3, 1, 4]);
    expect(movePage(pages, 3, 0).map((entry) => entry.page)).toEqual([4, 1, 2, 3]);
    expect(movePage(pages, 1, 9)).toEqual(pages);
  });

  it('deletePage nie pozwala usunąć ostatniej strony', () => {
    expect(deletePage(documentPages(3), 1).map((entry) => entry.page)).toEqual([1, 3]);
    expect(() => deletePage(documentPages(1), 0)).toThrow('co najmniej jedną stronę');
  });

  it('insertPages na początku, w środku i na końcu (z przycięciem pozycji)', () => {
    const blank = [p('blank.pdf', 1)];
    expect(insertPages(documentPages(2), 0, blank)[0]).toEqual(blank[0]);
    expect(insertPages(documentPages(2), 1, blank)[1]).toEqual(blank[0]);
    expect(insertPages(documentPages(2), 99, blank).at(-1)).toEqual(blank[0]);
  });

  it('isIdentity', () => {
    expect(isIdentity(documentPages(3), 3)).toBe(true);
    expect(isIdentity(movePage(documentPages(3), 0, 1), 3)).toBe(false);
    expect(isIdentity(documentPages(2), 3)).toBe(false);
  });

  it('compressRanges', () => {
    expect(compressRanges([1, 2, 3, 5, 4])).toBe('1-3,5,4');
    expect(compressRanges([7])).toBe('7');
    expect(compressRanges([3, 2, 1])).toBe('3,2,1');
  });
});

describe('qpdfPagesArgs', () => {
  it('bieżący dokument jest bazą (zachowuje AcroForm i JS dokumentu)', () => {
    const pages = [p('current.pdf', 1), p('current.pdf', 2), p('blank.pdf', 1), p('current.pdf', 3)];
    expect(qpdfPagesArgs(pages)).toEqual(['--decrypt', 'current.pdf', '--pages', '.', '1-2', 'blank.pdf', '1', '.', '3', '--', 'out.pdf']);
  });

  it('hasła: bazowy plik przed nazwą, pozostałe przy swoim pliku', () => {
    const pages = [p('current.pdf', 1), p('insert.pdf', 1)];
    expect(qpdfPagesArgs(pages, 'out.pdf', { 'current.pdf': 'a', 'insert.pdf': 'b' }))
      .toEqual(['--decrypt', '--password=a', 'current.pdf', '--pages', '.', '1', 'insert.pdf', '--password=b', '1', '--', 'out.pdf']);
  });

  it('bez bieżącego dokumentu: pusty dokument bazowy', () => {
    expect(qpdfPagesArgs([p('a.pdf', 2)])).toEqual(['--decrypt', '--empty', '--pages', 'a.pdf', '2', '--', 'out.pdf']);
  });

  it('pusta lista stron to błąd', () => {
    expect(() => qpdfPagesArgs([])).toThrow('Brak stron');
  });
});

describe('rotatePage', () => {
  it('dodaje obrót do strony i zapisuje go w argumentach qpdf według numeru strony wynikowej', async () => {
    const { rotatePage, qpdfPagesArgs, documentPages: pagesOf, movePage: move } = await import('../../src/engine/pages.js');
    let pages = rotatePage(pagesOf(3), 1, 90);
    expect(pages[1]).toEqual({ file: 'current.pdf', page: 2, rotate: 90 });
    pages = rotatePage(pages, 1, 270);
    expect(pages[1]).toEqual({ file: 'current.pdf', page: 2 });
    pages = move(rotatePage(pagesOf(3), 2, -90), 2, 0);
    expect(qpdfPagesArgs(pages)).toContain('--rotate=+270:1');
    expect(() => rotatePage(pagesOf(1), 0, 45)).toThrow(/90/);
  });
});
