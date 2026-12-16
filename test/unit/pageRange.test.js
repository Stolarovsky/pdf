import { describe, expect, it } from 'vitest';
import { parsePageRange } from '../../src/engine/pageRange.js';

describe('parsePageRange: zakres stron do druku', () => {
  it('pojedyncze strony i przedziały', () => {
    expect(parsePageRange('1-3, 5', 6)).toEqual([1, 2, 3, 5]);
  });

  it('otwarte przedziały: od początku i do końca', () => {
    expect(parsePageRange('-2', 5)).toEqual([1, 2]);
    expect(parsePageRange('4-', 5)).toEqual([4, 5]);
  });

  it('bez powtórzeń, w kolejności wpisania, także malejąco', () => {
    expect(parsePageRange('3, 1-3', 4)).toEqual([3, 1, 2]);
    expect(parsePageRange('3-1', 4)).toEqual([3, 2, 1]);
  });

  it('akceptuje średniki, półpauzy i spacje', () => {
    expect(parsePageRange(' 1 – 2 ; 4 ', 4)).toEqual([1, 2, 4]);
  });

  it('odrzuca strony spoza dokumentu i błędny zapis', () => {
    expect(() => parsePageRange('7', 6)).toThrow(/6 stron/);
    expect(() => parsePageRange('0', 6)).toThrow(/poza zakres/);
    expect(() => parsePageRange('a-b', 6)).toThrow(/Nie rozumiem/);
    expect(() => parsePageRange('', 6)).toThrow(/Wpisz/);
  });
});
