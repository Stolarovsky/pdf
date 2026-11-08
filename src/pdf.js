import { PDFDocument, PDFName, rgb } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export class PdfPasswordError extends Error {
  constructor(message, incorrect = false) {
    super(message);
    this.name = 'PdfPasswordError';
    this.incorrect = incorrect;
  }
}

async function createQpdf() {
  const { createQpdf: startQpdf } = await import('@mssio/qpdf-wasm');
  return startQpdf();
}

export async function inspectPdf(file, password = '') {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let document;
  try {
    document = await pdfjs.getDocument({ data: bytes.slice(), password }).promise;
  } catch (error) {
    if (error?.name === 'PasswordException') {
      throw new PdfPasswordError(
        'Ten plik jest chroniony hasłem.',
        error.code === pdfjs.PasswordResponses.INCORRECT_PASSWORD,
      );
    }
    throw error;
  }
  const pages = [];

  try {
    for (let index = 0; index < document.numPages; index += 1) {
      const page = await document.getPage(index + 1);
      const viewport = page.getViewport({ scale: 1 });
      const annotations = await page.getAnnotations({ intent: 'display' });
      pages.push({
        id: `${crypto.randomUUID()}`,
        sourcePage: index,
        width: viewport.width,
        height: viewport.height,
        formFields: annotations
          .filter((annotation) => annotation.subtype === 'Widget' && annotation.fieldName && (
            annotation.fieldType === 'Tx'
            || (annotation.fieldType === 'Btn' && (annotation.checkBox || annotation.radioButton))
            || annotation.fieldType === 'Ch'
          ))
          .map((annotation) => {
            const rect = viewport.convertToViewportRectangle(annotation.rect);
            const type = annotation.fieldType === 'Tx'
              ? 'text'
              : annotation.checkBox
                ? 'checkbox'
                : annotation.radioButton
                  ? 'radio'
                  : 'dropdown';
            return {
              id: annotation.id,
              name: annotation.fieldName,
              type,
              value: annotation.fieldValue,
              exportValue: annotation.exportValue ?? annotation.buttonValue,
              exportRect: annotation.rect,
              fieldFlags: annotation.fieldFlags,
              options: annotation.options,
              multiSelect: annotation.multiSelect,
              combo: annotation.combo,
              rect: [Math.min(rect[0], rect[2]), Math.min(rect[1], rect[3]), Math.max(rect[0], rect[2]), Math.max(rect[1], rect[3])],
            };
          }),
      });
      page.cleanup();
    }
  } finally {
    await document.destroy();
  }

  const qpdf = await createQpdf();
  try {
    const { output } = await qpdf.decrypt(bytes.slice(), { password });
    return { bytes: output, pages, wasPasswordProvided: Boolean(password) };
  } catch (error) {
    if (error?.code === 'INVALID_PASSWORD') {
      throw new PdfPasswordError('Ten plik wymaga hasła.', Boolean(password));
    }
    throw error;
  } finally {
    qpdf.terminate();
  }
}

export async function renderPdfPage(bytes, pageIndex, scale) {
  const loadingTask = pdfjs.getDocument({ data: bytes.slice() });
  const document = await loadingTask.promise;
  try {
    const page = await document.getPage(pageIndex + 1);
    const viewport = page.getViewport({ scale });
    const canvas = globalThis.document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Nie można utworzyć kontekstu canvas.');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvasContext: context, viewport }).promise;
    page.cleanup();
    return canvas;
  } finally {
    await loadingTask.destroy();
  }
}

export async function exportPdf(pages, sources, password = '', formValues = {}, overlays = {}) {
  const output = await PDFDocument.create();
  const copiedDocuments = new Map();
  const formWidgets = [];
  const font = await output.embedFont('Helvetica');

  for (const page of pages) {
    if (page.blank) {
      const blankPage = output.addPage([page.width || 612, page.height || 792]);
      await drawManualOverlays(blankPage, overlays[page.id] || [], output, font);
      continue;
    }

    let sourceDocument = copiedDocuments.get(page.sourceId);
    if (!sourceDocument) {
      sourceDocument = await PDFDocument.load(sources.get(page.sourceId));
      copiedDocuments.set(page.sourceId, sourceDocument);
    }
    const [copiedPage] = await output.copyPages(sourceDocument, [page.sourcePage]);
    removeWidgetAnnotations(copiedPage);
    output.addPage(copiedPage);
    for (const field of page.formFields || []) {
      formWidgets.push({ sourceId: page.sourceId, field, page: copiedPage });
    }
    await drawManualOverlays(copiedPage, overlays[page.id] || [], output, font);
  }

  addInteractiveFields(output, formWidgets, formValues);
  const bytes = await output.save();
  if (!password) return bytes;

  const qpdf = await createQpdf();
  try {
    const ownerPassword = Array.from(crypto.getRandomValues(new Uint8Array(32)), (value) => value.toString(16).padStart(2, '0')).join('');
    const { output: protectedBytes } = await qpdf.encrypt(bytes, {
      userPassword: password,
      ownerPassword,
      bits: 256,
    });
    return protectedBytes;
  } finally {
    qpdf.terminate();
  }
}

