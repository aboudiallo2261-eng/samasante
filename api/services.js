// Logique metier partagee par les routes.

import db from './db.js';
import { computeHash } from './hash.js';

/**
 * Toute la logique de portabilite tient ici (RG-04).
 *
 * Cas 1 : la structure est celle de rattachement, elle lit de plein droit.
 * Cas 2 : une session d'acces valide existe, ouverte par consentement ou
 *         par urgence, et non expiree.
 */
export async function hasAccess(patientId, clinicId, sessionId) {
  const lien = await db.one(
    `SELECT 1 FROM patient_clinic_links
      WHERE patient_id = $1 AND clinic_id = $2 AND status = 'active'`,
    [patientId, clinicId],
  );
  if (lien) return { autorise: true, via: 'rattachement', scope: 'complet', session: null };

  if (!sessionId) return { autorise: false, via: null, scope: null, session: null };

  const session = await db.one(
    `SELECT * FROM access_sessions
      WHERE id = $1 AND patient_id = $2 AND clinic_id = $3
        AND status = 'active' AND expires_at > now()`,
    [sessionId, patientId, clinicId],
  );
  if (!session) return { autorise: false, via: null, scope: null, session: null };

  return { autorise: true, via: session.access_type, scope: session.scope, session };
}

/**
 * RG-07 : une session d'urgence ouvre la fiche d'urgence, JAMAIS le dossier
 * complet. La portee doit etre contraignante et non declarative — sans ce
 * controle, le bouton d'urgence ouvrirait tout, et la limitation a sept
 * lignes ne serait qu'un choix de mise en page.
 */
export function peutLireLeDossier(acces) {
  return acces.autorise && acces.scope !== 'fiche_urgence';
}

/** L'ecriture exige un episode de soin, ou le rattachement. */
export function peutEcrire(acces) {
  return acces.autorise && (acces.scope === 'complet' || acces.scope === 'episode_de_soin');
}

