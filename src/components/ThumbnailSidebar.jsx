import { FilePlus2, GripVertical, Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { renderPdfPage } from '../pdf.js';

function Thumbnail({ page, index, sources, selected, onSelect, onDelete, onDragStart, onDrop }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    let active = true;
    if (!page.blank) {
      renderPdfPage(sources.get(page.sourceId), page.sourcePage, 0.19)
        .then((canvas) => {
          if (active && canvasRef.current) {
            const context = canvasRef.current.getContext('2d');
            canvasRef.current.width = canvas.width;
            canvasRef.current.height = canvas.height;
            context?.drawImage(canvas, 0, 0);
          }
        })
        .catch((error) => console.error('Nie udało się wyrenderować miniatury PDF:', error));
    }
    return () => { active = false; };
  }, [page, sources]);

  return (
    <div className={`thumbnail-item ${selected ? 'selected' : ''}`} draggable onDragStart={() => onDragStart(index)} onDragOver={(event) => event.preventDefault()} onDrop={() => onDrop(index)}>
      <button className="thumbnail-card" onClick={() => onSelect(index)} aria-label={`Przejdź do strony ${index + 1}`}>
        <span className="thumbnail-grip"><GripVertical size={14} /></span>
        {page.blank ? <div className="blank-preview"><span>PUSTA STRONA</span></div> : <canvas ref={canvasRef} className="thumbnail-canvas" />}
      </button>
      <div className="thumbnail-meta">
        <span>Strona {index + 1}</span>
        <button className="delete-page" onClick={() => onDelete(index)} title={`Usuń stronę ${index + 1}`} aria-label={`Usuń stronę ${index + 1}`}><Trash2 size={14} /></button>
      </div>
    </div>
  );
}

export default function ThumbnailSidebar({ pages, sources, pageNumber, onSelect, onDelete, onMove, onAddBlank }) {
  const dragIndex = useRef(null);
  return (
    <aside className="sidebar">
      <div className="sidebar-heading"><span>STRONY</span><span className="page-count">{pages.length}</span></div>
      <div className="thumbnail-list">
        {pages.map((page, index) => (
          <Thumbnail
            key={page.id}
            page={page}
            index={index}
            sources={sources}
            selected={pageNumber === index + 1}
            onSelect={(value) => onSelect(value + 1)}
            onDelete={onDelete}
            onDragStart={(value) => { dragIndex.current = value; }}
            onDrop={(value) => {
              if (dragIndex.current !== null) onMove(dragIndex.current, value);
              dragIndex.current = null;
            }}
          />
        ))}
      </div>
      <button className="add-page-button" onClick={onAddBlank}><Plus size={16} /> Dodaj pustą stronę</button>
      <div className="sidebar-tip"><FilePlus2 size={14} /> Przeciągnij miniatury, aby zmienić kolejność.</div>
    </aside>
  );
}
