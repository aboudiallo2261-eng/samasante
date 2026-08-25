// Vérification du QR côté poste clinique, hors ligne.
//
// La clé publique est récupérée une fois puis gardée. Ensuite, aucune requête
// n'est nécessaire : c'est exactement le cas d'usage du principe P5 — ni
// Internet, ni GSM, juste un carnet papier et un appareil qui sait lire.

import nacl from 'tweetnacl';
import api from './api.js';

const CLE_STOCKEE = 'samasante.cle-publique-qr';

/** Six mois : au-delà, les informations du carnet ont pu changer. */
export const PEREMPTION_JOURS = 182;

/**
 * Clé publique de vérification.
 * Tentée depuis le serveur, puis conservée pour les lectures hors ligne.
 */
export async function clePublique() {
  try {
    const { cle_publique } = await api.clePubliqueQr();
    localStorage.setItem(CLE_STOCKEE, cle_publique);
    return cle_publique;
  } catch {
    return localStorage.getItem(CLE_STOCKEE);
  }
}

/** Sérialisation canonique — doit correspondre exactement à celle du serveur. */
function canonique(valeur) {
  if (valeur === null || typeof valeur !== 'object') return JSON.stringify(valeur);
  if (Array.isArray(valeur)) return `[${valeur.map(canonique).join(',')}]`;
  return `{${Object.keys(valeur).sort()
    .map((k) => `${JSON.stringify(k)}:${canonique(valeur[k])}`).join(',')}}`;
}

const base64VersOctets = (b64) =>
  Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/**
 * Vérifie une charge scannée.
 *
 * RG-17 : une signature invalide déclenche un avertissement visible, mais ne
 * bloque JAMAIS la lecture. Un carnet légitime peut avoir été régénéré avec
 * une autre clé, et refuser d'afficher une fiche vitale en urgence serait
 * un remède pire que le mal.
 */
export function verifier(chargeSignee, cleBase64) {
  const { sig, ...charge } = chargeSignee || {};
  if (!sig) return { valide: false, raison: 'Ce QR ne porte aucune signature.' };
  if (!cleBase64) return { valide: false, raison: 'Clé publique indisponible sur ce poste.' };

  try {
    const octets = new TextEncoder().encode(canonique(charge));
    const valide = nacl.sign.detached.verify(
      octets,
      base64VersOctets(sig),
      base64VersOctets(cleBase64),
    );
    return valide
      ? { valide: true, raison: null }
      : { valide: false, raison: 'La signature ne correspond pas au contenu.' };
  } catch {
    return { valide: false, raison: 'Signature illisible.' };
  }
}

/** Âge du QR, pour la mention de péremption. */
export function anciennete(charge) {
  if (!charge?.d) return { jours: null, perime: false };
  const jours = Math.floor((Date.now() - new Date(charge.d).getTime()) / 86400000);
  return { jours, perime: jours > PEREMPTION_JOURS };
}

/** Lit une charge depuis le texte brut d'un QR. */
export function lireCharge(texte) {
  try {
    const charge = JSON.parse(texte);
    if (!charge || charge.v !== 1 || !charge.id) return null;
    return charge;
  } catch {
    return null;
  }
}
