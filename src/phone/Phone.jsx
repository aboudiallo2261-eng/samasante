import { useCallback, useEffect, useRef, useState } from 'react';
import api, { EVT_SMS } from '../lib/api.js';
import { Accueil, Composeur, Connexion, Message, Messages, Ussd } from './ecrans.jsx';

/**
 * Le téléphone d'Aïcha — un téléphone à touches, pas un smartphone.
 *
 * Ce choix n'est pas esthétique, il est stratégique. Le principe P4 du cahier
 * des charges dit que le téléphone simple suffit et que le smartphone est un
 * confort, jamais une condition. Montrer une grille d'icônes façon smartphone
 * inviterait le jury à demander si le système en exige un — et détruirait
 * l'argument central du projet. Un combiné à touches plaide pour nous.
 *
 * Le délai de connexion n'est pas de la mise en scène : NF-02 exige qu'une
 * session USSD réponde en moins de trois secondes, faute de quoi l'opérateur
 * coupe. Montrer cette latence, c'est montrer la vérité du canal.
 */
const DELAI_CONNEXION_MS = 1400;
const CODE_COURT = '*384#';

const TOUCHES = [
  ['1', ''], ['2', 'ABC'], ['3', 'DEF'],
  ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'],
  ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ'],
  ['*', '+'], ['0', '␣'], ['#', ''],
];

