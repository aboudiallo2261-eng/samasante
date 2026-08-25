// Les six modeles de SMS du prototype (section 11.3).
//
// Un modele est une fonction : le texte final depend de la structure, de la
// date, du code. Les ecrire ici plutot qu'a la volee dans les routes garantit
// qu'ils passent tous le meme controle de longueur et d'accents.
//
// Chaque modele devra exister en wolof avant le pilote, traduit par un
// locuteur et non par une machine. C'est le point 4 de la liste des
// verifications externes.

import { sansAccent } from './texte.js';

const CODE_COURT = '*384#';

const jour = (valeur) =>
  new Date(valeur).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });

const jourComplet = (valeur) =>
  new Date(valeur).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

const heure = (valeur) =>
  new Date(valeur)
    .toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    .replace(':', 'h');

export const MODELES = {
  /** Trois jours avant le rendez-vous (RG-13). */
  RDV_J3: ({ quand, structure }) =>
    `SamaSante: RDV le ${jour(quand)} a ${heure(quand)} a ${structure}. ` +
    `Tapez ${CODE_COURT} pour details.`,

  /** La veille du rendez-vous (RG-13). */
  RDV_J1: ({ quand, structure }) =>
    `SamaSante: rappel, votre RDV est demain ${heure(quand)} a ${structure}.`,

  /** Echeance vaccinale a venir. */
  VACCIN_DU: ({ vaccin, dose, enfant, avant }) =>
    `SamaSante: le vaccin ${vaccin} ${dose} de ${enfant} est a faire avant le ${jour(avant)}.`,

  /**
   * Echeance vaccinale depassee.
   *
   * Un modele a part, parce que « a faire avant le 03/06 » pour une dose deja
   * en retard ne veut rien dire. Une mere qui lit une date passee ne sait pas
   * si elle doit encore agir.
   */
  VACCIN_RETARD: ({ vaccin, dose, enfant, avant }) =>
    `SamaSante: le vaccin ${vaccin} ${dose} de ${enfant} est en retard depuis le ${jour(avant)}. ` +
    `Presentez-vous a votre structure de sante.`,

  /** Code a usage unique pour autoriser un acces (RG-05). */
  OTP_ACCES: ({ code, structure }) =>
    `SamaSante: code ${code}. ${structure} demande a consulter votre dossier. ` +
    `Ne communiquez ce code qu au soignant.`,

  /** Notification obligatoire apres un acces d'urgence (RG-08). */
  ACCES_URGENCE: ({ structure, quand }) =>
    `SamaSante: votre dossier a ete consulte en urgence par ${structure} ` +
    `le ${jour(quand)} a ${heure(quand)}.`,

  /** Changement de structure de rattachement. */
  TRANSFERT: ({ structure }) =>
    `SamaSante: votre suivi est desormais rattache a ${structure}.`,

  /**
   * Transfert emportant les dossiers des enfants mineurs.
   *
   * La mere doit savoir que le dossier de son enfant a bouge aussi : c'est un
   * dossier distinct du sien, et elle est la seule a pouvoir s'en apercevoir.
   * Le nombre est repris plutot que les prenoms — un SMS tient en 160
   * caracteres, et une fratrie de quatre ferait deborder le message.
   */
  TRANSFERT_FAMILLE: ({ structure, enfants }) =>
    `SamaSante: votre suivi et le dossier de ${enfants > 1 ? `vos ${enfants} enfants` : 'votre enfant'} `
    + `sont desormais rattaches a ${structure}.`,

  /**
   * Alerte au relais communautaire (F-32).
   *
   * Redigee a la troisieme personne : le relais lit un message qui concerne
   * quelqu'un d'autre, et doit comprendre en une ligne de qui il s'agit et
   * ce qu'on attend d'elle.
   */
  RELAIS_RAPPEL: ({ femme, quand, structure }) =>
    `SamaSante: ${femme} a un RDV le ${jour(quand)} a ${heure(quand)} a ${structure}. ` +
    `Merci de la prevenir.`,

  /** Alerte au relais quand une femme n'est plus vue. */
  RELAIS_ALERTE: ({ femme, jours }) =>
    `SamaSante: ${femme} n a pas ete vue depuis ${jours} jours. ` +
    `Merci de passer chez elle.`,
};

/**
 * Compose un message. Le retrait des accents est applique ici, une fois pour
 * toutes : un nom de structure saisi avec un accent ne doit pas pouvoir
 * casser un SMS.
 */
export function composer(modele, donnees) {
  const fabrique = MODELES[modele];
  if (!fabrique) throw new Error(`Modele de SMS inconnu : ${modele}`);
  return sansAccent(fabrique(donnees));
}

export { CODE_COURT, jourComplet };
