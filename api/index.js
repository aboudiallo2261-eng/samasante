// API SamaSante.
//
// Le prototype tient dans un nombre volontairement reduit de routes. Chacune
// sert une des cinq scenes de la demonstration, aucune ne sert autre chose.

import 'dotenv/config';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import db from './db.js';
import { generatePatientCode, generateProvisionalCode } from './codes.js';
import { rechargerJeuDeDonnees } from './seed.js';
import { handleUssd } from './ussd.js';
import { LIMITE_ECRAN } from './texte.js';
import { composer } from './sms.js';
import { chargeCarnet, clePublique } from './qr.js';
import { calendrierEnfant, enfantsDe, prochaineEcheance } from './vaccins.js';
import { ficheUrgence, MOTIFS, SEUIL_ALERTE_MENSUELLE, usageAnormal } from './urgence.js';
import { groupeDuRelais, relaisDe, relaisDeLaPatiente } from './relais.js';
import {
  exportDhis2,
  femmesEnRetard,
  JOURS_RETARD,
  parStructure,
  tableauDeBord,
} from './supervision.js';
import {
  authentifier,
  exigerRole,
  hacher,
  LONGUEUR_MIN_MOT_DE_PASSE,
  MODE_DEMO,
  signer,
  verifierIdentifiants,
} from './auth.js';
import {
  audit,
  datePrevue,
  ecrireEvenement,
  enfantsQuiSuivent,
  hasAccess,
  normaliserCode,
  normaliserTelephone,
  peutEcrire,
  peutLireLeDossier,
  sendSms,
  termeSA,
} from './services.js';

/** Age en annees revolues. */
function ageRevolu(dateNaissance) {
  if (!dateNaissance) return null;
  const n = new Date(dateNaissance);
  const now = new Date();
  let a = now.getFullYear() - n.getFullYear();
  const m = now.getMonth() - n.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < n.getDate())) a--;
  return a;
}

/** 771234567 -> 77 ** ** 567 */
function masquer(tel) {
  if (!tel) return null;
  const t = String(tel).replace(/\s/g, '');
  return t.length < 6 ? t : `${t.slice(0, 2)} ** ** ${t.slice(-3)}`;
}

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 3001;
const HERE = path.dirname(fileURLToPath(import.meta.url));

// Petit emballage : evite un try/catch dans chaque route.
const route = (fn) => (req, res) => fn(req, res).catch((err) => {
  console.error(`${req.method} ${req.path} —`, err.message);
  res.status(500).json({
    error: 'Le serveur a rencontré une erreur. Réessayez ; si cela persiste, rechargez la page.',
    detail: err.message,
  });
});

// ---------------------------------------------------------- authentification

// Routes ouvertes. /api/ussd n'est pas protegee par jeton : en production,
// c'est la passerelle operateur qui appelle, et elle s'authentifie autrement.
const ROUTES_OUVERTES = new Set([
  '/api/health',
  '/api/auth/login',
  '/api/ussd',
  '/api/qr/public-key',
  ...(MODE_DEMO ? ['/api/context', '/api/phones'] : []),
]);

app.use((req, res, next) =>
  ROUTES_OUVERTES.has(req.path) ? next() : authentifier(req, res, next));

/** Connexion par matricule et mot de passe (F-01). */
app.post('/api/auth/login', route(async (req, res) => {
  const { matricule, mot_de_passe } = req.body;

  if (!matricule?.trim() || !mot_de_passe) {
    return res.status(400).json({ error: 'Matricule et mot de passe sont obligatoires.' });
  }

  const soignant = await verifierIdentifiants(matricule, mot_de_passe);
  if (!soignant) {
    // Message volontairement identique dans les deux cas : ne pas reveler
    // qu'un matricule existe.
    return res.status(401).json({ error: 'Matricule ou mot de passe incorrect.' });
  }

  await audit(soignant.clinic_id, soignant.id, null, 'connexion', 'normal', {
    matricule: soignant.matricule,
  });

  res.json({
    token: signer(soignant),
    soignant: {
      id: soignant.id,
      matricule: soignant.matricule,
      full_name: soignant.full_name,
      role: soignant.role,
      clinic_id: soignant.clinic_id,
      clinic_name: soignant.clinic_name,
    },
  });
}));

/** Renouvellement du jeton avant expiration. */
app.post('/api/auth/refresh', route(async (req, res) => {
  if (!req.soignant) return res.status(401).json({ error: 'Connexion requise.' });

  const soignant = await db.one(
    'SELECT * FROM health_workers WHERE id = $1 AND is_active = TRUE',
    [req.soignant.worker_id],
  );
  if (!soignant) return res.status(401).json({ error: 'Ce compte a été désactivé.' });

  res.json({ token: signer(soignant) });
}));

/** Le jeton est sans etat : la deconnexion se fait cote client. */
app.post('/api/auth/logout', route(async (req, res) => {
  if (req.soignant) {
    await audit(req.soignant.clinic_id, req.soignant.worker_id, null, 'deconnexion');
  }
  res.json({ ok: true });
}));

/** Qui suis-je ? Utilise au chargement de l'application. */
app.get('/api/auth/me', route(async (req, res) => {
  if (!req.soignant) return res.status(401).json({ error: 'Connexion requise.' });

  const soignant = await db.one(
    `SELECT w.id, w.matricule, w.full_name, w.role, w.clinic_id, c.name AS clinic_name
       FROM health_workers w JOIN clinics c ON c.id = w.clinic_id
      WHERE w.id = $1 AND w.is_active = TRUE`,
    [req.soignant.worker_id],
  );
  if (!soignant) return res.status(401).json({ error: 'Ce compte a été désactivé.' });

  res.json(soignant);
}));

// ------------------------------------------------- comptes soignants (F-19)

/** Equipe d'une structure. Reserve au responsable. */
app.get('/api/clinics/:clinicId/workers', exigerRole('responsable'), route(async (req, res) => {
  const { rows } = await db.query(
    `SELECT id, matricule, full_name, role, phone, is_active, created_at
       FROM health_workers WHERE clinic_id = $1 ORDER BY is_active DESC, full_name`,
    [req.params.clinicId],
  );
  res.json(rows);
}));

const ROLES = ['sage_femme', 'infirmier', 'responsable', 'relais'];

/** Creation d'un compte soignant (F-19). */
app.post('/api/workers', exigerRole('responsable'), route(async (req, res) => {
  const { clinic_id, matricule, full_name, role, phone, mot_de_passe } = req.body;

  if (!matricule?.trim() || !full_name?.trim()) {
    return res.status(400).json({ error: 'Le matricule et le nom sont obligatoires.' });
  }
  if (!ROLES.includes(role)) {
    return res.status(400).json({ error: 'Rôle invalide.' });
  }
  if (!mot_de_passe || mot_de_passe.length < LONGUEUR_MIN_MOT_DE_PASSE) {
    return res.status(400).json({
      error: `Le mot de passe doit faire au moins ${LONGUEUR_MIN_MOT_DE_PASSE} caractères.`,
    });
  }

  const pris = await db.one(
    'SELECT 1 FROM health_workers WHERE upper(matricule) = upper($1)',
    [matricule.trim()],
  );
  if (pris) return res.status(409).json({ error: 'Ce matricule est déjà utilisé.' });

  const cree = await db.one(
    `INSERT INTO health_workers (clinic_id, matricule, full_name, role, phone, password_hash)
     VALUES ($1,$2,$3,$4,$5,$6)
     RETURNING id, matricule, full_name, role, phone, is_active`,
    [
      clinic_id,
      matricule.trim().toUpperCase(),
      full_name.trim(),
      role,
      phone || null,
      await hacher(mot_de_passe),
    ],
  );

  res.status(201).json(cree);
}));

/** Activation, desactivation, changement de mot de passe (F-19). */
app.patch('/api/workers/:id', exigerRole('responsable'), route(async (req, res) => {
  const { is_active, mot_de_passe } = req.body;

  const soignant = await db.one('SELECT * FROM health_workers WHERE id = $1', [req.params.id]);
  if (!soignant) return res.status(404).json({ error: 'Compte introuvable.' });

  if (is_active != null) {
    await db.query('UPDATE health_workers SET is_active = $2 WHERE id = $1',
      [soignant.id, !!is_active]);
  }
  if (mot_de_passe) {
    if (mot_de_passe.length < LONGUEUR_MIN_MOT_DE_PASSE) {
      return res.status(400).json({
        error: `Le mot de passe doit faire au moins ${LONGUEUR_MIN_MOT_DE_PASSE} caractères.`,
      });
    }
    await db.query('UPDATE health_workers SET password_hash = $2 WHERE id = $1',
      [soignant.id, await hacher(mot_de_passe)]);
  }

  const maj = await db.one(
    'SELECT id, matricule, full_name, role, phone, is_active FROM health_workers WHERE id = $1',
    [soignant.id],
  );
  res.json(maj);
}));

// ---------------------------------------------------------------- contexte

