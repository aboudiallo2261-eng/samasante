// Chainage par empreinte du journal clinique (RG-02).
//
// Chaque evenement porte l'empreinte du precedent evenement du meme dossier.
// Le journal ne peut donc pas etre reecrit apres coup sans que la chaine se
// casse : on parle d'integrite, pas seulement d'attribution.

import crypto from 'node:crypto';

/**
 * Serialisation canonique : cles triees, recursivement.
 *
 * Indispensable. PostgreSQL ne conserve pas l'ordre des cles d'un JSONB :
 * il les reordonne par longueur puis par octet. Un hash calcule sur
 * JSON.stringify(payload) ne serait donc jamais revalidable apres un
 * aller-retour en base, et la chaine paraitrait cassee alors qu'elle est
 * intacte. On trie avant de hacher, des deux cotes.
 */
function canonical(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
}

/** Normalise un instant en ISO 8601, que la source soit Date ou texte. */
function isoInstant(value) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

/**
 * event_hash = SHA256(prev_hash + patient_id + event_type + payload
 *                     + occurred_at + worker_id)
 */
export function computeHash(prevHash, ev) {
  const base = [
    prevHash || 'GENESIS',
    ev.patient_id,
    ev.event_type,
    canonical(ev.payload),
    isoInstant(ev.occurred_at),
    ev.worker_id,
  ].join('|');
  return crypto.createHash('sha256').update(base).digest('hex');
}

/**
 * Verifie une chaine complete, du plus ancien au plus recent.
 * Retourne { valid, brokenAt } — brokenAt est l'id du premier evenement
 * dont l'empreinte ne correspond plus.
 */
export function verifyChain(events) {
  let prev = null;
  for (const ev of events) {
    const expected = computeHash(prev, {
      patient_id: ev.patient_id,
      event_type: ev.event_type,
      payload: ev.payload,
      occurred_at: ev.occurred_at,
      worker_id: ev.worker_id,
    });
    if (expected !== ev.event_hash) return { valid: false, brokenAt: ev.id };
    prev = ev.event_hash;
  }
  return { valid: true, brokenAt: null };
}
