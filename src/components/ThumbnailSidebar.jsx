import { GripVertical, RotateCw, Trash2 } from 'lucide-react';
import { useEffect, useRef } from 'react';

function Thumbnail({ pdfDocument, number, selected, onSelect, onDelete, onRotate, onDragStart, onDrop, canDelete, canEdit }) {
  const canvasRef = useRef(null);
  const itemRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    let task;
    // Renderujemy dopiero, gdy miniatura jest widoczna (długie dokumenty).
    const observer = new IntersectionObserver(async ([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      try {
        const page = await pdfDocument.getPage(number);
        if (cancelled) return;
        const viewport = page.getViewport({ scale: 150 / page.getViewport({ scale: 1 }).width });
        const canvas = canvasRef.current;
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        task = page.render({ canvas, viewport });
        await task.promise;
      } catch (error) {
        if (!cancelled && error?.name !== 'RenderingCancelledException') console.error('Miniatura:', error);
      }
    }, { rootMargin: '200px' });
    observer.observe(itemRef.current);
    return () => { cancelled = true; observer.disconnect(); task?.cancel(); };
  }, [pdfDocument, number]);

  return (
    <div ref={itemRef} className={`thumbnail-item ${selected ? 'selected' : ''}`} draggable onDragStart={() => onDragStart(number)} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); event.stopPropagation(); onDrop(number); }}>
      <button className="thumbnail-card" onClick={() => onSelect(number)} aria-label={`Przejdź do strony ${number}`}>
        <span className="thumbnail-grip"><GripVertical size={14} /></span>
        <canvas ref={canvasRef} className="thumbnail-canvas" />
      </button>
      <div className="thumbnail-meta">
        <span>Strona {number}</span>
        <span className="thumbnail-actions">
        {canEdit && <button className="delete-page rotate-page" onClick={() => onRotate(number)} title={`Obróć stronę ${number} w prawo`} aria-label={`Obróć stronę ${number}`}><RotateCw size={14} /></button>}
        {canDelete && <button className="delete-page" onClick={() => onDelete(number)} title={`Usuń stronę ${number}`} aria-label={`Usuń stronę ${number}`}><Trash2 size={14} /></button>}
        </span>
      </div>
    </div>
  );
}

export default function ThumbnailSidebar({ pdfDocument, pageCount, pageNumber, onSelect, onDelete, onRotate, onMove, editable }) {
  const dragFrom = useRef(null);
  return (
    <aside className="sidebar">
      <div className="sidebar-heading"><span>STRONY</span><span className="page-count">{pageCount}</span></div>
      <div className="thumbnail-list">
        {Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => (
          <Thumbnail
            key={`${pdfDocument.fingerprints?.[0]}-${number}`}
            pdfDocument={pdfDocument}
            number={number}
            selected={pageNumber === number}
            canDelete={editable && pageCount > 1}
            canEdit={editable}
            onSelect={onSelect}
            onDelete={onDelete}
            onRotate={onRotate}
            onDragStart={(value) => { dragFrom.current = editable ? value : null; }}
            onDrop={(value) => {
              if (dragFrom.current !== null && dragFrom.current !== value) onMove(dragFrom.current, value);
              dragFrom.current = null;
            }}
          />
        ))}
      </div>
      {editable && <div className="sidebar-tip">Przeciągnij miniaturę, aby zmienić kolejność stron.</div>}
    </aside>
  );
}
