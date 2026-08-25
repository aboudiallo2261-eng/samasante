import { useEffect, useState } from 'react';

/**
 * Bandeau d'acces autorise (E-08).
 *
 * Le compte a rebours est vivant : il descend seconde par seconde devant le
 * jury. Quatre lignes de code, et l'acces temporaire cesse d'etre une
 * affirmation pour devenir quelque chose qu'on voit s'ecouler.
 */
export default function SessionBanner({ expiresAt, motif, agent, onFermer }) {
  const restant = useCompteARebours(expiresAt);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-carte border border-session-200 bg-session-50 px-5 py-3">
      <div className="flex flex-col gap-0.5">
        <p className="font-mono text-micro font-semibold uppercase text-session-700">
          Accès autorisé par la patiente · expire dans{' '}
          <span className="tabulaire">{restant}</span>
        </p>
        <p className="text-petit text-session-900">
          Motif : {motif} · Agent : {agent}
        </p>
      </div>
      {onFermer && (
        <button
          onClick={onFermer}
          className="rounded-champ border border-session-200 bg-white px-3 py-1.5 text-petit font-medium text-session-700 transition-colors hover:bg-session-50"
        >
          Clore la session
        </button>
      )}
    </div>
  );
}

function useCompteARebours(expiresAt) {
  const [texte, setTexte] = useState(() => restantVers(expiresAt));

  useEffect(() => {
    const t = setInterval(() => setTexte(restantVers(expiresAt)), 1000);
    return () => clearInterval(t);
  }, [expiresAt]);

  return texte;
}

function restantVers(expiresAt) {
  const ms = new Date(expiresAt).getTime() - Date.now();
  if (ms <= 0) return 'expirée';
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h} h ${String(m).padStart(2, '0')} min`;
  if (m > 0) return `${m} min ${String(s).padStart(2, '0')} s`;
  return `${s} s`;
}
