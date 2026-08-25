// Tests des modeles de SMS.
//
// Un SMS qui depasse 160 caracteres est facture double et peut arriver
// tronque ou dans le desordre. Un SMS accentue bascule en encodage UCS-2,
// ce qui divise sa longueur maximale par deux. Les deux se verifient ici.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { composer, MODELES } from '../sms.js';
import { LIMITE_ECRAN, sansAccent, verifierContraintes } from '../texte.js';

// Donnees plausibles, avec les noms de structure les plus longs du jeu d'essai.
const DONNEES = {
  RDV_J3:        { quand: '2026-09-25T09:00:00Z', structure: 'Poste de sante Joal' },
  RDV_J1:        { quand: '2026-09-25T09:00:00Z', structure: 'Poste de sante Joal' },
  VACCIN_DU:     { vaccin: 'PENTA', dose: '2', enfant: 'Moussa', avant: '2026-09-02T00:00:00Z' },
  VACCIN_RETARD: { vaccin: 'PENTA', dose: '2', enfant: 'Moussa', avant: '2026-09-02T00:00:00Z' },
  OTP_ACCES:     { code: '4821', structure: 'Poste de sante Joal' },
  ACCES_URGENCE: { structure: 'Poste de sante Joal', quand: '2026-08-21T14:32:00Z' },
  TRANSFERT:     { structure: 'Poste de sante Joal' },
  TRANSFERT_FAMILLE: { structure: 'Poste de sante Joal', enfants: 4 },
  RELAIS_RAPPEL: { femme: 'Aicha', quand: '2026-09-25T09:00:00Z', structure: 'Poste de sante Joal' },
  RELAIS_ALERTE: { femme: 'Aicha', jours: 60 },
};

describe('Modeles de SMS — contraintes de passerelle', () => {
  test('les dix modeles sont definis', () => {
    assert.deepEqual(Object.keys(MODELES).sort(), [
      'ACCES_URGENCE', 'OTP_ACCES', 'RDV_J1', 'RDV_J3',
      'RELAIS_ALERTE', 'RELAIS_RAPPEL',
      'TRANSFERT', 'TRANSFERT_FAMILLE', 'VACCIN_DU', 'VACCIN_RETARD',
    ]);
  });

  // Chaque modele doit etre exerce par les tests de longueur et d'accent qui
  // suivent : un modele ajoute sans jeu de donnees passerait au travers.
  test('chaque modele a un jeu de donnees de test', () => {
    assert.deepEqual(Object.keys(DONNEES).sort(), Object.keys(MODELES).sort());
  });

  test('aucun message ne depasse 160 caracteres', () => {
    for (const [modele, donnees] of Object.entries(DONNEES)) {
      const corps = composer(modele, donnees);
      assert.ok(
        corps.length <= LIMITE_ECRAN,
        `${modele} : ${corps.length} caracteres — ${corps}`,
      );
    }
  });

  test('aucun message ne contient de caractere accentue', () => {
    for (const [modele, donnees] of Object.entries(DONNEES)) {
      const corps = composer(modele, donnees);
      assert.equal(corps, sansAccent(corps), `accent dans ${modele} : ${corps}`);
    }
  });

  test('un nom de structure accentue ne casse pas le message', () => {
    // Une structure pourrait etre saisie « Poste de santé Joal ».
    const corps = composer('TRANSFERT', { structure: 'Poste de santé Joal' });
    assert.equal(corps, 'SamaSante: votre suivi est desormais rattache a Poste de sante Joal.');
  });

  test('un modele inconnu echoue franchement', () => {
    assert.throws(() => composer('MODELE_ABSENT', {}), /Modele de SMS inconnu/);
  });
});

describe('Contenu attendu des rappels', () => {
  test('le rappel a trois jours porte date, heure et structure (RG-13)', () => {
    const corps = composer('RDV_J3', DONNEES.RDV_J3);
    assert.match(corps, /25\/09/);
    assert.match(corps, /09h00/);
    assert.match(corps, /Poste de sante Joal/);
    assert.match(corps, /\*384#/);
  });

  test('le rappel de la veille annonce demain', () => {
    assert.match(composer('RDV_J1', DONNEES.RDV_J1), /demain/);
  });

  test("l'OTP porte le code et la structure demandeuse", () => {
    const corps = composer('OTP_ACCES', DONNEES.OTP_ACCES);
    assert.match(corps, /4821/);
    assert.match(corps, /Poste de sante Joal/);
  });
});

describe('Verification des contraintes', () => {
  test('detecte un texte trop long', () => {
    const resultat = verifierContraintes('a'.repeat(161));
    assert.equal(resultat.conforme, false);
    assert.equal(resultat.trop_long, true);
  });

  test('detecte un accent', () => {
    const resultat = verifierContraintes('rendez-vous prénatal');
    assert.equal(resultat.conforme, false);
    assert.equal(resultat.accents, true);
  });

  test('accepte un texte conforme', () => {
    assert.equal(verifierContraintes('SamaSante: RDV le 25/09.').conforme, true);
  });
});
