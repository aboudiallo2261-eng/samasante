// Supervision district (F-35, F-36, F-38, section 8.4).
//
// LA REGLE QUI GOUVERNE CE FICHIER
//
// Le tableau des acteurs du cahier des charges est explicite : le superviseur
// district « consulte les indicateurs agreges, SANS ACCES AUX DOSSIERS
// NOMINATIFS ». Aucune fonction de ce module ne retourne de nom, de code
// patient ou de telephone au niveau district. Elles ne retournent que des
// comptes.
//
// La liste nominative des femmes en retard existe — F-36 — mais elle est
// servie a la STRUCTURE qui les suit, pas au district. Le district voit
// combien ; la structure voit qui, parce que c'est elle qui ira les chercher.
//
// POURQUOI CETTE ETAPE EST LE MODELE ECONOMIQUE
//
// Section 20.1 : « le suivi des femmes est le service rendu, la donnee agregee
// est la valeur vendue ». Le district ne paie pas pour que les femmes soient
// suivies — il paie pour des indicateurs qu'il reconstitue aujourd'hui a la
// main, a partir de registres papier, avec des mois de retard.

import db from './db.js';

/** Nombre de CPN a partir duquel le suivi est considere complet (indicateur EDS). */
export const CPN_COMPLET = 4;

/** Au-dela de ce delai sans acte clinique, une femme est comptee en retard. */
export const JOURS_RETARD = 45;

/**
 * Indicateurs agreges d'un district. Aucun nom, aucun code patient.
 */
export async function tableauDeBord(district) {
  const structures = await db.one(
    `SELECT count(*)::int AS n FROM clinics
      WHERE ($1::text IS NULL OR district = $1) AND is_active = TRUE`,
    [district || null],
  );

  // Suivi maternel
  const suivi = await db.one(
    `SELECT
       count(*) FILTER (WHERE pr.status = 'en_cours')::int        AS grossesses_en_cours,
       count(*) FILTER (WHERE pr.status = 'accouchee')::int       AS accouchements,
       count(*) FILTER (WHERE pr.status = 'perdue_de_vue')::int   AS perdues_de_vue
     FROM pregnancies pr
     JOIN patient_clinic_links l
       ON l.patient_id = pr.patient_id AND l.status = 'active' AND l.link_type = 'principale'
     JOIN clinics c ON c.id = l.clinic_id
    WHERE ($1::text IS NULL OR c.district = $1)`,
    [district || null],
  );

  // Consultations prenatales : combien de femmes atteignent le seuil.
  const cpn = await db.one(
    `WITH par_femme AS (
       SELECT pr.patient_id,
              count(*) FILTER (WHERE e.event_type = 'consultation_prenatale')::int AS n
         FROM pregnancies pr
         JOIN patient_clinic_links l
           ON l.patient_id = pr.patient_id AND l.status = 'active' AND l.link_type = 'principale'
         JOIN clinics c ON c.id = l.clinic_id
         LEFT JOIN clinical_events e ON e.pregnancy_id = pr.id
        WHERE ($1::text IS NULL OR c.district = $1)
        GROUP BY pr.patient_id
     )
     SELECT count(*)::int                              AS femmes,
            coalesce(sum(n), 0)::int                   AS cpn_total,
            count(*) FILTER (WHERE n >= $2)::int       AS femmes_cpn_complet,
            coalesce(round(avg(n)::numeric, 1), 0)     AS cpn_par_femme
       FROM par_femme`,
    [district || null, CPN_COMPLET],
  );

  // Rendez-vous : le taux de presence est l'indicateur numero un du projet.
  const rdv = await db.one(
    `SELECT
       count(*)::int                                          AS total,
       count(*) FILTER (WHERE a.status = 'honore')::int        AS honores,
       count(*) FILTER (WHERE a.status = 'confirme')::int      AS confirmes,
       count(*) FILTER (WHERE a.status = 'planifie'
                          AND a.scheduled_at < now())::int     AS manques,
       count(*) FILTER (WHERE a.scheduled_at >= now())::int    AS a_venir
     FROM appointments a
     JOIN clinics c ON c.id = a.clinic_id
    WHERE ($1::text IS NULL OR c.district = $1)`,
    [district || null],
  );

  // Suivi infantile
  const enfants = await db.one(
    `SELECT
       count(DISTINCT e.id)::int AS enfants,
       (SELECT count(*)::int FROM clinical_events ev
         WHERE ev.event_type = 'vaccination')                  AS doses_administrees
     FROM children e
     JOIN patient_clinic_links l
       ON l.patient_id = e.patient_id AND l.status = 'active'
     JOIN clinics c ON c.id = l.clinic_id
    WHERE ($1::text IS NULL OR c.district = $1)`,
    [district || null],
  );

  // Acces d'urgence : doit rester exceptionnel. Un district qui en voit
  // beaucoup a un probleme d'usage, pas un probleme technique.
  const urgences = await db.one(
    `SELECT count(*)::int AS n FROM audit_logs a
       JOIN clinics c ON c.id = a.clinic_id
      WHERE a.action = 'acces_urgence'
        AND a.created_at > now() - interval '30 days'
        AND ($1::text IS NULL OR c.district = $1)`,
    [district || null],
  );

  // Femmes sans acte clinique recent — un COMPTE, jamais des noms.
  const retard = await db.one(
    `WITH derniere AS (
       SELECT pr.patient_id, max(e.occurred_at) AS quand
         FROM pregnancies pr
         JOIN patient_clinic_links l
           ON l.patient_id = pr.patient_id AND l.status = 'active' AND l.link_type = 'principale'
         JOIN clinics c ON c.id = l.clinic_id
         LEFT JOIN clinical_events e ON e.patient_id = pr.patient_id
        WHERE pr.status = 'en_cours' AND ($1::text IS NULL OR c.district = $1)
        GROUP BY pr.patient_id
     )
     SELECT count(*) FILTER (
              WHERE quand IS NULL OR quand < now() - ($2 || ' days')::interval
            )::int AS n
       FROM derniere`,
    [district || null, JOURS_RETARD],
  );

  const tauxPresence = rdv.honores + rdv.confirmes + rdv.manques > 0
    ? Math.round(((rdv.honores + rdv.confirmes) / (rdv.honores + rdv.confirmes + rdv.manques)) * 100)
    : null;

  const tauxCpnComplet = cpn.femmes > 0
    ? Math.round((cpn.femmes_cpn_complet / cpn.femmes) * 100)
    : null;

  return {
    district: district || 'Tous districts',
    arrete_le: new Date().toISOString(),
    structures: structures.n,
    maternel: {
      grossesses_en_cours: suivi.grossesses_en_cours,
      accouchements: suivi.accouchements,
      perdues_de_vue: suivi.perdues_de_vue,
      femmes_en_retard: retard.n,
    },
    consultations: {
      total: cpn.cpn_total,
      par_femme: Number(cpn.cpn_par_femme),
      femmes_suivi_complet: cpn.femmes_cpn_complet,
      taux_suivi_complet: tauxCpnComplet,
      seuil: CPN_COMPLET,
    },
    rendez_vous: {
      total: rdv.total,
      honores: rdv.honores + rdv.confirmes,
      manques: rdv.manques,
      a_venir: rdv.a_venir,
      taux_presence: tauxPresence,
    },
    infantile: {
      enfants_suivis: enfants.enfants,
      doses_administrees: enfants.doses_administrees,
    },
    urgences_30j: urgences.n,
  };
}

