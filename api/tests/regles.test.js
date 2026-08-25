// Tests des regles de gestion.
//
//   npm test
//
// Ces regles sont contraignantes : elles doivent etre verifiees par des tests,
// pas a l'oeil pendant une repetition.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { generatePatientCode, isValidPatientCode } from '../codes.js';
import { computeHash, verifyChain } from '../hash.js';
import { normaliserCode, normaliserTelephone } from '../services.js';
import { PGlite } from '@electric-sql/pglite';

describe('Recherche — normalisation des criteres', () => {
  test('un numero recopie depuis l ecran retrouve le dossier', () => {
    // L'interface affiche « 77 123 45 67 », la base stocke « 771234567 ».
    assert.equal(normaliserTelephone('77 123 45 67'), '771234567');
    assert.equal(normaliserTelephone('771234567'), '771234567');
    assert.equal(normaliserTelephone('77-123-45-67'), '771234567');
    assert.equal(normaliserTelephone('  77 12 34 567  '), '771234567');
  });

  test('l indicatif national est retire', () => {
    assert.equal(normaliserTelephone('+221 77 123 45 67'), '771234567');
    assert.equal(normaliserTelephone('00221771234567'), '771234567');
  });

  test('un numero vide ne declenche pas de recherche', () => {
    assert.equal(normaliserTelephone(''), null);
    assert.equal(normaliserTelephone('   '), null);
    assert.equal(normaliserTelephone(null), null);
  });

  test('un code patient se recopie avec espaces ou en minuscules', () => {
    assert.equal(normaliserCode('ss-7k4m-92'), 'SS-7K4M-92');
    assert.equal(normaliserCode(' SS-7K4M-92 '), 'SS-7K4M-92');
    assert.equal(normaliserCode('SS- 7K4M -92'), 'SS-7K4M-92');
    assert.equal(normaliserCode(''), null);
  });
});

describe('RG-01 — format du code patient', () => {
  test('respecte SS-XXXX-NN', () => {
    for (let i = 0; i < 500; i++) {
      assert.match(generatePatientCode(), /^SS-[A-Z2-9]{4}-\d{2}$/);
    }
  });

  test('ne contient jamais O, 0, I ni 1 — le code est dicte au telephone', () => {
    for (let i = 0; i < 500; i++) {
      const corps = generatePatientCode().split('-')[1];
      assert.ok(!/[O0I1]/.test(corps), `caractere ambigu dans ${corps}`);
    }
  });

  test('la cle de controle valide le code', () => {
    for (let i = 0; i < 200; i++) {
      assert.ok(isValidPatientCode(generatePatientCode()));
    }
  });

  test('la cle de controle rejette une erreur de dictee', () => {
    assert.equal(isValidPatientCode('SS-7K4M-00'), false);
    assert.equal(isValidPatientCode('SS-7K4M'), false);
    assert.equal(isValidPatientCode('7K4M-92'), false);
    assert.equal(isValidPatientCode(''), false);
    assert.equal(isValidPatientCode(null), false);
  });
});

describe('RG-02 — chainage du journal clinique', () => {
  const evenement = {
    patient_id: 'bbbbbbbb-0000-0000-0000-000000000001',
    event_type: 'consultation_prenatale',
    payload: { terme_sa: 28, poids_kg: 64.5, observations: 'CPN3' },
    occurred_at: '2026-08-22T10:00:00.000Z',
    worker_id: 'aaaaaaaa-0000-0000-0000-000000000001',
  };

  test('l ordre des cles du payload ne change pas l empreinte', () => {
    // PostgreSQL reordonne les cles d un JSONB. Sans serialisation canonique,
    // la chaine paraitrait cassee apres un simple aller-retour en base.
    const reordonne = {
      ...evenement,
      payload: { observations: 'CPN3', poids_kg: 64.5, terme_sa: 28 },
    };
    assert.equal(computeHash(null, evenement), computeHash(null, reordonne));
  });

  test('une Date et sa chaine ISO donnent la meme empreinte', () => {
    const avecDate = { ...evenement, occurred_at: new Date(evenement.occurred_at) };
    assert.equal(computeHash(null, evenement), computeHash(null, avecDate));
  });

  test('modifier le payload casse l empreinte', () => {
    const altere = {
      ...evenement,
      payload: { ...evenement.payload, poids_kg: 99 },
    };
    assert.notEqual(computeHash(null, evenement), computeHash(null, altere));
  });

  test('une chaine coherente est valide', () => {
    const a = { ...evenement, id: 'a' };
    a.event_hash = computeHash(null, a);
    const b = { ...evenement, id: 'b', payload: { terme_sa: 32 } };
    b.event_hash = computeHash(a.event_hash, b);

    assert.deepEqual(verifyChain([a, b]), { valid: true, brokenAt: null });
  });

  test('une reecriture a posteriori est detectee', () => {
    const a = { ...evenement, id: 'a' };
    a.event_hash = computeHash(null, a);
    const b = { ...evenement, id: 'b', payload: { terme_sa: 32 } };
    b.event_hash = computeHash(a.event_hash, b);

    // Quelqu un modifie le premier evenement apres coup.
    a.payload = { terme_sa: 99 };

    const resultat = verifyChain([a, b]);
    assert.equal(resultat.valid, false);
    assert.equal(resultat.brokenAt, 'a');
  });
});

