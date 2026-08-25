// Accès d'urgence.
//
// L'urgence ne cherche pas à obtenir un consentement. Elle remplace le
// consentement par la responsabilité a posteriori. Trois règles gouvernent
// ce fichier et ne se discutent pas :
//
//   RG-06  Le motif est choisi dans une liste fermée, jamais saisi librement.
//   RG-07  L'accès ouvre la fiche d'urgence, jamais le dossier complet.
//   RG-08  Tout accès déclenche un SMS et une entrée d'audit de sévérité urgence.
//
// La limitation à sept lignes est la meilleure protection du système : un
// bouton qui ouvre tout serait pressé par confort, un bouton qui ouvre sept
// lignes n'est pressé qu'en urgence.

import db from './db.js';
import { termeSA } from './services.js';

/** Liste fermée (RG-06). Aucun champ libre nulle part. */
export const MOTIFS = {
  patiente_inconsciente: 'Patiente inconsciente',
  hemorragie: 'Hémorragie',
  convulsions: 'Convulsions / éclampsie',
  travail_avance: 'Travail avancé',
  autre_urgence_vitale: 'Autre urgence vitale',
};

export const NB_LIGNES_FICHE = 7;

/** Seuil de l'alerte administrative sur usage anormal (RG-09). */
export const SEUIL_ALERTE_MENSUELLE = 3;

const ordinal = (n) => (n === 1 ? '1re' : `${n}e`);

/**
 * Construit la fiche d'urgence.
 *
 * Exactement sept lignes, toujours les mêmes, dans le même ordre. Les
 * construire ici plutôt que dans l'interface garantit que la contrainte est
 * réelle et vérifiable par un test, et non une promesse de mise en page.
 */
export async function ficheUrgence(patientId) {
  const p = await db.one('SELECT * FROM patients WHERE id = $1', [patientId]);
  if (!p) return null;

  const grossesse = await db.one(
    `SELECT * FROM pregnancies
      WHERE patient_id = $1 AND status = 'en_cours'
      ORDER BY estimated_due_date DESC LIMIT 1`,
    [patientId],
  );

  const rattachement = await db.one(
    `SELECT c.name, c.phone FROM patient_clinic_links l
       JOIN clinics c ON c.id = l.clinic_id
      WHERE l.patient_id = $1 AND l.status = 'active' AND l.link_type = 'principale'`,
    [patientId],
  );

  // Le traitement en cours vient du dernier événement qui en porte un.
  // Les prescriptions sont un type d'événement à part entière : on ne
  // devine jamais un traitement en lisant des observations libres.
  const dernierTraitement = await db.one(
    `SELECT payload FROM clinical_events
      WHERE patient_id = $1 AND payload ? 'traitement'
      ORDER BY occurred_at DESC LIMIT 1`,
    [patientId],
  );

  const age = p.birth_date ? anneesRevolues(p.birth_date) : null;
  const nom = `${p.first_name} ${p.last_name[0]}.`;

  return {
    patient_code: p.patient_code,
    lignes: [
      { libelle: 'Patiente', valeur: age ? `${nom}, ${age} ans` : nom, fort: true },
      { libelle: 'Groupe sanguin', valeur: groupeSanguin(p), fort: true },
      { libelle: 'Allergies', valeur: p.allergies || 'Aucune connue', alerte: !!p.allergies },
      { libelle: 'Grossesse', valeur: resumeGrossesse(grossesse) },
      { libelle: 'Antécédent', valeur: grossesse?.risk_factors?.join(', ') || 'Aucun signalé' },
      { libelle: 'Traitement', valeur: dernierTraitement?.payload?.traitement || 'Non renseigné' },
      {
        libelle: 'Structure',
        valeur: rattachement
          ? `${rattachement.name}${rattachement.phone ? ` · ${rattachement.phone}` : ''}`
          : 'Aucun rattachement',
      },
    ],
  };
}

function anneesRevolues(date) {
  const n = new Date(date);
  const now = new Date();
  let a = now.getFullYear() - n.getFullYear();
  const m = now.getMonth() - n.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < n.getDate())) a--;
  return a;
}

/** RG-12 : jamais de groupe sanguin sans sa source. */
function groupeSanguin(p) {
  if (!p.blood_group) return 'Non renseigné';
  if (p.blood_group_source === 'labo') {
    const details = [
      p.blood_group_clinic ? `labo ${p.blood_group_clinic}` : 'labo',
      p.blood_group_date ? new Date(p.blood_group_date).toLocaleDateString('fr-FR') : null,
    ].filter(Boolean).join(', ');
    return `${p.blood_group} (${details})`;
  }
  return `${p.blood_group} (déclaré, non vérifié)`;
}

function resumeGrossesse(g) {
  if (!g) return 'Aucune grossesse en cours';
  const bouts = [`${termeSA(g.lmp_date)} SA`];
  if (g.gravidity) bouts.push(`${ordinal(g.gravidity)} grossesse`);
  return bouts.join(', ');
}

/**
 * Usage anormal de l'accès d'urgence (RG-09).
 * Plus de trois déclenchements sur un mois glissant appelle une alerte.
 */
export async function usageAnormal(workerId) {
  const r = await db.one(
    `SELECT count(*)::int AS n FROM audit_logs
      WHERE worker_id = $1 AND action = 'acces_urgence'
        AND created_at > now() - interval '30 days'`,
    [workerId],
  );
  return { nombre: r.n, alerte: r.n > SEUIL_ALERTE_MENSUELLE };
}