function removeWidgetAnnotations(page) {
  const annotations = page.node.Annots();
  if (!annotations) return;
  for (let index = annotations.size() - 1; index >= 0; index -= 1) {
    const annotation = page.node.context.lookup(annotations.get(index));
    if (annotation.get(PDFName.of('Subtype'))?.toString() !== '/Widget') continue;
    let field = annotation;
    let fieldType;
    let fieldFlags = 0;
    while (field) {
      fieldType ||= field.get(PDFName.of('FT'))?.toString();
      const flags = field.get(PDFName.of('Ff'));
      if (flags) fieldFlags = flags.asNumber();
      const parent = field.get(PDFName.of('Parent'));
      field = parent ? page.node.context.lookup(parent) : null;
    }
    if (fieldType === '/Tx' || fieldType === '/Ch' || (fieldType === '/Btn' && (fieldFlags & (1 << 16)) === 0)) {
      annotations.remove(index);
    }
  }
}

function addInteractiveFields(document, widgets, formValues) {
  const groups = new Map();
  for (const widget of widgets) {
    const key = `${widget.sourceId}:${widget.field.name}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(widget);
  }

  const form = document.getForm();
  for (const [key, entries] of groups) {
    const { sourceId, field } = entries[0];
    const fieldName = `${sourceId}.${field.name}`;
    const value = formValues[key] ?? field.value;
    let outputField;
    if (field.type === 'text') {
      outputField = form.createTextField(fieldName);
      if ((field.fieldFlags & 4096) !== 0) outputField.enableMultiline();
      outputField.setText(value ?? '');
    } else if (field.type === 'checkbox') {
      outputField = form.createCheckBox(fieldName);
      const checked = formValues[key] ?? (field.value === field.exportValue);
      if (checked) outputField.check();
    } else if (field.type === 'radio') {
      outputField = form.createRadioGroup(fieldName);
    } else if (field.type === 'dropdown') {
      outputField = field.combo ? form.createDropdown(fieldName) : form.createOptionList(fieldName);
      const options = field.options?.map((option) => option.exportValue) || [];
      if (options.length) outputField.addOptions(options);
      else if (value) outputField.addOptions(Array.isArray(value) ? value : [value]);
      if (field.multiSelect && !field.combo) outputField.enableMultiselect();
      if (value && (!Array.isArray(value) || value.length)) outputField.select(value);
    }
    if (!outputField) continue;

    for (const { field: widget, page } of entries) {
      const [x1, y1, x2, y2] = widget.exportRect;
      const options = { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
      if (field.type === 'radio') {
        outputField.addOptionToPage(widget.exportValue, page, options);
      } else {
        outputField.addToPage(page, options);
      }
    }

    if (field.type === 'radio' && value && value !== 'Off') {
      outputField.select(value);
    }
  }
}

async function drawManualOverlays(page, overlays, document, font) {
  for (const overlay of overlays) {
    if (overlay.type === 'x') {
      page.drawText('X', {
        x: overlay.x,
        y: page.getHeight() - overlay.y - overlay.size,
        size: overlay.size,
        font,
        color: rgb(0.1, 0.1, 0.1),
      });
    } else if (overlay.text) {
      const canvas = globalThis.document.createElement('canvas');
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Nie można utworzyć tekstu do eksportu.');
      const scale = 3;
      const height = overlay.height || overlay.size * 1.6;
      canvas.width = Math.max(1, Math.ceil(overlay.width * scale));
      canvas.height = Math.max(1, Math.ceil(height * scale));
      context.fillStyle = '#1a1a1a';
      context.font = `${overlay.size * scale}px Arial`;
      context.textBaseline = 'top';
      const lineHeight = overlay.size * scale * 1.2;
      const lines = [];
      for (const paragraph of overlay.text.split('\n')) {
        let line = '';
        for (const word of paragraph.split(/\s+/)) {
          const candidate = line ? `${line} ${word}` : word;
          if (line && context.measureText(candidate).width > canvas.width) {
            lines.push(line);
            line = word;
          } else {
            line = candidate;
          }
        }
        lines.push(line);
      }
      context.save();
      context.beginPath();
      context.rect(0, 0, canvas.width, canvas.height);
      context.clip();
      lines.forEach((line, index) => context.fillText(line, 0, index * lineHeight));
      context.restore();
      const imageBytes = Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]), (character) => character.charCodeAt(0));
      const image = await document.embedPng(imageBytes);
      page.drawImage(image, {
        x: overlay.x,
        y: page.getHeight() - overlay.y - height,
        width: overlay.width,
        height,
      });
    }
  }
}
