import { Clock3, FileText, FileUp, Files, Layers3, ShieldCheck } from 'lucide-react';

export default function UploadScreen({ onFiles, onOpenDialog, error, defaultApp, recentFiles = [], onOpenRecent }) {
  function handleDrop(event) {
    event.preventDefault();
    onFiles(event.dataTransfer.files);
  }

  return (
    <main className="upload-page">
      <header className="landing-header">
        <a className="brand" href="#" aria-label="PDF Studio">
          <img className="brand-mark" src="./icon.svg" alt="" width="34" height="34" />
          <span>PDF<span className="brand-light">Studio</span></span>
        </a>
        <span className="privacy-badge"><ShieldCheck size={15} /> Pliki pozostają na Twoim urządzeniu</span>
      </header>
      <section className="upload-content">
        <div className="eyebrow">PROSTO. BEZPIECZNIE. W TWOJEJ PRZEGLĄDARCE.</div>
        <h1>Wszystko, czego potrzebujesz<br />do pracy z <span>PDF-ami.</span></h1>
        <p className="upload-lede">Wypełniaj formularze (z obliczeniami i skryptami), podpisuj, porządkuj strony i chroń pliki hasłem.</p>
        <div className="drop-zone" onDragOver={(event) => event.preventDefault()} onDrop={handleDrop}>
          <div className="upload-icon"><FileUp size={26} /></div>
          <h2>Upuść plik PDF tutaj</h2>
          <p>albo wybierz dokument z urządzenia</p>
          {onOpenDialog
            ? <button type="button" className="button button-primary upload-button" onClick={onOpenDialog}><FileUp size={17} /> Wybierz plik</button>
            : <label className="button button-primary upload-button">
              <FileUp size={17} /> Wybierz plik
              <input type="file" accept="application/pdf,.pdf" onChange={(event) => onFiles(event.target.files)} />
            </label>}
          {error && <p className="error-message" role="alert">{error}</p>}
          <span className="file-hint">Obsługiwane pliki: PDF</span>
        </div>
        {defaultApp}
        {recentFiles.length > 0 && <nav className="recent-files" aria-label="Ostatnio otwierane">
          <h2><Clock3 size={14} /> Ostatnio otwierane</h2>
          <ul>
            {recentFiles.map((file) => (
              <li key={file.path}>
                <button type="button" onClick={() => onOpenRecent(file.path)} title={file.path}>
                  <FileText size={15} />
                  <span className="recent-name">{file.name}</span>
                  <span className="recent-folder">{file.path.slice(0, Math.max(0, file.path.length - file.name.length - 1))}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>}
        <div className="feature-row">
          <span><Files size={17} /> Łączenie i organizacja</span>
          <span><Layers3 size={17} /> Interaktywne formularze</span>
          <span><ShieldCheck size={17} /> 100% prywatności</span>
        </div>
      </section>
      <footer className="landing-footer">PDF Studio <span>·</span> Twoje dokumenty, pod Twoją kontrolą.</footer>
    </main>
  );
}
