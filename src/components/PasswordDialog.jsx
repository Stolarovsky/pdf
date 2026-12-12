import { useState } from 'react';
import { KeyRound, LockKeyhole, X } from 'lucide-react';

/**
 * mode "open": hasło do otwarcia dokumentu.
 * mode "protect": nowe hasło dla zapisywanego pliku (albo usunięcie hasła, gdy plik je ma).
 */
export default function PasswordDialog({ mode, error, hasPassword, onSubmit, onRemove, onCancel }) {
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const protecting = mode === 'protect';

  function submit(event) {
    event.preventDefault();
    if (protecting && password !== confirmation) return;
    if (password) onSubmit(password);
  }

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
      <section className="password-dialog" role="dialog" aria-modal="true" aria-labelledby="password-title">
        <button className="dialog-close icon-button" onClick={onCancel} aria-label="Zamknij"><X size={18} /></button>
        <div className="password-dialog-icon">{protecting ? <LockKeyhole size={21} /> : <KeyRound size={21} />}</div>
        <h2 id="password-title">{protecting ? 'Hasło do pliku' : 'Wprowadź hasło'}</h2>
        <p>{protecting
          ? 'Hasło będzie wymagane do otwarcia zapisanego pliku (AES-256). Zostanie użyte przy najbliższym zapisie.'
          : 'Ten dokument jest chroniony hasłem.'}</p>
        <form onSubmit={submit}>
          <label className="password-label" htmlFor="pdf-password">{protecting ? 'Nowe hasło' : 'Hasło do dokumentu'}</label>
          <input autoFocus id="pdf-password" className="password-input" type="password" autoComplete={protecting ? 'new-password' : 'current-password'} value={password} onChange={(event) => setPassword(event.target.value)} />
          {protecting && <>
            <label className="password-label" htmlFor="pdf-password-confirm">Powtórz hasło</label>
            <input id="pdf-password-confirm" className="password-input" type="password" autoComplete="new-password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
            {confirmation && password !== confirmation && <div className="password-error">Hasła nie są identyczne.</div>}
          </>}
          {error && <div className="password-error" role="alert">{error}</div>}
          <div className="dialog-actions">
            {protecting && hasPassword && <button type="button" className="button button-quiet" onClick={onRemove}>Usuń hasło</button>}
            <button type="button" className="button button-quiet" onClick={onCancel}>Anuluj</button>
            <button type="submit" className="button button-primary" disabled={!password || (protecting && password !== confirmation)}>
              {protecting ? 'Ustaw hasło' : 'Otwórz'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
