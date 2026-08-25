// Recharge le jeu de donnees de demonstration.
//
//   npm run db:reset
//
// A lancer avant chaque repetition. La commande fonctionne que le serveur
// tourne ou non : s'il tourne, elle lui delegue le travail, parce que
// PGlite est mono-processus et que deux acces concurrents au meme dossier
// de donnees produisent des etats divergents.

import 'dotenv/config';

const PORT = process.env.PORT || 3001;
const URL_ADMIN = `http://localhost:${PORT}/api/admin/reset`;

function afficher(resume, voie) {
  console.log(
    `\n  ${resume.structures} structures · ${resume.soignants} soignants · ${resume.patientes} patientes` +
    `\n  ${resume.grossesses} grossesses · ${resume.evenements} evenements · ${resume.rendez_vous} rendez-vous` +
    `\n  Aicha DIOP : ${resume.terme_aicha} SA` +
    `\n  Comptes avec mot de passe : ${resume.comptes_avec_mot_de_passe}` +
    `\n  Regles vaccinales : ${resume.regles_vaccinales} (provisoires) · enfants : ${resume.enfants}` +
    `\n  Chaine d'empreintes : ${resume.chaine_valide ? 'valide' : 'CASSEE'}` +
    `\n  (${voie})\n`,
  );
  if (!resume.chaine_valide) process.exitCode = 1;
}

async function viaServeur() {
  const reponse = await fetch(URL_ADMIN, { method: 'POST' });
  if (!reponse.ok) throw new Error(`le serveur a repondu ${reponse.status}`);
  return reponse.json();
}

async function enDirect() {
  const { default: db } = await import('./db.js');
  const { rechargerJeuDeDonnees } = await import('./seed.js');
  const resume = await rechargerJeuDeDonnees();
  await db.close();
  return resume;
}

async function main() {
  console.log('\nSamaSante — rechargement du jeu de donnees');

  let serveurPresent = false;
  try {
    const sonde = await fetch(`http://localhost:${PORT}/api/health`, {
      signal: AbortSignal.timeout(1500),
    });
    serveurPresent = sonde.ok;
  } catch {
    serveurPresent = false;
  }

  if (serveurPresent) {
    afficher(await viaServeur(), 'via le serveur en cours d execution');
  } else {
    afficher(await enDirect(), 'en acces direct, serveur arrete');
  }
}

main().catch((err) => {
  console.error('\nEchec du rechargement :', err.message, '\n');
  process.exit(1);
});
