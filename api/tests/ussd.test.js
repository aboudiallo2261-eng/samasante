// Tests du canal USSD.
//
// Les deux contraintes de RG-14 se verifient ici, jamais a l'oeil pendant une
// repetition : un ecran trop long est tronque par la passerelle, un caractere
// accentue s'affiche en charabia sur un telephone a touches.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { LIMITE_ECRAN, sansAccent } from '../ussd.js';

// Tous les ecrans que la machine a etats peut produire.
const ECRANS = [
  'Numero non reconnu. Rapprochez-vous de votre structure de sante.',
  'Ce numero suit 2 personnes\n1. Aicha DIOP\n2. Fatou DIOP',
  'SamaSante\n1. Mon prochain RDV\n2. Ma grossesse\n3. Vaccins enfant\n4. Mon code patient',
  'PROCHAIN RENDEZ-VOUS\nCS Ndiaganiao\n25/09/2026 a 09h00\nConsultation prenatale',
  'Aucun rendez-vous prevu. Contactez votre structure de sante.',
  'MA GROSSESSE\nTerme: 28 SA\nAccouchement prevu: 14/11/2026',
  'Aucune grossesse en cours.',
  'SUIVI VACCINAL\nPas encore disponible.\nContactez votre structure de sante pour le calendrier de votre enfant.',
  'MON CODE PATIENT\nSS-7K4M-92\nDonnez ce code a votre structure de sante.',
  'Choix invalide.',
];

describe('RG-14 — contraintes des ecrans USSD', () => {
  test('aucun ecran ne depasse 160 caracteres', () => {
    for (const ecran of ECRANS) {
      assert.ok(
        ecran.length <= LIMITE_ECRAN,
        `${ecran.length} caracteres : ${ecran.slice(0, 40)}...`,
      );
    }
  });

  test('aucun ecran ne contient de caractere accentue', () => {
    for (const ecran of ECRANS) {
      assert.equal(ecran, sansAccent(ecran), `accent trouve dans : ${ecran.slice(0, 40)}...`);
    }
  });

  test('aucun ecran ne sort de l ASCII imprimable', () => {
    // Les passerelles ne garantissent rien au-dela. Le retour a la ligne est admis.
    for (const ecran of ECRANS) {
      const horsJeu = [...ecran].filter((c) => c !== '\n' && (c < ' ' || c > '~'));
      assert.deepEqual(horsJeu, [], `caracteres hors ASCII : ${horsJeu.join(' ')}`);
    }
  });
});

describe('Retrait des accents', () => {
  test('les diacritiques francais disparaissent', () => {
    assert.equal(sansAccent('Consultation prenatale a Ndiaganiao'), 'Consultation prenatale a Ndiaganiao');
    assert.equal(sansAccent('prénatale'), 'prenatale');
    assert.equal(sansAccent('Aïcha'), 'Aicha');
    assert.equal(sansAccent('à 09h00'), 'a 09h00');
    assert.equal(sansAccent('éèêë'), 'eeee');
  });

  test('les chiffres et la ponctuation sont preserves', () => {
    assert.equal(sansAccent('SS-7K4M-92'), 'SS-7K4M-92');
    assert.equal(sansAccent('25/09/2026 a 09h00'), '25/09/2026 a 09h00');
  });
});
