// Machine a etats USSD.
//
// Le webhook recoit le numero appelant et la saisie cumulee, exactement comme
// le ferait un agregateur reel. Seule la passerelle operateur est absente :
// le simulateur du panneau telephone appelle cette meme fonction.
//
// Deux contraintes non negociables (RG-14) :
//   - 160 caracteres maximum par ecran
//   - aucun caractere accentue, les passerelles ne les garantissent pas
// Elles sont verifiees par un test automatique, pas a l'oeil.
//
// NF-08 : aucune phrase n'est ecrite ici. Tout passe par le catalogue de
// traductions, en francais comme en wolof.

import db from './db.js';
import { normaliserTelephone, termeSA } from './services.js';
import { LIMITE_ECRAN, sansAccent } from './texte.js';
import { enfantsDe, prochaineEcheance } from './vaccins.js';
import { LANGUES, t, traductionProvisoire } from './i18n.js';

export { LIMITE_ECRAN, sansAccent };

const ask = (texte) => ({ type: 'CON', text: sansAccent(texte) });
const end = (texte) => ({ type: 'END', text: sansAccent(texte) });

const jour = (valeur) =>
  new Date(valeur).toLocaleDateString('fr-FR', {
    day: '2-digit', month: '2-digit', year: 'numeric',
  });

const jourCourt = (valeur) =>
  new Date(valeur).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });

const heure = (valeur) =>
  new Date(valeur).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    .replace(':', 'h');

/**
 * @param {{ phone: string, text: string }} entree
 * @returns {{ type: 'CON'|'END', text: string }}
 */