/**
 * Structures et soignants, pour le selecteur de la barre de contexte.
 * Remplace l'authentification dans le prototype : le choix est envoye
 * a chaque appel sous forme de clinic_id et worker_id.
 */
app.get('/api/context', route(async (_req, res) => {
  const { rows: clinics } = await db.query(
    'SELECT id, code, name, type, district, phone FROM clinics ORDER BY name',
  );
  const { rows: workers } = await db.query(
    'SELECT id, clinic_id, matricule, full_name, role FROM health_workers ORDER BY full_name',
  );
  res.json({ clinics, workers });
}));

// ---------------------------------------------------------------- patientes

/** Liste des patientes rattachees a une structure (E-02). */
app.get('/api/clinics/:clinicId/patients', route(async (req, res) => {
  const { rows } = await db.query(
    `SELECT p.id, p.patient_code, p.first_name, p.last_name, p.birth_date,
            p.village, p.primary_phone,
            pr.lmp_date, pr.status AS grossesse_statut,
            (SELECT min(a.scheduled_at) FROM appointments a
              WHERE a.patient_id = p.id AND a.status = 'planifie'
                AND a.scheduled_at > now()) AS prochain_rdv
       FROM patients p
       JOIN patient_clinic_links l
         ON l.patient_id = p.id AND l.status = 'active' AND l.link_type = 'principale'
       LEFT JOIN pregnancies pr
         ON pr.patient_id = p.id AND pr.status = 'en_cours'
      WHERE l.clinic_id = $1
      ORDER BY p.last_name, p.first_name`,
    [req.params.clinicId],
  );

  res.json(rows.map((p) => ({
    ...p,
    terme_sa: p.lmp_date ? termeSA(p.lmp_date) : null,
  })));
}));

/** Creation d'un dossier patiente (F-02). */
app.post('/api/patients', route(async (req, res) => {
  const {
    clinic_id, worker_id,
    first_name, last_name, birth_date, village, primary_phone,
    blood_group, blood_group_source, allergies,
  } = req.body;

  if (!first_name?.trim() || !last_name?.trim()) {
    return res.status(400).json({ error: 'Le prénom et le nom sont obligatoires.' });
  }
  if (!clinic_id || !worker_id) {
    return res.status(400).json({ error: 'Structure ou agent manquant.' });
  }

  const clinic = await db.one('SELECT name FROM clinics WHERE id = $1', [clinic_id]);

  // Le code doit etre unique. Collision improbable, mais on la traite.
  let code;
  for (let essai = 0; essai < 12; essai++) {
    const candidat = generatePatientCode();
    const pris = await db.one('SELECT 1 FROM patients WHERE patient_code = $1', [candidat]);
    if (!pris) { code = candidat; break; }
  }
  if (!code) return res.status(500).json({ error: 'Impossible de générer un code patient. Réessayez.' });

  const patient = await db.one(
    `INSERT INTO patients
       (patient_code, first_name, last_name, birth_date, village, primary_phone,
        blood_group, blood_group_source, blood_group_date, blood_group_clinic, allergies)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     RETURNING *`,
    [
      code,
      first_name.trim(),
      last_name.trim().toUpperCase(),
      birth_date || null,
      village || null,
      primary_phone || null,
      blood_group || null,
      blood_group ? (blood_group_source || 'declare') : null,
      blood_group && blood_group_source === 'labo' ? new Date().toISOString().slice(0, 10) : null,
      blood_group && blood_group_source === 'labo' ? clinic.name : null,
      allergies || null,
    ],
  );

  await db.query(
    `INSERT INTO patient_clinic_links (patient_id, clinic_id, link_type, status)
     VALUES ($1,$2,'principale','active')`,
    [patient.id, clinic_id],
  );

  if (primary_phone) {
    await db.query(
      `INSERT INTO patient_phones (patient_id, phone, owner_type, is_primary)
       VALUES ($1,$2,'elle_meme',TRUE)`,
      [patient.id, primary_phone],
    );
  }

  await audit(clinic_id, worker_id, patient.id, 'creation', 'normal', { patient_code: code });
  res.status(201).json(patient);
}));

/** Dossier complet. Exige un droit d'acces (RG-04). */
app.get('/api/patients/:code/record', route(async (req, res) => {
  const { clinic_id, worker_id, session_id } = req.query;

  const patient = await db.one(
    'SELECT * FROM patients WHERE patient_code = $1',
    [req.params.code],
  );
  if (!patient) return res.status(404).json({ error: 'Dossier introuvable.' });

  const acces = await hasAccess(patient.id, clinic_id, session_id);
  if (!acces.autorise) {
    return res.status(403).json({ error: 'Autorisation de la patiente requise.' });
  }
  // RG-07 : un acces d'urgence n'ouvre que la fiche, jamais le dossier complet.
  if (!peutLireLeDossier(acces)) {
    return res.status(403).json({
      error: "Un accès d'urgence n'ouvre que la fiche vitale, jamais le dossier complet.",
      scope: acces.scope,
    });
  }

  const grossesse = await db.one(
    `SELECT * FROM pregnancies
      WHERE patient_id = $1 AND status = 'en_cours'
      ORDER BY estimated_due_date DESC LIMIT 1`,
    [patient.id],
  );

  const { rows: evenements } = await db.query(
    `SELECT e.id, e.event_type, e.payload, e.occurred_at, e.clinic_id, e.worker_id,
            e.prev_hash, e.event_hash,
            c.name AS clinic_name, w.full_name AS worker_name
       FROM clinical_events e
       JOIN clinics c ON c.id = e.clinic_id
       JOIN health_workers w ON w.id = e.worker_id
      WHERE e.patient_id = $1
      ORDER BY e.occurred_at DESC`,
    [patient.id],
  );

  const { rows: rendezVous } = await db.query(
    `SELECT a.*, c.name AS clinic_name
       FROM appointments a JOIN clinics c ON c.id = a.clinic_id
      WHERE a.patient_id = $1 ORDER BY a.scheduled_at ASC`,
    [patient.id],
  );

  const rattachement = await db.one(
    `SELECT c.id, c.name FROM patient_clinic_links l
       JOIN clinics c ON c.id = l.clinic_id
      WHERE l.patient_id = $1 AND l.status = 'active' AND l.link_type = 'principale'`,
    [patient.id],
  );

  await audit(clinic_id, worker_id, patient.id, 'lecture', 'normal', { via: acces.via });

  res.json({
    patient,
    grossesse: grossesse
      ? { ...grossesse, terme_sa: termeSA(grossesse.lmp_date) }
      : null,
    evenements,
    rendez_vous: rendezVous,
    rattachement,
    acces: { via: acces.via, session: acces.session },
  });
}));

/** Ouverture d'une grossesse (F-03). */
app.post('/api/patients/:code/pregnancies', route(async (req, res) => {
  const { clinic_id, worker_id, session_id, lmp_date, gravidity, parity, risk_factors } = req.body;

  const patient = await db.one('SELECT id FROM patients WHERE patient_code = $1', [req.params.code]);
  if (!patient) return res.status(404).json({ error: 'Dossier introuvable.' });

  const acces = await hasAccess(patient.id, clinic_id, session_id);
  if (!peutEcrire(acces)) {
    return res.status(403).json({ error: "Cette session n'autorise pas l'écriture." });
  }

  if (!lmp_date) return res.status(400).json({ error: 'La date des dernières règles est obligatoire.' });

  const grossesse = await db.one(
    `INSERT INTO pregnancies
       (patient_id, lmp_date, estimated_due_date, gravidity, parity, risk_factors, status)
     VALUES ($1,$2,$3,$4,$5,$6,'en_cours') RETURNING *`,
    [
      patient.id,
      lmp_date,
      datePrevue(lmp_date),
      gravidity || null,
      parity || null,
      risk_factors?.length ? risk_factors : null,
    ],
  );

  res.status(201).json({ ...grossesse, terme_sa: termeSA(grossesse.lmp_date) });
}));

/** Ecriture d'un evenement clinique (F-04). */
app.post('/api/patients/:code/events', route(async (req, res) => {
  const {
    clinic_id, worker_id, session_id,
    event_type, payload, occurred_at, pregnancy_id,
  } = req.body;

  const patient = await db.one('SELECT id FROM patients WHERE patient_code = $1', [req.params.code]);
  if (!patient) return res.status(404).json({ error: 'Dossier introuvable.' });

  const acces = await hasAccess(patient.id, clinic_id, session_id);
  if (!peutEcrire(acces)) {
    return res.status(403).json({ error: "Cette session n'autorise pas l'écriture." });
  }

  const evenement = await ecrireEvenement({
    patientId: patient.id,
    pregnancyId: pregnancy_id || null,
    eventType: event_type || 'consultation_prenatale',
    payload: payload || {},
    occurredAt: occurred_at,
    clinicId: clinic_id,
    workerId: worker_id,
  });

  await audit(clinic_id, worker_id, patient.id, 'ecriture', 'normal', { event_type });
  res.status(201).json(evenement);
}));

// ----------------------------------------------------- recherche et acces