export default function Phone({ numero, proprietaire, numeros = [], onNumero, onReplier }) {
  const [ecran, setEcran] = useState('accueil');
  const [saisie, setSaisie] = useState('');
  const [messages, setMessages] = useState([]);
  const [luJusqua, setLuJusqua] = useState(() => Date.now());
  const [messageOuvert, setMessageOuvert] = useState(null);
  const [notification, setNotification] = useState(null);
  // Élément mis en surbrillance, déplacé par le pavé directionnel.
  const [selection, setSelection] = useState(0);

  // Session USSD
  const [ussd, setUssd] = useState(null);
  const [historique, setHistorique] = useState([]);
  const [attente, setAttente] = useState(false);

  const connus = useRef(new Set());
  const premierReleve = useRef(true);
  const ecranRef = useRef(ecran);
  ecranRef.current = ecran;

  // --- Messages -----------------------------------------------------------

  const relever = useCallback(async () => {
    try {
      const recus = await api.messages(numero);
      setMessages(recus);

      const nouveaux = recus.filter((m) => !connus.current.has(m.id));
      recus.forEach((m) => connus.current.add(m.id));

      // Pas de notification au premier chargement : seuls les SMS qui
      // arrivent pendant la démonstration doivent surgir à l'écran.
      if (premierReleve.current) {
        premierReleve.current = false;
        return;
      }
      if (nouveaux.length > 0 && ecranRef.current !== 'messages') {
        setNotification(nouveaux[0]);
        setTimeout(() => setNotification(null), 5000);
      }
    } catch {
      // Le téléphone ne doit jamais interrompre la démonstration.
    }
  }, [numero]);

  useEffect(() => {
    relever();
    const minuteur = setInterval(relever, 2000);
    window.addEventListener(EVT_SMS, relever);
    return () => {
      clearInterval(minuteur);
      window.removeEventListener(EVT_SMS, relever);
    };
  }, [relever]);

  const nonLus = messages.filter((m) => new Date(m.sent_at).getTime() > luJusqua).length;

  // --- Navigation ---------------------------------------------------------

  function accueil() {
    setEcran('accueil');
    setSaisie('');
    setMessageOuvert(null);
    setUssd(null);
    setHistorique([]);
    setSelection(0);
  }

  function ouvrirMessages() {
    setEcran('messages');
    setLuJusqua(Date.now());
    setSelection(0);
  }

  function taper(touche) {
    if (attente) return;
    if (ecran === 'accueil') {
      if (touche === '1') return ouvrirMessages();
      if (touche === '2') return setEcran('composeur');
      // Composer directement depuis l'accueil, comme sur un vrai combiné.
      setEcran('composeur');
      setSaisie(touche);
      return;
    }
    if (ecran === 'composeur' || ecran === 'ussd') {
      setSaisie((s) => (s.length < 20 ? s + touche : s));
    }
  }

  function effacer() {
    if (saisie) return setSaisie((s) => s.slice(0, -1));
    if (ecran === 'message') return setEcran('messages');
    if (ecran !== 'accueil') accueil();
  }

  /** Pavé directionnel : déplace la sélection dans les listes. */
  function deplacer(pas) {
    if (ecran === 'accueil') {
      setSelection((i) => Math.min(Math.max(i + pas, 0), 1));
    } else if (ecran === 'messages' && messages.length) {
      setSelection((i) => Math.min(Math.max(i + pas, 0), messages.length - 1));
    }
  }

  /** Touche OK : valide l'élément sélectionné, ou envoie dans une session. */
  function valider() {
    if (ecran === 'accueil') {
      return selection === 0 ? ouvrirMessages() : setEcran('composeur');
    }
    if (ecran === 'messages') {
      const m = messages[selection];
      if (!m) return;
      setMessageOuvert(m);
      return setEcran('message');
    }
    return appeler();
  }

  // --- USSD ---------------------------------------------------------------

  async function interroger(etapes, avecConnexion) {
    setAttente(true);
    if (avecConnexion) {
      setEcran('connexion');
      await new Promise((r) => setTimeout(r, DELAI_CONNEXION_MS));
    }

    try {
      const reponse = await fetch('/api/ussd', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: numero, text: etapes.join('*') }),
      });
      const resultat = await reponse.json();

      setUssd(resultat);
      setSaisie('');
      setEcran('ussd');
      setHistorique(resultat.type === 'CON' ? etapes : []);
    } catch {
      setUssd({ type: 'END', text: 'Reseau indisponible.' });
      setSaisie('');
      setEcran('ussd');
      setHistorique([]);
    } finally {
      setAttente(false);
    }
  }

  /** Touche verte : appeler, ou envoyer la sélection dans une session ouverte. */
  async function appeler() {
    if (attente) return;

    if (ecran === 'ussd' && ussd?.type === 'CON') {
      if (!saisie) return;
      return interroger([...historique, saisie], false);
    }

    if (ecran === 'composeur') {
      if (!/^\*\d+#$/.test(saisie)) {
        setUssd({ type: 'END', text: `Numero invalide.\nComposez ${CODE_COURT}` });
        setSaisie('');
        setEcran('ussd');
        return;
      }
      return interroger([], true);
    }

    setEcran('composeur');
  }

  // --- Rendu --------------------------------------------------------------

  const sessionOuverte = ecran === 'ussd' && ussd?.type === 'CON';
  const toucheGauche = legendeGauche(ecran, sessionOuverte);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-micro font-semibold uppercase text-sable-600">
            Téléphone {proprietaire}
          </span>
          {onReplier && (
            <button
              onClick={onReplier}
              title="Replier le panneau téléphone"
              className="flex h-7 w-7 flex-none items-center justify-center rounded-champ border border-sable-400 bg-white text-sable-700 transition-colors hover:bg-sable-100"
            >
              <span aria-hidden="true" className="text-base leading-none">›</span>
              <span className="sr-only">Replier le panneau téléphone</span>
            </button>
          )}
        </div>

        {/* Le numéro n'est pas figé : basculer sur un numéro qui ne porte
            qu'un dossier montre que la désambiguïsation vient des données. */}
        {numeros.length > 1 ? (
          <select
            value={numero}
            onChange={(e) => onNumero(e.target.value)}
            aria-label="Numéro affiché sur le téléphone"
            className="tabulaire h-7 w-full rounded-champ border border-sable-400 bg-white px-2 font-mono text-petit text-sable-800 transition-colors hover:border-sable-500"
          >
            {numeros.map((n) => (
              <option key={n.phone} value={n.phone}>
                {formatNumero(n.phone)} · {n.proprietaires.join(', ')}
              </option>
            ))}
          </select>
        ) : (
          <span className="tabulaire font-mono text-petit text-sable-600">
            {formatNumero(numero)}
          </span>
        )}
      </div>

      {/* Combiné */}
      <div className="mx-auto w-full max-w-[276px] rounded-[22px_22px_28px_28px] border border-[#4A443E] bg-gradient-to-b from-[#2A2724] to-[#1A1815] px-2.5 pb-3 pt-2.5 shadow-flottant">
        {/* Grille d'écouteur : le premier signal qui dit « téléphone » */}
        <div
          aria-hidden="true"
          className="mx-auto mb-2.5 h-[7px] w-14 rounded-full bg-[#0E0D0C]"
          style={{
            backgroundImage:
              'repeating-linear-gradient(90deg, #0E0D0C 0 2px, #221F1C 2px 4px)',
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,.06)',
          }}
        />

        {/* Écran LCD */}
        <div className="relative overflow-hidden rounded-[6px] border border-[#444039] bg-[#0B0B0A]">
          <BarreEtat nonLus={nonLus} />

          <div className="h-[214px] overflow-y-auto px-2 py-2">
            {ecran === 'accueil' && (
              <Accueil nonLus={nonLus} onEntree={taper} selection={selection} />
            )}
            {ecran === 'messages' && (
              <Messages
                messages={messages}
                nonLusDepuis={luJusqua}
                selection={selection}
                onOuvrir={(m) => {
                  setMessageOuvert(m);
                  setEcran('message');
                }}
              />
            )}
            {ecran === 'message' && <Message message={messageOuvert} />}
            {ecran === 'composeur' && <Composeur saisie={saisie} />}
            {ecran === 'connexion' && <Connexion />}
            {ecran === 'ussd' && (
              <Ussd texte={ussd?.text || ''} saisie={saisie} ouverte={sessionOuverte} />
            )}
          </div>

          {/* Bandeau de notification : se lit depuis le fond de la salle. */}
          {notification && (
            <button
              onClick={() => {
                setNotification(null);
                setMessageOuvert(notification);
                setEcran('message');
                setLuJusqua(Date.now());
              }}
              className="absolute inset-x-0 top-0 flex animate-apparition flex-col gap-0.5 border-b border-sarcelle-400 bg-sarcelle-700 px-2.5 py-2 text-left"
            >
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-sarcelle-100">
                Nouveau message · SamaSante
              </span>
              <span className="line-clamp-2 font-mono text-[11px] leading-snug text-white">
                {notification.body}
              </span>
            </button>
          )}

        </div>

        {/* Libellés des touches de fonction, imprimés sous l'écran */}
        <div className="flex items-center justify-between px-1 pb-1.5 pt-2">
          <span className="font-mono text-[10.5px] uppercase tracking-wider text-[#B9B3A8]">
            {toucheGauche}
          </span>
          <span className="font-mono text-[10.5px] uppercase tracking-wider text-[#B9B3A8]">
            {ecran === 'accueil' ? 'Noms' : 'Retour'}
          </span>
        </div>

        {/* Touche verte, pavé de navigation, touche rouge.
            C'est cette rangée qui distingue un téléphone d'une calculatrice. */}
        <div className="flex items-center justify-between gap-2 pb-2.5">
          <button
            onClick={appeler}
            disabled={attente}
            title="Appeler / Envoyer"
            className="flex h-[34px] w-[52px] items-center justify-center rounded-lg border border-[#1E9A66] bg-[#16794F] text-[15px] text-white transition-colors hover:bg-[#1E9A66] disabled:opacity-50"
          >
            {attente ? '…' : '✆'}
          </button>

          <div className="relative flex h-[64px] w-[64px] items-center justify-center rounded-full border border-[#5C554D] bg-[radial-gradient(circle_at_50%_35%,#4E4841,#322E29)]">
            <Direction position="top-[3px] left-1/2 -translate-x-1/2" onClick={() => deplacer(-1)}>▲</Direction>
            <Direction position="bottom-[3px] left-1/2 -translate-x-1/2" onClick={() => deplacer(1)}>▼</Direction>
            <Direction position="left-[4px] top-1/2 -translate-y-1/2" onClick={effacer}>◀</Direction>
            <Direction position="right-[4px] top-1/2 -translate-y-1/2" onClick={valider}>▶</Direction>
            <button
              onClick={valider}
              title="Valider"
              className="flex h-[27px] w-[27px] items-center justify-center rounded-full border border-[#5C554D] bg-[#211E1B] font-mono text-[10px] tracking-wide text-[#C9C3B8] transition-colors hover:bg-[#2C2825]"
            >
              OK
            </button>
          </div>

          <button
            onClick={accueil}
            title="Raccrocher"
            className="flex h-[34px] w-[52px] items-center justify-center rounded-lg border border-[#C42E36] bg-[#A32027] text-[15px] text-white transition-colors hover:bg-[#C42E36]"
          >
            ✆
          </button>
        </div>

        {/* Clavier */}
        <div className="grid grid-cols-3 gap-[5px]">
          {TOUCHES.map(([chiffre, lettres]) => (
            <button
              key={chiffre}
              onClick={() => taper(chiffre)}
              className="flex h-[32px] flex-col items-center justify-center rounded-[7px] border border-[#5A534B] bg-gradient-to-b from-[#454039] to-[#2E2A25] leading-none transition-colors hover:from-[#524C44] hover:to-[#3A352F]"
            >
              <span className="font-mono text-[14px] font-semibold text-[#F2EEE6]">{chiffre}</span>
              {lettres && (
                <span className="mt-[1px] font-mono text-[8px] tracking-wider text-[#948C81]">
                  {lettres}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Flèche du pavé directionnel. */
function Direction({ position, onClick, children }) {
  return (
    <button
      onClick={onClick}
      tabIndex={-1}
      className={`absolute ${position} px-[3px] py-[2px] text-[8px] leading-none text-[#9A9287] transition-colors hover:text-[#E5DFD4]`}
    >
      {children}
    </button>
  );
}

function BarreEtat({ nonLus }) {
  const [heure, setHeure] = useState(() => maintenant());

  useEffect(() => {
    const t = setInterval(() => setHeure(maintenant()), 10000);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="flex items-center justify-between border-b border-white/15 px-2.5 py-1">
      <div className="flex items-center gap-1.5">
        <span className="flex items-end gap-[1px]" aria-hidden="true">
          {[3, 5, 7, 9].map((h, i) => (
            <span
              key={h}
              className="w-[2px] rounded-sm"
              style={{ height: h, background: i < 3 ? '#EDE7D9' : '#4A463F' }}
            />
          ))}
        </span>
        <span className="font-mono text-[9px] tracking-wider text-[#9A958A]">2G</span>
        {nonLus > 0 && (
          <span className="font-mono text-[9px] text-[#7FC9B5]" title="Messages non lus">✉</span>
        )}
      </div>

      <span className="tabulaire font-mono text-[9px] text-[#EDE7D9]">{heure}</span>

      <span className="flex items-center gap-[2px]" aria-hidden="true">
        <span className="h-[7px] w-[13px] rounded-[1px] border border-[#9A958A] p-[1px]">
          <span className="block h-full w-[70%] bg-[#EDE7D9]" />
        </span>
      </span>
    </div>
  );
}

const maintenant = () =>
  new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

function legendeGauche(ecran, sessionOuverte) {
  if (ecran === 'accueil') return 'Menu';
  if (ecran === 'composeur') return 'Appeler';
  if (ecran === 'ussd') return sessionOuverte ? 'Envoyer' : 'Fin';
  return '';
}

function formatNumero(tel) {
  return String(tel).replace(/(\d{2})(\d{3})(\d{2})(\d{2})/, '$1 $2 $3 $4');
}
