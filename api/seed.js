// Rechargement du jeu de donnees de demonstration.
//
// Cette logique est appelee de deux endroits : la commande `npm run db:reset`
// quand le serveur est arrete, et la route d'administration quand il tourne.
// Un seul processus doit detenir la base a la fois — PGlite est mono-processus,
// et deux acces concurrents produisent des etats divergents.

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import db from './db.js';
import { computeHash, verifyChain } from './hash.js';
import { hacher } from './auth.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SQL_DIR = path.join(HERE, '..', 'sql');

const AICHA = 'bbbbbbbb-0000-0000-0000-000000000001';
const GROSSESSE_AICHA = 'cccccccc-0000-0000-0000-000000000001';
const CS_NDIAGANIAO = '11111111-1111-1111-1111-111111111111';
const AWA_NDIAYE = 'aaaaaaaa-0000-0000-0000-000000000001';

// Deux CPN deja realisees a Ndiaganiao, a 20 SA puis 24 SA. Les dates se
// calculent depuis la LMP pour rester coherentes avec le terme de 28 SA.
const HISTORIQUE = [
  {
    joursDepuisLmp: 140,
    payload: {
      terme_sa: 20,
      poids_kg: 62.0,
      tension_systolique: 118,
      tension_diastolique: 76,
      hauteur_uterine_cm: 19,
      observations: 'CPN1 sans particularite',
    },
  },
  {
    joursDepuisLmp: 168,
    payload: {
      terme_sa: 24,
      poids_kg: 63.2,
      tension_systolique: 120,
      tension_diastolique: 78,
      hauteur_uterine_cm: 23,
      // Le traitement est une donnee structuree, pas une phrase a relire.
      // La fiche d'urgence le lit ici : on ne devine jamais un traitement
      // en analysant des observations libres.
      traitement: 'fer + acide folique',
      observations: 'CPN2, fer et acide folique prescrits',
    },
  },
];

async function insertHistorique() {
  const grossesse = await db.one('SELECT lmp_date FROM pregnancies WHERE id = $1', [GROSSESSE_AICHA]);
  const lmp = new Date(grossesse.lmp_date);
  let prevHash = null;

  for (const cpn of HISTORIQUE) {
    const quand = new Date(lmp);
    quand.setDate(quand.getDate() + cpn.joursDepuisLmp);
    quand.setHours(9, 15, 0, 0);
    const occurred = quand.toISOString();

    const hash = computeHash(prevHash, {
      patient_id: AICHA,
      event_type: 'consultation_prenatale',
      payload: cpn.payload,
      occurred_at: occurred,
      worker_id: AWA_NDIAYE,
    });

    await db.query(
      `INSERT INTO clinical_events
         (patient_id, pregnancy_id, event_type, payload, occurred_at,
          clinic_id, worker_id, prev_hash, event_hash)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [AICHA, GROSSESSE_AICHA, 'consultation_prenatale', JSON.stringify(cpn.payload),
       occurred, CS_NDIAGANIAO, AWA_NDIAYE, prevHash, hash],
    );

    prevHash = hash;
  }
}

/**
 * Mot de passe commun a tous les comptes de demonstration.
 *
 * Les hachages ne sont pas ecrits dans le SQL : ils sont calcules ici avec
 * bcrypt au cout 12, comme l'exige la section 13.5. Un hachage fige dans un
 * fichier versionne serait un mot de passe publie.
 */
export const MOT_DE_PASSE_DEMO = '1234';

async function poserLesMotsDePasse() {
  const hash = await hacher(MOT_DE_PASSE_DEMO);
  const { rows } = await db.query(
    'UPDATE health_workers SET password_hash = $1 RETURNING matricule',
    [hash],
  );
  return rows.length;
}

/** Recharge schema + seed + historique chaine. Retourne un resume. */
export async function rechargerJeuDeDonnees() {
  // Connexion neuve : le schema detruit et recree les tables, et une
  // connexion qui les a deja interrogees garde leurs anciens identifiants.
  await db.reconnect();

  for (const fichier of ['01-schema.sql', '02-seed.sql', '03-vaccins.sql', '04-relais.sql']) {
    await db.exec(await fs.readFile(path.join(SQL_DIR, fichier), 'utf8'));
  }
  await insertHistorique();
  const comptesAvecMotDePasse = await poserLesMotsDePasse();

  const { rows: evenements } = await db.query(
    `SELECT id, patient_id, event_type, payload, occurred_at, worker_id, event_hash
       FROM clinical_events WHERE patient_id = $1 ORDER BY recorded_at ASC`,
    [AICHA],
  );
  const chaine = verifyChain(evenements);

  const comptes = await db.one(`
    SELECT
      (SELECT count(*)::int FROM clinics)         AS structures,
      (SELECT count(*)::int FROM health_workers)  AS soignants,
      (SELECT count(*)::int FROM patients)        AS patientes,
      (SELECT count(*)::int FROM pregnancies)     AS grossesses,
      (SELECT count(*)::int FROM clinical_events) AS evenements,
      (SELECT count(*)::int FROM appointments)    AS rendez_vous,
      (SELECT count(*)::int FROM vaccine_rules)   AS regles_vaccinales,
      (SELECT count(*)::int FROM children)        AS enfants,
      (SELECT count(*)::int FROM relais_links)    AS suivies_par_relais
  `);

  const terme = await db.one(
    'SELECT floor((CURRENT_DATE - lmp_date) / 7)::int AS sa FROM pregnancies WHERE id = $1',
    [GROSSESSE_AICHA],
  );

  return {
    ...comptes,
    terme_aicha: terme.sa,
    chaine_valide: chaine.valid,
    comptes_avec_mot_de_passe: comptesAvecMotDePasse,
  };
}