/** Journalise un acces. Consultable par la patiente elle-meme. */
export async function audit(clinicId, workerId, patientId, action, severity = 'normal', detail = null) {
  await db.query(
    `INSERT INTO audit_logs (patient_id, clinic_id, worker_id, action, severity, detail)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [patientId, clinicId, workerId, action, severity, detail ? JSON.stringify(detail) : null],
  );
}

/**
 * Envoi d'un SMS.
 *
 * Dans le prototype, c'est une insertion en base : le panneau telephone lit
 * la table et affiche le message. C'est exactement ce que ferait un vrai SMS,
 * sans dependance operateur pendant la demonstration.
 */
export async function sendSms(phone, body, template) {
  if (!phone) return null;
  const msg = await db.one(
    'INSERT INTO messages (phone, body, template) VALUES ($1,$2,$3) RETURNING *',
    [phone, body, template],
  );
  return msg;
}

/**
 * Ecrit un evenement clinique en chainant son empreinte a la precedente (RG-02).
 * Aucune modification n'est jamais possible : une correction est un evenement
 * supplementaire qui reference celui qu'il annule.
 */
export async function ecrireEvenement({
  // Identifiant genere par le client quand l'evenement vient d'une file de
  // synchronisation. Il rend la remontee idempotente : rejouer un lot ne
  // cree pas de doublon.
  id = null,
  patientId,
  pregnancyId = null,
  childId = null,
  eventType,
  payload,
  occurredAt,
  clinicId,
  workerId,
}) {
  const dernier = await db.one(
    `SELECT event_hash FROM clinical_events
      WHERE patient_id = $1 ORDER BY recorded_at DESC LIMIT 1`,
    [patientId],
  );

  const occurred = new Date(occurredAt || Date.now()).toISOString();
  const prevHash = dernier?.event_hash || null;

  const hash = computeHash(prevHash, {
    patient_id: patientId,
    event_type: eventType,
    payload,
    occurred_at: occurred,
    worker_id: workerId,
  });

  const colonnes = [
    patientId, pregnancyId, childId, eventType, JSON.stringify(payload),
    occurred, clinicId, workerId, prevHash, hash,
  ];

  if (id) {
    return db.one(
      `INSERT INTO clinical_events
         (id, patient_id, pregnancy_id, child_id, event_type, payload, occurred_at,
          clinic_id, worker_id, prev_hash, event_hash, synced_at)
       VALUES ($11,$1,$2,$3,$4,$5,$6,$7,$8,$9,$10, now())
       RETURNING *`,
      [...colonnes, id],
    );
  }

  return db.one(
    `INSERT INTO clinical_events
       (patient_id, pregnancy_id, child_id, event_type, payload, occurred_at,
        clinic_id, worker_id, prev_hash, event_hash)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     RETURNING *`,
    colonnes,
  );
}

/**
 * Normalise un numero de telephone avant comparaison.
 *
 * L'interface affiche « 77 123 45 67 », la base stocke « 771234567 ». Un
 * soignant qui recopie ce qu'il voit a l'ecran doit retrouver le dossier :
 * on compare des chiffres, jamais de la mise en forme. L'indicatif national
 * est retire, un accompagnant pouvant dicter le numero sous n'importe quelle
 * forme dans une situation d'urgence.
 */
export function normaliserTelephone(valeur) {
  if (!valeur) return null;
  let chiffres = String(valeur).replace(/\D/g, '');
  // 00221 77... et +221 77... donnent tous deux 221 apres retrait des symboles.
  if (chiffres.length > 11 && chiffres.startsWith('00')) chiffres = chiffres.slice(2);
  if (chiffres.length > 9 && chiffres.startsWith('221')) chiffres = chiffres.slice(3);
  return chiffres || null;
}

/** Un code patient se dicte et se recopie : espaces et casse sont ignores. */
export function normaliserCode(valeur) {
  if (!valeur) return null;
  return String(valeur).replace(/\s/g, '').toUpperCase() || null;
}

/** Terme en semaines d'amenorrhee. */
export function termeSA(lmpDate) {
  if (!lmpDate) return null;
  const ms = Date.now() - new Date(lmpDate).getTime();
  return Math.floor(ms / (7 * 24 * 3600 * 1000));
}

/** Date prevue d'accouchement : 280 jours apres les dernieres regles. */
export function datePrevue(lmpDate) {
  const d = new Date(lmpDate);
  d.setDate(d.getDate() + 280);
  return d.toISOString().slice(0, 10);
}

/**
 * Age de la majorite, en annees.
 *
 * Un enfant mineur ne choisit pas sa structure de soins : son rattachement
 * suit celui de sa mere. Un adulte, lui, gere son propre dossier — meme s'il
 * reste enregistre comme l'enfant de quelqu'un dans la table `children`, ce
 * lien de filiation ne s'efface jamais.
 *
 * C'est une notion juridique, pas un reglage clinique : contrairement au
 * calendrier vaccinal, elle n'attend aucune confirmation du Ministere.
 */
export const AGE_MAJORITE = 18;

/**
 * Les enfants dont le dossier doit suivre celui de la mere lors d'un transfert.
 *
 * Trois conditions, et la deuxieme est la plus importante :
 *
 *   1. l'enfant est mineur — au-dela, il dispose de son propre dossier ;
 *   2. son rattachement principal actif est la structure QUE LA MERE QUITTE.
 *      Un enfant confie a sa grand-mere et deja rattache ailleurs ne doit pas
 *      etre rapatrie par un transfert qui ne le concerne pas : ce serait
 *      deplacer un dossier que le soignant n'a pas sous les yeux ;
 *   3. son dossier n'a pas ete fusionne dans un autre.
 *
 * Retourne les dossiers des enfants concernes, avec leur lien actif.
 */
export async function enfantsQuiSuivent(motherId, clinicOrigineId) {
  if (!clinicOrigineId) return [];

  const { rows } = await db.query(
    `SELECT p.id, p.patient_code, p.first_name, p.last_name, p.birth_date,
            l.id AS link_id
       FROM children e
       JOIN patients p ON p.id = e.patient_id
       JOIN patient_clinic_links l ON l.patient_id = p.id
      WHERE e.mother_id = $1
        AND l.clinic_id = $2
        AND l.status = 'active'
        AND l.link_type = 'principale'
        AND p.merged_into IS NULL
        AND p.birth_date > (CURRENT_DATE - ($3 || ' years')::interval)
      ORDER BY p.birth_date DESC`,
    [motherId, clinicOrigineId, String(AGE_MAJORITE)],
  );

  return rows;
}