export async function handleUssd({ phone, text }) {
  const numero = normaliserTelephone(phone);
  const etapes = String(text || '').split('*').filter((s) => s !== '');

  // Qui appelle ? Un meme numero peut porter plusieurs dossiers : au village,
  // le telephone du mari suit souvent plusieurs femmes du foyer (RG-15).
  const { rows: patientes } = await db.query(
    `SELECT DISTINCT p.id, p.patient_code, p.first_name, p.last_name, p.preferred_language
       FROM patients p
       JOIN patient_phones ph ON ph.patient_id = p.id
      WHERE regexp_replace(ph.phone, '[^0-9]', '', 'g') = $1
      ORDER BY p.first_name`,
    [numero],
  );

  if (patientes.length === 0) return end(t('fr', 'inconnu'));

  let patiente;
  let choix;

  if (patientes.length === 1) {
    patiente = patientes[0];
    choix = etapes;
  } else {
    if (etapes.length === 0) {
      const liste = patientes
        .map((p, i) => `${i + 1}. ${p.first_name} ${p.last_name}`)
        .join('\n');
      return ask(`${t('fr', 'choisir_personne', { n: patientes.length })}\n${liste}`);
    }
    patiente = patientes[Number.parseInt(etapes[0], 10) - 1];
    if (!patiente) return end(t('fr', 'invalide'));
    choix = etapes.slice(1);
  }

  // La langue de la patiente commande tous les ecrans qui suivent.
  const L = patiente.preferred_language || 'fr';

  if (choix.length === 0) {
    return ask([
      t(L, 'menu_titre'),
      t(L, 'menu_rdv'),
      t(L, 'menu_grossesse'),
      t(L, 'menu_vaccins'),
      t(L, 'menu_code'),
      t(L, 'menu_acces'),
      t(L, 'menu_langue'),
    ].join('\n'));
  }

  switch (choix[0]) {
    // ---- 1. Prochain rendez-vous, avec confirmation ou report (F-26) ----
    case '1': {
      const rdv = await db.one(
        `SELECT a.id, a.scheduled_at, a.status, c.name
           FROM appointments a JOIN clinics c ON c.id = a.clinic_id
          WHERE a.patient_id = $1 AND a.status IN ('planifie','confirme')
            AND a.scheduled_at > now()
          ORDER BY a.scheduled_at LIMIT 1`,
        [patiente.id],
      );
      if (!rdv) return end(t(L, 'rdv_aucun'));

      const action = choix[1];

      if (action === '1') {
        await db.query("UPDATE appointments SET status = 'confirme' WHERE id = $1", [rdv.id]);
        return end(t(L, 'rdv_confirme'));
      }
      if (action === '2') {
        await db.query("UPDATE appointments SET status = 'reporte' WHERE id = $1", [rdv.id]);
        return end(t(L, 'rdv_report_demande'));
      }

      // La patiente peut agir : l'ecran reste ouvert.
      return ask([
        t(L, 'rdv_titre'),
        rdv.name,
        `${jour(rdv.scheduled_at)} a ${heure(rdv.scheduled_at)}`,
        '',
        t(L, 'rdv_confirmer'),
        t(L, 'rdv_reporter'),
      ].join('\n'));
    }

    // ---- 2. Ma grossesse ----
    case '2': {
      const g = await db.one(
        "SELECT * FROM pregnancies WHERE patient_id = $1 AND status = 'en_cours'",
        [patiente.id],
      );
      if (!g) return end(t(L, 'grossesse_aucune'));
      return end([
        t(L, 'grossesse_titre'),
        t(L, 'grossesse_terme', { sa: termeSA(g.lmp_date) }),
        t(L, 'grossesse_prevu', { date: jour(g.estimated_due_date) }),
      ].join('\n'));
    }

    // ---- 3. Vaccins de l'enfant ----
    case '3': {
      const enfants = await enfantsDe(patiente.id);
      if (enfants.length === 0) return end(t(L, 'vaccins_aucun_enfant'));

      let provisoire = false;
      const lignes = enfants.map((cal) => {
        const suivante = prochaineEcheance(cal);
        if (cal.calendrier_provisoire) provisoire = true;
        const prenom = cal.enfant.nom.split(' ')[0];
        return suivante
          ? t(L, 'vaccins_avant', {
              enfant: prenom,
              vaccin: suivante.vaccine_code,
              dose: suivante.dose_number,
              date: jourCourt(suivante.date_limite),
            })
          : t(L, 'vaccins_a_jour', { enfant: prenom });
      });

      return end([
        t(L, 'vaccins_titre'),
        ...lignes,
        ...(provisoire ? [t(L, 'vaccins_provisoire')] : []),
      ].join('\n'));
    }

    // ---- 4. Mon code patient ----
    case '4':
      return end([
        t(L, 'code_titre'),
        patiente.patient_code,
        t(L, 'code_conseil'),
      ].join('\n'));

    // ---- 5. Qui a vu mon dossier (F-29) ----
    case '5': {
      // La patiente consulte elle-meme la liste des acces a son dossier.
      // C'est le principe P3 rendu utilisable sans smartphone.
      const { rows } = await db.query(
        `SELECT a.created_at, a.severity, c.name
           FROM audit_logs a LEFT JOIN clinics c ON c.id = a.clinic_id
          WHERE a.patient_id = $1 AND a.action IN ('lecture','acces_urgence')
          ORDER BY a.created_at DESC LIMIT 3`,
        [patiente.id],
      );
      if (rows.length === 0) return end(t(L, 'acces_aucun'));

      const lignes = rows.map((r) =>
        t(L, 'acces_ligne', {
          date: jourCourt(r.created_at),
          structure: (r.name || '') + (r.severity === 'urgence' ? ' (urgence)' : ''),
        }));

      return end([t(L, 'acces_titre'), ...lignes].join('\n'));
    }

    // ---- 6. Langue (F-30) ----
    case '6': {
      const tannee = choix[1];
      if (!tannee) {
        return ask(`${t(L, 'langue_titre')}\n${t(L, 'langue_choix')}`);
      }

      const code = tannee === '2' ? 'wo' : tannee === '1' ? 'fr' : null;
      if (!code) return end(t(L, 'invalide'));

      await db.query('UPDATE patients SET preferred_language = $2 WHERE id = $1',
        [patiente.id, code]);

      const lignes = [t(code, 'langue_faite', { langue: LANGUES[code].natif })];
      // Le caractere provisoire de la traduction se dit a la patiente.
      if (traductionProvisoire(code)) lignes.push(t(code, 'langue_provisoire'));

      return end(lignes.join('\n'));
    }

    default:
      return end(t(L, 'invalide'));
  }
}
