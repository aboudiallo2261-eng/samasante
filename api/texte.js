// Contraintes des canaux telephoniques, au meme endroit pour l'USSD et le SMS.
//
// Les deux canaux partagent les memes limites de passerelle. Les traiter
// separement, c'est se garantir qu'un jour l'un des deux derivera.

/** 160 caracteres, ecran USSD comme SMS simple. */
export const LIMITE_ECRAN = 160;

/**
 * Retire les diacritiques : « prenatale » et non « prenatale » accentue.
 *
 * Les passerelles ne garantissent pas les caracteres accentues. Un « e »
 * accentue s'affiche en charabia sur un telephone a touches, ou fait basculer
 * le message en encodage UCS-2, ce qui divise sa longueur maximale par deux.
 */
export function sansAccent(texte) {
  return String(texte).normalize('NFD').replace(/\p{M}/gu, '');
}

/** Verifie qu'un texte tient dans un ecran ou un SMS, sans accent. */
export function verifierContraintes(texte) {
  const propre = sansAccent(texte);
  return {
    conforme: propre === texte && texte.length <= LIMITE_ECRAN,
    accents: propre !== texte,
    longueur: texte.length,
    trop_long: texte.length > LIMITE_ECRAN,
  };
}
