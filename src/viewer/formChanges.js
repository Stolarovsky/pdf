/**
 * Czy użytkownik naprawdę coś zmienił w formularzu lub adnotacjach.
 *
 * PDF.js zapisuje do annotationStorage także wartości, których nikt nie ruszał: przy rysowaniu pól
 * (np. odznaczony przycisk opcji), przy przewijaniu do kolejnych stron i po obliczeniach skryptów
 * przy otwarciu. Samo „coś trafiło do storage” nie oznacza więc zmiany. Tu porównujemy każdą wartość
 * z wartością z pliku (albo z chwili ostatniego zapisu).
 */

const EDITOR_PREFIX = 'pdfjs_internal_editor_';

/** Wartość z pliku w tej samej postaci, w jakiej PDF.js trzyma ją w storage. */
function originalValue(annotation) {
  const { fieldValue } = annotation;
  if (annotation.checkBox) {
    const on = annotation.exportValue ?? 'Yes';
    return Boolean(fieldValue) && fieldValue !== 'Off' && fieldValue === on;
  }
  if (annotation.radioButton) return fieldValue != null && fieldValue === annotation.buttonValue;
  return fieldValue ?? '';
}

function same(stored, original) {
  if (typeof original === 'boolean') return Boolean(stored) === original;
  const list = (value) => (Array.isArray(value) ? value : [value]).map((item) => String(item ?? ''));
  const a = list(stored);
  const b = list(original);
  return a.length === b.length && a.every((item, index) => item === b[index]);
}

function editorSnapshot(entry) {
  try {
    return JSON.stringify(entry, (_key, value) => (ArrayBuffer.isView(value) ? Array.from(value) : (typeof ImageBitmap !== 'undefined' && value instanceof ImageBitmap) ? '[bitmap]' : value));
  } catch {
    return String(Math.random()); // nieserializowalne: traktuj jako zmianę
  }
}

export function createChangeTracker(pdf) {
  let originals = null;
  // Wartości z chwili ostatniego zapisu: po zapisie porównujemy z nimi, a nie z plikiem sprzed zapisu.
  let saved = new Map();

  async function loadOriginals() {
    if (originals) return originals;
    const map = new Map();
    for (let number = 1; number <= pdf.numPages; number += 1) {
      const page = await pdf.getPage(number);
      for (const annotation of await page.getAnnotations()) {
        if (annotation.subtype === 'Widget') map.set(annotation.id, originalValue(annotation));
      }
    }
    originals = map;
    return map;
  }

  function entries() {
    // Pusty storage: PDF.js zwraca map: null.
    return [...(pdf.annotationStorage.serializable.map ?? [])];
  }

  return {
    async hasChanges() {
      const known = await loadOriginals();
      for (const [id, entry] of entries()) {
        if (id.startsWith(EDITOR_PREFIX)) {
          // Adnotacja nowa od zapisu albo zmieniona po nim.
          if (saved.get(id) !== editorSnapshot(entry)) return true;
          continue;
        }
        if (!entry || !('value' in entry)) continue; // np. tylko stan ukrycia pola
        if (saved.has(id)) {
          if (!same(entry.value, saved.get(id))) return true;
        } else if (!known.has(id) || !same(entry.value, known.get(id))) {
          return true;
        }
      }
      // Usunięta adnotacja dodana przed zapisem też jest zmianą.
      for (const id of saved.keys()) {
        if (id.startsWith(EDITOR_PREFIX) && !pdf.annotationStorage.has(id)) return true;
      }
      return false;
    },
    markSaved() {
      saved = new Map(entries().map(([id, entry]) => [id, id.startsWith(EDITOR_PREFIX) ? editorSnapshot(entry) : entry?.value]));
    },
  };
}
