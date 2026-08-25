// Tests des traductions (F-30, NF-08).
//
// Ces tests ne jugent pas la QUALITE du wolof — ils ne le peuvent pas. Ils
// verifient que la structure tient : memes cles des deux cotes, contraintes
// de passerelle respectees dans les deux langues, et provenance honnete.
//
// La qualite, elle, releve du point 8 des verifications externes : la
// traduction doit etre relue par un locuteur.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { CATALOGUE, clesManquantes, LANGUES, t, traductionProvisoire } from '../i18n.js';
import { LIMITE_ECRAN, sansAccent } from '../texte.js';

describe('NF-08 — structure des catalogues', () => {
  test('les deux langues portent exactement les memes cles', () => {
    assert.deepEqual(clesManquantes(), { wo: [] });
  });

  test('aucune cle en trop dans le wolof', () => {
    const fr = Object.keys(CATALOGUE.fr).sort();
    const wo = Object.keys(CATALOGUE.wo).sort();
    assert.deepEqual(wo, fr);
  });

  test('aucune valeur vide', () => {
    for (const [langue, catalogue] of Object.entries(CATALOGUE)) {
      for (const [cle, valeur] of Object.entries(catalogue)) {
        assert.ok(String(valeur).trim().length > 0, `${langue}.${cle} est vide`);
      }
    }
  });
});

describe('RG-14 — contraintes de passerelle, dans les deux langues', () => {
  test('aucune chaine ne depasse 160 caracteres', () => {
    for (const [langue, catalogue] of Object.entries(CATALOGUE)) {
      for (const [cle, valeur] of Object.entries(catalogue)) {
        assert.ok(
          String(valeur).length <= LIMITE_ECRAN,
          `${langue}.${cle} : ${String(valeur).length} caracteres`,
        );
      }
    }
  });

  test('aucune chaine ne contient de caractere accentue', () => {
    for (const [langue, catalogue] of Object.entries(CATALOGUE)) {
      for (const [cle, valeur] of Object.entries(catalogue)) {
        assert.equal(valeur, sansAccent(valeur), `accent dans ${langue}.${cle}`);
      }
    }
  });
});

describe('Substitution et repli', () => {
  test('les variables sont remplacees', () => {
    assert.equal(t('fr', 'grossesse_terme', { sa: 28 }), 'Terme: 28 SA');
    assert.equal(t('wo', 'grossesse_terme', { sa: 28 }), 'Ayubes: 28 SA');
  });

  test('une variable absente reste visible plutot que de disparaitre', () => {
    // Mieux vaut « {sa} » a l'ecran qu'un trou silencieux : le defaut se voit.
    assert.match(t('fr', 'grossesse_terme'), /\{sa\}/);
  });

  test('une langue inconnue retombe sur le francais', () => {
    assert.equal(t('xx', 'menu_titre'), CATALOGUE.fr.menu_titre);
  });

  test('une cle inconnue retourne la cle, jamais un ecran vide', () => {
    assert.equal(t('fr', 'cle_qui_nexiste_pas'), 'cle_qui_nexiste_pas');
  });
});

describe('Provenance des traductions', () => {
  test('le francais est valide, le wolof ne l est pas', () => {
    assert.equal(LANGUES.fr.validee, true);
    assert.equal(LANGUES.wo.validee, false);
  });

  test('le caractere provisoire est detectable par le code appelant', () => {
    assert.equal(traductionProvisoire('wo'), true);
    assert.equal(traductionProvisoire('fr'), false);
  });

  test('le wolof porte un message qui annonce sa provisoire', () => {
    assert.ok(CATALOGUE.wo.langue_provisoire.length > 5);
  });
});
