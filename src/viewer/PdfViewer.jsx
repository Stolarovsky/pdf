import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import RedactionLayer from '../redact/RedactionLayer.jsx';
import { pdfjsAssets, pdfjsLib } from './pdfjs.js';
import { EventBus, PDFFindController, PDFLinkService, PDFScriptingManager, PDFViewer } from 'pdfjs-dist/web/pdf_viewer.mjs';
import 'pdfjs-dist/web/pdf_viewer.css';

const { AnnotationEditorType, AnnotationMode } = pdfjsLib;

export const EditorTool = {
  NONE: AnnotationEditorType.NONE,
  TEXT: AnnotationEditorType.FREETEXT,
  DRAW: AnnotationEditorType.INK,
  HIGHLIGHT: AnnotationEditorType.HIGHLIGHT,
  IMAGE: AnnotationEditorType.STAMP,
  /** Zamazywanie danych: własna warstwa (src/redact), edytor PDF.js jest wtedy wyłączony. */
  REDACT: 'redact',
};

/**
 * Widok dokumentu zbudowany z komponentów PDF.js (jak przeglądarka PDF w Firefoksie):
 * - pola formularzy AcroForm są natywnymi kontrolkami z wartościami w annotationStorage dokumentu,
 * - JavaScript z PDF (obliczenia, formatowanie, walidacja, akcje przycisków) działa w piaskownicy QuickJS,
 * - formularze XFA są renderowane przez warstwę XFA,
 * - tekst, rysunki, zakreślenia i obrazy dodaje edytor adnotacji PDF.js.
 */
