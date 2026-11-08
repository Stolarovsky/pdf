import { useMemo, useState } from 'react';
import { FileText, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import DocumentViewer from './components/DocumentViewer.jsx';
import ThumbnailSidebar from './components/ThumbnailSidebar.jsx';
import Toolbar from './components/Toolbar.jsx';
import UploadScreen from './components/UploadScreen.jsx';
import PasswordDialog from './components/PasswordDialog.jsx';
import { exportPdf, inspectPdf, PdfPasswordError } from './pdf.js';

export default function App() {
  const [sources, setSources] = useState(() => new Map());
  const [pages, setPages] = useState([]);
  const [filename, setFilename] = useState('');
  const [pageNumber, setPageNumber] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [dark, setDark] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [passwordDialog, setPasswordDialog] = useState(null);
  const [hasVerifiedPassword, setHasVerifiedPassword] = useState(false);
  const [formValues, setFormValues] = useState({});
  const [overlays, setOverlays] = useState({});
  const [tool, setTool] = useState('select');
  const [overlayText, setOverlayText] = useState('Tekst');
  const [overlaySize, setOverlaySize] = useState(12);

  const activePage = pages[pageNumber - 1];
  const activeSource = useMemo(() => activePage?.blank ? null : sources.get(activePage?.sourceId), [activePage, sources]);

  function goToPage(value) {
    if (Number.isFinite(value)) setPageNumber(Math.min(Math.max(1, value), pages.length));
  }

  async function continueLoading(files, mode, startIndex = 0, additions = [], newSources = new Map(sources), password = '') {
    let currentIndex = startIndex;
    let verifiedPassword = false;
    try {
      for (let index = startIndex; index < files.length; index += 1) {
        currentIndex = index;
        const file = files[index];
        const inspected = await inspectPdf(file, index === startIndex ? password : '');
        const sourceId = crypto.randomUUID();
        newSources.set(sourceId, inspected.bytes);
        additions.push(...inspected.pages.map((page) => ({ ...page, sourceId })));
        verifiedPassword ||= inspected.wasPasswordProvided;
      }

      setSources(newSources);
      if (mode === 'replace') {
        setPages(additions);
        setFormValues({});
        setOverlays({});
      } else if (mode === 'insert') {
        const insertAt = pageNumber - 1;
        setPages((current) => [...current.slice(0, insertAt), ...additions, ...current.slice(insertAt)]);
      } else {
        setPages((current) => [...current, ...additions]);
      }
      setFilename(mode === 'replace' ? files[0].name : (current) => current);
      setPageNumber(mode === 'replace' ? 1 : mode === 'insert' ? pageNumber : pages.length + 1);
      setHasVerifiedPassword((current) => mode === 'replace' ? verifiedPassword : current || verifiedPassword);
      setPasswordDialog(null);
      setError('');
    } catch (loadError) {
      if (loadError instanceof PdfPasswordError) {
        setPasswordDialog({
          mode: 'open',
          pendingMode: mode,
          files,
          fileIndex: currentIndex,
          additions,
          newSources,
          error: loadError.incorrect ? 'Nieprawidłowe hasło. Spróbuj ponownie.' : '',
        });
        return;
      }
      console.error('Nie udało się otworzyć pliku PDF:', loadError);
      setPasswordDialog(null);
      setError('Nie udało się otworzyć pliku. Sprawdź, czy jest poprawnym i nieuszkodzonym PDF-em.');
    }
  }

  async function addFiles(fileList, mode = 'replace') {
    const files = Array.from(fileList || []).filter((file) => file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'));
    if (!files.length) {
      setError('Wybierz prawidłowy plik PDF.');
      return;
    }
    setError('');
    if (mode === 'replace') setHasVerifiedPassword(false);
    await continueLoading(files, mode, 0, [], mode === 'replace' ? new Map() : new Map(sources));
  }

  function addBlankPage() {
    const blank = { id: crypto.randomUUID(), blank: true, width: 612, height: 792 };
    setPages((current) => [...current, blank]);
    setPageNumber(pages.length + 1);
  }

  function deletePage(index) {
    setPages((current) => current.filter((_, pageIndex) => pageIndex !== index));
    setPageNumber((current) => Math.min(current > index + 1 ? current - 1 : current, Math.max(1, pages.length - 1)));
  }

  function movePage(from, to) {
    if (from === to) return;
    setPages((current) => {
      const updated = [...current];
      const [moved] = updated.splice(from, 1);
      updated.splice(to, 0, moved);
      return updated;
    });
    setPageNumber((current) => current === from + 1 ? to + 1 : current > from + 1 && current <= to + 1 ? current - 1 : current < from + 1 && current >= to + 1 ? current + 1 : current);
  }

  function changeFormValue(key, value) {
    setFormValues((current) => ({ ...current, [key]: value }));
  }

  function addOverlay(pageId, overlay) {
    setOverlays((current) => ({ ...current, [pageId]: [...(current[pageId] || []), overlay] }));
  }

  function changeOverlay(pageId, overlayId, text) {
    setOverlays((current) => ({
      ...current,
      [pageId]: text === null
        ? (current[pageId] || []).filter((overlay) => overlay.id !== overlayId)
        : (current[pageId] || []).map((overlay) => overlay.id === overlayId ? { ...overlay, text } : overlay),
    }));
  }

  function moveOverlay(pageId, overlayId, x, y) {
    setOverlays((current) => ({
      ...current,
      [pageId]: (current[pageId] || []).map((overlay) => overlay.id === overlayId ? { ...overlay, x, y } : overlay),
    }));
  }

  function resizeOverlay(pageId, overlayId, width, height) {
    setOverlays((current) => ({
      ...current,
      [pageId]: (current[pageId] || []).map((overlay) => overlay.id === overlayId ? { ...overlay, width, height } : overlay),
    }));
  }

  async function savePdf(password = '') {
    setExporting(true);
    setError('');
    try {
      const bytes = await exportPdf(pages, sources, password, formValues, overlays);
      const blob = new Blob([bytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${filename.replace(/\.pdf$/i, '') || 'dokument'}-edytowany.pdf`;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (saveError) {
      console.error('Nie udało się zapisać pliku PDF:', saveError);
      const details = saveError instanceof Error ? saveError.message : String(saveError);
      setError(/encrypted|encryption|szyfrowan/i.test(details)
        ? 'Nie można wyeksportować dokumentu, ponieważ jeden z plików PDF jest zaszyfrowany lub chroniony hasłem. Usuń ochronę pliku i spróbuj ponownie.'
        : 'Nie udało się wygenerować pliku PDF. Sprawdź, czy dokumenty nie są uszkodzone i spróbuj ponownie.');
    } finally {
      setExporting(false);
    }
  }

  if (!pages.length) {
    return <div className={dark ? 'app-shell dark' : 'app-shell'}><UploadScreen onFiles={(files) => addFiles(files)} error={error} />
      {passwordDialog && <PasswordDialog mode={passwordDialog.mode} error={passwordDialog.error} onCancel={() => setPasswordDialog(null)} onSubmit={(password) => continueLoading(passwordDialog.files, passwordDialog.mode === 'open' ? passwordDialog.pendingMode || 'replace' : 'replace', passwordDialog.fileIndex || 0, passwordDialog.additions || [], passwordDialog.newSources || new Map(), password)} />}
    </div>;
  }

  return (
    <div className={`app-shell editor-shell ${dark ? 'dark' : ''}`}>
      <Toolbar
        filename={filename}
        pageCount={pages.length}
        pageNumber={pageNumber}
        onPageChange={goToPage}
        zoom={zoom}
        onZoomChange={setZoom}
        onAddBlank={addBlankPage}
        onAddPdf={(files) => addFiles(files, 'insert')}
        onMerge={(files) => addFiles(files, 'append')}
        onExport={savePdf}
        onProtect={() => setPasswordDialog({ mode: 'protect' })}
        hasVerifiedPassword={hasVerifiedPassword}
        exporting={exporting}
        dark={dark}
        onToggleTheme={() => setDark((value) => !value)}
        onBack={() => { setPages([]); setSources(new Map()); setFilename(''); setError(''); setHasVerifiedPassword(false); setFormValues({}); setOverlays({}); }}
      />
      <div className="editor-body">
        {sidebarOpen && <ThumbnailSidebar pages={pages} sources={sources} pageNumber={pageNumber} onSelect={goToPage} onDelete={deletePage} onMove={movePage} onAddBlank={addBlankPage} />}
        <section className="workspace">
          <div className="workspace-bar">
            <button className="icon-button" onClick={() => setSidebarOpen((value) => !value)} title={sidebarOpen ? 'Ukryj miniatury' : 'Pokaż miniatury'} aria-label={sidebarOpen ? 'Ukryj miniatury' : 'Pokaż miniatury'}>{sidebarOpen ? <PanelLeftClose size={17} /> : <PanelLeftOpen size={17} />}</button>
            <span className="workspace-separator" />
            <FileText size={15} />
            <span>Podgląd dokumentu</span>
            <span className="workspace-separator" />
            <button type="button" className={`edit-tool ${tool === 'select' ? 'active' : ''}`} onClick={() => setTool('select')}>Wybierz</button>
            <button type="button" className={`edit-tool ${tool === 'text' ? 'active' : ''}`} onClick={() => setTool('text')}>Tekst</button>
            <button type="button" className={`edit-tool ${tool === 'x' ? 'active' : ''}`} onClick={() => setTool('x')}>Znak X</button>
            {tool === 'text' && <input className="overlay-text-input" aria-label="Tekst do wstawienia" value={overlayText} onChange={(event) => setOverlayText(event.target.value)} />}
            {tool !== 'select' && <label className="overlay-size-control">Rozmiar
              <select aria-label="Rozmiar tekstu lub znaku X" value={overlaySize} onChange={(event) => setOverlaySize(Number(event.target.value))}>
                {[10, 12, 16, 20, 24, 32].map((size) => <option key={size} value={size}>{size}</option>)}
              </select>
            </label>}
          </div>
          <div className="viewer-area">
            {activePage && <DocumentViewer
              page={activePage}
              sourceBytes={activeSource}
              zoom={zoom}
              pageNumber={pageNumber}
              formValues={formValues}
              onFormChange={changeFormValue}
              overlays={overlays}
              tool={tool}
              overlayText={overlayText}
              overlaySize={overlaySize}
              onAddOverlay={addOverlay}
              onOverlayChange={changeOverlay}
              onOverlayMove={moveOverlay}
              onOverlayResize={resizeOverlay}
            />}
          </div>
          {error && <div className="toast-error" role="alert">{error}<button onClick={() => setError('')} aria-label="Zamknij komunikat">×</button></div>}
          <footer className="status-bar"><span>{pages.length} {pages.length === 1 ? 'strona' : pages.length >= 2 && pages.length <= 4 ? 'strony' : 'stron'}</span><span>{zoom}% powiększenia</span></footer>
        </section>
      </div>
      {passwordDialog && <PasswordDialog
        mode={passwordDialog.mode}
        error={passwordDialog.error}
        onCancel={() => setPasswordDialog(null)}
        onSubmit={(password) => {
          if (passwordDialog.mode === 'protect') {
            setPasswordDialog(null);
            savePdf(password);
          } else {
            continueLoading(passwordDialog.files, passwordDialog.pendingMode || 'replace', passwordDialog.fileIndex || 0, passwordDialog.additions || [], passwordDialog.newSources || new Map(sources), password);
          }
        }}
      />}
    </div>
  );
}