/**
 * Recherche d'un dossier, retour volontairement pauvre (RG-03).
 *
 * Ne retourne JAMAIS de contenu medical. Nom abrege, age, village, presence
 * d'une grossesse, structure de rattachement. Rien d'autre. C'est cet ecran
 * qui prouve au jury que le consentement n'est pas decoratif.
 */
app.post('/api/lookup', route(async (req, res) => {
  const { patient_code, phone, nom, village, clinic_id, worker_id } = req.body;

  if (!patient_code && !phone && !nom) {
    return res.status(400).json({ error: 'Indiquez un code, un téléphone ou un nom.' });
  }

  // Les trois modes de saisie sont des ALTERNATIVES, comme l'annonce l'ecran.
  // Les combiner par ET ferait echouer la recherche des qu'un champ resterait
  // rempli d'un essai precedent.
  const { rows } = await db.query(
    `SELECT p.id, p.patient_code, p.first_name, p.last_name, p.birth_date, p.village,
            pr.lmp_date,
            c.name AS clinic_name, l.clinic_id AS primary_clinic_id
       FROM patients p
       LEFT JOIN pregnancies pr
         ON pr.patient_id = p.id AND pr.status = 'en_cours'
       LEFT JOIN patient_clinic_links l
         ON l.patient_id = p.id AND l.status = 'active' AND l.link_type = 'principale'
       LEFT JOIN clinics c ON c.id = l.clinic_id
      WHERE
        ($1::text IS NOT NULL AND upper(p.patient_code) = $1)
        OR ($2::text IS NOT NULL AND (
              regexp_replace(coalesce(p.primary_phone, ''), '[^0-9]', '', 'g') = $2
              OR EXISTS (SELECT 1 FROM patient_phones ph
                          WHERE ph.patient_id = p.id
                            AND regexp_replace(ph.phone, '[^0-9]', '', 'g') = $2)))
        OR (($3::text IS NOT NULL OR $4::text IS NOT NULL)
            AND ($3::text IS NULL OR upper(p.last_name) LIKE $3 OR upper(p.first_name) LIKE $3)
            AND ($4::text IS NULL OR upper(p.village) = upper($4)))
      ORDER BY p.last_name, p.first_name
      LIMIT 10`,
    [
      normaliserCode(patient_code),
      normaliserTelephone(phone),
      nom?.trim() ? `%${nom.trim().toUpperCase()}%` : null,
      village?.trim() || null,
    ],
  );

  // La recherche est tracee sur chaque dossier trouve : « quelqu'un a cherche
  // votre dossier » fait partie de ce que la patiente doit pouvoir consulter.
  // Une recherche infructueuse est tracee sans dossier rattache.
  if (rows.length === 0) {
    await audit(clinic_id, worker_id, null, 'recherche', 'normal', { patient_code, phone, nom });
  } else {
    for (const r of rows) {
      await audit(clinic_id, worker_id, r.id, 'recherche', 'normal', {
        critere: patient_code ? 'code patient' : phone ? 'téléphone' : 'nom et village',
      });
    }
  }

  res.json(
    rows.map((r) => ({
      patient_code: r.patient_code,
      display_name: `${r.first_name} ${r.last_name[0]}.`,
      age: ageRevolu(r.birth_date),
      village: r.village,
      has_active_pregnancy: !!r.lmp_date,
      gestational_age_weeks: r.lmp_date ? termeSA(r.lmp_date) : null,
      primary_clinic: r.clinic_name,
      access_required: r.primary_clinic_id !== clinic_id,
    })),
  );
}));

/** Demande d'acces : cree la session en attente et envoie l'OTP par SMS. */
app.post('/api/access-requests', route(async (req, res) => {
  const { patient_code, clinic_id, worker_id, reason } = req.body;

  const patient = await db.one(
    'SELECT id, primary_phone FROM patients WHERE patient_code = $1',
    [patient_code],
  );
  if (!patient) return res.status(404).json({ error: 'Dossier introuvable.' });
  if (!reason?.trim()) return res.status(400).json({ error: 'Le motif est obligatoire.' });

  const otp = String(Math.floor(1000 + Math.random() * 9000));
  const expires = new Date(Date.now() + 24 * 3600 * 1000); // 24 h (consentement)

  const session = await db.one(
    `INSERT INTO access_sessions
       (patient_id, clinic_id, worker_id, access_type, scope, reason,
        otp_code, status, expires_at)
     VALUES ($1,$2,$3,'consentement','episode_de_soin',$4,$5,'en_attente',$6)
     RETURNING id, created_at`,
    [patient.id, clinic_id, worker_id, reason.trim(), otp, expires],
  );

  const clinic = await db.one('SELECT name FROM clinics WHERE id = $1', [clinic_id]);

  await sendSms(
    patient.primary_phone,
    composer('OTP_ACCES', { code: otp, structure: clinic.name }),
    'OTP_ACCES',
  );

  await audit(clinic_id, worker_id, patient.id, 'demande_acces', 'normal', { reason });

  res.status(201).json({
    session_id: session.id,
    masked_phone: masquer(patient.primary_phone),
    attempts_left: 3,
  });
}));

/** Verification de l'OTP (RG-05 : 4 chiffres, 10 minutes, 3 tentatives). */
app.post('/api/access-requests/:id/verify', route(async (req, res) => {
  const { code } = req.body;

  const s = await db.one('SELECT * FROM access_sessions WHERE id = $1', [req.params.id]);
  if (!s) return res.status(404).json({ error: 'Demande introuvable.' });
  if (s.status !== 'en_attente') {
    return res.status(400).json({ error: 'Cette demande est close. Relancez une demande d\'accès.' });
  }

  const ageOtp = Date.now() - new Date(s.created_at).getTime();
  if (ageOtp > 10 * 60 * 1000) {
    await db.query("UPDATE access_sessions SET status = 'expiree' WHERE id = $1", [s.id]);
    return res.status(410).json({ error: 'Le code a expiré. Relancez une demande d\'accès.' });
  }

  if (s.otp_code !== String(code || '').trim()) {
    const tentatives = s.otp_attempts + 1;
    if (tentatives >= 3) {
      await db.query(
        "UPDATE access_sessions SET otp_attempts = $2, status = 'refusee' WHERE id = $1",
        [s.id, tentatives],
      );
      await audit(s.clinic_id, s.worker_id, s.patient_id, 'acces_refuse', 'normal', {
        raison: 'trois codes incorrects',
      });
      return res.status(429).json({ error: 'Trois codes incorrects. La demande est close.', attempts_left: 0 });
    }
    await db.query('UPDATE access_sessions SET otp_attempts = $2 WHERE id = $1', [s.id, tentatives]);
    return res.status(401).json({ error: 'Code incorrect.', attempts_left: 3 - tentatives });
  }

  await db.query(
    "UPDATE access_sessions SET status = 'active', granted_at = now() WHERE id = $1",
    [s.id],
  );
  await audit(s.clinic_id, s.worker_id, s.patient_id, 'acces_accorde', 'normal', { reason: s.reason });

  const worker = await db.one('SELECT full_name FROM health_workers WHERE id = $1', [s.worker_id]);

  res.json({
    session_id: s.id,
    expires_at: s.expires_at,
    scope: s.scope,
    reason: s.reason,
    agent: worker?.full_name,
  });
}));

/**
 * Accès d'urgence immédiat.
 *
 * Aucun OTP, aucune validation hiérarchique, aucun délai. La fiche s'ouvre.
 * En contrepartie : un motif en liste fermée, un SMS vers la patiente et vers
 * sa structure, et une ligne rouge au journal. C'est la vitre d'urgence d'un
 * extincteur : elle se casse sans clé, mais tout le monde voit qu'elle l'est.
 */
app.post('/api/access-requests/emergency', route(async (req, res) => {
  const { patient_code, clinic_id, worker_id, motif } = req.body;

  if (!MOTIFS[motif]) {
    return res.status(400).json({ error: 'Motif invalide.' });
  }

  const patient = await db.one(
    'SELECT id, primary_phone FROM patients WHERE patient_code = $1',
    [patient_code],
  );
  if (!patient) return res.status(404).json({ error: 'Dossier introuvable.' });

  const expires = new Date(Date.now() + 4 * 3600 * 1000); // 4 h

  const session = await db.one(
    `INSERT INTO access_sessions
       (patient_id, clinic_id, worker_id, access_type, scope, reason,
        status, granted_at, expires_at)
     VALUES ($1,$2,$3,'urgence','fiche_urgence',$4,'active',now(),$5)
     RETURNING id`,
    [patient.id, clinic_id, worker_id, MOTIFS[motif], expires],
  );

  const clinic = await db.one('SELECT name FROM clinics WHERE id = $1', [clinic_id]);
  const quand = new Date();

  // RG-08 : la patiente ET sa structure de rattachement sont prévenues.
  const corps = composer('ACCES_URGENCE', { structure: clinic.name, quand });
  await sendSms(patient.primary_phone, corps, 'ACCES_URGENCE');

  const rattachement = await db.one(
    `SELECT c.phone FROM patient_clinic_links l
       JOIN clinics c ON c.id = l.clinic_id
      WHERE l.patient_id = $1 AND l.status = 'active' AND l.link_type = 'principale'`,
    [patient.id],
  );
  if (rattachement?.phone) await sendSms(rattachement.phone, corps, 'ACCES_URGENCE');

  await audit(clinic_id, worker_id, patient.id, 'acces_urgence', 'urgence', {
    motif: MOTIFS[motif],
  });

  const [fiche, usage] = await Promise.all([
    ficheUrgence(patient.id),
    usageAnormal(worker_id),
  ]);

  res.json({
    session_id: session.id,
    expires_at: expires,
    motif: MOTIFS[motif],
    fiche,
    // RG-09 : alerte administrative au-delà de trois accès sur un mois glissant.
    usage_anormal: usage.alerte,
    acces_du_mois: usage.nombre,
  });
}));

