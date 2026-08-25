// Calendrier vaccinal (F-12, F-24, section 7.8).
//
// Le calendrier n'est JAMAIS dans le code. Ce fichier ne contient que la
// mecanique : lire les regles, calculer les echeances, comparer aux doses
// deja administrees. Les dates viennent de la table vaccine_rules.
//
// Consequence directe : le jour ou le Ministere fournit le PEV en vigueur,
// on remplace des lignes en base et rien ici ne bouge.

import db from './db.js';

/** Une echeance est en retard au-dela de sa fenetre haute. */
export const STATUTS = {
  FAIT: 'fait',
  A_FAIRE: 'a_faire',
  BIENTOT: 'bientot',
  EN_RETARD: 'en_retard',
};

/** Nombre de jours avant l'echeance a partir duquel on la signale. */
const HORIZON_ALERTE = 14;

const ajouterJours = (date, jours) => {
  const d = new Date(date);
  d.setDate(d.getDate() + jours);
  d.setHours(0, 0, 0, 0);
  return d;
};

const jourEntier = (d) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};

/**
 * Le calendrier d'un enfant : chaque regle active, sa date cible, sa fenetre,
 * et son statut au regard des vaccinations deja enregistrees.
 */
export async function calendrierEnfant(childId) {
  const enfant = await db.one(
    `SELECT e.*, p.patient_code, p.first_name, p.last_name,
            c.id   AS clinic_id,
            c.name AS clinic_name
       FROM children e
       JOIN patients p ON p.id = e.patient_id
       LEFT JOIN patient_clinic_links l
              ON l.patient_id = p.id
             AND l.status = 'active'
             AND l.link_type = 'principale'
       LEFT JOIN clinics c ON c.id = l.clinic_id
      WHERE e.id = $1`,
    [childId],
  );
  if (!enfant) return null;

  const { rows: regles } = await db.query(
    `SELECT * FROM vaccine_rules
      WHERE program = 'pev_enfant' AND is_active = TRUE
      ORDER BY target_days, vaccine_code, dose_number`,
  );

  // Les vaccinations sont des evenements cliniques comme les autres :
  // meme journal, meme chainage, meme tracabilite.
  const { rows: faites } = await db.query(
    `SELECT payload, occurred_at, clinic_id FROM clinical_events
      WHERE patient_id = $1 AND event_type = 'vaccination'`,
    [enfant.patient_id],
  );

  const aujourdhui = jourEntier(new Date());

  const echeances = regles.map((r) => {
    const cible = ajouterJours(enfant.birth_date, r.target_days);
    const limite = ajouterJours(enfant.birth_date, r.window_max_days);

    const dose = faites.find(
      (f) => f.payload?.vaccine_code === r.vaccine_code
        && Number(f.payload?.dose_number) === r.dose_number,
    );

    let statut;
    if (dose) statut = STATUTS.FAIT;
    else if (aujourdhui > limite) statut = STATUTS.EN_RETARD;
    else if (aujourdhui >= ajouterJours(cible, -HORIZON_ALERTE)) statut = STATUTS.A_FAIRE;
    else statut = STATUTS.BIENTOT;

    return {
      rule_id: r.id,
      vaccine_code: r.vaccine_code,
      dose_number: r.dose_number,
      label: r.label_fr,
      date_cible: cible.toISOString().slice(0, 10),
      date_limite: limite.toISOString().slice(0, 10),
      statut,
      // La provenance suit la regle jusqu'a l'ecran : une echeance issue d'un
      // calendrier non valide doit se voir comme telle.
      source: r.source,
      fait_le: dose ? new Date(dose.occurred_at).toISOString().slice(0, 10) : null,
    };
  });

  return {
    enfant: {
      id: enfant.id,
      patient_id: enfant.patient_id,
      patient_code: enfant.patient_code,
      nom: `${enfant.first_name} ${enfant.last_name}`,
      birth_date: enfant.birth_date,
      age_jours: Math.floor((aujourdhui - jourEntier(enfant.birth_date)) / 86400000),
      // Le rattachement de l'enfant est le sien, pas celui de sa mere. Ils
      // coincident presque toujours — mais un enfant confie a sa grand-mere
      // peut etre suivi ailleurs, et l'ecran de transfert doit le savoir.
      clinic_id: enfant.clinic_id || null,
      rattachement: enfant.clinic_name || null,
    },
    echeances,
    // Vrai tant qu'une seule regle n'est pas validee : l'interface doit le dire.
    calendrier_provisoire: echeances.some((e) => e.source !== 'officiel'),
  };
}

/** La prochaine echeance a faire ou en retard — celle que le SMS annonce. */
export function prochaineEcheance(calendrier) {
  if (!calendrier) return null;
  return calendrier.echeances
    .filter((e) => e.statut === STATUTS.EN_RETARD || e.statut === STATUTS.A_FAIRE)
    .sort((a, b) => a.date_cible.localeCompare(b.date_cible))[0] || null;
}

/** Enfants d'une mere, avec leur calendrier. */
export async function enfantsDe(motherId) {
  const { rows } = await db.query(
    `SELECT e.id FROM children e WHERE e.mother_id = $1 ORDER BY e.birth_date DESC`,
    [motherId],
  );
  return Promise.all(rows.map((r) => calendrierEnfant(r.id)));
}
