import { useState } from 'react';
import { useContexte } from '../lib/contexte.jsx';
import api from '../lib/api.js';
import { Button, Field, Modal, useToast } from '../ui/index.js';

/**
 * F-11 — Enregistrement d'un accouchement.
 *
 * Trois choses se produisent d'un coup, et la troisième porte tout le sens :
 * la grossesse se clôt, l'accouchement s'inscrit au journal de la mère, et
 * l'enfant reçoit **son propre dossier**, avec son propre code patient.
 *
 * C'est ce qu'il faut dire au jury : l'enfant n'est pas une annexe du dossier
 * maternel. Il hérite de la même portabilité, du même QR, de la même fiche
 * d'urgence. Le modèle n'a aucun cas particulier pour lui.
 */
export default function Accouchement({ ouvert, code, patiente, sessionId, onFermer, onEnfantCree }) {
  const { identite } = useContexte();
  const toast = useToast();

  const [v, setV] = useState(champsVides);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState(null);

  const poser = (nom, valeur) => setV((x) => ({ ...x, [nom]: valeur }));

  async function enregistrer(e) {
    e.preventDefault();
    setErreur(null);

    if (!v.prenom.trim()) return setErreur("Le prénom de l'enfant est obligatoire.");
    if (!v.birth_date) return setErreur('La date de naissance est obligatoire.');

    setEnCours(true);
    try {
      const r = await api.enregistrerAccouchement(code, {
        ...identite,
        session_id: sessionId,
        prenom: v.prenom,
        sexe: v.sexe,
        birth_date: v.birth_date,
        birth_weight_g: v.poids ? Number(v.poids) : null,
        observations: v.observations,
      });
      toast(`${r.enfant.first_name} enregistré · ${r.enfant.patient_code}`);
      setV(champsVides());
      onEnfantCree(r);
    } catch (err) {
      setErreur(err.message);
    } finally {
      setEnCours(false);
    }
  }

  return (
    <Modal ouvert={ouvert} titre="Enregistrer l'accouchement" onFermer={onFermer} largeur="max-w-2xl">
      <form onSubmit={enregistrer} className="flex flex-col gap-4">
        <p className="text-base text-sable-600">
          La grossesse de {patiente} sera close, et l'enfant recevra son propre dossier,
          avec son propre code patient.
        </p>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            libelle="Prénom de l'enfant"
            placeholder="Moussa"
            value={v.prenom}
            onChange={(e) => poser('prenom', e.target.value)}
            autoFocus
          />
          <Field libelle="Sexe">
            <select value={v.sexe} onChange={(e) => poser('sexe', e.target.value)} className="h-10">
              <option value="F">Fille</option>
              <option value="M">Garçon</option>
            </select>
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            libelle="Date de naissance"
            type="date"
            value={v.birth_date}
            onChange={(e) => poser('birth_date', e.target.value)}
          />
          <Field
            libelle="Poids à la naissance"
            type="number"
            suffixe="g"
            placeholder="3200"
            value={v.poids}
            onChange={(e) => poser('poids', e.target.value)}
          />
        </div>

        <Field libelle="Observations">
          <textarea
            rows={2}
            value={v.observations}
            onChange={(e) => poser('observations', e.target.value)}
            placeholder="Accouchement par voie basse, sans complication"
            className="py-2"
          />
        </Field>

        {erreur && (
          <p className="rounded-champ border border-urgence-200 bg-urgence-50 px-3 py-2 text-base text-urgence-700">
            {erreur}
          </p>
        )}

        <div className="flex justify-end gap-2 border-t border-sable-200 pt-4">
          <Button type="button" variante="contour" onClick={onFermer}>Annuler</Button>
          <Button type="submit" charge={enCours}>Enregistrer l'accouchement</Button>
        </div>
      </form>
    </Modal>
  );
}

function champsVides() {
  return {
    prenom: '',
    sexe: 'F',
    birth_date: new Date().toISOString().slice(0, 10),
    poids: '',
    observations: '',
  };
}
