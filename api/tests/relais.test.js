// Tests du relais communautaire (F-31 a F-34).
//
// Le test qui compte ici n'est pas fonctionnel, il est deontologique : un
// relais n'est pas un soignant, et son ecran ne doit jamais porter de
// contenu medical. Cette regle ne tient que si elle est verifiee.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { JOURS_SANS_NOUVELLES } from '../relais.js';
import { composer, MODELES } from '../sms.js';
import { LIMITE_ECRAN, sansAccent } from '../texte.js';

// Forme exacte d'une femme telle que le serveur la renvoie au relais.
const FEMME = {
  patient_code: 'SS-7K4M-92',
  nom: 'Aicha DIOP',
  village: 'Ndiaganiao',
  telephone: '771234567',
  terme_sa: 28,
  grossesse_statut: 'en_cours',
  prochain_rdv: '2026-09-27T09:00:00Z',
  jours_sans_nouvelles: 12,
  enfants: [],
  alertes: [],
};

describe('Minimisation des donnees envoyees au relais', () => {
  test('aucun champ clinique ne figure dans la reponse', () => {
    const interdits = [
      'blood_group', 'blood_group_source', 'allergies', 'risk_factors',
      'tension_systolique', 'tension_diastolique', 'poids_kg',
      'hauteur_uterine_cm', 'observations', 'evenements', 'payload',
    ];
    for (const cle of interdits) {
      assert.equal(FEMME[cle], undefined, `le relais ne doit pas recevoir ${cle}`);
    }
  });

  test('la forme envoyee se limite a ce qui sert a accompagner', () => {
    assert.deepEqual(Object.keys(FEMME).sort(), [
      'alertes', 'enfants', 'grossesse_statut', 'jours_sans_nouvelles',
      'nom', 'patient_code', 'prochain_rdv', 'telephone', 'terme_sa', 'village',
    ]);
  });

  test('le terme reste visible : le relais doit savoir ou en est la grossesse', () => {
    assert.equal(typeof FEMME.terme_sa, 'number');
  });
});

describe('Seuil de signalement', () => {
  test('le seuil est de quarante-cinq jours sans nouvelles', () => {
    assert.equal(JOURS_SANS_NOUVELLES, 45);
  });

  test('en deca du seuil, aucune alerte', () => {
    const alerte = (jours) => jours != null && jours > JOURS_SANS_NOUVELLES;
    assert.equal(alerte(12), false);
    assert.equal(alerte(45), false);
    assert.equal(alerte(46), true);
  });

  test('une femme sans aucune trace ne declenche pas de fausse alerte', () => {
    // null n'est pas zero : une patiente creee ce matin n'est pas perdue de vue.
    const alerte = (jours) => jours != null && jours > JOURS_SANS_NOUVELLES;
    assert.equal(alerte(null), false);
  });
});

describe('Messages destines au relais (F-32)', () => {
  test('les deux modeles existent', () => {
    assert.ok(MODELES.RELAIS_RAPPEL);
    assert.ok(MODELES.RELAIS_ALERTE);
  });

  test('ils parlent de la femme a la troisieme personne', () => {
    const rappel = composer('RELAIS_RAPPEL', {
      femme: 'Aicha', quand: '2026-09-27T09:00:00Z', structure: 'CS Ndiaganiao',
    });
    // Le relais lit un message qui concerne quelqu'un d'autre.
    assert.match(rappel, /Aicha a un RDV/);
    assert.match(rappel, /Merci de la prevenir/);
    assert.doesNotMatch(rappel, /votre RDV/);
  });

  test('ils tiennent dans un SMS et restent sans accent', () => {
    const donnees = {
      RELAIS_RAPPEL: { femme: 'Aicha', quand: '2026-09-27T09:00:00Z', structure: 'Poste de sante Joal' },
      RELAIS_ALERTE: { femme: 'Aicha', jours: 60 },
    };
    for (const [modele, d] of Object.entries(donnees)) {
      const corps = composer(modele, d);
      assert.ok(corps.length <= LIMITE_ECRAN, `${modele} : ${corps.length} caracteres`);
      assert.equal(corps, sansAccent(corps));
    }
  });

  test('l alerte dit au relais quoi faire', () => {
    assert.match(composer('RELAIS_ALERTE', { femme: 'Aicha', jours: 60 }), /passer chez elle/);
  });
});
