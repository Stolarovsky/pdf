import { useEffect, useRef, useState } from 'react';
import { renderPdfPage } from '../pdf.js';

export default function DocumentViewer({ page, sourceBytes, zoom, pageNumber }) {
  const canvasRef = useRef(null);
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

  return (
    <div className="viewer-scroll">
      <div className="viewer-page-label">Strona {pageNumber}</div>
      <div className={`document-page ${page.blank ? 'empty-document-page' : ''}`} style={page.blank ? { width: page.width * zoom / 100, height: page.height * zoom / 100 } : undefined}>
        {!page.blank && <canvas ref={canvasRef} className="document-canvas" />}
        {page.blank && <span>Pusta strona</span>}
        {loading && <div className="page-loading">Ładowanie podglądu…</div>}
        {error && <div className="page-error" role="alert">{error}</div>}
      </div>
    </div>
  );
}
