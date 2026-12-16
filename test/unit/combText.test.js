import { describe, expect, it } from 'vitest';
import { combText } from '../../src/viewer/combText.js';

describe('combText: tekst pola z kratkami przed pierwszym kliknięciem', () => {
  it('bierze znaki z wyglądu, a odstępy między słowami z wartości pola', () => {
    expect(combText('Z M I A N A   G R U P Y   G 1 1', 'Zmiana grupy G11')).toBe('ZMIANA GRUPY G11');
  });

  it('bez spacji w wartości daje ciągły tekst', () => {
    expect(combText('7 5 1 0 1', '75101')).toBe('75101');
  });

  it('gdy wygląd nie pasuje do wartości, pokazuje wartość', () => {
    expect(combText('S T A R E', 'Nowa wartość')).toBe('Nowa wartość');
  });

  it('bez wartości zostaje tekst z wyglądu bez odstępów (jak w PDF.js)', () => {
    expect(combText('A B C', undefined)).toBe('ABC');
  });

  it('obsługuje polskie znaki', () => {
    expect(combText('Ż Ó Ł Ć   J A Ź Ń', 'żółć jaźń')).toBe('ŻÓŁĆ JAŹŃ');
  });
});