/** Fiche d'urgence seule. Exige une session, comme toute lecture (RG-04). */
app.get('/api/patients/:code/emergency-card', route(async (req, res) => {
  const { clinic_id, worker_id, session_id } = req.query;

  const patient = await db.one('SELECT id FROM patients WHERE patient_code = $1', [req.params.code]);
  if (!patient) return res.status(404).json({ error: 'Dossier introuvable.' });

  const acces = await hasAccess(patient.id, clinic_id, session_id);
  if (!acces.autorise) {
    return res.status(403).json({ error: 'Autorisation de la patiente requise.' });
  }

  res.json(await ficheUrgence(patient.id));
}));

/**
 * Dossier provisoire (RG-18, RG-19).
 *
 * Aucun soin n'est bloqué par un échec d'identification. Quand la patiente
 * reste introuvable, l'équipe soigne et enregistre dans un dossier provisoire ;
 * le rattachement au vrai dossier se fait plus tard, quand la famille apporte
 * le carnet.
 */
app.post('/api/patients/provisional', route(async (req, res) => {
  const { clinic_id, worker_id, motif } = req.body;

  const compte = await db.one(
    "SELECT count(*)::int AS n FROM patients WHERE patient_code LIKE 'URG-%'",
  );
  const code = generateProvisionalCode(compte.n + 1);

  const patient = await db.one(
    `INSERT INTO patients (patient_code, first_name, last_name, is_provisional)
     VALUES ($1, 'Patiente', 'NON IDENTIFIEE', TRUE) RETURNING *`,
    [code],
  );

  await db.query(
    `INSERT INTO patient_clinic_links (patient_id, clinic_id, link_type, status)
     VALUES ($1,$2,'principale','active')`,
    [patient.id, clinic_id],
  );

  await audit(clinic_id, worker_id, patient.id, 'creation', 'urgence', {
    motif: MOTIFS[motif] || 'dossier provisoire',
  });

  res.status(201).json(patient);
}));

// =========================================================== ÉTAPE D
// La vie du dossier : transfert, fusion, journal de structure.

/**
 * F-13 — Transfert de rattachement.
 *
 * RG-11 : un changement de rattachement ne modifie AUCUN événement clinique.
 * C'est le principe P1 en action — le dossier vit au centre, les structures
 * n'en détiennent qu'une copie de travail. Transférer ne déplace donc rien :
 * cela clôt un lien et en ouvre un autre. Le journal reste intact, et la
 * nouvelle structure y accède de plein droit.
 *
 * Les enfants mineurs suivent leur mère. Une femme qui déménage n'emmène pas
 * la moitié de sa famille : laisser le dossier de son nourrisson rattaché à
 * l'ancienne structure obligerait la nouvelle à demander une autorisation pour
 * vacciner un enfant qu'elle a sous les yeux. `enfantsQuiSuivent` décide
 * lesquels — et laisse tranquille ceux qui sont rattachés ailleurs.
 *
 * Chaque enfant transféré reçoit sa propre entrée au journal : son dossier est
 * distinct de celui de sa mère, et sa traçabilité aussi.
 */
app.post('/api/patients/:code/transfer', route(async (req, res) => {
  const { clinic_id, worker_id, vers_clinic_id, motif } = req.body;

  const patient = await db.one(
    'SELECT id, primary_phone FROM patients WHERE patient_code = $1',
    [req.params.code],
  );
  if (!patient) return res.status(404).json({ error: 'Dossier introuvable.' });
  if (!vers_clinic_id) return res.status(400).json({ error: 'Structure de destination manquante.' });

  const destination = await db.one(
    'SELECT id, name, phone FROM clinics WHERE id = $1 AND is_active = TRUE',
    [vers_clinic_id],
  );
  if (!destination) return res.status(404).json({ error: 'Structure de destination introuvable.' });

  const actuel = await db.one(
    `SELECT l.id, l.clinic_id, c.name FROM patient_clinic_links l
       JOIN clinics c ON c.id = l.clinic_id
      WHERE l.patient_id = $1 AND l.status = 'active' AND l.link_type = 'principale'`,
    [patient.id],
  );

  if (actuel?.clinic_id === destination.id) {
    return res.status(400).json({ error: 'Ce dossier est déjà rattaché à cette structure.' });
  }

  // Le transfert n'est autorisé qu'à la structure de rattachement actuelle,
  // ou à une structure disposant d'une session d'accès.
  const acces = await hasAccess(patient.id, clinic_id, req.body.session_id);
  if (!peutEcrire(acces)) {
    return res.status(403).json({ error: "Vous n'avez pas le droit de transférer ce dossier." });
  }

  // RG-10 : un seul rattachement principal actif à la fois.
  if (actuel) {
    await db.query(
      `UPDATE patient_clinic_links
          SET status = 'terminee', ended_at = now(), reason = $2
        WHERE id = $1`,
      [actuel.id, motif?.trim() || null],
    );
  }

  const lien = await db.one(
    `INSERT INTO patient_clinic_links (patient_id, clinic_id, link_type, status, reason)
     VALUES ($1,$2,'principale','active',$3) RETURNING *`,
    [patient.id, destination.id, motif?.trim() || null],
  );

  // Les enfants mineurs encore rattachés à la structure que la mère quitte.
  // Calculés AVANT d'avoir touché à leurs liens, et à partir du rattachement
  // d'origine — pas de la structure qui opère le transfert, qui peut être une
  // troisième structure agissant sur autorisation de la patiente.
  const enfants = await enfantsQuiSuivent(patient.id, actuel?.clinic_id);
  const enfantsTransferes = [];

  for (const enfant of enfants) {
    await db.query(
      `UPDATE patient_clinic_links
          SET status = 'terminee', ended_at = now(), reason = $2
        WHERE id = $1`,
      [enfant.link_id, motif?.trim() || 'transfert avec la mère'],
    );

    await db.query(
      `INSERT INTO patient_clinic_links (patient_id, clinic_id, link_type, status, reason)
       VALUES ($1,$2,'principale','active',$3)`,
      [enfant.id, destination.id, motif?.trim() || 'transfert avec la mère'],
    );

    await audit(clinic_id, worker_id, enfant.id, 'transfert', 'normal', {
      depuis: actuel?.name || null,
      vers: destination.name,
      motif: motif?.trim() || null,
      avec_la_mere: req.params.code,
    });

    const { rows: n } = await db.query(
      'SELECT count(*)::int AS n FROM clinical_events WHERE patient_id = $1',
      [enfant.id],
    );

    enfantsTransferes.push({
      patient_code: enfant.patient_code,
      prenom: enfant.first_name,
      nom: enfant.last_name,
      evenements_conserves: n[0].n,
    });
  }

  // Un seul SMS, même quand les enfants suivent : ils partagent le téléphone
  // de leur mère, et deux messages pour un seul déplacement seraient du bruit.
  await sendSms(
    patient.primary_phone,
    enfantsTransferes.length
      ? composer('TRANSFERT_FAMILLE', {
        structure: destination.name,
        enfants: enfantsTransferes.length,
      })
      : composer('TRANSFERT', { structure: destination.name }),
    enfantsTransferes.length ? 'TRANSFERT_FAMILLE' : 'TRANSFERT',
  );

  await audit(clinic_id, worker_id, patient.id, 'transfert', 'normal', {
    depuis: actuel?.name || null,
    vers: destination.name,
    motif: motif?.trim() || null,
    enfants: enfantsTransferes.map((e) => e.patient_code),
  });

  // La preuve que RG-11 est respectée : on compte les événements avant/après.
  const { rows: evenements } = await db.query(
    'SELECT count(*)::int AS n FROM clinical_events WHERE patient_id = $1',
    [patient.id],
  );

  res.json({
    lien,
    depuis: actuel?.name || null,
    vers: destination.name,
    evenements_conserves: evenements[0].n,
    enfants_transferes: enfantsTransferes,
  });
}));

