import { useState } from 'react';
import { useContexte } from '../lib/contexte.jsx';
import Login from './Login.jsx';
import TeamManager from './TeamManager.jsx';
import IndicateurReseau from '../offline/IndicateurReseau.jsx';

/**
 * E-01 — Barre de contexte.
 *
 * La structure active doit se lire depuis le fond de la salle. D'ou la
 * pastille de couleur et le nom en gras : pendant la scene 4, deux onglets
 * sont ouverts cote a cote et le jury doit toujours savoir lequel il regarde.
 *
 * Deux modes coexistent. Sans connexion, les selecteurs sont libres : c'est
 * le chemin des cinq scenes. Une fois connecte, ils se verrouillent sur le
 * jeton — le serveur applique la meme regle, l'interface ne fait que la
 * refleter.
 */
const COULEURS = {
  'CS-NDIA':  'bg-sarcelle-600',
  'CS-MBOUR': 'bg-provenance-600',
  'PS-JOAL':  'bg-session-600',
};

export default function ContextBar() {
  const {
    clinics, clinic, equipe, workerId, changerStructure, setWorkerId,
    soignant, connecter, deconnecter, clinicId,
  } = useContexte();

  const [connexionOuverte, setConnexionOuverte] = useState(false);
  const [equipeOuverte, setEquipeOuverte] = useState(false);

  return (
    <>
      <header className="sticky top-0 z-40 flex h-barre items-center gap-6 border-b border-sable-300 bg-white px-5">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className={['h-3 w-3 rounded-full', COULEURS[clinic?.code] || 'bg-sable-500'].join(' ')}
          />
          <span className="text-section font-semibold tracking-tight text-sable-900">
            SamaSanté
          </span>
        </div>

        <div className="ml-auto flex items-center gap-4">
          <IndicateurReseau />
          {soignant ? (
            <>
              <span className="flex items-center gap-2">
                <span className="font-mono text-micro font-semibold uppercase text-sable-600">
                  Connecté
                </span>
                <span className="text-base font-semibold text-sable-900">
                  {soignant.full_name}
                </span>
                <span className="font-mono text-petit text-sable-600">
                  {soignant.matricule} · {clinic?.name}
                </span>
              </span>

              {soignant.role === 'responsable' && (
                <BoutonBarre onClick={() => setEquipeOuverte(true)}>Comptes</BoutonBarre>
              )}
              <BoutonBarre onClick={deconnecter}>Déconnexion</BoutonBarre>
            </>
          ) : (
            <>
              <Selecteur
                libelle="Vous êtes"
                valeur={clinic?.id || ''}
                onChange={(e) => changerStructure(e.target.value)}
                options={clinics.map((c) => ({ valeur: c.id, texte: c.name }))}
                fort
              />
              <Selecteur
                libelle="Agent"
                valeur={workerId || ''}
                onChange={(e) => setWorkerId(e.target.value)}
                options={equipe.map((w) => ({
                  valeur: w.id,
                  texte: `${w.full_name} · ${w.matricule}`,
                }))}
              />
              <BoutonBarre onClick={() => setConnexionOuverte(true)}>Se connecter</BoutonBarre>
            </>
          )}
        </div>
      </header>

      <Login
        ouvert={connexionOuverte}
        onFermer={() => setConnexionOuverte(false)}
        onConnecte={(s) => {
          connecter(s);
          setConnexionOuverte(false);
        }}
      />

      <TeamManager
        ouvert={equipeOuverte}
        clinicId={clinicId}
        clinicName={clinic?.name}
        onFermer={() => setEquipeOuverte(false)}
      />
    </>
  );
}

function BoutonBarre({ onClick, children }) {
  return (
    <button
      onClick={onClick}
      className="h-9 rounded-champ border border-sable-400 bg-white px-3 font-mono text-micro font-semibold uppercase text-sable-700 transition-colors hover:bg-sable-100"
    >
      {children}
    </button>
  );
}

function Selecteur({ libelle, valeur, onChange, options, fort = false }) {
  return (
    <label className="flex items-center gap-2">
      <span className="font-mono text-micro font-semibold uppercase text-sable-600">
        {libelle}
      </span>
      <select
        value={valeur}
        onChange={onChange}
        className={[
          'h-9 rounded-champ border border-sable-400 bg-white px-2.5 text-base',
          'transition-colors hover:border-sable-500',
          fort ? 'font-semibold text-sable-900' : 'text-sable-800',
        ].join(' ')}
      >
        {options.map((o) => (
          <option key={o.valeur} value={o.valeur}>{o.texte}</option>
        ))}
      </select>
    </label>
  );
}
