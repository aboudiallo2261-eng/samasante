// Tests du calendrier vaccinal.
//
// Ces tests portent sur la MECANIQUE, jamais sur les dates elles-memes.
// Les dates viennent de la table vaccine_rules, et tant qu'elles ne sont pas
// validees par le Ministere, les figer dans un test reviendrait a leur donner
// une autorite qu'elles n'ont pas.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { STATUTS, prochaineEcheance } from '../vaccins.js';
import { composer } from '../sms.js';
import { LIMITE_ECRAN, sansAccent } from '../texte.js';

const calendrier = (echeances) => ({ echeances, calendrier_provisoire: true });

describe('Statuts d une echeance vaccinale', () => {
  test('les quatre statuts sont definis', () => {
    assert.deepEqual(Object.values(STATUTS).sort(),
      ['a_faire', 'bientot', 'en_retard', 'fait']);
  });

  test('la prochaine echeance est la plus ancienne a faire ou en retard', () => {
    const c = calendrier([
      { vaccine_code: 'BCG',   dose_number: 1, date_cible: '2026-05-20', statut: STATUTS.FAIT },
      { vaccine_code: 'VPO',   dose_number: 0, date_cible: '2026-05-20', statut: STATUTS.EN_RETARD },
      { vaccine_code: 'PENTA', dose_number: 1, date_cible: '2026-07-01', statut: STATUTS.EN_RETARD },
      { vaccine_code: 'VAR',   dose_number: 1, date_cible: '2027-02-14', statut: STATUTS.BIENTOT },
    ]);
    const p = prochaineEcheance(c);
    assert.equal(p.vaccine_code, 'VPO');
    assert.equal(p.dose_number, 0);
  });

  test('une dose deja faite n est jamais proposee', () => {
    const c = calendrier([
      { vaccine_code: 'BCG', dose_number: 1, date_cible: '2026-01-01', statut: STATUTS.FAIT },
    ]);
    assert.equal(prochaineEcheance(c), null);
  });

  test('un calendrier a jour ne propose rien', () => {
    const c = calendrier([
      { vaccine_code: 'VAR', dose_number: 1, date_cible: '2027-02-14', statut: STATUTS.BIENTOT },
    ]);
    assert.equal(prochaineEcheance(c), null);
  });

  test('un calendrier vide ne fait pas planter', () => {
    assert.equal(prochaineEcheance(calendrier([])), null);
    assert.equal(prochaineEcheance(null), null);
  });
});

describe('Rappels vaccinaux', () => {
  const donnees = { vaccin: 'PENTA', dose: 2, enfant: 'Moussa', avant: '2026-09-02T00:00:00Z' };

  test('une dose a venir et une dose en retard ont deux formulations', () => {
    const avenir = composer('VACCIN_DU', donnees);
    const retard = composer('VACCIN_RETARD', donnees);
    assert.match(avenir, /a faire avant le/);
    assert.match(retard, /en retard depuis le/);
    assert.notEqual(avenir, retard);
  });

  test('les deux tiennent dans un SMS et sont sans accent', () => {
    for (const modele of ['VACCIN_DU', 'VACCIN_RETARD']) {
      const corps = composer(modele, donnees);
      assert.ok(corps.length <= LIMITE_ECRAN, `${modele} : ${corps.length} caracteres`);
      assert.equal(corps, sansAccent(corps));
    }
  });

  test('le rappel de retard dit quoi faire', () => {
    assert.match(composer('VACCIN_RETARD', donnees), /Presentez-vous a votre structure/);
  });
});