/**
 * F-15 — Fusion d'un dossier provisoire avec le dossier réel.
 *
 * Le dossier provisoire créé en urgence porte des actes médicaux authentiques.
 * On ne les recopie pas et on ne les réécrit pas : RG-02 l'interdit. On les
 * rattache au vrai dossier par une correction, et le dossier provisoire reste
 * marqué comme fusionné plutôt que supprimé — sa trace fait partie de
 * l'histoire du soin.
 */
app.post('/api/patients/:code/merge', route(async (req, res) => {
  const { clinic_id, worker_id, vers_code } = req.body;

  const provisoire = await db.one(
    'SELECT * FROM patients WHERE patient_code = $1',
    [req.params.code],
  );
  if (!provisoire) return res.status(404).json({ error: 'Dossier provisoire introuvable.' });
  if (!provisoire.is_provisional) {
    return res.status(400).json({ error: 'Seul un dossier provisoire peut être fusionné.' });
  }
  if (provisoire.merged_into) {
    return res.status(400).json({ error: 'Ce dossier a déjà été fusionné.' });
  }

  const reel = await db.one(
    'SELECT * FROM patients WHERE patient_code = $1',
    [normaliserCode(vers_code)],
  );
  if (!reel) return res.status(404).json({ error: 'Dossier de destination introuvable.' });
  if (reel.id === provisoire.id) {
    return res.status(400).json({ error: 'Impossible de fusionner un dossier avec lui-même.' });
  }

  const acces = await hasAccess(reel.id, clinic_id, req.body.session_id);
  if (!peutEcrire(acces)) {
    return res.status(403).json({ error: 'Autorisation requise sur le dossier de destination.' });
  }

  const { rows: aRattacher } = await db.query(
    'SELECT * FROM clinical_events WHERE patient_id = $1 ORDER BY occurred_at ASC',
    [provisoire.id],
  );

  // Chaque acte du dossier provisoire est réécrit dans le dossier réel comme
  // un événement NOUVEAU, chaîné, qui cite son origine. L'original n'est pas
  // touché — le journal du provisoire reste lisible tel qu'il a été écrit.
  for (const ev of aRattacher) {
    await ecrireEvenement({
      patientId: reel.id,
      eventType: ev.event_type,
      payload: {
        ...ev.payload,
        rattache_depuis: provisoire.patient_code,
        evenement_origine: ev.id,
      },
      occurredAt: ev.occurred_at,
      clinicId: ev.clinic_id,
      workerId: ev.worker_id,
    });
  }

  await db.query('UPDATE patients SET merged_into = $2 WHERE id = $1', [provisoire.id, reel.id]);
  await db.query(
    `UPDATE patient_clinic_links SET status = 'terminee', ended_at = now(), reason = 'fusion'
      WHERE patient_id = $1 AND status = 'active'`,
    [provisoire.id],
  );

  await audit(clinic_id, worker_id, reel.id, 'fusion', 'normal', {
    provisoire: provisoire.patient_code,
    evenements_rattaches: aRattacher.length,
  });

  res.json({
    provisoire: provisoire.patient_code,
    vers: reel.patient_code,
    evenements_rattaches: aRattacher.length,
  });
}));

/**
 * F-18 — Journal d'accès à l'échelle de la structure.
 *
 * Le journal par patiente sert la patiente. Celui-ci sert le responsable :
 * il rend visible qui, dans son équipe, a consulté quoi — et fait ressortir
 * les accès d'urgence, qui doivent rester exceptionnels.
 */
app.get('/api/clinics/:clinicId/access-log', route(async (req, res) => {
  const { severite, limite } = req.query;

  const { rows } = await db.query(
    `SELECT a.id, a.action, a.severity, a.detail, a.created_at,
            w.full_name AS worker_name, w.matricule,
            p.patient_code, p.first_name, p.last_name
       FROM audit_logs a
       LEFT JOIN health_workers w ON w.id = a.worker_id
       LEFT JOIN patients p ON p.id = a.patient_id
      WHERE a.clinic_id = $1
        AND ($2::text IS NULL OR a.severity = $2)
      ORDER BY a.created_at DESC
      LIMIT $3`,
    [req.params.clinicId, severite || null, Math.min(Number(limite) || 100, 500)],
  );

  // RG-09 : usage anormal de l'accès d'urgence, par soignant.
  const { rows: alertes } = await db.query(
    `SELECT w.full_name, w.matricule, count(*)::int AS acces
       FROM audit_logs a JOIN health_workers w ON w.id = a.worker_id
      WHERE a.clinic_id = $1 AND a.action = 'acces_urgence'
        AND a.created_at > now() - interval '30 days'
      GROUP BY w.full_name, w.matricule
      HAVING count(*) > $2
      ORDER BY count(*) DESC`,
    [req.params.clinicId, SEUIL_ALERTE_MENSUELLE],
  );

  res.json({ lignes: rows, alertes });
}));

/** Journal des acces a un dossier, consultable par la patiente elle-meme. */
app.get('/api/patients/:code/access-log', route(async (req, res) => {
  const patient = await db.one('SELECT id FROM patients WHERE patient_code = $1', [req.params.code]);
  if (!patient) return res.status(404).json({ error: 'Dossier introuvable.' });

  const { rows } = await db.query(
    `SELECT a.id, a.action, a.severity, a.detail, a.created_at,
            c.name AS clinic_name, w.full_name AS worker_name
       FROM audit_logs a
       LEFT JOIN clinics c ON c.id = a.clinic_id
       LEFT JOIN health_workers w ON w.id = a.worker_id
      WHERE a.patient_id = $1
      ORDER BY a.created_at DESC
      LIMIT 50`,
    [patient.id],
  );
  res.json(rows);
}));

// ============================================================ ÉTAPE H
// Supervision district (F-35, F-36, F-38).

/**
 * F-35 — Tableau de bord district.
 *
 * Des comptes, jamais des noms. Le superviseur voit combien de femmes sont
 * en retard, pas lesquelles : c'est la règle du tableau des acteurs, et elle
 * n'est pas négociable. La structure, elle, voit les noms — parce que c'est
 * elle qui ira les chercher.
 */
app.get('/api/districts/:district/dashboard', route(async (req, res) => {
  const district = req.params.district === 'tous' ? null : req.params.district;

  const [indicateurs, structures] = await Promise.all([
    tableauDeBord(district),
    parStructure(district),
  ]);

  res.json({ ...indicateurs, structures_detail: structures });
}));

/** F-36 — Femmes en retard, avec leurs noms, pour la structure qui les suit. */
app.get('/api/clinics/:clinicId/late', route(async (req, res) => {
  res.json({
    seuil_jours: JOURS_RETARD,
    femmes: await femmesEnRetard(req.params.clinicId),
  });
}));

/** F-38 — Export DHIS2 au format dataValueSet. */
app.get('/api/districts/:district/dhis2-export', route(async (req, res) => {
  const district = req.params.district === 'tous' ? null : req.params.district;
  res.json(await exportDhis2(district, req.query.periode));
}));

// ============================================================ ÉTAPE G
// Le relais communautaire (F-31 à F-34).

/** Les relais d'une structure, avec la taille de leur groupe. */
app.get('/api/clinics/:clinicId/relais', route(async (req, res) => {
  res.json(await relaisDe(req.params.clinicId));
}));

/**
 * F-31 — Le groupe suivi par un relais.
 *
 * L'écran le plus dépouillé du produit, et c'est voulu. Un relais accompagne,
 * elle ne soigne pas : elle voit qui n'est pas venue, jamais pourquoi. Aucune
 * constante, aucun antécédent, aucun groupe sanguin ne remonte ici.
 */
app.get('/api/relais/:relaisId/patients', route(async (req, res) => {
  const groupe = await groupeDuRelais(req.params.relaisId);
  if (!groupe) return res.status(404).json({ error: 'Relais introuvable.' });
  res.json(groupe);
}));

/** F-31 — Rattacher une patiente à un relais. */
app.post('/api/relais/:relaisId/patients', route(async (req, res) => {
  const { patient_code, clinic_id, worker_id, village } = req.body;

  const relais = await db.one(
    "SELECT id, full_name FROM health_workers WHERE id = $1 AND role = 'relais'",
    [req.params.relaisId],
  );
  if (!relais) return res.status(404).json({ error: 'Relais introuvable.' });

  const patient = await db.one(
    'SELECT id, first_name, last_name, village FROM patients WHERE patient_code = $1',
    [normaliserCode(patient_code)],
  );
  if (!patient) return res.status(404).json({ error: 'Dossier introuvable.' });

  const deja = await db.one(
    "SELECT 1 FROM relais_links WHERE relais_id = $1 AND patient_id = $2 AND status = 'actif'",
    [relais.id, patient.id],
  );
  if (deja) return res.status(409).json({ error: 'Cette patiente est déjà suivie par ce relais.' });

  const lien = await db.one(
    `INSERT INTO relais_links (relais_id, patient_id, village)
     VALUES ($1,$2,$3) RETURNING *`,
    [relais.id, patient.id, village || patient.village || null],
  );

  await audit(clinic_id, worker_id, patient.id, 'rattachement_relais', 'normal', {
    relais: relais.full_name,
  });

  res.status(201).json(lien);
}));

