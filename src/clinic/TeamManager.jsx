import { useEffect, useState } from 'react';
import api from '../lib/api.js';
import { Button, Chip, Field, Modal, useToast } from '../ui/index.js';

/**
 * F-19 — Gestion des comptes soignants par le responsable de structure.
 *
 * Réservé au rôle responsable, contrôlé côté serveur et non seulement ici :
 * masquer un bouton n'est pas une autorisation.
 */
const ROLES = [
  { code: 'sage_femme', libelle: 'Sage-femme' },
  { code: 'infirmier', libelle: 'Infirmier' },
  { code: 'responsable', libelle: 'Responsable de structure' },
  { code: 'relais', libelle: 'Relais communautaire' },
];

const libelleRole = (code) => ROLES.find((r) => r.code === code)?.libelle || code;

export default function TeamManager({ ouvert, clinicId, clinicName, onFermer }) {
  const toast = useToast();
  const [equipe, setEquipe] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [creation, setCreation] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [nouveau, setNouveau] = useState(champsVides);

  const charger = () => {
    setErreur(null);
    api.equipe(clinicId).then(setEquipe).catch((e) => {
      setErreur(e.message);
      setEquipe([]);
    });
  };

  useEffect(() => {
    if (ouvert && clinicId) charger();
  }, [ouvert, clinicId]);

  async function creer(e) {
    e.preventDefault();
    setErreur(null);
    setEnCours(true);
    try {
      const cree = await api.creerSoignant({ ...nouveau, clinic_id: clinicId });
      toast(`Compte créé · ${cree.matricule}`);
      setNouveau(champsVides());
      setCreation(false);
      charger();
    } catch (err) {
      setErreur(err.message);
    } finally {
      setEnCours(false);
    }
  }

  async function basculer(soignant) {
    try {
      await api.modifierSoignant(soignant.id, { is_active: !soignant.is_active });
      toast(soignant.is_active
        ? `${soignant.full_name} n'a plus accès`
        : `${soignant.full_name} a de nouveau accès`);
      charger();
    } catch (err) {
      toast(err.message, 'urgence');
    }
  }

  return (
    <Modal ouvert={ouvert} titre={`Comptes soignants · ${clinicName || ''}`} onFermer={onFermer} largeur="max-w-3xl">
      {erreur && (
        <p className="rounded-champ border border-urgence-200 bg-urgence-50 px-3 py-2 text-base text-urgence-700">
          {erreur}
        </p>
      )}

      <div className="overflow-hidden rounded-carte border border-sable-300">
        {equipe === null ? (
          <div className="h-32 animate-pulse bg-sable-100" />
        ) : equipe.length === 0 ? (
          <p className="px-4 py-8 text-center text-base text-sable-600">Aucun compte.</p>
        ) : (
          <table className="w-full text-base">
            <thead className="bg-sable-100">
              <tr className="border-b border-sable-300">
                <Entete>Matricule</Entete>
                <Entete>Nom</Entete>
                <Entete>Rôle</Entete>
                <Entete>Accès</Entete>
                <Entete />
              </tr>
            </thead>
            <tbody>
              {equipe.map((w) => (
                <tr key={w.id} className="border-b border-sable-200 last:border-0">
                  <td className="px-4 py-2.5 font-mono text-base text-sable-800">{w.matricule}</td>
                  <td className="px-4 py-2.5 text-sable-900">{w.full_name}</td>
                  <td className="px-4 py-2.5 text-sable-700">{libelleRole(w.role)}</td>
                  <td className="px-4 py-2.5">
                    {w.is_active
                      ? <Chip ton="sarcelle">Actif</Chip>
                      : <Chip ton="urgence">Désactivé</Chip>}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      onClick={() => basculer(w)}
                      className="font-mono text-micro font-semibold uppercase text-sarcelle-700 transition-colors hover:text-sarcelle-800"
                    >
                      {w.is_active ? 'Désactiver' : 'Réactiver'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {creation ? (
        <form onSubmit={creer} className="flex flex-col gap-4 rounded-carte border border-sable-300 bg-sable-50 p-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              libelle="Matricule"
              placeholder="SF-045"
              value={nouveau.matricule}
              onChange={(e) => setNouveau({ ...nouveau, matricule: e.target.value.toUpperCase() })}
              autoFocus
            />
            <Field
              libelle="Nom complet"
              placeholder="Bineta FAYE"
              value={nouveau.full_name}
              onChange={(e) => setNouveau({ ...nouveau, full_name: e.target.value })}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field libelle="Rôle">
              <select
                value={nouveau.role}
                onChange={(e) => setNouveau({ ...nouveau, role: e.target.value })}
                className="h-10"
              >
                {ROLES.map((r) => <option key={r.code} value={r.code}>{r.libelle}</option>)}
              </select>
            </Field>
            <Field
              libelle="Mot de passe"
              type="password"
              aide="Quatre caractères au minimum (valeur de démonstration)."
              value={nouveau.mot_de_passe}
              onChange={(e) => setNouveau({ ...nouveau, mot_de_passe: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variante="contour" onClick={() => setCreation(false)}>
              Annuler
            </Button>
            <Button type="submit" charge={enCours}>Créer le compte</Button>
          </div>
        </form>
      ) : (
        <div className="flex justify-end">
          <Button onClick={() => setCreation(true)}>Nouveau compte</Button>
        </div>
      )}
    </Modal>
  );
}

function champsVides() {
  return { matricule: '', full_name: '', role: 'sage_femme', mot_de_passe: '' };
}

function Entete({ children }) {
  return (
    <th className="px-4 py-2 text-left font-mono text-micro font-semibold uppercase text-sable-600">
      {children}
    </th>
  );
}
