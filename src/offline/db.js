import Dexie from 'dexie';

/**
 * Base locale du poste clinique (section 15.1).
 *
 * Chaque poste garde les dossiers de ses propres patientes et ceux consultés
 * récemment. Il ne détient JAMAIS toute la base nationale — c'est le principe
 * P1 : le dossier vit au centre, les structures n'en ont qu'une copie de
 * travail.
 *
 * Ce que la structure garde après une consultation externe : ce qu'elle a
 * écrit elle-même, parce que c'est son acte médical et qu'elle en répond.
 * Le reste est purgé à l'expiration de la session (section 15.5).
 */
export const base = new Dexie('samasante');

base.version(1).stores({
  // File d'attente : les événements créés sans réseau.
  file: '&id, patient_code, clinic_id, cree_le, statut',
  // Copie de travail des dossiers, pour lire hors ligne.
  dossiers: '&patient_code, clinic_id, mis_a_jour_le',
  // Marqueur de la dernière synchronisation, par structure.
  synchro: '&clinic_id',
});

/** Met un événement en file d'attente. L'identifiant est généré ici. */
export async function mettreEnFile(evenement) {
  const ligne = {
    id: crypto.randomUUID(),
    ...evenement,
    cree_le: new Date().toISOString(),
    statut: 'en_attente',
    tentatives: 0,
  };
  await base.file.add(ligne);
  return ligne;
}

export const fileEnAttente = () => base.file.where('statut').equals('en_attente').toArray();

export const compterEnAttente = () => base.file.where('statut').equals('en_attente').count();

export async function marquerEnvoyes(ids) {
  await base.file.where('id').anyOf(ids).delete();
}

export async function marquerEchoues(rejets) {
  for (const r of rejets) {
    const ligne = await base.file.get(r.id);
    if (!ligne) continue;
    await base.file.update(r.id, {
      statut: 'echec',
      raison: r.raison,
      tentatives: (ligne.tentatives || 0) + 1,
    });
  }
}

export const fileEnEchec = () => base.file.where('statut').equals('echec').toArray();

/** Copie de travail d'un dossier, pour la lecture hors ligne. */
export async function garderDossier(patientCode, clinicId, dossier) {
  await base.dossiers.put({
    patient_code: patientCode,
    clinic_id: clinicId,
    dossier,
    mis_a_jour_le: new Date().toISOString(),
  });
}

export async function dossierLocal(patientCode) {
  const ligne = await base.dossiers.get(patientCode);
  return ligne?.dossier || null;
}

/** Section 15.5 : purge de ce qui n'appartient pas à la structure. */
export async function purgerDossier(patientCode) {
  await base.dossiers.delete(patientCode);
}

export async function dernierePull(clinicId) {
  const ligne = await base.synchro.get(clinicId);
  return ligne?.depuis || null;
}

export async function noterPull(clinicId, quand) {
  await base.synchro.put({ clinic_id: clinicId, depuis: quand });
}

/** Remise à zéro complète — utilisée entre deux répétitions. */
export async function viderTout() {
  await Promise.all([base.file.clear(), base.dossiers.clear(), base.synchro.clear()]);
}