/** Retirer une patiente d'un groupe. Le lien est clos, jamais supprimé. */
app.delete('/api/relais/:relaisId/patients/:code', route(async (req, res) => {
  const { clinic_id, worker_id } = req.query;

  const patient = await db.one(
    'SELECT id FROM patients WHERE patient_code = $1',
    [normaliserCode(req.params.code)],
  );
  if (!patient) return res.status(404).json({ error: 'Dossier introuvable.' });

  await db.query(
    `UPDATE relais_links SET status = 'termine', ended_at = now()
      WHERE relais_id = $1 AND patient_id = $2 AND status = 'actif'`,
    [req.params.relaisId, patient.id],
  );

  await audit(clinic_id, worker_id, patient.id, 'retrait_relais');
  res.json({ ok: true });
}));

/**
 * F-33 — Signalement d'une femme perdue de vue.
 *
 * Le relais est souvent la seule à savoir qu'une femme a cessé de venir.
 * Le signalement met la grossesse en « perdue_de_vue » et inscrit un
 * événement au journal : la structure voit la même chose qu'elle.
 */
app.post('/api/patients/:code/lost', route(async (req, res) => {
  const { clinic_id, worker_id, motif } = req.body;

  const patient = await db.one(
    'SELECT id, first_name FROM patients WHERE patient_code = $1',
    [normaliserCode(req.params.code)],
  );
  if (!patient) return res.status(404).json({ error: 'Dossier introuvable.' });

  const grossesse = await db.one(
    "SELECT id FROM pregnancies WHERE patient_id = $1 AND status = 'en_cours'",
    [patient.id],
  );
  if (grossesse) {
    await db.query(
      "UPDATE pregnancies SET status = 'perdue_de_vue' WHERE id = $1",
      [grossesse.id],
    );
  }

  await ecrireEvenement({
    patientId: patient.id,
    pregnancyId: grossesse?.id || null,
    eventType: 'note',
    payload: {
      signalement: 'perdue_de_vue',
      observations: motif?.trim() || 'Signalée perdue de vue par le relais communautaire',
    },
    occurredAt: new Date().toISOString(),
    clinicId: clinic_id,
    workerId: worker_id,
  });

  await audit(clinic_id, worker_id, patient.id, 'signalement_perdue_de_vue', 'normal', {
    motif: motif?.trim() || null,
  });

  res.json({ signalee: true, patient: patient.first_name });
}));

/**
 * F-34 — Enregistrement d'une visite à domicile.
 *
 * Une visite est un acte, pas une note de passage : elle entre au journal
 * clinique, chaînée comme le reste, et signée par le relais qui l'a faite.
 */
app.post('/api/patients/:code/home-visit', route(async (req, res) => {
  const { clinic_id, worker_id, observations, revue, occurred_at } = req.body;

  const patient = await db.one(
    'SELECT id FROM patients WHERE patient_code = $1',
    [normaliserCode(req.params.code)],
  );
  if (!patient) return res.status(404).json({ error: 'Dossier introuvable.' });

  const evenement = await ecrireEvenement({
    patientId: patient.id,
    eventType: 'visite_domicile',
    payload: {
      revue: revue !== false,
      observations: observations?.trim() || undefined,
    },
    occurredAt: occurred_at || new Date().toISOString(),
    clinicId: clinic_id,
    workerId: worker_id,
  });

  // Retrouvée : la grossesse reprend son cours.
  if (revue !== false) {
    await db.query(
      "UPDATE pregnancies SET status = 'en_cours' WHERE patient_id = $1 AND status = 'perdue_de_vue'",
      [patient.id],
    );
  }

  await audit(clinic_id, worker_id, patient.id, 'visite_domicile');
  res.status(201).json(evenement);
}));

// ============================================================ ÉTAPE E
// Synchronisation hors ligne (F-17, NF-03, NF-04, section 15).
//
// Pourquoi il n'y a jamais de conflit : parce qu'on n'écrase rien. La
// structure A ajoute sa consultation du 14 août, la structure B ajoute la
// sienne du 21. Le serveur reçoit deux lignes distinctes et les range par
// date. Il n'y a rien à arbitrer — c'est le principe P2 qui paie ici.

/**
 * Remontée des événements créés hors ligne.
 *
 * Chaque événement porte un identifiant généré par le client. La route est
 * donc **idempotente** : renvoyer deux fois le même lot ne crée pas de
 * doublon. C'est indispensable — une file de synchronisation qui repart
 * après une coupure ne sait pas toujours ce qui est déjà passé.
 */
app.post('/api/sync/push', route(async (req, res) => {
  const { clinic_id, worker_id, evenements } = req.body;

  if (!Array.isArray(evenements)) {
    return res.status(400).json({ error: 'Aucun événement à synchroniser.' });
  }

  const acceptes = [];
  const rejetes = [];
  const deja = [];

  for (const ev of evenements) {
    try {
      if (!ev.id || !ev.patient_code || !ev.event_type) {
        rejetes.push({ id: ev.id || null, raison: 'événement incomplet' });
        continue;
      }

      const existant = await db.one('SELECT 1 FROM clinical_events WHERE id = $1', [ev.id]);
      if (existant) { deja.push(ev.id); continue; }

      const patient = await db.one(
        'SELECT id FROM patients WHERE patient_code = $1',
        [normaliserCode(ev.patient_code)],
      );
      if (!patient) {
        rejetes.push({ id: ev.id, raison: 'dossier introuvable' });
        continue;
      }

      const acces = await hasAccess(patient.id, ev.clinic_id || clinic_id, ev.session_id);
      if (!peutEcrire(acces)) {
        rejetes.push({ id: ev.id, raison: 'autorisation absente ou expirée' });
        continue;
      }

      // Le chaînage se calcule à l'arrivée, dans l'ordre de réception. Il
      // enregistre l'ordre d'enregistrement, pas l'ordre des soins — et
      // occurred_at conserve la date réelle de l'acte.
      await ecrireEvenement({
        id: ev.id,
        patientId: patient.id,
        eventType: ev.event_type,
        payload: ev.payload || {},
        occurredAt: ev.occurred_at,
        clinicId: ev.clinic_id || clinic_id,
        workerId: ev.worker_id || worker_id,
      });

      await audit(ev.clinic_id || clinic_id, ev.worker_id || worker_id, patient.id,
        'ecriture', 'normal', { event_type: ev.event_type, hors_ligne: true });

      acceptes.push(ev.id);
    } catch (err) {
      rejetes.push({ id: ev.id || null, raison: err.message });
    }
  }

  res.json({ acceptes, deja_recus: deja, rejetes, recu_le: new Date().toISOString() });
}));

/**
 * Récupération des nouveautés depuis la dernière synchronisation.
 *
 * Une structure ne reçoit que ses propres patientes et celles qu'elle a
 * consultées récemment. Elle ne détient jamais toute la base nationale
 * (section 15.1).
 */
app.get('/api/sync/pull', route(async (req, res) => {
  const { clinic_id, since } = req.query;
  if (!clinic_id) return res.status(400).json({ error: 'Structure manquante.' });

  const depuis = since ? new Date(since) : new Date(0);

  const { rows: patients } = await db.query(
    `SELECT DISTINCT p.*
       FROM patients p
       LEFT JOIN patient_clinic_links l ON l.patient_id = p.id AND l.status = 'active'
       LEFT JOIN access_sessions s ON s.patient_id = p.id AND s.clinic_id = $1
                                  AND s.status = 'active' AND s.expires_at > now()
      WHERE l.clinic_id = $1 OR s.id IS NOT NULL`,
    [clinic_id],
  );

  const ids = patients.map((p) => p.id);
  let evenements = [];
  if (ids.length) {
    const { rows } = await db.query(
      `SELECT e.*, c.name AS clinic_name, w.full_name AS worker_name
         FROM clinical_events e
         JOIN clinics c ON c.id = e.clinic_id
         JOIN health_workers w ON w.id = e.worker_id
        WHERE e.patient_id = ANY($1) AND e.recorded_at > $2
        ORDER BY e.recorded_at ASC`,
      [ids, depuis],
    );
    evenements = rows;
  }

  res.json({
    patients,
    evenements,
    synchronise_le: new Date().toISOString(),
  });
}));

// ------------------------------------------- accouchement et enfants (F-11)

/**
 * Enregistrement d'un accouchement.
 *
 * Trois choses se produisent d'un coup, et la troisième est la plus
 * importante : la grossesse se clôt, un événement d'accouchement s'inscrit
 * au journal de la mère, et l'enfant reçoit **son propre dossier patient**,
 * avec son propre code. Il n'est pas une annexe du dossier maternel : il
 * poursuit sa vie avec la même portabilité, le même QR, la même fiche
 * d'urgence. Le modèle n'a aucun cas particulier pour lui.
 */
