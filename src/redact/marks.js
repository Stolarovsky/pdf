/**
 * Zaznaczenia do zamazania. Trzymane we współrzędnych PDF strony (punkty, y rośnie w górę), więc nie zależą
 * od powiększenia ani od obrotu widoku. Nie są adnotacjami PDF: nigdy nie trafiają do zapisywanego pliku,
 * służą tylko do eksportu „do udostępnienia” (src/redact/exportRedacted.js).
 *
 * Prostokąt: { id, page, type: 'rect', rect: [x1, y1, x2, y2] }
 * Pędzel:    { id, page, type: 'brush', points: [[x, y], ...], width }
 *
 * Tu nie ma DOM ani PDF.js, więc wszystko łatwo przetestować.
 */

/** Zapas wokół zaznaczenia (punkty PDF): przykrywa wygładzone krawędzie liter na granicy zaznaczenia. */
export const REDACTION_PADDING = 1.5;
/** Mniejszy prostokąt to raczej przypadkowe kliknięcie niż zaznaczenie. */
export const MIN_RECT_SIZE = 2;
/** Grubości pędzla w punktach PDF (tekst w dokumentach ma zwykle 9–12 pt). */
export const BRUSH_SIZES = [8, 12, 16, 24, 36];

let counter = 0;
export const newMarkId = () => `m${Date.now().toString(36)}${(counter += 1).toString(36)}`;

export function normalizeRect([x1, y1, x2, y2]) {
  return [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)];
}

/** Prostokąt z dwóch narożników [x, y]; null, gdy jest za mały. */
export function rectMark(page, from, to) {
  const rect = normalizeRect([from[0], from[1], to[0], to[1]]);
  if (rect[2] - rect[0] < MIN_RECT_SIZE || rect[3] - rect[1] < MIN_RECT_SIZE) return null;
  return { id: newMarkId(), page, type: 'rect', rect };
}

/** Pociągnięcie pędzlem; punkty bliższe niż 0,5 pt od poprzedniego są pomijane. Jeden punkt to kropka. */
export function brushMark(page, points, width) {
  const kept = [];
  for (const point of points) {
    const last = kept.at(-1);
    if (!last || Math.hypot(point[0] - last[0], point[1] - last[1]) >= 0.5) kept.push([point[0], point[1]]);
  }
  if (!kept.length || !(width > 0)) return null;
  return { id: newMarkId(), page, type: 'brush', points: kept, width };
}

/** Prostokąt obejmujący zaznaczenie (z grubością pędzla), we współrzędnych PDF. */
export function markBounds(mark) {
  if (mark.type === 'rect') return [...mark.rect];
  const half = mark.width / 2;
  const xs = mark.points.map((point) => point[0]);
  const ys = mark.points.map((point) => point[1]);
  return [Math.min(...xs) - half, Math.min(...ys) - half, Math.max(...xs) + half, Math.max(...ys) + half];
}

/**
 * Po zmianie układu stron (qpdf): zaznaczenie idzie za swoją stroną, a ze stroną usuniętą znika.
 * `layout` to nowe strony w kolejności [{ file, page }] (src/engine/pages.js). Gdyby strona wystąpiła
 * kilka razy, zaznaczenie trafia na każdą kopię: lepiej zamazać za dużo niż za mało.
 */
export function remapMarks(marks, layout, file = 'current.pdf') {
  const targets = new Map();
  layout.forEach((entry, index) => {
    if (entry.file !== file) return;
    if (!targets.has(entry.page)) targets.set(entry.page, []);
    targets.get(entry.page).push(index + 1);
  });
  return marks.flatMap((mark) => (targets.get(mark.page) ?? []).map((page, copy) => ({
    ...mark, page, id: copy === 0 ? mark.id : newMarkId(),
  })));
}

/**
 * Kształt do narysowania w układzie widoku (piksele). `toViewport(x, y)` przelicza punkt PDF na [x, y]
 * widoku (PageViewport.convertToViewportPoint), `scale` to piksele na punkt PDF.
 * Prostokąt staje się wielokątem, bo przy obróconej stronie narożniki zamieniają się miejscami.
 */
export function markShape(mark, toViewport, scale, padding = REDACTION_PADDING) {
  if (mark.type === 'rect') {
    const [x1, y1, x2, y2] = mark.rect;
    const corners = [[x1 - padding, y1 - padding], [x2 + padding, y1 - padding], [x2 + padding, y2 + padding], [x1 - padding, y2 + padding]];
    return { kind: 'polygon', points: corners.map(([x, y]) => toViewport(x, y)) };
  }
  return { kind: 'stroke', points: mark.points.map(([x, y]) => toViewport(x, y)), width: (mark.width + 2 * padding) * scale };
}

/**
 * Rysuje zaznaczenia nieprzezroczystym kolorem na płótnie (eksport). Pędzel: okrąg w każdym punkcie
 * i linie między nimi, więc pojedyncze kliknięcie też zostawia kropkę.
 */
export function paintMarks(context, marks, toViewport, scale, color = '#000') {
  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.globalAlpha = 1;
  context.globalCompositeOperation = 'source-over';
  context.fillStyle = color;
  context.strokeStyle = color;
  for (const mark of marks) {
    const shape = markShape(mark, toViewport, scale);
    if (shape.kind === 'polygon') {
      context.beginPath();
      shape.points.forEach(([x, y], index) => (index ? context.lineTo(x, y) : context.moveTo(x, y)));
      context.closePath();
      context.fill();
      continue;
    }
    const radius = shape.width / 2;
    for (const [x, y] of shape.points) {
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      context.fill();
    }
    if (shape.points.length > 1) {
      context.lineWidth = shape.width;
      context.lineCap = 'round';
      context.lineJoin = 'round';
      context.beginPath();
      shape.points.forEach(([x, y], index) => (index ? context.lineTo(x, y) : context.moveTo(x, y)));
      context.stroke();
    }
  }
  context.restore();
}

const plural = (count, one, few, many) => {
  if (count === 1) return one;
  const last = count % 10;
  const lastTwo = count % 100;
  return last >= 2 && last <= 4 && (lastTwo < 10 || lastTwo >= 20) ? few : many;
};

/** „3 zamazania na 2 stronach”. */
export function describeMarks(marks) {
  if (!marks.length) return 'Brak zamazań';
  const pages = new Set(marks.map((mark) => mark.page)).size;
  return `${marks.length} ${plural(marks.length, 'zamazanie', 'zamazania', 'zamazań')} na ${pages} ${pages === 1 ? 'stronie' : 'stronach'}`;
}
