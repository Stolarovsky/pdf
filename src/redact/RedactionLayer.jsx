import { useRef, useState } from 'react';
import { brushMark, markShape, rectMark } from './marks.js';

/**
 * Warstwa zamazań nad jedną stroną (SVG w układzie strony przy skali 1, rozciągnięte na całą stronę).
 * Aktywna: przeciąganie rysuje prostokąt albo pędzel, kliknięcie zaznaczenia je wybiera.
 * Nieaktywna: zaznaczenia są widoczne, ale nie przechwytują myszy (formularz działa normalnie).
 */
export default function RedactionLayer({ pageNumber, viewport, marks, active, mode, brushSize, preview, selectedId, onAdd, onSelect }) {
  const svgRef = useRef(null);
  const [draft, setDraft] = useState(null);
  const toViewport = (x, y) => viewport.convertToViewportPoint(x, y);

  /** Punkt kursora jako współrzędne PDF strony. */
  function pdfPoint(event) {
    const box = svgRef.current.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * viewport.width;
    const y = ((event.clientY - box.top) / box.height) * viewport.height;
    return viewport.convertToPdfPoint(x, y);
  }

  function onPointerDown(event) {
    if (!active || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    svgRef.current.setPointerCapture(event.pointerId);
    const point = pdfPoint(event);
    onSelect(null);
    setDraft(mode === 'brush' ? { type: 'brush', points: [point] } : { type: 'rect', from: point, to: point });
  }

  function onPointerMove(event) {
    if (!draft) return;
    const point = pdfPoint(event);
    setDraft((current) => (current?.type === 'brush'
      ? { ...current, points: [...current.points, point] }
      : current && { ...current, to: point }));
  }

  function onPointerUp() {
    if (!draft) return;
    const mark = draft.type === 'brush'
      ? brushMark(pageNumber, draft.points, brushSize)
      : rectMark(pageNumber, draft.from, draft.to);
    setDraft(null);
    if (mark) onAdd(mark);
  }

  const draftMark = draft && (draft.type === 'brush'
    ? brushMark(pageNumber, draft.points, brushSize)
    : { id: 'draft', type: 'rect', rect: [draft.from[0], draft.from[1], draft.to[0], draft.to[1]] });

  const render = (mark, className) => {
    const shape = markShape(mark, toViewport, 1);
    const select = active && mark.id !== 'draft'
      ? (event) => { event.stopPropagation(); event.preventDefault(); onSelect(mark.id); }
      : undefined;
    if (shape.kind === 'polygon') {
      return <polygon key={mark.id} className={className} data-mark-id={mark.id} onPointerDown={select}
        points={shape.points.map((point) => point.join(',')).join(' ')} />;
    }
    const points = shape.points.length === 1 ? [shape.points[0], shape.points[0]] : shape.points;
    return <polyline key={mark.id} className={className} data-mark-id={mark.id} onPointerDown={select}
      points={points.map((point) => point.join(',')).join(' ')} style={{ strokeWidth: shape.width }} />;
  };

  return (
    <svg
      ref={svgRef}
      className={`redaction-layer${active ? ' active' : ''}${preview ? ' preview' : ''}${mode === 'brush' ? ' brush' : ''}`}
      viewBox={`0 0 ${viewport.width} ${viewport.height}`}
      preserveAspectRatio="none"
      data-page-number={pageNumber}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => setDraft(null)}
    >
      {marks.map((mark) => render(mark, `redaction-mark${mark.id === selectedId ? ' selected' : ''}`))}
      {draftMark && render(draftMark, 'redaction-mark draft')}
    </svg>
  );
}
