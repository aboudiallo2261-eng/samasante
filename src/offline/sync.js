import api from '../lib/api.js';
import {
  compterEnAttente,
  dernierePull,
  fileEnAttente,
  garderDossier,
  marquerEchoues,
  marquerEnvoyes,
  mettreEnFile,
  noterPull,
} from './db.js';

/**
 * File de synchronisation (F-17, NF-04).
 *
 * Deux règles gouvernent ce module :
 *
 *   Une écriture n'échoue jamais faute de réseau. Elle part si elle peut,
 *   elle attend sinon. Un poste de santé sans Internet doit pouvoir soigner.
 *
 *   La reprise est automatique. NF-04 l'exige : « la synchronisation reprend
 *   au retour du réseau, sans intervention ». Personne ne doit se souvenir
 *   d'appuyer sur un bouton.
 */
export const EVT_FILE = 'samasante:file';

const signaler = () => window.dispatchEvent(new CustomEvent(EVT_FILE));

// Mode hors ligne simulé, pour la démonstration. Dans une salle où le wifi
// marche, c'est le seul moyen de montrer ce que fait le produit quand il ne
// marche pas.
let horsLigneSimule = false;

export const estHorsLigne = () => horsLigneSimule || !navigator.onLine;

export function simulerHorsLigne(actif) {
  horsLigneSimule = actif;
  signaler();
  if (!actif) synchroniser();
}

/**
 * Écrit un événement clinique.
 * En ligne : passe par l'API. Hors ligne : entre en file d'attente.
 */
export async function ecrireEvenement(code, corps) {
  if (estHorsLigne()) {
    const ligne = await mettreEnFile({ patient_code: code, ...corps });
    signaler();
    return { hors_ligne: true, id: ligne.id };
  }

  try {
    const evenement = await api.ecrireEvenement(code, corps);
    return { hors_ligne: false, evenement };
  } catch (err) {
    // Une panne réseau ne doit pas perdre l'acte. Une erreur métier, si :
    // remettre en file un événement refusé pour absence d'autorisation le
    // ferait échouer indéfiniment.
    if (err.statut) throw err;
    const ligne = await mettreEnFile({ patient_code: code, ...corps });
    signaler();
    return { hors_ligne: true, id: ligne.id };
  }
}

let enCours = false;

/** Vide la file vers le serveur. Idempotent : rejouer un lot est sans effet. */
export async function synchroniser(identite) {
  if (enCours || estHorsLigne()) return null;

  const attente = await fileEnAttente();
  if (attente.length === 0) return { acceptes: [], rejetes: [] };

  enCours = true;
  try {
    const resultat = await api.pousserSync({
      ...identite,
      evenements: attente.map((e) => ({
        id: e.id,
        patient_code: e.patient_code,
        clinic_id: e.clinic_id,
        worker_id: e.worker_id,
        session_id: e.session_id,
        event_type: e.event_type,
        payload: e.payload,
        occurred_at: e.occurred_at,
      })),
    });

    // Les événements déjà reçus comptent comme envoyés : c'est tout l'intérêt
    // de l'idempotence.
    await marquerEnvoyes([...resultat.acceptes, ...resultat.deja_recus]);
    if (resultat.rejetes.length) await marquerEchoues(resultat.rejetes);

    signaler();
    return resultat;
  } catch {
    return null;
  } finally {
    enCours = false;
  }
}

/** Récupère les nouveautés et rafraîchit la copie de travail locale. */
export async function rapatrier(clinicId) {
  if (estHorsLigne() || !clinicId) return null;

  try {
    const depuis = await dernierePull(clinicId);
    const r = await api.tirerSync({ clinic_id: clinicId, since: depuis });

    for (const p of r.patients) {
      const evenements = r.evenements.filter((e) => e.patient_id === p.id);
      if (evenements.length) await garderDossier(p.patient_code, clinicId, { patient: p, evenements });
    }

    await noterPull(clinicId, r.synchronise_le);
    return r;
  } catch {
    return null;
  }
}

export const enAttente = compterEnAttente;

/**
 * Reprise automatique.
 * Au retour du réseau, et toutes les trente secondes en filet de sécurité.
 */
export function demarrerReprise(identite) {
  const reprendre = () => synchroniser(identite);

  window.addEventListener('online', reprendre);
  const minuteur = setInterval(reprendre, 30000);
  reprendre();

  return () => {
    window.removeEventListener('online', reprendre);
    clearInterval(minuteur);
  };
}
