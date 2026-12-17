import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Brush, ChevronDown, ChevronUp, Eraser, Eye, FileOutput, PanelLeftClose, PanelLeftOpen, ShieldCheck, Square, Trash2, Undo2, X,
} from 'lucide-react';
import PdfViewer, { EditorTool } from './viewer/PdfViewer.jsx';
import { openPdf, pdfjsLib } from './viewer/pdfjs.js';
import { printDocument } from './viewer/print.js';
import ThumbnailSidebar from './components/ThumbnailSidebar.jsx';
import Toolbar from './components/Toolbar.jsx';
import UploadScreen from './components/UploadScreen.jsx';
import PasswordDialog from './components/PasswordDialog.jsx';
import PrintPreviewDialog from './components/PrintPreviewDialog.jsx';
import ConfirmDialog from './components/ConfirmDialog.jsx';
import { deletePage, documentPages, insertPages, movePage, rotatePage } from './engine/pages.js';
import { assemblePages, blankPdf, decryptPdf, encryptPdf, getQpdf, PdfPasswordError } from './engine/qpdf.js';
import { desktop, downloadBytes, isPdfFile } from './desktop.js';
import { installAutomation } from './automation.js';
import { createChangeTracker } from './viewer/formChanges.js';
import { BRUSH_SIZES, describeMarks, remapMarks } from './redact/marks.js';
import { DEFAULT_EXPORT_DPI, EXPORT_DPI_OPTIONS, exportFileName, exportRedacted } from './redact/exportRedacted.js';

const { AnnotationEditorParamsType } = pdfjsLib;
const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];

/** Zamyka dokument PDF.js (w v6 przez loadingTask). */
const closePdf = (pdf) => pdf?.loadingTask?.destroy().catch(() => undefined);
const isPasswordError = (error) => error?.name === 'PasswordException';
const message = (error) => (error instanceof Error ? error.message : String(error));

/** Zapamiętana strona i powiększenie dla pliku z dysku (aplikacja desktopowa). */
const positionKey = (path) => `pdf-position:${path}`;
function savedPosition(path) {
  if (!path) return null;
  try {
    const value = JSON.parse(localStorage.getItem(positionKey(path)) || 'null');
    return value && Number.isFinite(value.page) ? value : null;
  } catch {
    return null;
  }
}

/** Otwiera bajty przez PDF.js; przy haśle zwraca { needsPassword } zamiast rzucać. */
async function loadPdf(bytes, password) {
  try {
    return { pdf: await openPdf(bytes, password).promise };
  } catch (error) {
    if (isPasswordError(error)) {
      return { needsPassword: true, incorrect: error.code === pdfjsLib.PasswordResponses.INCORRECT_PASSWORD };
    }
    throw error;
  }
}

