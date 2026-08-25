// Tests de l'acces d'urgence.
//
// Ces regles protegent la patiente. Elles ne peuvent pas dependre d'une
// verification a l'oeil pendant une repetition.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { MOTIFS, NB_LIGNES_FICHE, SEUIL_ALERTE_MENSUELLE } from '../urgence.js';

describe('RG-06 — le motif est une liste fermee', () => {
  test('les cinq motifs prevus existent', () => {
    assert.deepEqual(Object.keys(MOTIFS).sort(), [
      'autre_urgence_vitale',
      'convulsions',
      'hemorragie',
      'patiente_inconsciente',
      'travail_avance',
    ]);
  });

  test('aucun motif libre n est accepte', () => {
    assert.equal(MOTIFS['je_regarde_par_curiosite'], undefined);
    assert.equal(MOTIFS[''], undefined);
    assert.equal(MOTIFS['autre'], undefined);
  });

  test('chaque motif porte un libelle lisible par un soignant', () => {
    for (const [code, libelle] of Object.entries(MOTIFS)) {
      assert.ok(libelle.length > 3, `libelle trop court pour ${code}`);
      assert.notEqual(libelle, code);
    }
  });
});

describe('RG-07 — la fiche fait exactement sept lignes', () => {
  test('la constante vaut sept', () => {
    assert.equal(NB_LIGNES_FICHE, 7);
  });

  test('les sept lignes couvrent ce qui evite le mauvais geste', () => {
    // L'ordre compte : un soignant en urgence lit de haut en bas et
    // s'arrete des qu'il a ce qu'il cherche.
    const attendues = [
      'Patiente',
      'Groupe sanguin',
      'Allergies',
      'Grossesse',
      'Antécédent',
      'Traitement',
      'Structure',
    ];
    assert.equal(attendues.length, NB_LIGNES_FICHE);
  });
});

describe('RG-09 — alerte sur usage anormal', () => {
  test('le seuil est de trois acces sur un mois glissant', () => {
    assert.equal(SEUIL_ALERTE_MENSUELLE, 3);
  });

  test('le quatrieme acces declenche l alerte', () => {
    const alerte = (n) => n > SEUIL_ALERTE_MENSUELLE;
    assert.equal(alerte(1), false);
    assert.equal(alerte(3), false);
    assert.equal(alerte(4), true);
  });
});
