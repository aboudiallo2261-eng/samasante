// Client API. Toutes les requetes passent par ici.

const BASE = '/api';

// Jeton de session, par onglet. Deux onglets peuvent donc etre connectes
// sous deux soignants differents — ce qui sert la scene 4.
const CLE_JETON = 'samasante.jeton';

export const lireJeton = () => sessionStorage.getItem(CLE_JETON);
export const poserJeton = (jeton) =>
  jeton ? sessionStorage.setItem(CLE_JETON, jeton) : sessionStorage.removeItem(CLE_JETON);

async function requete(chemin, options = {}) {
  const jeton = lireJeton();
  let reponse;
  try {
    reponse = await fetch(`${BASE}${chemin}`, {
      headers: {
        'Content-Type': 'application/json',
        ...(jeton ? { Authorization: `Bearer ${jeton}` } : {}),
      },
      ...options,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    // Sans ce filet, une coupure reseau affiche « Failed to fetch » en
    // anglais, en pleine demonstration, devant le jury.
    throw new Error('Le serveur ne répond pas. Vérifiez qu’il est démarré, puis réessayez.');
  }

  const contenu = await reponse.json().catch(() => ({}));

  if (!reponse.ok) {
    const erreur = new Error(contenu.error || 'La requête n’a pas abouti. Réessayez.');
    erreur.statut = reponse.status;
    erreur.donnees = contenu;
    throw erreur;
  }
  return contenu;
}

/**
 * Signale qu'un SMS vient d'etre insere.
 *
 * Le panneau telephone sonde la base toutes les deux secondes, ce qui suffit
 * en regime normal mais laisse le pire cas au-dela du critere d'acceptation
 * (« le SMS apparait en moins de deux secondes »). Cet evenement fait
 * rafraichir le telephone immediatement : sur scene, le SMS tombe pendant
 * que le presentateur parle, pas apres son silence.
 */
export const EVT_SMS = 'samasante:sms';
const signalerSms = () => window.dispatchEvent(new CustomEvent(EVT_SMS));

const params = (obj) =>
  new URLSearchParams(
    Object.entries(obj).filter(([, v]) => v != null && v !== ''),
  ).toString();

export const api = {
  contexte: () => requete('/context'),

  // --- authentification (F-01, F-19) ---

  connexion: (matricule, mot_de_passe) =>
    requete('/auth/login', { method: 'POST', body: { matricule, mot_de_passe } })
      .then((r) => {
        poserJeton(r.token);
        return r.soignant;
      }),

  deconnexion: () =>
    requete('/auth/logout', { method: 'POST' })
      .catch(() => {})
      .finally(() => poserJeton(null)),

  moi: () => requete('/auth/me'),

  equipe: (clinicId) => requete(`/clinics/${clinicId}/workers`),

  creerSoignant: (corps) => requete('/workers', { method: 'POST', body: corps }),

  modifierSoignant: (id, corps) =>
    requete(`/workers/${id}`, { method: 'PATCH', body: corps }),

  patientesDe: (clinicId) => requete(`/clinics/${clinicId}/patients`),

  creerPatiente: (corps) => requete('/patients', { method: 'POST', body: corps }),

  dossier: (code, { clinic_id, worker_id, session_id }) =>
    requete(`/patients/${code}/record?${params({ clinic_id, worker_id, session_id })}`),

  ouvrirGrossesse: (code, corps) =>
    requete(`/patients/${code}/pregnancies`, { method: 'POST', body: corps }),

  ecrireEvenement: (code, corps) =>
    requete(`/patients/${code}/events`, { method: 'POST', body: corps }),

  planifierRdv: (corps) => requete('/appointments', { method: 'POST', body: corps }),

  rechercher: (corps) => requete('/lookup', { method: 'POST', body: corps }),

  demanderAcces: (corps) =>
    requete('/access-requests', { method: 'POST', body: corps }).then((r) => {
      signalerSms();
      return r;
    }),

  verifierOtp: (sessionId, code) =>
    requete(`/access-requests/${sessionId}/verify`, { method: 'POST', body: { code } }),

  accesUrgence: (corps) =>
    requete('/access-requests/emergency', { method: 'POST', body: corps }).then((r) => {
      signalerSms();
      return r;
    }),

  dossierProvisoire: (corps) =>
    requete('/patients/provisional', { method: 'POST', body: corps }),

  journalAcces: (code) => requete(`/patients/${code}/access-log`),

  // --- enfants et vaccins (F-11, F-12, F-24) ---

  enregistrerAccouchement: (code, corps) =>
    requete(`/patients/${code}/deliveries`, { method: 'POST', body: corps }),

  enfants: (code, { clinic_id, session_id }) =>
    requete(`/patients/${code}/children?${params({ clinic_id, session_id })}`),

  calendrierVaccinal: (code, { clinic_id, session_id }) =>
    requete(`/children/${code}/vaccinations?${params({ clinic_id, session_id })}`),

  enregistrerVaccin: (code, corps) =>
    requete(`/children/${code}/vaccinations`, { method: 'POST', body: corps }),

  rappelVaccinal: (code, corps) =>
    requete(`/children/${code}/vaccinations/remind`, { method: 'POST', body: corps })
      .then((r) => { signalerSms(); return r; }),

  // --- supervision district (F-35, F-36, F-38) ---

  tableauDeBord: (district) => requete(`/districts/${district}/dashboard`),

  femmesEnRetard: (clinicId) => requete(`/clinics/${clinicId}/late`),

  exportDhis2: (district, periode) =>
    requete(`/districts/${district}/dhis2-export?${params({ periode })}`),

  // --- relais communautaire (F-31 à F-34) ---

  relaisDe: (clinicId) => requete(`/clinics/${clinicId}/relais`),

  groupeDuRelais: (relaisId) => requete(`/relais/${relaisId}/patients`),

  ajouterAuGroupe: (relaisId, corps) =>
    requete(`/relais/${relaisId}/patients`, { method: 'POST', body: corps }),

  retirerDuGroupe: (relaisId, code, options) =>
    requete(`/relais/${relaisId}/patients/${code}?${params(options)}`, { method: 'DELETE' }),

  signalerPerdueDeVue: (code, corps) =>
    requete(`/patients/${code}/lost`, { method: 'POST', body: corps }),

  visiteDomicile: (code, corps) =>
    requete(`/patients/${code}/home-visit`, { method: 'POST', body: corps }),

  // --- synchronisation hors ligne (F-17) ---

  pousserSync: (corps) => requete('/sync/push', { method: 'POST', body: corps }),

  tirerSync: (options) => requete(`/sync/pull?${params(options)}`),

  // --- vie du dossier (F-13, F-15, F-18) ---

  transferer: (code, corps) =>
    requete(`/patients/${code}/transfer`, { method: 'POST', body: corps })
      .then((r) => { signalerSms(); return r; }),

  fusionner: (code, corps) =>
    requete(`/patients/${code}/merge`, { method: 'POST', body: corps }),

  journalStructure: (clinicId, options = {}) =>
    requete(`/clinics/${clinicId}/access-log?${params(options)}`),

  // --- QR du carnet (F-02, F-06, F-16) ---

  carnetQr: (code, { clinic_id, worker_id, session_id }) =>
    requete(`/patients/${code}/qr?${params({ clinic_id, worker_id, session_id })}`),

  clePubliqueQr: () => requete('/qr/public-key'),

  telephones: () => requete('/phones'),

  messages: (phone) => requete(`/messages?${params({ phone })}`),

  envoyerRappel: (appointmentId, modele) =>
    requete(`/appointments/${appointmentId}/remind`, { method: 'POST', body: { modele } })
      .then((r) => {
        signalerSms();
        return r;
      }),
};

export default api;
