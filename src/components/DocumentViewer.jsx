import { useEffect, useRef, useState } from 'react';
import { renderPdfPage } from '../pdf.js';

export default function DocumentViewer({ page, sourceBytes, zoom, pageNumber, formValues, onFormChange, overlays, tool, overlayText, overlaySize, onAddOverlay, onOverlayChange, onOverlayMove, onOverlayResize }) {
  const canvasRef = useRef(null);
  const dragRef = useRef(null);
  const resizeRef = useRef(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    if (page.blank) {
      setLoading(false);
      return () => { active = false; };
    }
    renderPdfPage(sourceBytes, page.sourcePage, zoom / 100)
      .then((canvas) => {
        if (!active || !canvasRef.current) return;
        const target = canvasRef.current;
        target.width = canvas.width;
        target.height = canvas.height;
        const context = target.getContext('2d');
        context?.clearRect(0, 0, target.width, target.height);
        context?.drawImage(canvas, 0, 0);
        setLoading(false);
      })
      .catch((renderError) => {
        if (active) {
          console.error('Nie udało się wyrenderować strony PDF:', renderError);
          setError('Nie udało się wyświetlić tej strony.');
          setLoading(false);
        }
      });
    return () => { active = false; };
  }, [page, sourceBytes, zoom]);

  function placeOverlay(event) {
    if (tool === 'select') return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const offset = tool === 'x' ? overlaySize / 2 : 0;
    const x = Math.max(0, (event.clientX - bounds.left) / (zoom / 100) - offset);
    const y = Math.max(0, (event.clientY - bounds.top) / (zoom / 100) - offset);
    onAddOverlay(page.id, {
      id: crypto.randomUUID(),
      type: tool,
      x,
      y,
      size: overlaySize,
      width: Math.max(100, Math.min(300, overlayText.length * overlaySize * 0.65)),
      height: overlaySize * 1.6,
      text: tool === 'text' ? overlayText : '',
    });
  }

  function startOverlayDrag(event, overlay) {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const bounds = event.currentTarget.closest('.document-page').getBoundingClientRect();
    dragRef.current = {
      id: overlay.id,
      offsetX: event.clientX - bounds.left - overlay.x * zoom / 100,
      offsetY: event.clientY - bounds.top - overlay.y * zoom / 100,
    };
  }

  function moveOverlayDrag(event) {
    if (resizeRef.current) {
      const { id, pointerX, pointerY, width, height } = resizeRef.current;
      const scale = zoom / 100;
      const overlay = (overlays[page.id] || []).find((item) => item.id === id);
      if (!overlay) return;
      onOverlayResize(
        page.id,
        id,
        Math.min(Math.max(40, width + (event.clientX - pointerX) / scale), Math.max(40, page.width - overlay.x)),
        Math.min(Math.max(20, height + (event.clientY - pointerY) / scale), Math.max(20, page.height - overlay.y)),
      );
      return;
    }
    if (!dragRef.current) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const overlay = (overlays[page.id] || []).find((item) => item.id === dragRef.current.id);
    if (!overlay) return;
    const scale = zoom / 100;
    const x = Math.min(Math.max(0, (event.clientX - bounds.left - dragRef.current.offsetX) / scale), Math.max(0, page.width - overlay.width));
    const y = Math.min(Math.max(0, (event.clientY - bounds.top - dragRef.current.offsetY) / scale), Math.max(0, page.height - overlay.size * 1.4));
    onOverlayMove(page.id, dragRef.current.id, x, y);
  }

  function startOverlayResize(event, overlay) {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    resizeRef.current = {
      id: overlay.id,
      pointerX: event.clientX,
      pointerY: event.clientY,
      width: overlay.width,
      height: overlay.height || overlay.size * 1.6,
    };
  }

  return (
    <div className="viewer-scroll">
      <div className="viewer-page-label">Strona {pageNumber}</div>
      <div
        className={`document-page ${page.blank ? 'empty-document-page' : ''} ${tool !== 'select' ? 'document-page-placement' : ''}`}
        style={{ width: page.width * zoom / 100, height: page.height * zoom / 100 }}
        onClick={placeOverlay}
        onPointerMove={moveOverlayDrag}
        onPointerUp={() => { dragRef.current = null; resizeRef.current = null; }}
      >
        {!page.blank && <canvas ref={canvasRef} className="document-canvas" />}
        {page.blank && <span>Pusta strona</span>}
        {!page.blank && page.formFields?.map((field) => {
          const [left, top, right, bottom] = field.rect;
          const key = `${page.sourceId}:${field.name}`;
          const currentValue = formValues[key];
          const checked = currentValue === undefined
            ? field.value === field.exportValue
            : Boolean(currentValue);
          const style = {
            left: `${left * zoom / 100}px`,
            top: `${top * zoom / 100}px`,
            width: `${Math.max(14, (right - left) * zoom / 100)}px`,
            height: `${Math.max(14, (bottom - top) * zoom / 100)}px`,
          };
          if (field.type === 'checkbox') {
            return <input key={field.id} className="pdf-form-checkbox" type="checkbox" aria-label={field.name} style={style} checked={checked} onClick={(event) => event.stopPropagation()} onChange={(event) => onFormChange(key, event.target.checked)} />;
          }
          if (field.type === 'radio') {
            return <input key={field.id} className="pdf-form-checkbox" type="radio" name={key} aria-label={`${field.name}: ${field.exportValue}`} style={style} checked={(currentValue ?? field.value) === field.exportValue} onClick={(event) => event.stopPropagation()} onChange={() => onFormChange(key, field.exportValue)} />;
          }
          if (field.type === 'dropdown') {
            const selected = currentValue ?? field.value ?? (field.multiSelect ? [] : '');
            return <select key={field.id} className="pdf-form-text" aria-label={field.name} style={style} multiple={Boolean(field.multiSelect)} value={selected} onClick={(event) => event.stopPropagation()} onChange={(event) => onFormChange(key, field.multiSelect ? Array.from(event.target.selectedOptions, (option) => option.value) : event.target.value)}>
              {(field.options || []).map((option) => <option key={option.exportValue} value={option.exportValue}>{option.displayValue}</option>)}
            </select>;
          }
          return <input key={field.id} className="pdf-form-text" type="text" aria-label={field.name} style={style} value={currentValue ?? field.value ?? ''} onClick={(event) => event.stopPropagation()} onChange={(event) => onFormChange(key, event.target.value)} />;
        })}
        {(overlays[page.id] || []).map((overlay) => (
          <div
            key={overlay.id}
            className={`manual-overlay ${overlay.type === 'x' ? 'manual-overlay-x' : 'manual-overlay-text'}`}
            style={{
              left: `${overlay.x * zoom / 100}px`,
              top: `${overlay.y * zoom / 100}px`,
              fontSize: `${overlay.size * zoom / 100}px`,
              width: `${overlay.width * zoom / 100}px`,
              height: `${Math.max(overlay.height || overlay.size * 1.6, 20) * zoom / 100}px`,
            }}
            onClick={(event) => event.stopPropagation()}
          >
            <button type="button" className="overlay-drag" title="Przeciągnij, aby przesunąć" aria-label="Przesuń oznaczenie" onPointerDown={(event) => startOverlayDrag(event, overlay)}>⋮⋮</button>
            {overlay.type === 'x'
              ? <span>{'X'}</span>
              : <>
                <textarea aria-label="Tekst nałożony na PDF" value={overlay.text} onChange={(event) => onOverlayChange(page.id, overlay.id, event.target.value)} />
                <button type="button" className="overlay-resize" title="Zmień rozmiar pola tekstowego" aria-label="Zmień rozmiar pola tekstowego" onPointerDown={(event) => startOverlayResize(event, overlay)} />
              </>}
            <button type="button" className="overlay-remove" title="Usuń oznaczenie" aria-label="Usuń oznaczenie" onClick={() => onOverlayChange(page.id, overlay.id, null)}>×</button>
          </div>
        ))}
        {loading && <div className="page-loading">Ładowanie podglądu…</div>}
        {error && <div className="page-error" role="alert">{error}</div>}
      </div>
    </div>
  );
}
