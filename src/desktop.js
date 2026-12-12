/**
 * Most do aplikacji desktopowej (Electron, electron/preload.cjs). W zwykłej przeglądarce `desktop` jest null,
 * a zapis kończy się pobraniem pliku.
 */
export const desktop = typeof window !== 'undefined' ? window.pdfDesk ?? null : null;

export function downloadBytes(bytes, filename) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const isPdfFile = (file) => file && (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'));
