import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import api from './api.js';

/**
 * Contexte soignant.
 *
 * Remplace l'authentification dans le prototype : la structure et l'agent
 * choisis dans la barre du haut sont envoyes a chaque appel API. Le jury
 * voit ainsi immediatement dans quelle structure il se trouve, ce qui est
 * indispensable a la scene 4 ou deux onglets sont ouverts cote a cote.
 */
const Contexte = createContext(null);

export function useContexte() {
  const valeur = useContext(Contexte);
  if (!valeur) throw new Error('useContexte doit être utilisé dans ContexteProvider');
  return valeur;
}

// La structure choisie survit au rafraichissement : indispensable pour la
// scene 4, ou l'on recharge l'onglet A pour voir apparaitre l'ecriture de B.
//
// sessionStorage et NON localStorage : la demonstration ouvre deux onglets
// cote a cote, l'un sur Ndiaganiao, l'autre sur Mbour. Un stockage partage
// entre onglets ferait basculer l'onglet A sur Mbour au rafraichissement,
// et la scene 4 s'effondrerait au moment precis ou elle doit convaincre.
const CLE = 'samasante.contexte';
const stockage = () => window.sessionStorage;

/** ?structure=CS-NDIA fige l'onglet sur une structure : deux URL, deux onglets. */
function structureDeLUrl(clinics) {
  const code = new URLSearchParams(window.location.search).get('structure');
  if (!code) return null;
  return clinics.find((c) => c.code.toUpperCase() === code.toUpperCase()) || null;
}

export function ContexteProvider({ children }) {
  const [chargement, setChargement] = useState(true);
  const [clinics, setClinics] = useState([]);
  const [workers, setWorkers] = useState([]);
  const [clinicId, setClinicId] = useState(null);
  const [workerId, setWorkerId] = useState(null);
  // Sessions d'acces ouvertes par cette structure, par code patient.
  const [sessions, setSessions] = useState(() => lireSessions());
  // Soignant connecte, s'il y en a un. Le selecteur reste utilisable sinon.
  const [soignant, setSoignant] = useState(null);

  useEffect(() => {
    api.contexte().then(({ clinics, workers }) => {
      setClinics(clinics);
      setWorkers(workers);

      const force = structureDeLUrl(clinics);
      const sauve = JSON.parse(stockage().getItem(CLE) || 'null');
      const clinicValide = sauve && clinics.some((c) => c.id === sauve.clinicId);
      // A defaut, on ouvre sur CS Ndiaganiao : la demonstration y commence.
      const defaut = clinics.find((c) => c.code === 'CS-NDIA') || clinics[0];
      const cid = force?.id || (clinicValide ? sauve.clinicId : defaut?.id);
      const equipe = workers.filter((w) => w.clinic_id === cid);
      const workerValide = !force && sauve && equipe.some((w) => w.id === sauve.workerId);

      setClinicId(cid);
      setWorkerId(workerValide ? sauve.workerId : equipe[0]?.id);
      setChargement(false);
    });
  }, []);

  useEffect(() => {
    if (clinicId && workerId) {
      stockage().setItem(CLE, JSON.stringify({ clinicId, workerId }));
    }
  }, [clinicId, workerId]);

  function changerStructure(id) {
    setClinicId(id);
    const equipe = workers.filter((w) => w.clinic_id === id);
    setWorkerId(equipe[0]?.id || null);
  }

  /**
   * Un soignant connecte impose son identite : la structure et l'agent
   * suivent le jeton, et les selecteurs se verrouillent. Le serveur applique
   * la meme regle de son cote — l'interface ne fait que la refleter.
   */
  function connecter(s) {
    setSoignant(s);
    setClinicId(s.clinic_id);
    setWorkerId(s.id);
  }

  function deconnecter() {
    api.deconnexion().finally(() => setSoignant(null));
  }

  function ouvrirSession(code, session) {
    setSessions((s) => {
      const suivant = { ...s, [cleSession(clinicId, code)]: session };
      stockage().setItem(CLE_SESSIONS, JSON.stringify(suivant));
      return suivant;
    });
  }

  function fermerSession(code) {
    setSessions((s) => {
      const suivant = { ...s };
      delete suivant[cleSession(clinicId, code)];
      stockage().setItem(CLE_SESSIONS, JSON.stringify(suivant));
      return suivant;
    });
  }

  const valeur = useMemo(() => {
    const clinic = clinics.find((c) => c.id === clinicId) || null;
    const worker = workers.find((w) => w.id === workerId) || null;

    /** Session active pour ce dossier, si elle n'est pas expiree. */
    const sessionPour = (code) => {
      const s = sessions[cleSession(clinicId, code)];
      if (!s) return null;
      return new Date(s.expires_at) > new Date() ? s : null;
    };

    return {
      chargement,
      clinics,
      workers,
      clinic,
      worker,
      clinicId,
      workerId,
      equipe: workers.filter((w) => w.clinic_id === clinicId),
      changerStructure,
      setWorkerId,
      sessionPour,
      ouvrirSession,
      fermerSession,
      soignant,
      connecter,
      deconnecter,
      // Envoye a chaque appel API.
      identite: { clinic_id: clinicId, worker_id: workerId },
    };
  }, [chargement, clinics, workers, clinicId, workerId, sessions, soignant]);

  return <Contexte.Provider value={valeur}>{children}</Contexte.Provider>;
}

const CLE_SESSIONS = 'samasante.sessions';
const cleSession = (clinicId, code) => `${clinicId}:${code}`;

function lireSessions() {
  try {
    return JSON.parse(stockage().getItem(CLE_SESSIONS) || '{}');
  } catch {
    return {};
  }
}
