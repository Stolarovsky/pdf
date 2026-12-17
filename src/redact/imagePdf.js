import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFRef } from 'pdf-lib';

/**
 * PDF „do udostępnienia”: nowy dokument, w którym każda strona to tylko obraz (JPEG).
 * Bez tekstu, czcionek, formularza, skryptów, adnotacji, metadanych, załączników i historii zapisów,
 * więc to, co zamazane na obrazie, nie istnieje nigdzie w pliku.
 * Bez DOM: działa w przeglądarce i w testach Node.
 */

/** pages: [{ jpeg: Uint8Array, width, height }] (rozmiar strony w punktach PDF). */
export async function buildImagePdf(pages) {
  if (!pages.length) throw new Error('Brak stron do eksportu.');
  // updateMetadata: false – bez Producer/Creator/dat w słowniku Info.
  const doc = await PDFDocument.create({ updateMetadata: false });
  for (const { jpeg, width, height } of pages) {
    const image = await doc.embedJpg(jpeg);
    const page = doc.addPage([width, height]);
    page.drawImage(image, { x: 0, y: 0, width, height });
    // pdf-lib dodaje pustą tablicę /Annots; w wyniku nie ma być ani śladu adnotacji.
    page.node.delete(PDFName.of('Annots'));
    // Puste słowniki /Font i /ExtGState z nowej strony pdf-lib: zostają tylko obrazy.
    const resources = page.node.Resources();
    for (const key of ['Font', 'ExtGState']) {
      const value = resources.lookup(PDFName.of(key));
      if (value instanceof PDFDict && value.keys().length === 0) resources.delete(PDFName.of(key));
    }
  }
  return doc.save({ updateFieldAppearances: false });
}

const names = (dict) => dict.keys().map((key) => key.asString());

/**
 * Sprawdza, że plik ma tylko to, co tworzy buildImagePdf: katalog z /Pages, strony z obrazem i strumieniem
 * rysującym ten obraz. Zwraca listę problemów (pusta = w porządku).
 */
export async function checkImagePdfStructure(bytes) {
  const problems = [];
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const { context } = doc;

  const extraCatalog = names(doc.catalog).filter((key) => !['/Type', '/Pages'].includes(key));
  if (extraCatalog.length) problems.push(`katalog dokumentu ma dodatkowe wpisy: ${extraCatalog.join(', ')}`);

  const info = context.trailerInfo.Info && context.lookup(context.trailerInfo.Info);
  if (info instanceof PDFDict && info.keys().length) problems.push(`metadane w słowniku Info: ${names(info).join(', ')}`);
  if (context.trailerInfo.Encrypt) problems.push('plik jest zaszyfrowany');

  doc.getPages().forEach((page, index) => {
    const label = `strona ${index + 1}`;
    const extra = names(page.node).filter((key) => !['/Type', '/Parent', '/Resources', '/MediaBox', '/Contents'].includes(key));
    if (extra.length) problems.push(`${label}: dodatkowe wpisy ${extra.join(', ')}`);
    const resources = page.node.Resources();
    const resourceKeys = resources ? names(resources) : [];
    const extraResources = resourceKeys.filter((key) => !['/XObject', '/ProcSet'].includes(key));
    if (extraResources.length) problems.push(`${label}: zasoby inne niż obrazy (${extraResources.join(', ')})`);
    const xobjects = resources?.lookup(PDFName.of('XObject'));
    for (const key of xobjects instanceof PDFDict ? xobjects.keys() : []) {
      const object = xobjects.lookup(key);
      const subtype = object instanceof PDFRawStream ? object.dict.get(PDFName.of('Subtype')) : null;
      if (subtype !== PDFName.of('Image')) problems.push(`${label}: obiekt ${key.asString()} nie jest obrazem`);
    }
  });

  // Obiekty, do których nic nie prowadzi (np. stare wersje danych), też byłyby w pliku.
  const reachable = new Set();
  const visit = (value) => {
    if (value instanceof PDFRef) {
      if (reachable.has(value.tag)) return;
      reachable.add(value.tag);
      visit(context.lookup(value));
    } else if (value instanceof PDFDict) value.values().forEach(visit);
    else if (value instanceof PDFArray) value.asArray().forEach(visit);
    else if (value instanceof PDFRawStream) value.dict.values().forEach(visit);
  };
  visit(context.trailerInfo.Root);
  const orphans = context.enumerateIndirectObjects().filter(([ref]) => !reachable.has(ref.tag));
  if (orphans.length) problems.push(`obiekty spoza dokumentu: ${orphans.length}`);

  return problems;
}
