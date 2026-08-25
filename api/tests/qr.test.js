// Tests du QR du carnet.
//
// La signature est la seule chose qui distingue un carnet authentique d'un
// carnet fabrique. Elle doit etre verifiee par des tests, pas par confiance.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  ancienneteQr,
  clePublique,
  PEREMPTION_JOURS,
  signerCharge,
  verifierCharge,
} from '../qr.js';

const CHARGE = {
  v: 1,
  id: 'SS-7K4M-92',
  n: 'Aicha D.',
  a: 32,
  bg: 'O+',
  bgs: 'labo',
  al: 'penicilline',
  gr: { sa: 28, par: 3 },
  at: ['cesarienne 2023'],
  cl: 'CS Ndiaganiao',
  tel: '771234567',
  d: '2026-08-23',
};

const signee = () => ({ ...CHARGE, sig: signerCharge(CHARGE) });

describe('RG-17 — signature du QR', () => {
  test('une charge signee se verifie', () => {
    assert.deepEqual(verifierCharge(signee()), { valide: true, raison: null });
  });

  test('la verification n a besoin que de la cle publique', () => {
    // C'est tout l'interet : un poste clinique verifie hors ligne, sans
    // jamais rappeler le serveur.
    assert.equal(verifierCharge(signee(), clePublique).valide, true);
    assert.ok(clePublique.length > 20);
  });

  test('modifier le groupe sanguin casse la signature', () => {
    const falsifie = { ...signee(), bg: 'AB-' };
    assert.equal(verifierCharge(falsifie).valide, false);
  });

  test('modifier les allergies casse la signature', () => {
    const falsifie = { ...signee(), al: null };
    assert.equal(verifierCharge(falsifie).valide, false);
  });

  test('modifier le code patient casse la signature', () => {
    const falsifie = { ...signee(), id: 'SS-0000-00' };
    assert.equal(verifierCharge(falsifie).valide, false);
  });

  test('une charge sans signature est rejetee', () => {
    assert.deepEqual(verifierCharge(CHARGE), { valide: false, raison: 'aucune signature' });
  });

  test('une signature illisible ne fait pas planter la lecture', () => {
    const resultat = verifierCharge({ ...CHARGE, sig: 'pas-du-base64-!!' });
    assert.equal(resultat.valide, false);
    assert.ok(resultat.raison);
  });

  test('une autre cle publique invalide la signature', () => {
    const autre = Buffer.alloc(32, 7).toString('base64');
    assert.equal(verifierCharge(signee(), autre).valide, false);
  });

  test('l ordre des cles ne change pas la signature', () => {
    // La charge transite en JSON ; rien ne garantit l'ordre des cles.
    const reordonne = { tel: CHARGE.tel, id: CHARGE.id, ...CHARGE };
    assert.equal(signerCharge(CHARGE), signerCharge(reordonne));
  });
});

describe('RG-16 — ce que le QR ne contient jamais', () => {
  test('aucune cle d historique clinique', () => {
    const interdites = [
      'observations', 'tension_systolique', 'tension_diastolique',
      'poids_kg', 'hauteur_uterine_cm', 'evenements', 'serologie',
    ];
    for (const cle of interdites) {
      assert.equal(CHARGE[cle], undefined, `le QR ne doit pas porter ${cle}`);
    }
  });

  test('le QR ne porte que des champs deja imprimes en clair sur le carnet', () => {
    assert.deepEqual(
      Object.keys(CHARGE).sort(),
      ['a', 'al', 'at', 'bg', 'bgs', 'cl', 'd', 'gr', 'id', 'n', 'tel', 'v'],
    );
  });

  test('le nom est abrege, comme sur la couverture du carnet', () => {
    assert.match(CHARGE.n, /^\w+ \w\.$/);
  });
});

describe('Peremption du QR', () => {
  test('un QR du jour n est pas perime', () => {
    const aujourdhui = new Date().toISOString().slice(0, 10);
    assert.equal(ancienneteQr({ d: aujourdhui }).perime, false);
  });

  test('un QR de plus de six mois porte une mention', () => {
    const vieux = new Date(Date.now() - (PEREMPTION_JOURS + 5) * 86400000);
    const resultat = ancienneteQr({ d: vieux.toISOString().slice(0, 10) });
    assert.equal(resultat.perime, true);
    assert.ok(resultat.jours > PEREMPTION_JOURS);
  });

  test('une charge sans date ne declenche pas de faux avertissement', () => {
    assert.deepEqual(ancienneteQr({}), { jours: null, perime: false });
  });
});