/**
 * Repartition par structure — des COMPTES uniquement.
 * C'est ce qui permet au district de voir quelle structure decroche, sans
 * jamais savoir de quelles femmes il s'agit.
 */
export async function parStructure(district) {
  const { rows } = await db.query(
    `SELECT c.id, c.code, c.name, c.type,
            (SELECT count(*)::int FROM patient_clinic_links l
              WHERE l.clinic_id = c.id AND l.status = 'active'
                AND l.link_type = 'principale')                       AS patientes,
            (SELECT count(*)::int FROM pregnancies pr
               JOIN patient_clinic_links l ON l.patient_id = pr.patient_id
              WHERE l.clinic_id = c.id AND l.status = 'active'
                AND pr.status = 'en_cours')                           AS grossesses,
            (SELECT count(*)::int FROM clinical_events e
              WHERE e.clinic_id = c.id
                AND e.event_type = 'consultation_prenatale')          AS consultations,
            (SELECT count(*)::int FROM appointments a
              WHERE a.clinic_id = c.id AND a.status = 'planifie'
                AND a.scheduled_at < now())                           AS rdv_manques,
            (SELECT count(*)::int FROM audit_logs al
              WHERE al.clinic_id = c.id AND al.action = 'acces_urgence'
                AND al.created_at > now() - interval '30 days')       AS urgences_30j
       FROM clinics c
      WHERE c.is_active = TRUE AND ($1::text IS NULL OR c.district = $1)
      ORDER BY c.name`,
    [district || null],
  );
  return rows;
}

/**
 * F-36 — Femmes en retard de consultation, AVEC leurs noms.
 *
 * Servie a la structure qui les suit, jamais au district : il faut un nom
 * pour aller chercher quelqu'un, et le district n'a pas a le connaitre.
 */
