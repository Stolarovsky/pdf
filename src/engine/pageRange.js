/**
 * Zakres stron jak w oknach drukowania: „1-3, 5, 8-”. Zwraca numery stron (od 1, bez powtórzeń,
 * w kolejności wpisania) albo rzuca błąd z komunikatem dla użytkownika.
 */
export function parsePageRange(text, pageCount) {
  const parts = String(text).split(/[,;]/).map((part) => part.trim()).filter(Boolean);
  if (parts.length === 0) throw new Error('Wpisz numery stron, np. 1-3, 5.');
  const pages = [];
  for (const part of parts) {
    const match = /^(\d*)\s*[-–]\s*(\d*)$/.exec(part) || /^(\d+)$/.exec(part);
    if (!match) throw new Error(`Nie rozumiem „${part}”. Użyj numerów i myślników, np. 1-3, 5.`);
    const single = match.length === 2;
    const from = single ? Number(match[1]) : Number(match[1] || 1);
    const to = single ? from : Number(match[2] || pageCount);
    if (from < 1 || to < 1 || from > pageCount || to > pageCount) {
      throw new Error(`Dokument ma ${pageCount} ${pageCount === 1 ? 'stronę' : 'stron'}: „${part}” wychodzi poza zakres.`);
    }
    const step = from <= to ? 1 : -1;
    for (let page = from; page !== to + step; page += step) {
      if (!pages.includes(page)) pages.push(page);
    }
  }
  return pages;
}
