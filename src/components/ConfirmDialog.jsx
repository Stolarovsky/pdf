import { useEffect, useRef } from 'react';
import { Eraser, EyeOff, Save, X } from 'lucide-react';

const ICONS = { save: Save, eraser: Eraser, redact: EyeOff };

/**
 * Pytanie w stylu aplikacji (zamiast systemowego okna).
 * actions: [{ value, label, primary?, danger? }]; Esc, krzyżyk i kliknięcie obok zwracają `cancel`.
 */
export default function ConfirmDialog({ icon = 'save', title, message, actions, cancel, onAnswer }) {
  const primaryRef = useRef(null);
  const Icon = ICONS[icon] ?? Save;

  useEffect(() => {
    primaryRef.current?.focus();
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onAnswer(cancel);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [cancel, onAnswer]);

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onAnswer(cancel); }}>
      <section className="password-dialog confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-message">
        <button className="dialog-close icon-button" onClick={() => onAnswer(cancel)} aria-label="Zamknij"><X size={18} /></button>
        <div className={`password-dialog-icon${actions.some((action) => action.danger) ? ' danger' : ''}`}><Icon size={21} /></div>
        <h2 id="confirm-title">{title}</h2>
        <p id="confirm-message">{message}</p>
        <div className="dialog-actions">
          {actions.map((action) => (
            <button
              key={action.value}
              ref={action.primary ? primaryRef : undefined}
              type="button"
              className={`button ${action.primary ? (action.danger ? 'button-danger' : 'button-primary') : 'button-quiet'}`}
              onClick={() => onAnswer(action.value)}
            >
              {action.label}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
