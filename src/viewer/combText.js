/**
 * Tekst do pokazania w polu z kratkami (comb) przed pierwszym kliknięciem.
 *
 * PDF.js odczytuje go z wyglądu pola zapisanego w pliku. W wyglądzie pola comb każdy znak stoi w osobnej
 * kratce, więc odczytany tekst ma spacje między wszystkimi znakami. PDF.js usuwa wtedy wszystkie odstępy,
 * także te między słowami: „ZMIANA GRUPY” stawało się „ZMIANAGRUPY”.
 *
 * Tu znaki bierzemy z wyglądu (zachowują formatowanie skryptu, np. wielkie litery), a odstępy z wartości
 * pola (/V). Gdy liczba znaków się nie zgadza, wygląd nie pasuje do wartości: pokazujemy samą wartość.
 *
 * Funkcja musi być samodzielna (bez importów i zmiennych z zewnątrz): build wstawia jej kod do PDF.js.
 */
export function combText(appearanceText, fieldValue) {
  const shown = Array.from(String(appearanceText ?? '').replace(/\s+/g, ''));
  const value = typeof fieldValue === 'string' ? fieldValue : '';
  const valueChars = Array.from(value);
  if (valueChars.filter((character) => !/\s/.test(character)).length !== shown.length) {
    return value || shown.join('');
  }
  let index = 0;
  return valueChars.map((character) => (/\s/.test(character) ? character : shown[index++])).join('');
}
