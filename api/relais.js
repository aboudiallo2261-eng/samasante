// Le relais communautaire (F-31 a F-34).
//
// Au Senegal, la Bajenu Gox est le canal reel d'accompagnement des femmes
// enceintes. Le cahier des charges en fait « le levier d'adoption le plus
// solide du projet » et note qu'il est « le role le plus souvent oublie par
// les equipes concurrentes ».
//
// Elle ne remplace pas la structure de sante : elle porte le lien avec les
// femmes de son village. Elle voit qui est en retard, recoit les alertes a
// leur place, signale celles qu'on ne voit plus, et consigne ses visites.
//
// Ce qu'elle NE VOIT PAS : le contenu medical des dossiers. Un relais n'est
// pas un soignant. Son ecran ne montre que des echeances et des retards —
// jamais une tension, jamais un antecedent, jamais un groupe sanguin.

import db from './db.js';
import { termeSA } from './services.js';
import { enfantsDe, prochaineEcheance } from './vaccins.js';

/** Au-dela de ce delai sans consultation, la femme est signalee au relais. */
export const JOURS_SANS_NOUVELLES = 45;

/**
 * Le groupe suivi par un relais, avec ce qui appelle son attention.
 *
 * Volontairement pauvre en contenu clinique : le relais accompagne, elle ne
 * soigne pas. Elle a besoin de savoir qui n'est pas venue, pas de savoir
 * pourquoi.
 */
export async function groupeDuRelais(relaisId) {
  const relais = await db.one(
    `SELECT w.id, w.matricule, w.full_name, w.phone, w.role, c.name AS clinic_name
       FROM health_workers w JOIN clinics c ON c.id = w.clinic_id
      WHERE w.id = $1`,
    [relaisId],
  );
  if (!relais) return null;

  const { rows } = await db.query(
    `SELECT p.id, p.patient_code, p.first_name, p.last_name, p.village, p.primary_phone,
            l.village AS village_relais, l.started_at,
            pr.lmp_date, pr.status AS grossesse_statut,
            (SELECT min(a.scheduled_at) FROM appointments a
              WHERE a.patient_id = p.id AND a.status IN ('planifie','confirme')
                AND a.scheduled_at > now())                       AS prochain_rdv,
            (SELECT count(*)::int FROM appointments a
              WHERE a.patient_id = p.id AND a.status = 'planifie'
                AND a.scheduled_at < now())                       AS rdv_manques,
            (SELECT max(e.occurred_at) FROM clinical_events e
              WHERE e.patient_id = p.id)                          AS derniere_trace
       FROM relais_links l
       JOIN patients p ON p.id = l.patient_id
       -- Une grossesse signalee perdue de vue doit RESTER visible ici :
       -- c'est precisement l'alerte que le relais vient de lever. La filtrer
       -- sur « en_cours » ferait disparaitre le signalement de son ecran.
       LEFT JOIN pregnancies pr
         ON pr.patient_id = p.id AND pr.status IN ('en_cours', 'perdue_de_vue')
      WHERE l.relais_id = $1 AND l.status = 'actif'
      ORDER BY p.first_name`,
    [relaisId],
  );

  const maintenant = Date.now();

  const femmes = await Promise.all(rows.map(async (p) => {
    const joursSansNouvelles = p.derniere_trace
      ? Math.floor((maintenant - new Date(p.derniere_trace).getTime()) / 86400000)
      : null;

    // Les vaccins en retard de ses enfants remontent aussi au relais.
    const enfants = await enfantsDe(p.id);
    const vaccinsEnRetard = enfants.reduce(
      (n, cal) => n + cal.echeances.filter((e) => e.statut === 'en_retard').length, 0);

    const alertes = [];
    if (p.rdv_manques > 0) {
      alertes.push({ type: 'rdv_manque', libelle: `${p.rdv_manques} rendez-vous manqué${p.rdv_manques > 1 ? 's' : ''}` });
    }
    if (joursSansNouvelles != null && joursSansNouvelles > JOURS_SANS_NOUVELLES) {
      alertes.push({ type: 'sans_nouvelles', libelle: `Sans nouvelles depuis ${joursSansNouvelles} jours` });
    }
    if (vaccinsEnRetard > 0) {
      alertes.push({ type: 'vaccin_retard', libelle: `${vaccinsEnRetard} vaccin${vaccinsEnRetard > 1 ? 's' : ''} en retard` });
    }
    if (p.grossesse_statut === 'perdue_de_vue') {
      alertes.push({ type: 'perdue_de_vue', libelle: 'Signalée perdue de vue' });
    }

    return {
      patient_code: p.patient_code,
      nom: `${p.first_name} ${p.last_name}`,
      village: p.village_relais || p.village,
      telephone: p.primary_phone,
      terme_sa: p.lmp_date ? termeSA(p.lmp_date) : null,
      grossesse_statut: p.grossesse_statut,
      prochain_rdv: p.prochain_rdv,
      jours_sans_nouvelles: joursSansNouvelles,
      enfants: enfants.map((c) => ({
        code: c.enfant.patient_code,
        nom: c.enfant.nom,
        prochain_vaccin: prochaineEcheance(c),
      })),
      alertes,
    };
  }));

  return {
    relais,
    femmes,
    a_signaler: femmes.filter((f) => f.alertes.length > 0).length,
  };
}

/** Les relais d'une structure, pour composer les groupes. */
export async function relaisDe(clinicId) {
  const { rows } = await db.query(
    `SELECT w.id, w.matricule, w.full_name, w.phone,
            (SELECT count(*)::int FROM relais_links l
              WHERE l.relais_id = w.id AND l.status = 'actif') AS suivies
       FROM health_workers w
      WHERE w.clinic_id = $1 AND w.role = 'relais' AND w.is_active = TRUE
      ORDER BY w.full_name`,
    [clinicId],
  );
  return rows;
}

/** Le relais qui suit une patiente, s'il y en a un. Sert aux alertes. */
export async function relaisDeLaPatiente(patientId) {
  return db.one(
    `SELECT w.id, w.full_name, w.phone
       FROM relais_links l JOIN health_workers w ON w.id = l.relais_id
      WHERE l.patient_id = $1 AND l.status = 'actif' AND w.is_active = TRUE
      LIMIT 1`,
    [patientId],
  );
}