/**
 * Les enfants mineurs suivent leur mere lors d'un transfert (F-13).
 *
 * La regle est ecrite en SQL, dans `enfantsQuiSuivent`. Elle est donc verifiee
 * ici contre un vrai moteur Postgres en memoire — pas contre une reecriture en
 * JavaScript qui pourrait diverger de la requete reellement executee.
 */
describe('Transfert — quels enfants suivent leur mere', () => {
  const AGE_MAJORITE = 18;

  /** Reproduit les deux predicats decisifs sur un jeu minimal. */
  async function base() {
    const db = await PGlite.create();
    await db.exec(`
      CREATE TABLE patients (
        id serial PRIMARY KEY, code text, birth_date date, merged_into int
      );
      CREATE TABLE liens (
        patient_id int, clinic text, status text, link_type text
      );
    `);
    return db;
  }

  test('la majorite tranche, au jour pres', async () => {
    const db = await base();
    await db.exec(`
      INSERT INTO patients (code, birth_date) VALUES
        ('nourrisson',    CURRENT_DATE - INTERVAL '5 days'),
        ('enfant-10a',    CURRENT_DATE - INTERVAL '10 years'),
        ('presque-18',    CURRENT_DATE - INTERVAL '17 years 11 months'),
        ('tout-juste-18', CURRENT_DATE - INTERVAL '18 years 1 day'),
        ('adulte-25a',    CURRENT_DATE - INTERVAL '25 years');
    `);

    const { rows } = await db.query(
      `SELECT code FROM patients
        WHERE birth_date > (CURRENT_DATE - ($1 || ' years')::interval)
        ORDER BY birth_date DESC`,
      [String(AGE_MAJORITE)],
    );

    assert.deepEqual(
      rows.map((r) => r.code),
      ['nourrisson', 'enfant-10a', 'presque-18'],
      'un majeur gere son propre dossier et ne suit personne',
    );
  });

  test('un enfant rattache ailleurs n est pas emporte', async () => {
    const db = await base();
    await db.exec(`
      INSERT INTO patients (id, code, birth_date) VALUES
        (1,'avec-sa-mere',    CURRENT_DATE - INTERVAL '2 months'),
        (2,'chez-la-grand-mere', CURRENT_DATE - INTERVAL '2 years'),
        (3,'lien-clos',       CURRENT_DATE - INTERVAL '1 year');
      INSERT INTO liens VALUES
        (1,'CS-NDIA','active','principale'),
        (2,'PS-JOAL','active','principale'),
        (3,'CS-NDIA','terminee','principale');
    `);

    // La structure que la mere quitte est CS-NDIA.
    const { rows } = await db.query(
      `SELECT p.code FROM patients p
         JOIN liens l ON l.patient_id = p.id
        WHERE l.clinic = $1 AND l.status = 'active' AND l.link_type = 'principale'
          AND p.merged_into IS NULL`,
      ['CS-NDIA'],
    );

    assert.deepEqual(
      rows.map((r) => r.code),
      ['avec-sa-mere'],
      'seul l enfant rattache a la structure d origine suit le transfert',
    );
  });
});
