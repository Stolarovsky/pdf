import { combText } from '../src/viewer/combText.js';

/**
 * Poprawki w PDF.js wstawiane podczas budowania (bez modyfikowania node_modules).
 * Każda poprawka szuka dokładnego fragmentu kodu. Gdy po aktualizacji pdfjs-dist fragmentu nie ma,
 * build kończy się błędem: trzeba wtedy sprawdzić, czy poprawka jest jeszcze potrzebna.
 */
const fixes = [
  {
    name: 'odstępy między słowami w polach z kratkami (comb), zob. src/viewer/combText.js',
    search: 'fieldFormattedValues = fieldFormattedValues.replaceAll(/\\s+/g, "");',
    replace: `fieldFormattedValues = (${combText.toString()})(fieldFormattedValues, this.data.fieldValue);`,
  },
];

export function pdfjsFixes() {
  return {
    name: 'pdfjs-fixes',
    enforce: 'pre',
    transform(code, id) {
      if (!/[\\/]pdfjs-dist[\\/]build[\\/]pdf\.mjs$/.test(id.split('?')[0])) return null;
      let result = code;
      for (const fix of fixes) {
        if (!result.includes(fix.search)) {
          this.error(`Poprawka PDF.js „${fix.name}” nie pasuje do tej wersji pdfjs-dist.`);
        }
        result = result.replace(fix.search, fix.replace);
      }
      return { code: result, map: null };
    },
  };
}