export default function App() {
  /**
   * doc: bieżący dokument.
   *  bytes        – bajty, z których otwarto `pdf` (zmiany formularza są w pdf.annotationStorage),
   *  encryptedWith – hasło, którym te bajty są zaszyfrowane (null = bez szyfrowania),
   *  savePassword – hasło dla zapisywanego pliku (null = bez hasła); domyślnie takie jak przy otwarciu.
   */
  const [doc, setDoc] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [pageNumber, setPageNumber] = useState(1);
  const [scale, setScale] = useState(1);
  const [tool, setTool] = useState(EditorTool.NONE);
  const [toolColor, setToolColor] = useState('#1a1a1a');
  const [toolSize, setToolSize] = useState(12);
  const [dark, setDark] = useState(() => localStorage.getItem('pdf-theme') === 'dark');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [passwordDialog, setPasswordDialog] = useState(null);
  const [printPreview, setPrintPreview] = useState(false);
  const [hasForm, setHasForm] = useState(false);
  const [recentFiles, setRecentFiles] = useState([]);
  const [question, setQuestion] = useState(null);
  const [search, setSearch] = useState(null);
  const [defaultApp, setDefaultApp] = useState(null);
  // Zamazywanie: zaznaczenia (współrzędne PDF, src/redact/marks.js), tryb rysowania i stan eksportu.
  const [marks, setMarks] = useState([]);
  const [marksExported, setMarksExported] = useState(true);
  const [selectedMark, setSelectedMark] = useState(null);
  const [redactMode, setRedactMode] = useState('rect');
  const [brushSize, setBrushSize] = useState(16);
  const [redactPreview, setRedactPreview] = useState(false);
  const [exportDpi, setExportDpi] = useState(DEFAULT_EXPORT_DPI);
  const marksHistoryRef = useRef([]);
  const marksRef = useRef(marks);
  marksRef.current = marks;
  const marksPending = marks.length > 0 && !marksExported;
  const marksPendingRef = useRef(false);
  marksPendingRef.current = marksPending;
  const viewerRef = useRef(null);
  const docRef = useRef(null);
  const dirtyRef = useRef(false);
  // Zmiany stron i hasła (zawsze „niezapisane” do zapisu) oraz porównanie wartości formularza z plikiem.
  const structuralChangeRef = useRef(false);
  const trackerRef = useRef(null);
  const checkTimerRef = useRef(0);
  docRef.current = doc;
  dirtyRef.current = dirty;

  useEffect(() => { localStorage.setItem('pdf-theme', dark ? 'dark' : 'light'); }, [dark]);

  // Ekran startowy aplikacji desktopowej: lista ostatnio otwieranych plików.
  useEffect(() => {
    if (!desktop || doc) return;
    desktop.recentFiles?.().then(setRecentFiles).catch(() => undefined);
  }, [doc]);

  // Strona i powiększenie zapamiętywane dla pliku z dysku.
  useEffect(() => {
    if (!doc?.path) return undefined;
    const timer = window.setTimeout(() => {
      try { localStorage.setItem(positionKey(doc.path), JSON.stringify({ page: pageNumber, scale })); } catch { /* pełna pamięć */ }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [doc?.path, pageNumber, scale]);

  // Czy dokument ma pola formularza (przycisk „Wyczyść formularz”).
  useEffect(() => {
    let active = true;
    setHasForm(false);
    doc?.pdf.getFieldObjects()
      // PDF.js 6 zwraca Map (nazwa pola → obiekty pól), starsze wersje zwykły obiekt.
      .then((fields) => { if (active) setHasForm(Boolean(fields && (fields.size ?? Object.keys(fields).length))); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [doc?.pdf]);

  /** Pytanie w oknie aplikacji; zwraca wartość wybranego przycisku. */
  const ask = useCallback((options) => new Promise((resolve) => setQuestion({ ...options, resolve })), []);
  const answerQuestion = useCallback((value) => {
    setQuestion((current) => {
      current?.resolve(value);
      return null;
    });
  }, []);

  async function resetForm() {
    const answer = await ask({
      icon: 'eraser',
      title: 'Wyczyścić formularz?',
      message: 'Wszystkie wpisane wartości zostaną usunięte. Plik na dysku zmieni się dopiero po zapisie.',
      actions: [{ value: 'cancel', label: 'Anuluj' }, { value: 'reset', label: 'Wyczyść', primary: true, danger: true }],
      cancel: 'cancel',
    });
    if (answer !== 'reset') return;
    await viewerRef.current?.resetForm();
  }

  const applyDirty = useCallback((value) => {
    setDirty(value);
    // Okno pyta przy zamknięciu także o niewyeksportowane zamazania (nie są częścią pliku).
    if (dirtyRef.current !== value) desktop?.setDirty(value || marksPendingRef.current);
    dirtyRef.current = value;
  }, []);

  useEffect(() => { desktop?.setDirty(dirtyRef.current || marksPending); }, [marksPending]);

  /** Każda zmiana zaznaczeń idzie przez historię (Ctrl+Z). */
  const changeMarks = useCallback((update) => {
    const previous = marksRef.current;
    const next = typeof update === 'function' ? update(previous) : update;
    if (next === previous) return;
    marksHistoryRef.current = [...marksHistoryRef.current.slice(-99), previous];
    marksRef.current = next;
    setMarks(next);
    setMarksExported(false);
  }, []);
  const addMark = useCallback((mark) => changeMarks((current) => [...current, mark]), [changeMarks]);
  const deleteMark = useCallback((id) => {
    changeMarks((current) => current.filter((mark) => mark.id !== id));
    setSelectedMark(null);
  }, [changeMarks]);
  const undoMarks = useCallback(() => {
    const previous = marksHistoryRef.current.pop();
    if (!previous) return;
    marksRef.current = previous;
    setMarks(previous);
    setMarksExported(false);
    setSelectedMark(null);
  }, []);
  /** Nowy dokument: zaznaczenia poprzedniego znikają (bez historii). */
  const resetMarks = useCallback(() => {
    marksHistoryRef.current = [];
    marksRef.current = [];
    setMarks([]);
    setMarksExported(true);
    setSelectedMark(null);
    setRedactPreview(false);
  }, []);

  /** true: zmiana struktury (strony, hasło). false: po zapisie, bieżący stan staje się punktem odniesienia. */
  const markDirty = useCallback((value) => {
    structuralChangeRef.current = value;
    if (!value) trackerRef.current?.markSaved();
    applyDirty(value);
  }, [applyDirty]);

  /** Po każdej zmianie w storage: czy wartości faktycznie różnią się od pliku (PDF.js zapisuje też nieruszone pola). */
  const scheduleChangeCheck = useCallback(() => {
    window.clearTimeout(checkTimerRef.current);
    checkTimerRef.current = window.setTimeout(async () => {
      const tracker = trackerRef.current;
      if (!tracker || structuralChangeRef.current) return;
      const changed = await tracker.hasChanges().catch(() => true);
      if (trackerRef.current === tracker && !structuralChangeRef.current) applyDirty(changed);
    }, 120);
  }, [applyDirty]);

  /** Ustawia nowy dokument; poprzedni jest zamykany. */
  const showDocument = useCallback((next, { keepDirty = false, page = 1 } = {}) => {
    const previous = docRef.current;
    const storage = next.pdf.annotationStorage;
    trackerRef.current = createChangeTracker(next.pdf);
    // onSetModified przychodzi tylko przy pierwszej zmianie, dlatego sprawdzamy po każdym zapisie do storage.
    for (const method of ['setValue', 'remove']) {
      const original = storage[method].bind(storage);
      storage[method] = (...args) => { const result = original(...args); scheduleChangeCheck(); return result; };
    }
    storage.onSetModified = scheduleChangeCheck;
    setDoc(next);
    setPageNumber(Math.min(page, next.pdf.numPages));
    setTool(EditorTool.NONE);
    markDirty(keepDirty);
    setError('');
    desktop?.setTitle(next.name);
    if (previous && previous.pdf !== next.pdf) window.setTimeout(() => closePdf(previous.pdf), 0);
  }, [markDirty, scheduleChangeCheck]);

  // Przesunięcie lub zmiana adnotacji nie zawsze przechodzi przez storage.setValue: sprawdzenie po każdej akcji.
  useEffect(() => {
    if (!doc) return undefined;
    window.addEventListener('pointerup', scheduleChangeCheck, true);
    window.addEventListener('keyup', scheduleChangeCheck, true);
    return () => {
      window.removeEventListener('pointerup', scheduleChangeCheck, true);
      window.removeEventListener('keyup', scheduleChangeCheck, true);
    };
  }, [doc, scheduleChangeCheck]);

  const openBytes = useCallback(async (bytes, name, path = null, password = '', confirmed = false) => {
    if (!confirmed && dirtyRef.current && !(await confirmDiscardRef.current())) return;
    try {
      const result = await loadPdf(bytes, password);
      if (result.needsPassword) {
        setPasswordDialog({
          mode: 'open',
          error: result.incorrect ? 'Nieprawidłowe hasło. Spróbuj ponownie.' : '',
          submit: (value) => openBytes(bytes, name, path, value, true),
        });
        return;
      }
      setPasswordDialog(null);
      const encryptedWith = password || null;
      const position = savedPosition(path);
      showDocument({ pdf: result.pdf, bytes, name, path, encryptedWith, savePassword: encryptedWith, restoreScale: position?.scale ?? null }, { page: position?.page ?? 1 });
      resetMarks();
    } catch (openError) {
      console.error('Nie udało się otworzyć pliku PDF:', openError);
      setError('Nie udało się otworzyć pliku. Sprawdź, czy jest poprawnym i nieuszkodzonym PDF-em.');
    }
  }, [showDocument, resetMarks]);

  async function openFiles(fileList) {
    const file = Array.from(fileList || []).find(isPdfFile);
    if (!file) {
      setError('Wybierz prawidłowy plik PDF.');
      return;
    }
    await openBytes(new Uint8Array(await file.arrayBuffer()), file.name, desktop?.pathForFile(file) || null);
  }

  async function openRecent(filePath) {
    const file = await desktop.openRecent(filePath);
    if (file) await openBytes(file.bytes, file.name, file.path);
    else {
      setError('Nie znaleziono pliku. Mógł zostać przeniesiony albo usunięty.');
      setRecentFiles(await desktop.recentFiles());
    }
  }

  async function openDialog() {
    if (!desktop) {
      document.getElementById('hidden-open-input')?.click();
      return;
    }
    const file = await desktop.openDialog();
    if (file) await openBytes(file.bytes, file.name, file.path);
  }

  /** Bieżące bajty z wartościami formularza i adnotacjami zapisanymi do pliku (jak „Zapisz” w Firefoksie). */
  async function currentBytes() {
    const { pdf, bytes } = docRef.current;
    viewerRef.current?.commitActiveField();
    // Zatwierdzenie pola uruchamia w piaskownicy formatowanie i przeliczenia; dajemy im chwilę.
    await new Promise((resolve) => window.setTimeout(resolve, 60));
    if (pdf.annotationStorage.size === 0) return bytes;
    return pdf.saveDocument();
  }

  /** Bajty do zapisu na dysk: z wybranym hasłem (albo bez). */
  async function bytesForSaving() {
    const current = docRef.current;
    await viewerRef.current?.willSave();
    let bytes = await currentBytes();
    if (current.encryptedWith && current.encryptedWith === current.savePassword) return bytes;
    const qpdf = await getQpdf();
    if (current.encryptedWith) bytes = await decryptPdf(qpdf, bytes, current.encryptedWith);
    if (current.savePassword) bytes = await encryptPdf(qpdf, bytes, current.savePassword);
    return bytes;
  }

  async function save(asNew = false) {
    const current = docRef.current;
    if (!current || busy) return false;
    setBusy('Zapisywanie…');
    setError('');
    try {
      const bytes = await bytesForSaving();
      if (desktop) {
        const target = asNew || !current.path ? await desktop.saveAsDialog(current.name, bytes) : (await desktop.saveFile(current.path, bytes), current.path);
        if (!target) return false;
        const name = target.split(/[\\/]/).pop();
        setDoc((value) => (value ? { ...value, path: target, name } : value));
        desktop.setTitle(name);
      } else {
        downloadBytes(bytes, current.name);
      }
      await viewerRef.current?.didSave();
      markDirty(false);
      return true;
    } catch (saveError) {
      console.error('Nie udało się zapisać pliku PDF:', saveError);
      setError(`Nie udało się zapisać pliku: ${message(saveError)}`);
      return false;
    } finally {
      setBusy('');
    }
  }

  /** Czy są zmiany do zapisania, sprawdzone teraz (bez czekania na opóźnione sprawdzenie). */
  async function hasUnsavedChanges() {
    if (!docRef.current) return false;
    if (structuralChangeRef.current) return true;
    window.clearTimeout(checkTimerRef.current);
    const changed = trackerRef.current ? await trackerRef.current.hasChanges().catch(() => true) : dirtyRef.current;
    applyDirty(changed);
    return changed;
  }

  /**
   * PDF z zamazaniami do udostępnienia: zawsze nowy plik, oryginał i jego zapis (Ctrl+S) się nie zmieniają.
   * Zwraca true po zapisaniu pliku.
   */
  async function exportWithRedactions() {
    const current = docRef.current;
    if (!current || busy) return false;
    if (current.pdf.isPureXfa) {
      setError('Eksport z zamazaniami nie działa dla formularzy XFA.');
      return false;
    }
    if (!marksRef.current.length) {
      setError('Najpierw zaznacz dane do zamazania: narzędzie „Zamaż dane wrażliwe” na pasku.');
      chooseTool(EditorTool.REDACT);
      return false;
    }
    setError('');
    viewerRef.current?.commitActiveField();
    await new Promise((resolve) => window.setTimeout(resolve, 60));
    const exportedMarks = marksRef.current;
    setBusy('Eksport z zamazaniami…');
    try {
      const bytes = await exportRedacted(current.pdf, exportedMarks, {
        dpi: exportDpi,
        onProgress: (done, total) => setBusy(`Eksport z zamazaniami… strona ${done}/${total}`),
      });
      const name = exportFileName(current.name);
      if (desktop) {
        if (!(await desktop.exportDialog(name, bytes))) return false;
      } else {
        downloadBytes(bytes, name);
      }
      if (marksRef.current === exportedMarks) setMarksExported(true);
      return true;
    } catch (exportError) {
      console.error('Nie udało się wyeksportować PDF z zamazaniami:', exportError);
      setError(`Nie udało się wyeksportować: ${message(exportError)}`);
      return false;
    } finally {
      setBusy('');
    }
  }

  /** Zaznaczenia nie trafiają do pliku: przed zamknięciem pytamy, czy je wyeksportować. */
  async function confirmDiscardMarks() {
    if (!marksPendingRef.current) return true;
    const answer = await ask({
      icon: 'redact',
      title: 'Wyeksportować PDF z zamazaniami?',
      message: 'Zaznaczenia do zamazania nie są zapisywane w pliku PDF. Jeśli zamkniesz dokument bez eksportu, znikną.',
      actions: [{ value: 'discard', label: 'Odrzuć zamazania' }, { value: 'cancel', label: 'Anuluj' }, { value: 'export', label: 'Eksportuj…', primary: true }],
      cancel: 'cancel',
    });
    if (answer === 'export') return exportWithRedactions();
    return answer === 'discard';
  }

  /** Zapisz / Nie zapisuj / Anuluj. Zwraca true, gdy można zamknąć lub zastąpić dokument. */
  async function confirmDiscard() {
    if (!(await confirmDiscardMarks())) return false;
    if (!(await hasUnsavedChanges())) return true;
    const answer = await ask({
      icon: 'save',
      title: `Zapisać zmiany w „${docRef.current?.name || 'dokument'}”?`,
      message: 'Jeśli nie zapiszesz, zmiany zostaną utracone.',
      actions: [{ value: 'discard', label: 'Nie zapisuj' }, { value: 'cancel', label: 'Anuluj' }, { value: 'save', label: 'Zapisz', primary: true }],
      cancel: 'cancel',
    });
    if (answer === 'save') return save(false);
    return answer === 'discard';
  }
  const confirmDiscardRef = useRef(confirmDiscard);
  confirmDiscardRef.current = confirmDiscard;

  /** Zmienia układ stron (qpdf) z zachowaniem pól formularza, ich skryptów i wpisanych wartości. */
  async function relayout(buildPages, extraFiles = {}, extraPasswords = {}, nextPage = pageNumber) {
    const current = docRef.current;
    const toolBefore = tool;
    setBusy('Przebudowa dokumentu…');
    setError('');
    try {
      const base = await currentBytes();
      const pages = buildPages(documentPages(current.pdf.numPages));
      const remappedMarks = remapMarks(marksRef.current, pages);
      const qpdf = await getQpdf();
      const passwords = { ...(current.encryptedWith ? { 'current.pdf': current.encryptedWith } : {}), ...extraPasswords };
      const bytes = await assemblePages(qpdf, { 'current.pdf': base, ...extraFiles }, pages, passwords);
      const { pdf } = await loadPdf(bytes);
      // Wynik qpdf nie jest zaszyfrowany; hasło zostanie nałożone przy zapisie (savePassword bez zmian).
      showDocument({ ...current, pdf, bytes, encryptedWith: null, restoreScale: viewerRef.current?.scale ?? null }, { keepDirty: true, page: nextPage });
      markDirty(true);
      // Zaznaczenia idą za swoimi stronami. Historia cofania dotyczyła starego układu, więc znika.
      if (marksRef.current.length) {
        marksHistoryRef.current = [];
        marksRef.current = remappedMarks;
        setMarks(remappedMarks);
        setMarksExported(false);
        setSelectedMark(null);
      }
      // showDocument wyłącza narzędzia; zamazywanie zostaje włączone.
      if (toolBefore === EditorTool.REDACT) setTool(EditorTool.REDACT);
    } catch (layoutError) {
      if (layoutError instanceof PdfPasswordError) throw layoutError;
      console.error('Nie udało się zmienić układu stron:', layoutError);
      setError(`Nie udało się zmienić układu stron: ${message(layoutError)}`);
    } finally {
      setBusy('');
    }
  }

  async function addBlankPage() {
    const page = await docRef.current.pdf.getPage(pageNumber);
    const [x1, y1, x2, y2] = page.view;
    const blank = await blankPdf(x2 - x1, y2 - y1);
    await relayout((pages) => insertPages(pages, pageNumber, [{ file: 'blank.pdf', page: 1 }]), { 'blank.pdf': blank }, {}, pageNumber + 1);
  }

  async function insertPdfFile(file, password = '') {
    const bytes = file instanceof Blob ? new Uint8Array(await file.arrayBuffer()) : file.bytes;
    const result = await loadPdf(bytes, password);
    if (result.needsPassword) {
      setPasswordDialog({
        mode: 'open',
        error: result.incorrect ? 'Nieprawidłowe hasło. Spróbuj ponownie.' : '',
        submit: (value) => { setPasswordDialog(null); void insertPdfFile({ bytes }, value); },
      });
      return;
    }
    const count = result.pdf.numPages;
    await closePdf(result.pdf);
    const inserted = documentPages(count, 'insert.pdf');
    await relayout((pages) => insertPages(pages, pageNumber, inserted), { 'insert.pdf': bytes }, password ? { 'insert.pdf': password } : {}, pageNumber + 1);
  }

  async function chooseInsertFile() {
    if (desktop) {
      const file = await desktop.openDialog();
      if (file) await insertPdfFile(file);
    } else {
      document.getElementById('hidden-insert-input')?.click();
    }
  }

  /** Ctrl+P: najpierw podgląd wydruku. Skrypty WillPrint działają przed podglądem, żeby pokazywał to, co wyjdzie z drukarki. */
  async function print() {
    if (!docRef.current || busy) return;
    viewerRef.current?.commitActiveField();
    // Zatwierdzenie pola uruchamia formatowanie i przeliczenia w piaskownicy skryptów.
    await new Promise((resolve) => window.setTimeout(resolve, 60));
    await viewerRef.current?.willPrint();
    setPrintPreview(true);
  }

  async function printSelected(options) {
    setPrintPreview(false);
    setBusy('Przygotowanie wydruku…');
    try {
      await printDocument(docRef.current.pdf, {
        ...options,
        onProgress: (done, total) => setBusy(`Przygotowanie wydruku… ${done}/${total}`),
      });
      await viewerRef.current?.didPrint();
    } catch (printError) {
      setError(`Nie udało się wydrukować: ${message(printError)}`);
    } finally {
      setBusy('');
    }
  }

  function zoom(direction) {
    const currentScale = viewerRef.current?.scale ?? scale;
    const next = direction > 0
      ? ZOOM_STEPS.find((step) => step > currentScale + 0.001) ?? ZOOM_STEPS.at(-1)
      : [...ZOOM_STEPS].reverse().find((step) => step < currentScale - 0.001) ?? ZOOM_STEPS[0];
    viewerRef.current?.setScale(next);
  }

  function chooseTool(mode) {
    setTool(mode);
    setSelectedMark(null);
    viewerRef.current?.setEditorMode(mode);
  }

  // Klawisze narzędzia zamazywania: Delete usuwa wybrane zaznaczenie, Ctrl+Z cofa, Esc odznacza.
  useEffect(() => {
    if (tool !== EditorTool.REDACT) return undefined;
    const onKey = (event) => {
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
      if ((event.key === 'Delete' || event.key === 'Backspace') && selectedMark) {
        event.preventDefault();
        deleteMark(selectedMark);
      } else if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        undoMarks();
      } else if (event.key === 'Escape') {
        setSelectedMark(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tool, selectedMark, deleteMark, undoMarks]);

  useEffect(() => {
    if (tool === EditorTool.TEXT) {
      viewerRef.current?.setEditorParam(AnnotationEditorParamsType.FREETEXT_SIZE, toolSize);
      viewerRef.current?.setEditorParam(AnnotationEditorParamsType.FREETEXT_COLOR, toolColor);
    } else if (tool === EditorTool.DRAW) {
      viewerRef.current?.setEditorParam(AnnotationEditorParamsType.INK_THICKNESS, toolSize);
      viewerRef.current?.setEditorParam(AnnotationEditorParamsType.INK_COLOR, toolColor);
    }
  }, [tool, toolColor, toolSize]);

  // Komendy z menu aplikacji desktopowej i skróty klawiszowe w przeglądarce.
  const commands = useRef({});
  commands.current = {
    open: openDialog,
    save: () => save(false),
    saveAs: () => save(true),
    print,
    exportRedacted: exportWithRedactions,
    find: () => setSearch((value) => value ?? ''),
    zoomIn: () => zoom(1),
    zoomOut: () => zoom(-1),
    fit: () => viewerRef.current?.setScale('page-width'),
  };

  useEffect(() => {
    if (!desktop) return undefined;
    const offOpen = desktop.onOpenFile((file) => openBytes(file.bytes, file.name, file.path));
    const offMenu = desktop.onCommand((name) => {
      if (name !== 'open' && !docRef.current) return;
      void commands.current[name]?.();
    });
    // Zamknięcie okna z niezapisanymi zmianami: pytanie w oknie aplikacji, odpowiedź wraca do procesu głównego.
    const offClose = desktop.onCloseRequest(() => confirmDiscardRef.current());
    desktop.ready();
    desktop.defaultAppStatus().then(setDefaultApp).catch(() => undefined);
    return () => { offOpen(); offMenu(); offClose(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Interfejs dla CLI (tylko z parametrem ?automation w adresie).
  useEffect(() => installAutomation({
    getDocument: () => docRef.current?.pdf ?? null,
    goToPage: (number) => viewerRef.current?.goToPage(number),
    currentBytes: () => currentBytes(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), []);

  useEffect(() => {
    if (desktop) return undefined;
    const onKey = (event) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      const map = { o: 'open', s: event.shiftKey ? 'saveAs' : 'save', p: 'print', f: 'find', '+': 'zoomIn', '=': 'zoomIn', '-': 'zoomOut', ...(event.shiftKey ? { e: 'exportRedacted' } : {}) };
      const name = map[key];
      if (!name || (name !== 'open' && !docRef.current)) return;
      event.preventDefault();
      void commands.current[name]();
    };
    const beforeUnload = (event) => { if (dirtyRef.current || marksPendingRef.current) event.preventDefault(); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('beforeunload', beforeUnload);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('beforeunload', beforeUnload); };
  }, []);

  const questionElement = question && <ConfirmDialog {...question} onAnswer={answerQuestion} />;
  const passwordDialogElement = passwordDialog && <PasswordDialog
    mode={passwordDialog.mode}
    error={passwordDialog.error}
    hasPassword={Boolean(doc?.savePassword)}
    onCancel={() => setPasswordDialog(null)}
    onRemove={() => { setDoc((value) => ({ ...value, savePassword: null })); markDirty(true); setPasswordDialog(null); }}
    onSubmit={(password) => passwordDialog.submit(password)}
  />;

  const hiddenInputs = <>
    <input id="hidden-open-input" type="file" accept="application/pdf,.pdf" hidden onChange={(event) => { void openFiles(event.target.files); event.target.value = ''; }} />
    <input id="hidden-insert-input" type="file" accept="application/pdf,.pdf" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) void insertPdfFile(file); event.target.value = ''; }} />
  </>;

  const defaultAppBanner = desktop && defaultApp && !defaultApp.isDefault && defaultApp.canSet && (
    <div className="default-app-banner">
      <ShieldCheck size={15} /> PDF Studio nie jest domyślną aplikacją do plików PDF.
      <button type="button" className="button button-quiet" onClick={async () => setDefaultApp(await desktop.makeDefault())}>Ustaw jako domyślną</button>
    </div>
  );

  if (!doc) {
    return <div className={dark ? 'app-shell dark' : 'app-shell'} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); void openFiles(event.dataTransfer.files); }}>
      <UploadScreen onFiles={openFiles} onOpenDialog={desktop ? openDialog : null} error={error} defaultApp={defaultAppBanner} recentFiles={recentFiles} onOpenRecent={openRecent} />
      {hiddenInputs}
      {passwordDialogElement}
      {questionElement}
    </div>;
  }

  const isXfa = Boolean(doc.pdf.isPureXfa);
  const passwordLabel = doc.savePassword ? 'Hasło: włączone' : 'Ustaw hasło';

  return (
    <div className={`app-shell editor-shell ${dark ? 'dark' : ''}`} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); void openFiles(event.dataTransfer.files); }}>
      <Toolbar
        filename={doc.name}
        dirty={dirty}
        pageCount={doc.pdf.numPages}
        pageNumber={pageNumber}
        onPageChange={(value) => { if (Number.isFinite(value)) viewerRef.current?.goToPage(value); }}
        scale={scale}
        onZoom={zoom}
        onFit={() => viewerRef.current?.setScale('page-width')}
        tool={tool}
        onTool={chooseTool}
        toolColor={toolColor}
        onToolColor={setToolColor}
        toolSize={toolSize}
        onToolSize={setToolSize}
        busy={Boolean(busy)}
        canSaveInPlace={Boolean(desktop && doc.path)}
        onOpen={openDialog}
        onSave={() => save(false)}
        onSaveAs={() => save(true)}
        onPrint={print}
        onProtect={() => setPasswordDialog({
          mode: 'protect',
          submit: (password) => { setDoc((value) => ({ ...value, savePassword: password })); markDirty(true); setPasswordDialog(null); },
        })}
        passwordLabel={passwordLabel}
        onSearch={commands.current.find}
        onInsertPdf={chooseInsertFile}
        onAddBlank={addBlankPage}
        isXfa={isXfa}
        dark={dark}
        onToggleTheme={() => setDark((value) => !value)}
      />
      <div className="editor-body">
        {sidebarOpen && <ThumbnailSidebar
          pdfDocument={doc.pdf}
          pageCount={doc.pdf.numPages}
          pageNumber={pageNumber}
          editable={!isXfa && !busy}
          onSelect={(number) => viewerRef.current?.goToPage(number)}
          onDelete={(number) => relayout((pages) => deletePage(pages, number - 1), {}, {}, Math.max(1, Math.min(pageNumber, doc.pdf.numPages - 1)))}
          onMove={(from, to) => relayout((pages) => movePage(pages, from - 1, to - 1), {}, {}, to)}
          onRotate={(number) => relayout((pages) => rotatePage(pages, number - 1, 90), {}, {}, number)}
        />}
        <section className="workspace">
          <div className="workspace-bar">
            <button className="icon-button" onClick={() => setSidebarOpen((value) => !value)} title={sidebarOpen ? 'Ukryj miniatury' : 'Pokaż miniatury'} aria-label={sidebarOpen ? 'Ukryj miniatury' : 'Pokaż miniatury'}>{sidebarOpen ? <PanelLeftClose size={17} /> : <PanelLeftOpen size={17} />}</button>
            <span className="workspace-separator" />
            <span>{isXfa ? 'Formularz XFA' : tool === EditorTool.NONE ? 'Wypełnianie formularza' : tool === EditorTool.REDACT ? 'Zamazywanie: przeciągnij po danych' : 'Adnotacje: kliknij na stronie'}</span>
            {!isXfa && (tool === EditorTool.REDACT || marks.length > 0) && <div className="redaction-bar" role="group" aria-label="Zamazywanie danych">
              {tool === EditorTool.REDACT && <>
                <div className="segmented" role="radiogroup" aria-label="Sposób zaznaczania">
                  <button type="button" role="radio" aria-checked={redactMode === 'rect'} className={`edit-tool ${redactMode === 'rect' ? 'active' : ''}`} onClick={() => setRedactMode('rect')} title="Prostokąt: przeciągnij po tekście"><Square size={12} /> Prostokąt</button>
                  <button type="button" role="radio" aria-checked={redactMode === 'brush'} className={`edit-tool ${redactMode === 'brush' ? 'active' : ''}`} onClick={() => setRedactMode('brush')} title="Pędzel: maluj odręcznie, np. po podpisie"><Brush size={12} /> Pędzel</button>
                </div>
                {redactMode === 'brush' && <select className="tool-size" aria-label="Grubość pędzla" value={brushSize} onChange={(event) => setBrushSize(Number(event.target.value))}>
                  {BRUSH_SIZES.map((size) => <option key={size} value={size}>{size} pt</option>)}
                </select>}
              </>}
              <button type="button" className={`edit-tool ${redactPreview ? 'active' : ''}`} aria-pressed={redactPreview} onClick={() => setRedactPreview((value) => !value)} title="Pokaż zamazania tak, jak będą w eksporcie"><Eye size={12} /> Podgląd</button>
              <button type="button" className="icon-button" disabled={!marksHistoryRef.current.length} onClick={undoMarks} title="Cofnij (Ctrl+Z)" aria-label="Cofnij zamazanie"><Undo2 size={14} /></button>
              {selectedMark && <button type="button" className="edit-tool" onClick={() => deleteMark(selectedMark)} title="Usuń wybrane zaznaczenie (Delete)"><Trash2 size={12} /> Usuń</button>}
              <span className="redaction-count" aria-live="polite">{describeMarks(marks)}</span>
              {marks.length > 0 && <button type="button" className="edit-tool" onClick={() => changeMarks([])} title="Usuń wszystkie zaznaczenia">Usuń wszystkie</button>}
              <select className="tool-size" aria-label="Jakość eksportu" value={exportDpi} onChange={(event) => setExportDpi(Number(event.target.value))} title="Rozdzielczość stron w eksporcie">
                {EXPORT_DPI_OPTIONS.map((dpi) => <option key={dpi} value={dpi}>{dpi} DPI</option>)}
              </select>
              <button type="button" className="button button-primary redaction-export" disabled={Boolean(busy) || !marks.length} onClick={exportWithRedactions} title="Nowy PDF: strony jako obrazy z zamazaniami, bez tekstu i metadanych (Ctrl+Shift+E)"><FileOutput size={14} /> Eksportuj do udostępnienia</button>
            </div>}
            {hasForm && !isXfa && <button type="button" className="edit-tool reset-form" onClick={resetForm} title="Przywraca wartości domyślne wszystkich pól"><Eraser size={13} /> Wyczyść formularz</button>}
            {search !== null && <form className="search-bar" onSubmit={(event) => { event.preventDefault(); viewerRef.current?.find(search, { again: true }); }}>
              <input autoFocus aria-label="Szukaj w dokumencie" placeholder="Szukaj w dokumencie" value={search} onChange={(event) => { setSearch(event.target.value); viewerRef.current?.find(event.target.value); }} onKeyDown={(event) => { if (event.key === 'Escape') { setSearch(null); viewerRef.current?.find(''); } }} />
              <button type="button" className="icon-button" aria-label="Poprzedni wynik" onClick={() => viewerRef.current?.find(search, { again: true, previous: true })}><ChevronUp size={15} /></button>
              <button type="submit" className="icon-button" aria-label="Następny wynik"><ChevronDown size={15} /></button>
              <button type="button" className="icon-button" aria-label="Zamknij wyszukiwanie" onClick={() => { setSearch(null); viewerRef.current?.find(''); }}><X size={15} /></button>
            </form>}
          </div>
          <div className="viewer-area">
            <PdfViewer
              ref={viewerRef}
              pdfDocument={doc.pdf}
              onPageChange={setPageNumber}
              onScaleChange={setScale}
              onEditorModeChange={(mode) => setTool((current) => (current === EditorTool.REDACT && mode === EditorTool.NONE ? current : mode))}
              redaction={isXfa ? null : {
                marks,
                active: tool === EditorTool.REDACT,
                mode: redactMode,
                brushSize,
                preview: redactPreview,
                selectedId: selectedMark,
                onAdd: addMark,
                onSelect: setSelectedMark,
              }}
              onReady={() => {
                const restoreScale = docRef.current?.restoreScale;
                if (restoreScale) viewerRef.current?.setScale(restoreScale);
                viewerRef.current?.goToPage(pageNumber);
              }}
            />
          </div>
          {busy && <div className="busy-indicator" role="status">{busy}</div>}
          {error && <div className="toast-error" role="alert">{error}<button onClick={() => setError('')} aria-label="Zamknij komunikat">×</button></div>}
          <footer className="status-bar"><span>{doc.pdf.numPages} {doc.pdf.numPages === 1 ? 'strona' : doc.pdf.numPages % 10 >= 2 && doc.pdf.numPages % 10 <= 4 && (doc.pdf.numPages % 100 < 10 || doc.pdf.numPages % 100 >= 20) ? 'strony' : 'stron'}</span>{defaultAppBanner}<span>{dirty ? 'Niezapisane zmiany' : 'Zapisano'}</span></footer>
        </section>
      </div>
      {hiddenInputs}
      {passwordDialogElement}
      {questionElement}
      {printPreview && <PrintPreviewDialog
        pdfDocument={doc.pdf}
        currentPage={pageNumber}
        onPrint={printSelected}
        onCancel={() => setPrintPreview(false)}
      />}
    </div>
  );
}
