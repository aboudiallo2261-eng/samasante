// Traductions des canaux téléphoniques (F-30, NF-08).
//
// NF-08 : toute chaîne affichée à l'utilisateur passe par un fichier de
// traduction. Aucune phrase en dur dans la machine à états.
//
// ══════════════════════════════════════════════════════════════════════════
//  AVERTISSEMENT — LE WOLOF CI-DESSOUS N'EST PAS VALIDÉ
//
//  Le cahier des charges est explicite : « la traduction doit être validée
//  par un locuteur, pas générée automatiquement ». C'est le point 8 de la
//  liste des vérifications externes, et il n'est pas fait.
//
//  Ces chaînes existent pour que le mécanisme soit démontrable et pour que
//  la structure du catalogue soit prête. Elles doivent être relues et
//  corrigées par un locuteur wolof avant tout usage réel. Le drapeau
//  `validee: false` remonte jusqu'à l'écran, qui le dit à la patiente.
//
//  CONTRAINTE À TRANSMETTRE AU TRADUCTEUR
//
//  L'orthographe wolof officielle emploie ñ, ë, ŋ, à. Aucun de ces
//  caractères ne passe sur un canal USSD : RG-14 impose l'ASCII pur, et une
//  passerelle qui rencontre un caractère hors ASCII bascule le message en
//  encodage UCS-2 — ce qui divise sa longueur maximale par deux — ou
//  l'affiche en charabia sur un téléphone à touches.
//
//  Le catalogue USSD doit donc être écrit en wolof translittéré :
//  la forme avec ñ devient « xamunu », « ñeent » devient « neent ». Ce n'est pas
//  une approximation de notre part, c'est la contrainte du canal — et le
//  locuteur qui relira doit la connaître avant de commencer. Un test
//  automatique refuse toute chaîne hors ASCII.
// ══════════════════════════════════════════════════════════════════════════

export const LANGUES = {
  fr: { code: 'fr', nom: 'Français', natif: 'Francais', validee: true },
  wo: { code: 'wo', nom: 'Wolof', natif: 'Wolof', validee: false },
};

export const CATALOGUE = {
  fr: {
    choisir_personne: 'Ce numero suit {n} personnes',
    menu_titre: 'SamaSante',
    menu_rdv: '1. Mon prochain RDV',
    menu_grossesse: '2. Ma grossesse',
    menu_vaccins: '3. Vaccins enfant',
    menu_code: '4. Mon code patient',
    menu_acces: '5. Qui a vu mon dossier',
    menu_langue: '6. Langue',

    rdv_titre: 'PROCHAIN RENDEZ-VOUS',
    rdv_type: 'Consultation prenatale',
    rdv_aucun: 'Aucun rendez-vous prevu. Contactez votre structure de sante.',
    rdv_confirmer: '1. Confirmer',
    rdv_reporter: '2. Demander un report',
    rdv_confirme: 'Merci. Votre presence est confirmee.',
    rdv_report_demande: 'Demande de report enregistree. Votre structure vous rappellera.',

    grossesse_titre: 'MA GROSSESSE',
    grossesse_terme: 'Terme: {sa} SA',
    grossesse_prevu: 'Accouchement prevu: {date}',
    grossesse_aucune: 'Aucune grossesse en cours.',

    vaccins_titre: 'VACCINS',
    vaccins_aucun_enfant: 'Aucun enfant enregistre sur ce dossier.',
    vaccins_avant: '{enfant}: {vaccin} {dose} avant le {date}',
    vaccins_a_jour: '{enfant}: a jour',
    vaccins_provisoire: 'Calendrier a confirmer avec votre structure.',

    code_titre: 'MON CODE PATIENT',
    code_conseil: 'Donnez ce code a votre structure de sante.',

    acces_titre: 'QUI A VU MON DOSSIER',
    acces_aucun: 'Aucun acces enregistre.',
    acces_ligne: '{date} {structure}',

    langue_titre: 'LANGUE',
    langue_choix: '1. Francais\n2. Wolof',
    langue_faite: 'Langue enregistree: {langue}',
    langue_provisoire: 'Traduction wolof provisoire, en cours de validation.',

    inconnu: 'Numero non reconnu. Rapprochez-vous de votre structure de sante.',
    invalide: 'Choix invalide.',
  },

  // TRADUCTION NON VALIDÉE — à faire relire par un locuteur wolof.
  wo: {
    choisir_personne: 'Numero bi ay topp {n} nit',
    menu_titre: 'SamaSante',
    menu_rdv: '1. Sama rendez-vous bi ci topp',
    menu_grossesse: '2. Sama biir',
    menu_vaccins: '3. Vaccin yu doom ji',
    menu_code: '4. Sama kod',
    menu_acces: '5. Kan moo seetlu sama dosye',
    menu_langue: '6. Kalaama',

    rdv_titre: 'RENDEZ-VOUS BI CI TOPP',
    rdv_type: 'Seetlu biir',
    rdv_aucun: 'Amul rendez-vous. Dem ci sa poste de sante.',
    rdv_confirmer: '1. Nangu',
    rdv_reporter: '2. Laaj beneen bes',
    rdv_confirme: 'Jerejef. Sa nangu bi dafa mel.',
    rdv_report_demande: 'Sa laaj bi dafa nekk. Poste bi dina la woo.',

    grossesse_titre: 'SAMA BIIR',
    grossesse_terme: 'Ayubes: {sa} SA',
    grossesse_prevu: 'Wallu bi: {date}',
    grossesse_aucune: 'Amuloo biir leegi.',

    vaccins_titre: 'VACCIN YI',
    vaccins_aucun_enfant: 'Amul doom ci dosye bi.',
    vaccins_avant: '{enfant}: {vaccin} {dose} bala {date}',
    vaccins_a_jour: '{enfant}: baax na',
    vaccins_provisoire: 'Kalandarie bi war naa nangu ci poste bi.',

    code_titre: 'SAMA KOD',
    code_conseil: 'Jox kod bi ci sa poste de sante.',

    acces_titre: 'KAN MOO SEETLU SAMA DOSYE',
    acces_aucun: 'Kenn seetluwul.',
    acces_ligne: '{date} {structure}',

    langue_titre: 'KALAAMA',
    langue_choix: '1. Francais\n2. Wolof',
    langue_faite: 'Kalaama bi dafa nekk: {langue}',
    langue_provisoire: 'Wolof bi dafa des a nangu.',

    inconnu: 'Numero bi xamunu ko. Dem ci sa poste de sante.',
    invalide: 'Tann bu baaxul.',
  },
};

/**
 * Traduit une clé, avec substitution de variables.
 * Retombe sur le français si la clé manque — jamais d'écran vide.
 */
export function t(langue, cle, variables = {}) {
  const catalogue = CATALOGUE[langue] || CATALOGUE.fr;
  const modele = catalogue[cle] ?? CATALOGUE.fr[cle] ?? cle;
  return String(modele).replace(/\{(\w+)\}/g, (_, nom) =>
    variables[nom] != null ? variables[nom] : `{${nom}}`);
}

/** Vrai si la langue demandée n'a pas encore été validée par un locuteur. */
export const traductionProvisoire = (langue) => LANGUES[langue]?.validee === false;

/** Les deux catalogues doivent porter exactement les mêmes clés. */
export function clesManquantes() {
  const reference = Object.keys(CATALOGUE.fr).sort();
  const manques = {};
  for (const [code, catalogue] of Object.entries(CATALOGUE)) {
    if (code === 'fr') continue;
    manques[code] = reference.filter((c) => !(c in catalogue));
  }
  return manques;
}
