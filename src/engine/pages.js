/**
 * Operacje na kolejności stron. Strona = { file, page } (plik źródłowy w qpdf i numer strony od 1).
 * Wszystko tu jest czyste (bez DOM i qpdf), więc łatwe do testowania.
 */

/** Strony bieżącego dokumentu w kolejności: [{ file, page: 1 }, ...]. */
export function documentPages(pageCount, file = 'current.pdf') {
  return Array.from({ length: pageCount }, (_, index) => ({ file, page: index + 1 }));
}

export function movePage(pages, from, to) {
  if (from === to || from < 0 || to < 0 || from >= pages.length || to >= pages.length) return [...pages];
  const result = [...pages];
  const [moved] = result.splice(from, 1);
  result.splice(to, 0, moved);
  return result;
}

export function deletePage(pages, index) {
  if (pages.length <= 1) throw new Error('Dokument musi mieć co najmniej jedną stronę.');
  return pages.filter((_, current) => current !== index);
}

/** Obraca stronę o wielokrotność 90° (dodatnie: zgodnie z ruchem wskazówek zegara). */
export function rotatePage(pages, index, degrees) {
  if (index < 0 || index >= pages.length) return [...pages];
  if (degrees % 90 !== 0) throw new Error('Obrót musi być wielokrotnością 90°.');
  return pages.map((entry, current) => {
    if (current !== index) return entry;
    const rotate = (((entry.rotate ?? 0) + degrees) % 360 + 360) % 360;
    const { rotate: _previous, ...rest } = entry;
    return rotate ? { ...rest, rotate } : rest;
  });
}

/** Wstawia strony przed pozycją `at` (0 = na początek, pages.length = na koniec). */
export function insertPages(pages, at, inserted) {
  const position = Math.min(Math.max(0, at), pages.length);
  return [...pages.slice(0, position), ...inserted, ...pages.slice(position)];
}

/** Czy układ stron to dokładnie oryginalny dokument (wtedy nie trzeba nic składać). */
export function isIdentity(pages, pageCount, file = 'current.pdf') {
  return pages.length === pageCount && pages.every((entry, index) => entry.file === file && entry.page === index + 1 && !entry.rotate);
}

/**
 * Argumenty qpdf składające dokument z podanych stron.
 * Bazą jest plik `primary` (bieżący dokument): `qpdf --decrypt current.pdf --pages . 1,3 b.pdf 1 -- out.pdf`.
 * Dzięki temu zostają jego elementy na poziomie dokumentu: formularz (AcroForm z kolejnością obliczeń /CO),
 * JavaScript dokumentu, metadane, konspekt. Pola z innych plików qpdf dołącza, a duplikatom nazw nadaje nowe
 * nazwy (jak Acrobat). Wynik nie jest zaszyfrowany.
 */
export function qpdfPagesArgs(pages, output = 'out.pdf', passwords = {}, primary = 'current.pdf') {
  if (!pages.length) throw new Error('Brak stron do zapisania.');
  const groups = [];
  for (const entry of pages) {
    const last = groups.at(-1);
    if (last && last.file === entry.file) last.pages.push(entry.page);
    else groups.push({ file: entry.file, pages: [entry.page] });
  }
  const hasPrimary = pages.some((entry) => entry.file === primary);
  const args = ['--decrypt'];
  if (hasPrimary) {
    if (passwords[primary]) args.push(`--password=${passwords[primary]}`);
    args.push(primary);
  } else {
    args.push('--empty');
  }
  // Obroty dotyczą stron pliku wynikowego (numeracja po złożeniu) i dodają się do obrotu zapisanego w stronie.
  pages.forEach((entry, index) => {
    if (entry.rotate) args.push(`--rotate=+${entry.rotate}:${index + 1}`);
  });
  args.push('--pages');
  for (const group of groups) {
    args.push(hasPrimary && group.file === primary ? '.' : group.file);
    if (group.file !== primary && passwords[group.file]) args.push(`--password=${passwords[group.file]}`);
    args.push(compressRanges(group.pages));
  }
  args.push('--', output);
  return args;
}

/** [1,2,3,5,4] → "1-3,5,4" */
export function compressRanges(numbers) {
  const parts = [];
  let start = numbers[0];
  let previous = numbers[0];
  for (const value of [...numbers.slice(1), null]) {
    if (value !== null && value === previous + 1) {
      previous = value;
      continue;
    }
    parts.push(start === previous ? `${start}` : `${start}-${previous}`);
    start = value;
    previous = value;
  }
  return parts.join(',');
}