export async function femmesEnRetard(clinicId) {
  const { rows } = await db.query(
    `WITH derniere AS (
       SELECT p.id, p.patient_code, p.first_name, p.last_name, p.village, p.primary_phone,
              pr.lmp_date,
              max(e.occurred_at) AS derniere_trace
         FROM pregnancies pr
         JOIN patients p ON p.id = pr.patient_id
         JOIN patient_clinic_links l
           ON l.patient_id = p.id AND l.status = 'active' AND l.link_type = 'principale'
         LEFT JOIN clinical_events e ON e.patient_id = p.id
        WHERE pr.status = 'en_cours' AND l.clinic_id = $1
        GROUP BY p.id, p.patient_code, p.first_name, p.last_name,
                 p.village, p.primary_phone, pr.lmp_date
     )
     SELECT * FROM derniere
      WHERE derniere_trace IS NULL OR derniere_trace < now() - ($2 || ' days')::interval
      ORDER BY derniere_trace ASC NULLS FIRST`,
    [clinicId, JOURS_RETARD],
  );

  return rows.map((r) => ({
    patient_code: r.patient_code,
    nom: `${r.first_name} ${r.last_name}`,
    village: r.village,
    telephone: r.primary_phone,
    derniere_trace: r.derniere_trace,
    jours: r.derniere_trace
      ? Math.floor((Date.now() - new Date(r.derniere_trace).getTime()) / 86400000)
      : null,
  }));
}

/**
 * F-38 — Export au format DHIS2 (dataValueSet).
 *
 * ATTENTION — LA CORRESPONDANCE DES CODES N'EST PAS ETABLIE.
 *
 * DHIS2 identifie chaque indicateur par un UID propre a l'instance du pays.
 * Les codes ci-dessous sont des PLACEHOLDERS : ils devront etre remplaces par
 * les UID reels du DHIS2 national, obtenus aupres du Ministere. Le format,
 * lui, est celui qu'attend l'API DHIS2 — c'est le mecanisme qui est pret,
 * pas la correspondance.
 */
export const CORRESPONDANCE_DHIS2 = {
  grossesses_en_cours:  { code: 'SS_GROSSESSES_EN_COURS',  libelle: 'Grossesses suivies' },
  consultations_total:  { code: 'SS_CPN_TOTAL',            libelle: 'Consultations prenatales realisees' },
  femmes_suivi_complet: { code: 'SS_CPN4',                 libelle: 'Femmes ayant atteint 4 CPN' },
  rdv_honores:          { code: 'SS_RDV_HONORES',          libelle: 'Rendez-vous honores' },
  rdv_manques:          { code: 'SS_RDV_MANQUES',          libelle: 'Rendez-vous manques' },
  accouchements:        { code: 'SS_ACCOUCHEMENTS',        libelle: 'Accouchements enregistres' },
  enfants_suivis:       { code: 'SS_ENFANTS_SUIVIS',       libelle: 'Enfants suivis' },
  doses_administrees:   { code: 'SS_DOSES_VACCIN',         libelle: 'Doses de vaccin administrees' },
  perdues_de_vue:       { code: 'SS_PERDUES_DE_VUE',       libelle: 'Femmes perdues de vue' },
};

export async function exportDhis2(district, periode) {
  const b = await tableauDeBord(district);
  const mois = periode || new Date().toISOString().slice(0, 7).replace('-', '');

  const valeurs = {
    grossesses_en_cours:  b.maternel.grossesses_en_cours,
    consultations_total:  b.consultations.total,
    femmes_suivi_complet: b.consultations.femmes_suivi_complet,
    rdv_honores:          b.rendez_vous.honores,
    rdv_manques:          b.rendez_vous.manques,
    accouchements:        b.maternel.accouchements,
    enfants_suivis:       b.infantile.enfants_suivis,
    doses_administrees:   b.infantile.doses_administrees,
    perdues_de_vue:       b.maternel.perdues_de_vue,
  };

  return {
    // Format dataValueSet attendu par l'API DHIS2.
    dataSet: 'SS_SUIVI_MATERNEL_INFANTILE',
    period: mois,
    orgUnit: district || 'DISTRICT_NON_PRECISE',
    completeDate: new Date().toISOString().slice(0, 10),
    dataValues: Object.entries(valeurs).map(([cle, valeur]) => ({
      dataElement: CORRESPONDANCE_DHIS2[cle].code,
      value: String(valeur),
      comment: CORRESPONDANCE_DHIS2[cle].libelle,
    })),
    // Le drapeau voyage avec l'export : personne ne doit importer ces codes
    // dans un DHIS2 reel en croyant la correspondance faite.
    _correspondance_validee: false,
    _avertissement:
      'Codes provisoires. Les identifiants DHIS2 reels doivent etre obtenus '
      + 'aupres du Ministere de la Sante avant tout import.',
  };
}
