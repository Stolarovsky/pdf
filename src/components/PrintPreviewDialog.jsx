import { useEffect, useMemo, useState } from 'react';
import { Printer, X } from 'lucide-react';
import { parsePageRange } from '../engine/pageRange.js';
import { PREVIEW_DPI, renderPrintPage } from '../viewer/print.js';

/**
 * Podgląd wydruku: strony dokładnie tak, jak wyjdą z drukarki (z wypełnionymi polami i adnotacjami),
 * wybór stron, skalowania i orientacji. Drukarkę i liczbę kopii wybiera się w systemowym oknie drukowania.
 */
export default function PrintPreviewDialog({ pdfDocument, currentPage, onPrint, onCancel }) {
  const pageCount = pdfDocument.numPages;
  const [which, setWhich] = useState('all');
  const [range, setRange] = useState(pageCount === 1 ? '1' : `1-${pageCount}`);
  const [fit, setFit] = useState('actual');
  const [orientation, setOrientation] = useState('auto');
  const [previews, setPreviews] = useState({});

  const selection = useMemo(() => {
    if (which === 'current') return { pages: [currentPage] };
    if (which === 'range') {
      try {
        return { pages: parsePageRange(range, pageCount) };
      } catch (error) {
        return { pages: [], error: error.message };
      }
    }
    return { pages: Array.from({ length: pageCount }, (_, index) => index + 1) };
  }, [which, range, currentPage, pageCount]);

  // Miniatury renderowane po kolei w intencji „print”; po zamknięciu okna adresy obrazów są zwalniane.
  useEffect(() => {
    let cancelled = false;
    const urls = [];
    (async () => {
      for (let number = 1; number <= pageCount && !cancelled; number += 1) {
        const image = await renderPrintPage(pdfDocument, number, PREVIEW_DPI);
        urls.push(image.url);
        if (cancelled) break;
        setPreviews((value) => ({ ...value, [number]: image }));
      }
    })().catch((error) => console.error('Podgląd wydruku:', error));
    return () => {
      cancelled = true;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [pdfDocument, pageCount]);

  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape') onCancel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  const canPrint = selection.pages.length > 0;
  const submit = (event) => {
    event.preventDefault();
    if (canPrint) onPrint({ pages: selection.pages, fit, orientation });
  };

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
      <section className="print-dialog" role="dialog" aria-modal="true" aria-labelledby="print-title">
        <form className="print-options" onSubmit={submit}>
          <h2 id="print-title">Drukowanie</h2>

          <fieldset>
            <legend>Strony</legend>
            <label><input type="radio" name="print-which" checked={which === 'all'} onChange={() => setWhich('all')} /> Wszystkie ({pageCount})</label>
            <label><input type="radio" name="print-which" checked={which === 'current'} onChange={() => setWhich('current')} /> Bieżąca (strona {currentPage})</label>
            <label><input type="radio" name="print-which" checked={which === 'range'} onChange={() => setWhich('range')} /> Wybrane:</label>
            <input
              className="password-input print-range"
              aria-label="Zakres stron"
              placeholder="np. 1-3, 5"
              value={range}
              onFocus={() => setWhich('range')}
              onChange={(event) => { setWhich('range'); setRange(event.target.value); }}
            />
            {selection.error && <div className="password-error" role="alert">{selection.error}</div>}
          </fieldset>

          <fieldset>
            <legend>Rozmiar</legend>
            <label><input type="radio" name="print-fit" checked={fit === 'actual'} onChange={() => setFit('actual')} /> Rzeczywisty rozmiar</label>
            <label><input type="radio" name="print-fit" checked={fit === 'fit'} onChange={() => setFit('fit')} /> Dopasuj do papieru</label>
          </fieldset>

          <fieldset>
            <legend>Orientacja</legend>
            <select aria-label="Orientacja" className="password-input" value={orientation} onChange={(event) => setOrientation(event.target.value)}>
              <option value="auto">Automatyczna</option>
              <option value="portrait">Pionowa</option>
              <option value="landscape">Pozioma</option>
            </select>
          </fieldset>

          <p className="print-hint">Drukarkę i liczbę kopii wybierzesz w następnym oknie.</p>

          <div className="dialog-actions">
            <button type="button" className="button button-quiet" onClick={onCancel}>Anuluj</button>
            <button type="submit" className="button button-primary" disabled={!canPrint}>
              <Printer size={15} /> Drukuj {canPrint ? `(${selection.pages.length} str.)` : ''}
            </button>
          </div>
        </form>

        <div className="print-preview" aria-label="Podgląd wydruku">
          {selection.pages.map((number) => {
            const image = previews[number];
            const landscapePaper = orientation === 'landscape' || (orientation === 'auto' && image && image.widthIn > image.heightIn);
            return (
              <figure key={number} className="print-preview-page" data-page={number}>
                <div className={`print-paper ${landscapePaper ? 'landscape' : ''} ${fit === 'fit' ? 'fit' : ''}`}>
                  {image ? <img src={image.url} alt={`Strona ${number}`} /> : <span className="print-loading">Wczytywanie…</span>}
                </div>
                <figcaption>Strona {number}</figcaption>
              </figure>
            );
          })}
        </div>

        <button type="button" className="dialog-close icon-button" onClick={onCancel} aria-label="Zamknij"><X size={18} /></button>
      </section>
    </div>
  );
}
