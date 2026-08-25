import { formatHeure } from '../lib/format.js';

// Vues de l'ecran du telephone. Purement presentationnelles : toute la
// logique vit dans Phone.jsx, comme le systeme d'un vrai combine.

const ENCRE = '#EDE7D9';
const ENCRE_FAIBLE = '#9A958A';
const SELECTION = '#7FC9B5';

/** Accueil : un menu en texte, comme sur un telephone a touches. */
export function Accueil({ nonLus, onEntree, selection = 0 }) {
  const entrees = [
    { touche: '1', libelle: 'Messages', badge: nonLus },
    { touche: '2', libelle: 'Appels', badge: 0 },
  ];

  return (
    <div className="flex h-full flex-col justify-between">
      <div className="flex flex-col gap-1">
        {entrees.map((e, i) => {
          const actif = i === selection;
          return (
            <button
              key={e.touche}
              onClick={() => onEntree(e.touche)}
              className="flex items-center justify-between rounded-sm px-1.5 py-1.5 text-left transition-colors hover:bg-white/10"
              style={actif ? { background: '#14856F' } : undefined}
            >
              <span
                className="font-mono text-[14px]"
                style={{ color: actif ? '#FFFFFF' : ENCRE }}
              >
                <span style={{ color: actif ? '#B5E0D4' : SELECTION }}>{e.touche}.</span>{' '}
                {e.libelle}
              </span>
              {e.badge > 0 && (
                <span
                  className="rounded-full px-1.5 font-mono text-[11.5px] font-semibold"
                  style={{ background: actif ? '#B5E0D4' : SELECTION, color: '#06332C' }}
                >
                  {e.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <p className="px-1.5 font-mono text-[12.5px] leading-relaxed" style={{ color: ENCRE_FAIBLE }}>
        Composez *384# pour SamaSante
      </p>
    </div>
  );
}

/** Liste des messages recus. */
export function Messages({ messages, nonLusDepuis, onOuvrir, selection = 0 }) {
  if (messages.length === 0) {
    return (
      <p className="px-1.5 pt-2 font-mono text-[13px]" style={{ color: ENCRE_FAIBLE }}>
        Aucun message.
      </p>
    );
  }

  return (
    <ul className="flex flex-col">
      {messages.map((m, i) => {
        const nonLu = new Date(m.sent_at).getTime() > nonLusDepuis;
        const actif = i === selection;
        return (
          <li key={m.id}>
            <button
              onClick={() => onOuvrir(m)}
              className="flex w-full items-start gap-2 border-b border-white/10 px-1.5 py-2 text-left transition-colors hover:bg-white/10"
              style={actif ? { background: 'rgba(20,133,111,.35)' } : undefined}
            >
              <span
                className="mt-1.5 h-1.5 w-1.5 flex-none rounded-full"
                style={{ background: nonLu ? SELECTION : 'transparent' }}
              />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span
                    className="font-mono text-[13px]"
                    style={{ color: ENCRE, fontWeight: nonLu ? 600 : 400 }}
                  >
                    SamaSante
                  </span>
                  <span className="font-mono text-[11.5px]" style={{ color: ENCRE_FAIBLE }}>
                    {formatHeure(m.sent_at)}
                  </span>
                </span>
                <span
                  className="block truncate font-mono text-[12.5px]"
                  style={{ color: ENCRE_FAIBLE }}
                >
                  {m.body}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Un message ouvert, en entier. */
export function Message({ message }) {
  return (
    <div className="flex flex-col gap-2 px-1.5 pt-1">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-mono text-[13px] font-semibold" style={{ color: ENCRE }}>
          SamaSante
        </span>
        <span className="font-mono text-[11.5px]" style={{ color: ENCRE_FAIBLE }}>
          {formatHeure(message.sent_at)}
        </span>
      </div>
      <p className="font-mono text-[13px] leading-relaxed" style={{ color: ENCRE }}>
        {surlignerCode(message.body)}
      </p>
    </div>
  );
}

/** Composeur : on tape le code court, on appuie sur la touche verte. */
export function Composeur({ saisie }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3">
      <span
        className="font-mono text-[26px] tracking-widest"
        style={{ color: ENCRE }}
      >
        {saisie || <span style={{ color: ENCRE_FAIBLE }}>—</span>}
        <span className="ml-0.5 animate-pulse" style={{ color: SELECTION }}>_</span>
      </span>
      <span className="font-mono text-[11.5px] uppercase tracking-wider" style={{ color: ENCRE_FAIBLE }}>
        Touche verte pour appeler
      </span>
    </div>
  );
}

/** Connexion au reseau : l'attente reelle d'une session USSD. */
export function Connexion() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3">
      <div className="flex gap-1.5">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="h-2 w-2 animate-pulse rounded-full"
            style={{ background: SELECTION, animationDelay: `${i * 180}ms` }}
          />
        ))}
      </div>
      <span className="font-mono text-[12.5px] uppercase tracking-wider" style={{ color: ENCRE_FAIBLE }}>
        Connexion…
      </span>
    </div>
  );
}

/** Reponse USSD, plus la saisie en cours si la session continue. */
export function Ussd({ texte, saisie, ouverte }) {
  return (
    <div className="flex h-full flex-col justify-between">
      <pre
        className="whitespace-pre-wrap px-1.5 pt-1 font-mono text-[13px] leading-relaxed"
        style={{ color: ENCRE }}
      >
        {texte}
      </pre>
      {ouverte && (
        <div className="flex items-baseline justify-between gap-2 px-1.5">
          <span className="font-mono text-[15px] tracking-widest" style={{ color: ENCRE }}>
            {saisie}
            <span className="ml-0.5 animate-pulse" style={{ color: SELECTION }}>_</span>
          </span>
          <span className="font-mono text-[11px] uppercase tracking-wider" style={{ color: SELECTION }}>
            session
          </span>
        </div>
      )}
    </div>
  );
}

/**
 * Le code a usage unique est mis en evidence.
 * Pendant la scene 4, le jury doit le reperer instantanement.
 */
function surlignerCode(corps) {
  const m = /\b(\d{4})\b/.exec(corps);
  if (!m) return corps;
  const [avant, apres] = corps.split(m[1]);
  return (
    <>
      {avant}
      <span className="text-[16px] font-semibold" style={{ color: SELECTION }}>{m[1]}</span>
      {apres}
    </>
  );
}
