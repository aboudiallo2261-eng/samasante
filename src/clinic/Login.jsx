import { useState } from 'react';
import api from '../lib/api.js';
import { Button, Field, Modal, useToast } from '../ui/index.js';

/**
 * F-01 — Connexion d'un soignant par matricule et mot de passe.
 *
 * Cet écran est ADDITIF. Le prototype fonctionne sans lui : le sélecteur de
 * la barre de contexte reste le chemin par défaut des cinq scènes. Se
 * connecter ne fait qu'une chose de plus, mais elle est décisive — le jeton
 * impose l'identité côté serveur, là où le sélecteur se contente de
 * l'annoncer. Un soignant connecté ne peut plus agir au nom d'une autre
 * structure, même en modifiant sa requête.
 */
export default function Login({ ouvert, onFermer, onConnecte }) {
  const toast = useToast();
  const [matricule, setMatricule] = useState('');
  const [motDePasse, setMotDePasse] = useState('');
  const [erreur, setErreur] = useState(null);
  const [enCours, setEnCours] = useState(false);

  async function soumettre(e) {
    e.preventDefault();
    setErreur(null);
    setEnCours(true);
    try {
      const soignant = await api.connexion(matricule, motDePasse);
      toast(`Connecté · ${soignant.full_name}`);
      setMatricule('');
      setMotDePasse('');
      onConnecte(soignant);
    } catch (err) {
      setErreur(err.message);
    } finally {
      setEnCours(false);
    }
  }

  return (
    <Modal ouvert={ouvert} titre="Connexion" onFermer={onFermer}>
      <form onSubmit={soumettre} className="flex flex-col gap-4">
        <p className="text-base text-sable-600">
          Votre matricule figure sur votre badge de structure.
        </p>

        <Field
          libelle="Matricule"
          placeholder="SF-012"
          autoComplete="username"
          value={matricule}
          onChange={(e) => setMatricule(e.target.value.toUpperCase())}
          autoFocus
        />

        <Field
          libelle="Mot de passe"
          type="password"
          autoComplete="current-password"
          value={motDePasse}
          onChange={(e) => setMotDePasse(e.target.value)}
        />

        {erreur && (
          <p className="rounded-champ border border-urgence-200 bg-urgence-50 px-3 py-2 text-base text-urgence-700">
            {erreur}
          </p>
        )}

        <div className="flex justify-end gap-2 border-t border-sable-200 pt-4">
          <Button type="button" variante="contour" onClick={onFermer}>
            Annuler
          </Button>
          <Button type="submit" charge={enCours}>
            Se connecter
          </Button>
        </div>
      </form>
    </Modal>
  );
}
