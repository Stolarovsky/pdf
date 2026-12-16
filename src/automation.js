import { renderPrintPage } from './viewer/print.js';

/**
 * Interfejs dla CLI (scripts/cli.mjs): włączany tylko, gdy strona jest otwarta z parametrem ?automation.
 * Pola wypełnia CLI przez prawdziwe kontrolki (kliknięcia i klawiaturę), żeby działały skrypty formularza.
 * Tutaj są tylko odczyty: lista pól z opisami, bajty dokumentu i obraz strony.
 */
export function installAutomation({ getDocument, goToPage, currentBytes }) {
  if (typeof window === 'undefined' || !new URLSearchParams(window.location.search).has('automation')) return () => {};

  const api = {
    isReady: () => Boolean(getDocument()),
    pageCount: () => getDocument()?.numPages ?? 0,
    goToPage,
    /** Wszystkie pola: nazwa, typ, strona, prostokąt, wartość, opcje i podpis znaleziony obok pola na stronie. */
    async fields() {
      const pdf = getDocument();
      const result = [];
      for (let number = 1; number <= pdf.numPages; number += 1) {
        const page = await pdf.getPage(number);
        const [annotations, text] = await Promise.all([page.getAnnotations(), page.getTextContent()]);
        const storage = pdf.annotationStorage;
        for (const annotation of annotations) {
          if (annotation.subtype !== 'Widget' || !annotation.fieldName) continue;
          const stored = storage.getRawValue(annotation.id);
          result.push({
            name: annotation.fieldName,
            type: fieldType(annotation),
            page: number,
            rect: annotation.rect.map((value) => Math.round(value)),
            value: stored?.value ?? annotation.fieldValue ?? null,
            exportValue: annotation.exportValue ?? annotation.buttonValue ?? undefined,
            options: annotation.options?.map((option) => option.displayValue ?? option.exportValue),
            maxLength: annotation.maxLen || undefined,
            comb: annotation.comb || undefined,
            readOnly: annotation.readOnly || undefined,
            required: annotation.required || undefined,
            tooltip: annotation.alternativeText || undefined,
            label: nearbyLabel(annotation.rect, text.items),
          });
        }
        page.cleanup();
      }
      return result;
    },
    async bytes() {
      return Array.from(await currentBytes());
    },
    async render(number, dpi = 110) {
      const image = await renderPrintPage(getDocument(), number, dpi);
      try {
        const blob = await fetch(image.url).then((response) => response.blob());
        return Array.from(new Uint8Array(await blob.arrayBuffer()));
      } finally {
        URL.revokeObjectURL(image.url);
      }
    },
  };
  window.pdfStudioAutomation = api;
  return () => { if (window.pdfStudioAutomation === api) delete window.pdfStudioAutomation; };
}

function fieldType(annotation) {
  if (annotation.fieldType === 'Tx') return annotation.multiLine ? 'textarea' : 'text';
  if (annotation.fieldType === 'Ch') return annotation.combo ? 'select' : 'list';
  if (annotation.fieldType === 'Sig') return 'signature';
  if (annotation.checkBox) return 'checkbox';
  if (annotation.radioButton) return 'radio';
  return 'button';
}

/**
 * Podpis pola: tekst z tej samej linii po lewej stronie pola, a gdy go nie ma, tekst tuż nad polem.
 * Współrzędne PDF: y rośnie w górę.
 */
function nearbyLabel([x1, y1, x2, y2], items) {
  const middle = (y1 + y2) / 2;
  const words = items.filter((item) => item.str?.trim()).map((item) => ({
    text: item.str.trim(), x: item.transform[4], y: item.transform[5], right: item.transform[4] + item.width,
  }));
  const left = words
    .filter((word) => Math.abs(word.y - middle) < (y2 - y1) && word.right <= x1 + 2 && x1 - word.right < 260)
    .sort((a, b) => a.x - b.x);
  if (left.length) return left.map((word) => word.text).join(' ').slice(-120);
  const above = words
    .filter((word) => word.y > y2 - 2 && word.y - y2 < 26 && word.right > x1 - 10 && word.x < x2)
    .sort((a, b) => a.y - b.y || a.x - b.x);
  if (above.length) {
    const lineY = above[0].y;
    return above.filter((word) => Math.abs(word.y - lineY) < 3).sort((a, b) => a.x - b.x).map((word) => word.text).join(' ').slice(0, 120);
  }
  return undefined;
}
