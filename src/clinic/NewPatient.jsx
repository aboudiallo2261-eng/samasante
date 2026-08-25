import { useState } from 'react';
import { useContexte } from '../lib/contexte.jsx';
import api from '../lib/api.js';
import { Button, Card, Field, useToast } from '../ui/index.js';

/**
 * Creation d'un dossier patiente — ouverture de la scene 1.
 *
 * Le code patient genere s'affiche en grand a la fin : c'est le premier
 * objet concret que le jury voit, et celui qu'on reprendra en scene 4.
 */
export default function NewPatient({ onCree, onAnnuler }) {
  const { identite, clinic } = useContexte();
  const toast = useToast();

  const [v, setV] = useState({
    first_name: '',
    last_name: '',
    birth_date: '',
    village: '',
    primary_phone: '',
    blood_group: '',
    blood_group_source: 'labo',
    allergies: '',
    lmp_date: '',
    gravidity: '',
    parity: '',
  });
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState(null);
  const [creee, setCreee] = useState(null);

  const poser = (nom, valeur) => setV((x) => ({ ...x, [nom]: valeur }));

  async function soumettre(e) {
    e.preventDefault();
    setErreur(null);

    if (!v.first_name.trim() || !v.last_name.trim()) {
      setErreur('Le prénom et le nom sont obligatoires.');
      return;
    }

    setEnCours(true);
    try {
      const patiente = await api.creerPatiente({
        ...identite,
        first_name: v.first_name,
        last_name: v.last_name,
        birth_date: v.birth_date || null,
        village: v.village || null,
        primary_phone: v.primary_phone || null,
        blood_group: v.blood_group || null,
        blood_group_source: v.blood_group ? v.blood_group_source : null,
        allergies: v.allergies || null,
      });

      if (v.lmp_date) {
        await api.ouvrirGrossesse(patiente.patient_code, {
          ...identite,
          lmp_date: v.lmp_date,
          gravidity: v.gravidity ? Number(v.gravidity) : null,
          parity: v.parity ? Number(v.parity) : null,
        });
      }

      toast(`Dossier créé · ${patiente.patient_code}`);
      setCreee(patiente);
    } catch (err) {
      setErreur(err.message);
    } finally {
      setEnCours(false);
    }
  }

  if (creee) {
    return (
      <div className="flex flex-col gap-5">
        <h1 className="text-titre font-semibold text-sable-900">Dossier créé</h1>

        <Card titre="Code patient">
          <div className="flex flex-col items-center gap-3 py-6">
            <span className="font-mono text-display font-semibold tracking-tight text-sarcelle-700">
              {creee.patient_code}
            </span>
            <p className="max-w-md text-center text-base text-sable-600">
              Ce code est imprimé sur le carnet et dicté au téléphone. Il ne contient
              ni O, ni 0, ni I, ni 1, pour qu'aucune erreur de dictée ne soit possible.
            </p>
          </div>
        </Card>

        <div className="flex gap-2">
          <Button onClick={() => onCree(creee.patient_code)}>
            Ouvrir le dossier de {creee.first_name}
          </Button>
          <Button variante="contour" onClick={onAnnuler}>
            Retour à la liste
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={soumettre} className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <Button variante="discret" onClick={onAnnuler} type="button" className="-ml-4 self-start">
          ‹ Patientes
        </Button>
        <h1 className="text-titre font-semibold text-sable-900">Nouvelle patiente</h1>
        <p className="text-base text-sable-600">
          Le dossier sera rattaché à {clinic?.name}.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card titre="Identité">
          <div className="grid grid-cols-2 gap-4">
            <Field
              libelle="Prénom"
              value={v.first_name}
              onChange={(e) => poser('first_name', e.target.value)}
              autoFocus
            />
            <Field
              libelle="Nom"
              value={v.last_name}
              onChange={(e) => poser('last_name', e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Field
              libelle="Date de naissance"
              type="date"
              value={v.birth_date}
              onChange={(e) => poser('birth_date', e.target.value)}
            />
            <Field
              libelle="Village"
              value={v.village}
              onChange={(e) => poser('village', e.target.value)}
            />
          </div>
          <Field
            libelle="Téléphone"
            inputMode="tel"
            aide="Le numéro peut être celui du mari ou d'un proche."
            value={v.primary_phone}
            onChange={(e) => poser('primary_phone', e.target.value)}
          />
        </Card>

        <Card titre="Données vitales">
          <div className="grid grid-cols-2 gap-4">
            <Field
              libelle="Groupe sanguin"
              placeholder="O+"
              value={v.blood_group}
              onChange={(e) => poser('blood_group', e.target.value.toUpperCase())}
            />
            <Field libelle="Source">
              <select
                value={v.blood_group_source}
                onChange={(e) => poser('blood_group_source', e.target.value)}
                className="h-10"
              >
                <option value="labo">Laboratoire</option>
                <option value="declare">Déclaré par la patiente</option>
              </select>
            </Field>
          </div>
          <p className="text-petit text-sable-600">
            Un groupe déclaré n'a pas la valeur d'un groupe de laboratoire. La source
            s'affichera toujours à côté du résultat.
          </p>
          <Field
            libelle="Allergies connues"
            placeholder="pénicilline"
            value={v.allergies}
            onChange={(e) => poser('allergies', e.target.value)}
          />
        </Card>
      </div>

      <Card titre="Grossesse en cours (facultatif)">
        <div className="grid grid-cols-3 gap-4">
          <Field
            libelle="Dernières règles"
            type="date"
            value={v.lmp_date}
            onChange={(e) => poser('lmp_date', e.target.value)}
          />
          <Field
            libelle="Gestité"
            type="number"
            value={v.gravidity}
            onChange={(e) => poser('gravidity', e.target.value)}
          />
          <Field
            libelle="Parité"
            type="number"
            value={v.parity}
            onChange={(e) => poser('parity', e.target.value)}
          />
        </div>
        <p className="text-petit text-sable-600">
          Le terme et la date prévue d'accouchement se calculent automatiquement.
        </p>
      </Card>

      {erreur && (
        <p className="rounded-champ border border-urgence-200 bg-urgence-50 px-3 py-2 text-base text-urgence-700">
          {erreur}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variante="contour" onClick={onAnnuler}>
          Annuler
        </Button>
        <Button type="submit" charge={enCours}>
          Créer le dossier
        </Button>
      </div>
    </form>
  );
}