app.post('/api/patients/:code/deliveries', route(async (req, res) => {
  const {
    clinic_id, worker_id, session_id,
    prenom, sexe, birth_date, birth_weight_g, observations,
  } = req.body;

  const mere = await db.one('SELECT * FROM patients WHERE patient_code = $1', [req.params.code]);
  if (!mere) return res.status(404).json({ error: 'Dossier introuvable.' });

  const acces = await hasAccess(mere.id, clinic_id, session_id);
  if (!peutEcrire(acces)) {
    return res.status(403).json({ error: "Cette session n'autorise pas l'écriture." });
  }
  if (!prenom?.trim()) return res.status(400).json({ error: "Le prénom de l'enfant est obligatoire." });
  if (!birth_date) return res.status(400).json({ error: 'La date de naissance est obligatoire.' });

  const grossesse = await db.one(
    "SELECT * FROM pregnancies WHERE patient_id = $1 AND status = 'en_cours'",
    [mere.id],
  );

  // 1. Le dossier propre de l'enfant.
  let code;
  for (let essai = 0; essai < 12; essai++) {
    const candidat = generatePatientCode();
    if (!(await db.one('SELECT 1 FROM patients WHERE patient_code = $1', [candidat]))) {
      code = candidat; break;
    }
  }
  if (!code) return res.status(500).json({ error: 'Impossible de générer un code patient. Réessayez.' });

  const dossierEnfant = await db.one(
    `INSERT INTO patients
       (patient_code, first_name, last_name, birth_date, sex, village, commune, district,
        primary_phone, created_by_clinic)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [
      code, prenom.trim(), mere.last_name, birth_date, (sexe || 'F').toUpperCase().slice(0, 1),
      mere.village, mere.commune, mere.district, mere.primary_phone, clinic_id,
    ],
  );

  await db.query(
    `INSERT INTO patient_clinic_links (patient_id, clinic_id, link_type, status)
     VALUES ($1,$2,'principale','active')`,
    [dossierEnfant.id, clinic_id],
  );

  // 2. Le lien mere-enfant.
  const enfant = await db.one(
    `INSERT INTO children
       (patient_id, mother_id, pregnancy_id, birth_date, birth_weight_g, birth_place)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [dossierEnfant.id, mere.id, grossesse?.id || null, birth_date, birth_weight_g || null, clinic_id],
  );

  // 3. L'accouchement au journal de la mere, chaine comme tout le reste.
  await ecrireEvenement({
    patientId: mere.id,
    pregnancyId: grossesse?.id || null,
    eventType: 'accouchement',
    payload: {
      enfant_code: code,
      enfant_prenom: prenom.trim(),
      sexe: (sexe || 'F').toUpperCase().slice(0, 1),
      poids_naissance_g: birth_weight_g || undefined,
      observations: observations?.trim() || undefined,
    },
    occurredAt: birth_date,
    clinicId: clinic_id,
    workerId: worker_id,
  });

  // 4. La grossesse se clot.
  if (grossesse) {
    await db.query(
      "UPDATE pregnancies SET status = 'accouchee', outcome_date = $2 WHERE id = $1",
      [grossesse.id, birth_date],
    );
  }

  await audit(clinic_id, worker_id, mere.id, 'accouchement', 'normal', { enfant_code: code });

  res.status(201).json({
    enfant: dossierEnfant,
    lien: enfant,
    calendrier: await calendrierEnfant(enfant.id),
  });
}));

/** Enfants d'une patiente, avec leur calendrier vaccinal. */
app.get('/api/patients/:code/children', route(async (req, res) => {
  const { clinic_id, session_id } = req.query;

  const mere = await db.one('SELECT id FROM patients WHERE patient_code = $1', [req.params.code]);
  if (!mere) return res.status(404).json({ error: 'Dossier introuvable.' });

  const acces = await hasAccess(mere.id, clinic_id, session_id);
  if (!peutLireLeDossier(acces)) {
    return res.status(403).json({ error: 'Autorisation de la patiente requise.' });
  }

  res.json(await enfantsDe(mere.id));
}));

// --------------------------------------------- calendrier vaccinal (F-12)

/** Calendrier vaccinal d'un enfant, par son code patient. */
app.get('/api/children/:code/vaccinations', route(async (req, res) => {
  const { clinic_id, session_id } = req.query;

  const dossier = await db.one('SELECT id FROM patients WHERE patient_code = $1', [req.params.code]);
  if (!dossier) return res.status(404).json({ error: 'Dossier introuvable.' });

  const acces = await hasAccess(dossier.id, clinic_id, session_id);
  if (!peutLireLeDossier(acces)) {
    return res.status(403).json({ error: 'Autorisation requise.' });
  }

  const enfant = await db.one('SELECT id FROM children WHERE patient_id = $1', [dossier.id]);
  if (!enfant) return res.status(404).json({ error: "Ce dossier n'est pas celui d'un enfant." });

  res.json(await calendrierEnfant(enfant.id));
}));

/** Enregistrement d'une dose (F-12). */
app.post('/api/children/:code/vaccinations', route(async (req, res) => {
  const { clinic_id, worker_id, session_id, vaccine_code, dose_number, occurred_at, lot } = req.body;

  const dossier = await db.one('SELECT id FROM patients WHERE patient_code = $1', [req.params.code]);
  if (!dossier) return res.status(404).json({ error: 'Dossier introuvable.' });

  const acces = await hasAccess(dossier.id, clinic_id, session_id);
  if (!peutEcrire(acces)) {
    return res.status(403).json({ error: "Cette session n'autorise pas l'écriture." });
  }

  const regle = await db.one(
    `SELECT * FROM vaccine_rules
      WHERE vaccine_code = $1 AND dose_number = $2 AND is_active = TRUE LIMIT 1`,
    [vaccine_code, dose_number],
  );
  if (!regle) return res.status(400).json({ error: 'Vaccin ou dose inconnu du calendrier.' });

  const enfant = await db.one('SELECT id FROM children WHERE patient_id = $1', [dossier.id]);

  const evenement = await ecrireEvenement({
    patientId: dossier.id,
    childId: enfant?.id || null,
    eventType: 'vaccination',
    payload: {
      vaccine_code: regle.vaccine_code,
      dose_number: regle.dose_number,
      libelle: regle.label_fr,
      lot: lot?.trim() || undefined,
    },
    occurredAt: occurred_at,
    clinicId: clinic_id,
    workerId: worker_id,
  });

  await audit(clinic_id, worker_id, dossier.id, 'ecriture', 'normal', { event_type: 'vaccination' });

  res.status(201).json({
    evenement,
    calendrier: enfant ? await calendrierEnfant(enfant.id) : null,
  });
}));

/** Rappel d'échéance vaccinale — le modèle VACCIN_DU, enfin utilisé. */
app.post('/api/children/:code/vaccinations/remind', route(async (req, res) => {
  const { clinic_id, worker_id } = req.body;

  const dossier = await db.one(
    'SELECT id, first_name, primary_phone FROM patients WHERE patient_code = $1',
    [req.params.code],
  );
  if (!dossier) return res.status(404).json({ error: 'Dossier introuvable.' });
  if (!dossier.primary_phone) {
    return res.status(400).json({ error: 'Aucun numéro de téléphone sur ce dossier.' });
  }

  const enfant = await db.one('SELECT id FROM children WHERE patient_id = $1', [dossier.id]);
  if (!enfant) return res.status(404).json({ error: "Ce dossier n'est pas celui d'un enfant." });

  const calendrier = await calendrierEnfant(enfant.id);
  const echeance = prochaineEcheance(calendrier);
  if (!echeance) return res.status(400).json({ error: 'Aucune échéance vaccinale à rappeler.' });

  // Deux modeles, parce qu'une dose en retard n'appelle pas la meme phrase
  // qu'une dose a venir.
  const modele = echeance.statut === 'en_retard' ? 'VACCIN_RETARD' : 'VACCIN_DU';

  const message = await sendSms(
    dossier.primary_phone,
    composer(modele, {
      vaccin: echeance.vaccine_code,
      dose: echeance.dose_number,
      enfant: dossier.first_name,
      avant: echeance.date_limite,
    }),
    modele,
  );

  await audit(clinic_id, worker_id, dossier.id, 'rappel_vaccinal', 'normal', {
    vaccin: `${echeance.vaccine_code} ${echeance.dose_number}`,
  });

  res.json({ envoye: true, echeance, message });
}));

// -------------------------------------------------------- QR du carnet (§12)

/**
 * Charge utile signée du QR (F-02, F-16).
 *
 * Exige un droit de lecture : le QR contient les informations vitales, il ne
 * s'imprime pas pour n'importe qui. Mais une fois imprimé, il se lit sans
 * serveur — c'est tout son intérêt.
 */
app.get('/api/patients/:code/qr', route(async (req, res) => {
  const { clinic_id, worker_id, session_id } = req.query;

  const patient = await db.one('SELECT id FROM patients WHERE patient_code = $1', [req.params.code]);
  if (!patient) return res.status(404).json({ error: 'Dossier introuvable.' });

  const acces = await hasAccess(patient.id, clinic_id, session_id);
  if (!peutLireLeDossier(acces)) {
    return res.status(403).json({ error: 'Autorisation de la patiente requise.' });
  }

  await audit(clinic_id, worker_id, patient.id, 'impression_carnet', 'normal', null);
  res.json(await chargeCarnet(patient.id));
}));