const PdfViewer = forwardRef(function PdfViewer({ pdfDocument, onPageChange, onScaleChange, onEditorModeChange, onReady, redaction }, ref) {
  const containerRef = useRef(null);
  const parts = useRef(null);
  // Warstwy zamazań: numer strony → { element, viewport } (element jest wstawiany do div.page PDF.js).
  const [redactionHosts, setRedactionHosts] = useState(() => new Map());
  const hostElements = useRef(new Map());
  const callbacks = useRef({});
  callbacks.current = { onPageChange, onScaleChange, onEditorModeChange, onReady };

  useEffect(() => {
    const eventBus = new EventBus();
    const linkService = new PDFLinkService({ eventBus, externalLinkTarget: 2 /* LinkTarget.BLANK */ });
    const findController = new PDFFindController({ eventBus, linkService });
    const scriptingManager = new PDFScriptingManager({
      eventBus,
      sandboxBundleSrc: pdfjsAssets.sandboxUrl,
      wasmUrl: pdfjsAssets.wasmUrl,
    });
    const viewer = new PDFViewer({
      container: containerRef.current,
      eventBus,
      linkService,
      findController,
      scriptingManager,
      annotationMode: AnnotationMode.ENABLE_FORMS,
      annotationEditorMode: AnnotationEditorType.NONE,
      enableHighlightFloatingButton: false,
    });
    linkService.setViewer(viewer);
    scriptingManager.setViewer(viewer);
    // Pole z kratkami (comb) mieści wszystkie znaki, ale po wpisaniu ostatniego przeglądarka przewija je
    // w poziomie (przez odstęp za ostatnią literą). Tekst przesuwał się wtedy o pół kratki, a pierwszy znak znikał.
    const keepCombUnscrolled = (event) => {
      if (event.target instanceof HTMLInputElement && event.target.classList.contains('comb')) event.target.scrollLeft = 0;
    };
    containerRef.current.addEventListener('scroll', keepCombUnscrolled, true);
    eventBus.on('pagechanging', ({ pageNumber }) => callbacks.current.onPageChange?.(pageNumber));
    eventBus.on('scalechanging', ({ scale }) => callbacks.current.onScaleChange?.(scale));
    eventBus.on('annotationeditormodechanged', ({ mode }) => callbacks.current.onEditorModeChange?.(mode));
    // Gotowość piaskownicy skryptów (data-scripting="ready"): od tej chwili działają obliczenia i walidacja.
    eventBus.on('sandboxcreated', () => containerRef.current?.setAttribute('data-scripting', 'ready'));
    // PDF.js przy zmianie powiększenia czyści div strony z obcych elementów, dlatego warstwa zamazań
    // wraca na miejsce przy każdym renderowaniu strony (z aktualnym obrotem).
    const attachRedactionHost = ({ pageNumber, source }) => {
      const pageDiv = source?.div;
      if (!pageDiv) return;
      let element = hostElements.current.get(pageNumber);
      if (!element) {
        element = globalThis.document.createElement('div');
        element.className = 'redaction-host';
        hostElements.current.set(pageNumber, element);
      }
      if (element.parentNode !== pageDiv) pageDiv.append(element);
      const viewport = source.viewport.clone({ scale: 1 });
      setRedactionHosts((current) => {
        const previous = current.get(pageNumber);
        if (previous?.element === element && previous.viewport.rotation === viewport.rotation) return current;
        return new Map(current).set(pageNumber, { element, viewport });
      });
    };
    eventBus.on('pagerender', attachRedactionHost);
    eventBus.on('pagerendered', attachRedactionHost);
    eventBus.on('pagesinit', () => {
      viewer.currentScaleValue = 'page-width';
      callbacks.current.onReady?.();
    });
    parts.current = { eventBus, linkService, findController, scriptingManager, viewer };
    const container = containerRef.current;
    return () => {
      container.removeEventListener('scroll', keepCombUnscrolled, true);
      viewer.setDocument(null);
      linkService.setDocument(null);
      parts.current = null;
    };
  }, []);

  useEffect(() => {
    const current = parts.current;
    if (!current) return;
    containerRef.current?.removeAttribute('data-scripting');
    hostElements.current = new Map();
    setRedactionHosts(new Map());
    current.viewer.setDocument(pdfDocument || null);
    current.linkService.setDocument(pdfDocument || null, null);
  }, [pdfDocument]);

  useImperativeHandle(ref, () => ({
    goToPage(pageNumber) {
      const viewer = parts.current?.viewer;
      if (viewer && pageNumber >= 1 && pageNumber <= viewer.pagesCount) viewer.currentPageNumber = pageNumber;
    },
    /** Liczba (1 = 100%) albo 'page-width' / 'page-fit' / 'auto'. */
    setScale(value) {
      const viewer = parts.current?.viewer;
      if (!viewer) return;
      if (typeof value === 'number') viewer.currentScale = value;
      else viewer.currentScaleValue = value;
    },
    get scale() {
      return parts.current?.viewer.currentScale ?? 1;
    },
    setEditorMode(mode) {
      const viewer = parts.current?.viewer;
      if (!viewer?.pdfDocument || viewer.pdfDocument.isPureXfa) return;
      const pdfjsMode = mode === EditorTool.REDACT ? AnnotationEditorType.NONE : mode;
      if (viewer.annotationEditorMode !== pdfjsMode) viewer.annotationEditorMode = { mode: pdfjsMode };
    },
    setEditorParam(type, value) {
      parts.current?.eventBus.dispatch('switchannotationeditorparams', { source: null, type, value });
    },
    find(query, { again = false, previous = false } = {}) {
      parts.current?.eventBus.dispatch('find', {
        source: null, type: again ? 'again' : '', query, caseSensitive: false, entireWord: false,
        highlightAll: true, findPrevious: previous, matchDiacritics: false,
      });
    },
    /** Zdarzenia dokumentu dla skryptów PDF (WillSave/DidSave/WillPrint/DidPrint), jak w Acrobacie. */
    willSave: () => parts.current?.scriptingManager.dispatchWillSave(),
    didSave: () => parts.current?.scriptingManager.dispatchDidSave(),
    willPrint: () => parts.current?.scriptingManager.dispatchWillPrint(),
    didPrint: () => parts.current?.scriptingManager.dispatchDidPrint(),
    /**
     * Czyści wszystkie pola do wartości domyślnych, tak jak akcja ResetForm w PDF.js (AnnotationLayer):
     * wartości w annotationStorage, zdarzenie „resetform” dla wyrenderowanych kontrolek i ResetForm w skryptach.
     * Zwraca liczbę wyczyszczonych pól.
     */
    async resetForm() {
      const current = parts.current;
      const pdfDocument = current?.viewer.pdfDocument;
      if (!pdfDocument) return 0;
      const fieldObjects = await pdfDocument.getFieldObjects();
      if (!fieldObjects) return 0;
      const storage = pdfDocument.annotationStorage;
      const ids = [];
      // PDF.js 6 zwraca Map (nazwa pola → obiekty pól), starsze wersje zwykły obiekt.
      for (const fields of fieldObjects instanceof Map ? fieldObjects.values() : Object.values(fieldObjects)) {
        for (const field of fields) {
          let value;
          if (field.type === 'text' || field.type === 'combobox' || field.type === 'listbox') value = field.defaultValue || '';
          else if (field.type === 'checkbox' || field.type === 'radiobutton') value = field.defaultValue === field.exportValues;
          else continue;
          ids.push(field.id);
          storage.setValue(field.id, { value });
          containerRef.current?.querySelector(`[data-element-id="${field.id}"]`)?.dispatchEvent(new Event('resetform'));
        }
      }
      current.eventBus.dispatch('dispatcheventinsandbox', { source: null, detail: { id: 'app', ids, name: 'ResetForm' } });
      return ids.length;
    },
    /** Zatwierdza edytowane pole (np. przed zapisem), tak jak opuszczenie pola w Acrobacie. */
    commitActiveField() {
      // Fokus przechodzi na kontener widoku (tabIndex=-1). Samo blur() nie wystarcza: PDF.js nie zatwierdza
      // pola, gdy fokus „znika” (relatedTarget = null), więc nie uruchomiłby skryptów formatowania.
      const container = containerRef.current;
      const active = globalThis.document.activeElement;
      if (active && active !== container && container?.contains(active)) container.focus({ preventScroll: true });
    },
  }), []);

  return (
    <div className="pdf-viewer-host">
      <div ref={containerRef} className={`pdf-viewer-container${redaction?.active ? ' redacting' : ''}`} tabIndex={-1}>
        <div className="pdfViewer" />
      </div>
      {redaction && [...redactionHosts].map(([pageNumber, { element, viewport }]) => createPortal(
        <RedactionLayer
          pageNumber={pageNumber}
          viewport={viewport}
          marks={redaction.marks.filter((mark) => mark.page === pageNumber)}
          active={redaction.active}
          mode={redaction.mode}
          brushSize={redaction.brushSize}
          preview={redaction.preview}
          selectedId={redaction.selectedId}
          onAdd={redaction.onAdd}
          onSelect={redaction.onSelect}
        />,
        element,
        `redaction-${pageNumber}`,
      ))}
    </div>
  );
});

export default PdfViewer;
