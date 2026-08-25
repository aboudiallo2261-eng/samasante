// Le QR code du carnet (section 12, principe P5).
//
// C'est le seul mecanisme qui fonctionne quand il n'y a NI Internet NI GSM.
// Un poste clinique embarque la cle publique, scanne le carnet papier, et
// verifie la signature localement. Aucun serveur n'est appele.
//
// Deux regles gouvernent ce fichier :
//
//   RG-16  Le QR ne contient QUE ce que le carnet papier imprime deja en
//          clair sur la page d'a cote. Jamais l'historique des consultations,
//          jamais les observations, jamais un statut serologique. Il n'ajoute
//          donc aucune fuite : il rend lisible par une machine ce qui l'est
//          deja par un oeil.
//
//   RG-17  Le contenu est signe. Une signature invalide affiche un
//          avertissement, mais NE BLOQUE PAS la lecture — un carnet legitime
//          peut avoir ete regenere avec une autre cle.

import nacl from 'tweetnacl';
import db from './db.js';
import { termeSA } from './services.js';

/** Un QR de plus de six mois porte une mention : les informations ont pu changer. */
export const PEREMPTION_JOURS = 182;

// Paire de cles Ed25519. En production elle vient de l'environnement ; le
// prototype en derive une, stable, a partir d'une graine de demonstration.
// Une cle privee ne doit jamais etre versionnee.
function paireDeCles() {
  const graineHex = process.env.QR_SEED
    || '53616d6153616e7465202d20646d6f6e73747261746f6e20736565642032303236';
  const graine = Uint8Array.from(
    graineHex.slice(0, 64).match(/.{2}/g).map((o) => parseInt(o, 16)),
  );
  return nacl.sign.keyPair.fromSeed(graine);
}

const CLES = paireDeCles();

/** Cle publique en base64. Embarquee par chaque poste clinique. */
export const clePublique = Buffer.from(CLES.publicKey).toString('base64');

/** Serialisation canonique : la signature doit porter sur des octets stables. */
function canonique(valeur) {
  if (valeur === null || typeof valeur !== 'object') return JSON.stringify(valeur);
  if (Array.isArray(valeur)) return `[${valeur.map(canonique).join(',')}]`;
  return `{${Object.keys(valeur).sort()
    .map((k) => `${JSON.stringify(k)}:${canonique(valeur[k])}`).join(',')}}`;
}

export function signerCharge(charge) {
  const octets = new TextEncoder().encode(canonique(charge));
  return Buffer.from(nacl.sign.detached(octets, CLES.secretKey)).toString('base64');
}

/**
 * Verifie une charge utile signee.
 * Fonctionne hors ligne : seule la cle publique est necessaire.
 */
export function verifierCharge(chargeSignee, publiqueBase64 = clePublique) {
  const { sig, ...charge } = chargeSignee;
  if (!sig) return { valide: false, raison: 'aucune signature' };

  try {
    const octets = new TextEncoder().encode(canonique(charge));
    const valide = nacl.sign.detached.verify(
      octets,
      Uint8Array.from(Buffer.from(sig, 'base64')),
      Uint8Array.from(Buffer.from(publiqueBase64, 'base64')),
    );
    return valide
      ? { valide: true, raison: null }
      : { valide: false, raison: 'signature ne correspond pas' };
  } catch {
    return { valide: false, raison: 'signature illisible' };
  }
}

/** Age du QR en jours, et peremption. */
export function ancienneteQr(charge) {
  if (!charge?.d) return { jours: null, perime: false };
  const jours = Math.floor((Date.now() - new Date(charge.d).getTime()) / 86400000);
  return { jours, perime: jours > PEREMPTION_JOURS };
}

/**
 * Construit la charge utile du carnet (section 12.1).
 *
 * Les cles sont volontairement courtes : un QR trop dense devient illisible
 * sur un carnet photocopie, et ces carnets le sont beaucoup.
 */
export async function chargeCarnet(patientId) {
  const p = await db.one('SELECT * FROM patients WHERE id = $1', [patientId]);
  if (!p) return null;

  const grossesse = await db.one(
    `SELECT * FROM pregnancies
      WHERE patient_id = $1 AND status = 'en_cours'
      ORDER BY estimated_due_date DESC LIMIT 1`,
    [patientId],
  );

  const rattachement = await db.one(
    `SELECT c.name FROM patient_clinic_links l
       JOIN clinics c ON c.id = l.clinic_id
      WHERE l.patient_id = $1 AND l.status = 'active' AND l.link_type = 'principale'`,
    [patientId],
  );

  const charge = {
    v: 1,
    id: p.patient_code,
    n: `${p.first_name} ${p.last_name[0]}.`,
    a: p.birth_date ? anneesRevolues(p.birth_date) : null,
    bg: p.blood_group || null,
    bgs: p.blood_group_source || null,
    al: p.allergies || null,
    gr: grossesse
      ? { sa: termeSA(grossesse.lmp_date), par: grossesse.gravidity || null }
      : null,
    at: grossesse?.risk_factors?.length ? grossesse.risk_factors : null,
    cl: rattachement?.name || null,
    tel: p.primary_phone || null,
    d: new Date().toISOString().slice(0, 10),
  };

  return { ...charge, sig: signerCharge(charge) };
}

function anneesRevolues(date) {
  const n = new Date(date);
  const now = new Date();
  let a = now.getFullYear() - n.getFullYear();
  const m = now.getMonth() - n.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < n.getDate())) a--;
  return a;
}
