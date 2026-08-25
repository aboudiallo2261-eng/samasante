// Authentification des soignants (F-01, F-19, section 13.5).
//
// Construite de facon ADDITIVE. Le cahier des charges du prototype remplace
// la connexion par un selecteur de soignant, et son erreur numero un est
// « commencer par l'authentification ». Ce module existe donc a cote de ce
// selecteur, jamais a sa place :
//
//   MODE_DEMO=true  (defaut) : le selecteur fonctionne, la connexion aussi.
//   MODE_DEMO=false          : le jeton devient obligatoire sur chaque route.
//
// Les cinq scenes de la demonstration ne dependent d'aucun jeton. Une
// authentification ajoutee a quinze jours d'une finale ne doit pas pouvoir
// casser ce qui marchait.

import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import db from './db.js';

/** Cout 12, comme l'exige la section 13.5. */
export const COUT_BCRYPT = 12;

/**
 * Longueur minimale d'un mot de passe.
 *
 * ATTENTION — VALEUR DE DEMONSTRATION.
 *
 * Quatre caracteres, pour que les mots de passe soient dictables et tapables
 * devant un jury sans faire perdre trente secondes. Ce n'est PAS une valeur
 * acceptable en production : un mot de passe de quatre chiffres se casse en
 * quelques secondes, et il protege ici des dossiers de sante.
 *
 * Avant toute mise en service reelle, remonter a 12 au minimum, et ajouter
 * une limitation du nombre de tentatives de connexion — que le prototype
 * n'implemente pas non plus.
 */
export const LONGUEUR_MIN_MOT_DE_PASSE = 4;

/** Jeton court, 8 heures, renouvelable (section 13.5). */
const DUREE_JETON = '8h';

const SECRET = process.env.JWT_SECRET
  || 'samasante-prototype-secret-a-remplacer-en-production';

export const MODE_DEMO = process.env.MODE_DEMO !== 'false';

export const hacher = (motDePasse) => bcrypt.hash(motDePasse, COUT_BCRYPT);
export const verifierMotDePasse = (clair, hash) => bcrypt.compare(clair, hash || '');

export function signer(soignant) {
  return jwt.sign(
    {
      worker_id: soignant.id,
      clinic_id: soignant.clinic_id,
      matricule: soignant.matricule,
      role: soignant.role,
    },
    SECRET,
    { expiresIn: DUREE_JETON },
  );
}

export function verifierJeton(jeton) {
  return jwt.verify(jeton, SECRET);
}

/**
 * Middleware d'identification.
 *
 * Quand un jeton est present, il FAIT AUTORITE : il ecrase le clinic_id et le
 * worker_id envoyes par le client. Sans cela, un soignant authentifie pourrait
 * agir au nom d'une autre structure en modifiant simplement son appel.
 *
 * L'identite est reinjectee la ou les routes existantes la lisent deja, ce qui
 * evite de toucher aux vingt routes ecrites avant ce module.
 */
export function authentifier(req, res, next) {
  const entete = req.headers.authorization;

  if (entete?.startsWith('Bearer ')) {
    try {
      const charge = verifierJeton(entete.slice(7));
      const cible = req.method === 'GET' || req.method === 'DELETE' ? req.query : req.body;
      if (cible && typeof cible === 'object') {
        cible.clinic_id = charge.clinic_id;
        cible.worker_id = charge.worker_id;
      }
      req.soignant = charge;
      return next();
    } catch (err) {
      const expire = err.name === 'TokenExpiredError';
      return res.status(401).json({
        error: expire
          ? 'Votre session a expiré. Reconnectez-vous.'
          : 'Session invalide. Reconnectez-vous.',
      });
    }
  }

  if (MODE_DEMO) return next();

  return res.status(401).json({ error: 'Connexion requise.' });
}

/** Restreint une route a certains roles. Sans jeton en mode demo, on laisse passer. */
export function exigerRole(...roles) {
  return (req, res, next) => {
    if (!req.soignant) {
      if (MODE_DEMO) return next();
      return res.status(401).json({ error: 'Connexion requise.' });
    }
    if (!roles.includes(req.soignant.role)) {
      return res.status(403).json({
        error: "Votre rôle ne permet pas cette action. Adressez-vous au responsable de la structure.",
      });
    }
    next();
  };
}

/** Verifie un couple matricule / mot de passe. Retourne le soignant ou null. */
export async function verifierIdentifiants(matricule, motDePasse) {
  const soignant = await db.one(
    `SELECT w.*, c.name AS clinic_name
       FROM health_workers w JOIN clinics c ON c.id = w.clinic_id
      WHERE upper(w.matricule) = upper($1)`,
    [String(matricule || '').trim()],
  );

  if (!soignant || !soignant.is_active) return null;
  if (!(await verifierMotDePasse(motDePasse, soignant.password_hash))) return null;

  return soignant;
}
