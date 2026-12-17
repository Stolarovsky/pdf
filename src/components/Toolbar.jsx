import {
  ChevronLeft, ChevronRight, Download, FilePlus2, FolderOpen, Highlighter, ImagePlus, LockKeyhole, Maximize2,
  EyeOff, Moon, MousePointer2, PenLine, Plus, Printer, Save, Search, Sun, Type, ZoomIn, ZoomOut,
} from 'lucide-react';
import { EditorTool } from '../viewer/PdfViewer.jsx';

const TOOLS = [
  { mode: EditorTool.NONE, icon: MousePointer2, label: 'Wypełnij formularz' },
  { mode: EditorTool.TEXT, icon: Type, label: 'Dodaj tekst' },
  { mode: EditorTool.DRAW, icon: PenLine, label: 'Rysuj / podpisz odręcznie' },
  { mode: EditorTool.HIGHLIGHT, icon: Highlighter, label: 'Zakreśl tekst' },
  { mode: EditorTool.IMAGE, icon: ImagePlus, label: 'Wstaw obraz' },
  { mode: EditorTool.REDACT, icon: EyeOff, label: 'Zamaż dane wrażliwe' },
];

export default function Toolbar({
  filename, dirty, pageCount, pageNumber, onPageChange, scale, onZoom, onFit, tool, onTool, toolColor, onToolColor,
  toolSize, onToolSize, busy, canSaveInPlace, onOpen, onSave, onSaveAs, onPrint, onProtect, onSearch, dark, onToggleTheme,
  passwordLabel, onInsertPdf, onAddBlank, isXfa,
}) {
  return (
    <header className="toolbar">
      <div className="toolbar-left">
        <button className="icon-button" onClick={onOpen} title="Otwórz (Ctrl+O)" aria-label="Otwórz plik"><FolderOpen size={18} /></button>
        <span className="toolbar-divider" />
        <span className="document-title" title={filename}>{dirty ? '• ' : ''}{filename}</span>
      </div>
      <div className="toolbar-center">
        <button className="icon-button" disabled={pageNumber <= 1} onClick={() => onPageChange(pageNumber - 1)} title="Poprzednia strona" aria-label="Poprzednia strona"><ChevronLeft size={18} /></button>
        <label className="page-control">
          <input aria-label="Numer strony" type="number" min="1" max={pageCount} value={pageNumber} onChange={(event) => onPageChange(Number(event.target.value))} />
          <span>/ {pageCount}</span>
        </label>
        <button className="icon-button" disabled={pageNumber >= pageCount} onClick={() => onPageChange(pageNumber + 1)} title="Następna strona" aria-label="Następna strona"><ChevronRight size={18} /></button>
        <span className="toolbar-divider" />
        <button className="icon-button" onClick={() => onZoom(-1)} title="Pomniejsz (Ctrl −)" aria-label="Pomniejsz"><ZoomOut size={17} /></button>
        <span className="zoom-value">{Math.round(scale * 100)}%</span>
        <button className="icon-button" onClick={() => onZoom(1)} title="Powiększ (Ctrl +)" aria-label="Powiększ"><ZoomIn size={17} /></button>
        <button className="icon-button" onClick={onFit} title="Dopasuj do szerokości" aria-label="Dopasuj do szerokości"><Maximize2 size={16} /></button>
        <span className="toolbar-divider" />
        <div className="tool-group" role="radiogroup" aria-label="Narzędzie">
          {TOOLS.map(({ mode, icon: Icon, label }) => (
            <button key={mode} role="radio" aria-checked={tool === mode} aria-label={label} title={isXfa && mode !== EditorTool.NONE ? 'Niedostępne w formularzach XFA' : label}
              disabled={isXfa && mode !== EditorTool.NONE} className={`icon-button tool-button ${tool === mode ? 'active' : ''}`} onClick={() => onTool(mode)}>
              <Icon size={16} />
            </button>
          ))}
          {(tool === EditorTool.TEXT || tool === EditorTool.DRAW) && <>
            <input className="tool-color" type="color" aria-label="Kolor" value={toolColor} onChange={(event) => onToolColor(event.target.value)} />
            <select className="tool-size" aria-label={tool === EditorTool.TEXT ? 'Rozmiar tekstu' : 'Grubość linii'} value={toolSize} onChange={(event) => onToolSize(Number(event.target.value))}>
              {(tool === EditorTool.TEXT ? [8, 10, 12, 14, 16, 20, 24, 32] : [1, 2, 3, 5, 8, 12]).map((size) => <option key={size} value={size}>{size}</option>)}
            </select>
          </>}
        </div>
      </div>
      <div className="toolbar-right">
        <button className="icon-button" onClick={onSearch} title="Szukaj (Ctrl+F)" aria-label="Szukaj"><Search size={17} /></button>
        <button className="icon-button" onClick={onAddBlank} title="Wstaw pustą stronę za bieżącą" aria-label="Wstaw pustą stronę"><Plus size={17} /></button>
        <button className="icon-button" onClick={onInsertPdf} title="Wstaw strony z innego PDF za bieżącą" aria-label="Wstaw strony z PDF"><FilePlus2 size={17} /></button>
        <button className="icon-button" onClick={onPrint} disabled={busy} title="Drukuj (Ctrl+P)" aria-label="Drukuj"><Printer size={17} /></button>
        <button className="button button-quiet" onClick={onProtect} title="Hasło do pliku"><LockKeyhole size={15} /><span className="button-label">{passwordLabel}</span></button>
        <button className="icon-button theme-toggle" onClick={onToggleTheme} title={dark ? 'Jasny motyw' : 'Ciemny motyw'} aria-label={dark ? 'Jasny motyw' : 'Ciemny motyw'}>{dark ? <Sun size={17} /> : <Moon size={17} />}</button>
        {canSaveInPlace
          ? <>
            <button className="button button-quiet" disabled={busy} onClick={onSaveAs} title="Zapisz jako (Ctrl+Shift+S)">Zapisz jako</button>
            <button className="button button-primary" disabled={busy} onClick={onSave} title="Zapisz (Ctrl+S)"><Save size={16} />{busy ? 'Zapisywanie…' : 'Zapisz'}</button>
          </>
          : <button className="button button-primary" disabled={busy} onClick={onSaveAs} title="Pobierz (Ctrl+S)"><Download size={16} />{busy ? 'Zapisywanie…' : 'Pobierz PDF'}</button>}
      </div>
    </header>
  );
}
