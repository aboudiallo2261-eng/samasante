// Generation du code patient (RG-01).
//
// Format SS-XXXX-NN. XXXX est alphanumerique SANS les caracteres ambigus
// O, 0, I et 1, parce que le code doit rester dictable au telephone.
// NN est une cle de controle, qui permet de detecter une erreur de dictee.

// 32 caracteres : 24 lettres (sans I ni O) + 8 chiffres (sans 0 ni 1).
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function checkDigits(body) {
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    const value = ALPHABET.indexOf(body[i]);
    if (value < 0) throw new Error(`Caractere interdit dans un code patient : ${body[i]}`);
    sum += value * (i + 2);
  }
  return String(sum % 97).padStart(2, '0');
}

/** Genere un code patient du type SS-7K4M-92. */
export function generatePatientCode() {
  let body = '';
  for (let i = 0; i < 4; i++) {
    body += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  }
  return `SS-${body}-${checkDigits(body)}`;
}

/** Verifie le format et la cle de controle. */
export function isValidPatientCode(code) {
  const m = /^SS-([A-Z2-9]{4})-(\d{2})$/.exec(String(code || '').toUpperCase());
  if (!m) return false;
  try {
    return checkDigits(m[1]) === m[2];
  } catch {
    return false;
  }
}

/** Code d'un dossier provisoire cree en urgence (RG-18) : URG-2026-0412. */
export function generateProvisionalCode(sequence) {
  const year = new Date().getFullYear();
  return `URG-${year}-${String(sequence).padStart(4, '0')}`;
}