/**
 * Clé publique de vérification.
 *
 * Route ouverte, et c'est normal : une clé publique se publie. Chaque poste
 * clinique la récupère une fois, puis vérifie les QR hors ligne, sans
 * jamais rappeler le serveur.
 */
app.get('/api/qr/public-key', route(async (_req, res) => {
  res.json({ cle_publique: clePublique, algorithme: 'Ed25519' });
}));

// ------------------------------------------------------------------- USSD

/**
 * Webhook USSD.
 *
 * C'est la route qu'appellera la passerelle operateur en production. Le
 * simulateur du panneau telephone appelle exactement la meme : seule la
 * passerelle est absente, pas le systeme.
 */
app.post('/api/ussd', route(async (req, res) => {
  const { phone, text } = req.body;
  const reponse = await handleUssd({ phone, text });

  if (reponse.text.length > LIMITE_ECRAN) {
    console.warn(`Ecran USSD trop long : ${reponse.text.length} caracteres`);
  }
  res.json(reponse);
}));

// -------------------------------------------------------------------- SMS

/**
 * Numeros presents en base, avec leurs proprietaires.
 *
 * Alimente le selecteur du panneau telephone. Les numeros ne sont pas ecrits
 * en dur : basculer sur un numero qui ne porte qu'un seul dossier prouve au
 * jury que l'ecran de desambiguisation vient des donnees, pas d'une mise
 * en scene.
 */
app.get('/api/phones', route(async (_req, res) => {
  const { rows } = await db.query(
    `SELECT ph.phone,
            array_agg(p.first_name ORDER BY p.first_name) AS proprietaires
       FROM patient_phones ph
       JOIN patients p ON p.id = ph.patient_id
      GROUP BY ph.phone
      ORDER BY ph.phone`,
  );
  res.json(rows);
}));

/** Messages d'un numero, lus par le panneau telephone. */
app.get('/api/messages', route(async (req, res) => {
  const { phone } = req.query;
  const { rows } = await db.query(
    `SELECT id, phone, body, template, sent_at FROM messages
      WHERE ($1::text IS NULL OR phone = $1)
      ORDER BY sent_at DESC LIMIT 30`,
    [phone || null],
  );
  res.json(rows);
}));

// ------------------------------------------------------------- rendez-vous

app.post('/api/appointments', route(async (req, res) => {
  const { clinic_id, patient_code, appointment_type, scheduled_at } = req.body;

  const patient = await db.one('SELECT id FROM patients WHERE patient_code = $1', [patient_code]);
  if (!patient) return res.status(404).json({ error: 'Dossier introuvable.' });
  if (!scheduled_at) return res.status(400).json({ error: 'La date du rendez-vous est obligatoire.' });

  const rdv = await db.one(
    `INSERT INTO appointments (patient_id, clinic_id, appointment_type, scheduled_at, status)
     VALUES ($1,$2,$3,$4,'planifie') RETURNING *`,
    [patient.id, clinic_id, appointment_type || 'cpn', scheduled_at],
  );

  res.status(201).json(rdv);
}));

/**
 * Envoi manuel d'un rappel — scene 3.
 *
 * En production, l'ordonnanceur emet les rappels trois jours avant puis la
 * veille (RG-13). Pour la demonstration, le presentateur declenche l'envoi
 * a la seconde ou il le decide : le SMS tombe pendant qu'il parle, et non
 * dix minutes plus tot ou jamais.
 */
app.post('/api/appointments/:id/remind', route(async (req, res) => {
  const { modele = 'RDV_J3' } = req.body || {};

  if (!['RDV_J3', 'RDV_J1'].includes(modele)) {
    return res.status(400).json({ error: 'Modèle de rappel inconnu.' });
  }

  const rdv = await db.one(
    `SELECT a.id, a.scheduled_at, a.patient_id,
            c.name AS clinic_name,
            p.primary_phone, p.first_name
       FROM appointments a
       JOIN clinics c ON c.id = a.clinic_id
       JOIN patients p ON p.id = a.patient_id
      WHERE a.id = $1`,
    [req.params.id],
  );
  if (!rdv) return res.status(404).json({ error: 'Rendez-vous introuvable.' });
  if (!rdv.primary_phone) {
    return res.status(400).json({ error: 'Aucun numéro de téléphone sur ce dossier.' });
  }

  const corps = composer(modele, { quand: rdv.scheduled_at, structure: rdv.clinic_name });
  const message = await sendSms(rdv.primary_phone, corps, modele);

  // F-32 — Le relais reçoit l'alerte à la place de la femme qu'elle suit.
  // C'est le cœur du rôle : beaucoup de femmes ne lisent pas, ou n'ont pas
  // le téléphone en main. Le relais, elle, passera la voir.
  const relais = await relaisDeLaPatiente(rdv.patient_id);
  let relaye = null;
  if (relais?.phone) {
    relaye = await sendSms(
      relais.phone,
      composer('RELAIS_RAPPEL', {
        femme: rdv.first_name,
        quand: rdv.scheduled_at,
        structure: rdv.clinic_name,
      }),
      'RELAIS_RAPPEL',
    );
  }

  res.json({
    envoye: true,
    destinataire: rdv.primary_phone,
    message,
    relais: relais ? { nom: relais.full_name, message: relaye } : null,
  });
}));

// ------------------------------------------------------------------ divers

app.get('/api/health', route(async (_req, res) => {
  res.json({ ok: true, driver: await db.driverName() });
}));

/**
 * Rechargement du jeu de demonstration, serveur en marche.
 *
 * Route de prototype, appelee par `npm run db:reset`. Elle existe parce que
 * PGlite est mono-processus : pendant que le serveur tourne, c'est lui, et
 * lui seul, qui doit toucher la base.
 */
app.post('/api/admin/reset', route(async (_req, res) => {
  const resume = await rechargerJeuDeDonnees();
  console.log(`Jeu de donnees recharge — Aicha a ${resume.terme_aicha} SA`);
  res.json(resume);
}));

/**
 * En production, le serveur sert aussi l'interface construite.
 *
 * En développement, Vite sert l'interface sur son propre port et relaie /api
 * ici : deux processus, rechargement à chaud, rien à changer. Une fois en
 * ligne, il n'y a plus de Vite — et la plupart des hébergeurs abordables ne
 * font tourner qu'UN service. Express sert donc `dist/` lui-même.
 *
 * Le repli sur index.html doit venir APRÈS toutes les routes d'API : sans
 * cela, une URL /api inconnue renverrait la page HTML au lieu d'un 404, et le
 * client afficherait « Unexpected token < » au lieu d'une erreur lisible.
 */
const DIST = path.join(HERE, '..', 'dist');

// Une route d'API inconnue doit répondre en JSON, comme toutes les autres.
// Sans cela le client reçoit la page d'erreur HTML d'Express et affiche
// « Unexpected token < » — un message anglais et incompréhensible, exactement
// ce que le reste du produit s'applique à éviter.
app.use('/api', (_req, res) => {
  res.status(404).json({ error: "Cette adresse n'existe pas sur le serveur." });
});

if (existsSync(DIST)) {
  app.use(express.static(DIST));

  app.get(/^(?!\/api\/).*/, (_req, res) => {
    res.sendFile(path.join(DIST, 'index.html'));
  });
}

/**
 * Amorçage d'une base vierge.
 *
 * Sur un serveur neuf — un hébergeur au premier déploiement, un poste où le
 * dossier de données n'existe pas encore — la base ne contient aucune table.
 * Sans cette amorce, l'application répondrait 500 à chaque requête et la
 * première visite tomberait sur un produit cassé.
 *
 * Le test porte sur l'ABSENCE de la table, jamais sur son contenu : une base
 * déjà installée mais momentanément vide ne doit pas être réécrite. C'est la
 * différence entre installer et écraser.
 */
async function amorcerSiBaseVierge() {
  const installee = await db.one(
    "SELECT to_regclass('public.patients') IS NOT NULL AS oui",
  );
  if (installee?.oui) return false;

  console.log('Base vierge détectée — installation du schéma et du jeu de démonstration…');
  const resume = await rechargerJeuDeDonnees();
  console.log(`Installée : ${resume.patientes} patientes, ${resume.soignants} soignants.`);
  return true;
}

app.listen(PORT, async () => {
  const driver = await db.driverName();
  try {
    await amorcerSiBaseVierge();
  } catch (err) {
    // On démarre quand même : un serveur qui répond et signale son problème
    // vaut mieux qu'un serveur qui refuse de se lancer sans dire pourquoi.
    console.error(`Amorçage impossible : ${err.message}`);
  }
  const interfaceServie = existsSync(DIST) ? ' + interface' : '';
  console.log(`\nSamaSante API${interfaceServie} — port ${PORT} (pilote : ${driver})\n`);
});
