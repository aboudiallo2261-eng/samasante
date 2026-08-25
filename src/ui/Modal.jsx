import { useEffect, useRef } from 'react';

export default function Modal({ ouvert, titre, onFermer, children, largeur = 'max-w-lg' }) {
  const panneau = useRef(null);

  useEffect(() => {
    if (!ouvert) return;

    function surTouche(e) {
      if (e.key === 'Escape') onFermer?.();
      if (e.key !== 'Tab') return;

      // Piege de focus : le clavier ne sort pas de la boite de dialogue.
      const cibles = panneau.current?.querySelectorAll(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      if (!cibles?.length) return;
      const premier = cibles[0];
      const dernier = cibles[cibles.length - 1];
      if (e.shiftKey && document.activeElement === premier) {
        e.preventDefault();
        dernier.focus();
      } else if (!e.shiftKey && document.activeElement === dernier) {
        e.preventDefault();
        premier.focus();
      }
    }

    document.addEventListener('keydown', surTouche);
    panneau.current?.querySelector('button, input, select')?.focus();
    return () => document.removeEventListener('keydown', surTouche);
  }, [ouvert, onFermer]);

  if (!ouvert) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-sable-900/40 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onFermer?.()}
    >
      <div
        ref={panneau}
        role="dialog"
        aria-modal="true"
        aria-label={titre}
        className={[
          'flex w-full flex-col gap-4 rounded-carte border border-sable-300 bg-white p-6 shadow-flottant',
          'animate-apparition',
          largeur,
        ].join(' ')}
      >
        {titre && <h2 className="text-section font-semibold text-sable-900">{titre}</h2>}
        {children}
      </div>
    </div>
  );
}
