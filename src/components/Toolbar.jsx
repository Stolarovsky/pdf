import { ArrowLeft, ChevronLeft, ChevronRight, Download, FilePlus2, Files, LockKeyhole, Moon, Plus, Sun, ZoomIn, ZoomOut } from 'lucide-react';

export default function Toolbar({
  filename, pageCount, pageNumber, onPageChange, zoom, onZoomChange,
  onAddBlank, onAddPdf, onMerge, onExport, onProtect, hasVerifiedPassword, exporting, dark, onToggleTheme, onBack,
}) {
  return (
    <header className="toolbar">
      <div className="toolbar-left">
        <button className="icon-button back-button" onClick={onBack} title="Otwórz inny dokument" aria-label="Otwórz inny dokument"><ArrowLeft size={18} /></button>
        <span className="toolbar-divider" />
        <span className="document-title" title={filename}>{filename}</span>
      </div>
      <div className="toolbar-center">
        <button className="icon-button" disabled={pageNumber <= 1} onClick={() => onPageChange(pageNumber - 1)} title="Poprzednia strona" aria-label="Poprzednia strona"><ChevronLeft size={18} /></button>
        <label className="page-control">
          <input aria-label="Numer strony" type="number" min="1" max={pageCount} value={pageNumber} onChange={(event) => onPageChange(Number(event.target.value))} />
          <span>/ {pageCount}</span>
        </label>
        <button className="icon-button" disabled={pageNumber >= pageCount} onClick={() => onPageChange(pageNumber + 1)} title="Następna strona" aria-label="Następna strona"><ChevronRight size={18} /></button>
        <span className="toolbar-divider" />
        <button className="icon-button" onClick={() => onZoomChange(Math.max(40, zoom - 10))} title="Pomniejsz" aria-label="Pomniejsz"><ZoomOut size={17} /></button>
        <span className="zoom-value">{zoom}%</span>
        <button className="icon-button" onClick={() => onZoomChange(Math.min(200, zoom + 10))} title="Powiększ" aria-label="Powiększ"><ZoomIn size={17} /></button>
      </div>
      <div className="toolbar-right">
        <button className="button button-quiet" onClick={onAddBlank} title="Dodaj pustą stronę"><Plus size={16} /><span className="button-label">Pusta strona</span></button>
        <label className="button button-quiet" title="Dodaj strony z pliku PDF"><FilePlus2 size={16} /><span className="button-label">Dodaj strony</span><input type="file" accept="application/pdf,.pdf" onChange={(event) => onAddPdf(event.target.files)} /></label>
        <label className="button button-quiet" title="Scal kolejny plik PDF"><Files size={16} /><span className="button-label">Scal PDF</span><input type="file" accept="application/pdf,.pdf" onChange={(event) => onMerge(event.target.files)} /></label>
        <button className="button button-quiet protect-button" onClick={onProtect} title="Zabezpiecz pobierany plik hasłem"><LockKeyhole size={16} /><span className="button-label">Ustaw hasło</span></button>
        <button className="icon-button theme-toggle" onClick={onToggleTheme} title={dark ? 'Jasny motyw' : 'Ciemny motyw'} aria-label={dark ? 'Jasny motyw' : 'Ciemny motyw'}>{dark ? <Sun size={17} /> : <Moon size={17} />}</button>
        <button className="button button-primary export-button" disabled={exporting || pageCount === 0} onClick={() => onExport()}><Download size={16} />{exporting ? 'Zapisywanie…' : hasVerifiedPassword ? 'Pobierz bez hasła' : 'Pobierz PDF'}</button>
      </div>
    </header>
  );
}
