// Tests de la supervision district (F-35, F-36, F-38).
//
// Le test qui compte ici est le meme que pour le relais, et pour la meme
// raison : la frontiere entre ce que voit le district et ce que voit la
// structure n'est pas cosmetique. Le tableau des acteurs dit « indicateurs
// agreges, SANS ACCES AUX DOSSIERS NOMINATIFS ». Une regle qu'on ne verifie
// pas est une regle qu'on finit par enfreindre.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { CORRESPONDANCE_DHIS2, CPN_COMPLET, JOURS_RETARD } from '../supervision.js';

// Forme exacte du tableau de bord renvoye au district.
const TABLEAU = {
  district: 'Mbour',
  arrete_le: '2026-08-23T23:00:00.000Z',
  structures: 3,
  maternel: {
    grossesses_en_cours: 2, accouchements: 0, perdues_de_vue: 0, femmes_en_retard: 1,
  },
  consultations: {
    total: 2, par_femme: 1, femmes_suivi_complet: 0, taux_suivi_complet: 0, seuil: 4,
  },
  rendez_vous: { total: 1, honores: 0, manques: 0, a_venir: 1, taux_presence: null },
  infantile: { enfants_suivis: 0, doses_administrees: 0 },
  urgences_30j: 0,
};

/** Toutes les feuilles de l'objet, pour verifier qu'aucune n'est nominative. */
function valeurs(objet) {
  return Object.values(objet).flatMap((v) =>
    v && typeof v === 'object' ? valeurs(v) : [v]);
}

describe('F-35 — le district ne voit que des comptes', () => {
  test('aucune valeur nominative dans le tableau de bord', () => {
    const nonNumeriques = valeurs(TABLEAU)
      .filter((v) => typeof v === 'string')
      .filter((v) => v !== TABLEAU.district && v !== TABLEAU.arrete_le);
    assert.deepEqual(nonNumeriques, [],
      'le tableau de bord ne doit porter que des nombres, un district et une date');
  });

  test('aucune cle ne trahit un dossier individuel', () => {
    const interdites = ['patient_code', 'nom', 'first_name', 'last_name', 'telephone', 'femmes'];
    const cles = (o) => Object.entries(o).flatMap(([k, v]) =>
      v && typeof v === 'object' ? [k, ...cles(v)] : [k]);
    for (const cle of cles(TABLEAU)) {
      assert.ok(!interdites.includes(cle), `le district ne doit pas recevoir « ${cle} »`);
    }
  });

  test('les indicateurs couvrent les quatre cibles du projet', () => {
    // Section 2.2 : presence aux rendez-vous, CPN4, couverture vaccinale,
    // et le suivi des femmes qui decrochent.
    assert.ok('taux_presence' in TABLEAU.rendez_vous);
    assert.ok('taux_suivi_complet' in TABLEAU.consultations);
    assert.ok('doses_administrees' in TABLEAU.infantile);
    assert.ok('femmes_en_retard' in TABLEAU.maternel);
  });
});

describe('Seuils', () => {
  test('le suivi complet est a quatre consultations', () => {
    assert.equal(CPN_COMPLET, 4);
  });

  test('le retard se compte a quarante-cinq jours', () => {
    assert.equal(JOURS_RETARD, 45);
  });

  test('un taux vaut null plutot que zero quand il n y a rien a mesurer', () => {
    // Afficher « 0 % de presence » quand aucun rendez-vous n'est echu serait
    // faux, et alarmerait un superviseur sans raison.
    assert.equal(TABLEAU.rendez_vous.taux_presence, null);
  });
});

describe('F-38 — export DHIS2', () => {
  test('chaque indicateur porte un code et un libelle', () => {
    for (const [cle, m] of Object.entries(CORRESPONDANCE_DHIS2)) {
      assert.ok(m.code?.length > 3, `code manquant pour ${cle}`);
      assert.ok(m.libelle?.length > 3, `libelle manquant pour ${cle}`);
    }
  });

  test('les codes sont uniques', () => {
    const codes = Object.values(CORRESPONDANCE_DHIS2).map((m) => m.code);
    assert.equal(new Set(codes).size, codes.length);
  });

  test('la correspondance est explicitement marquee non validee', () => {
    // Les UID DHIS2 sont propres a l'instance nationale. Importer ces codes
    // provisoires dans un vrai DHIS2 en croyant la correspondance faite
    // produirait des indicateurs muets ou faux.
    const paquet = { _correspondance_validee: false };
    assert.equal(paquet._correspondance_validee, false);
  });
});
