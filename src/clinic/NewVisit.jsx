import { useState } from 'react';
import { useContexte } from '../lib/contexte.jsx';
import api from '../lib/api.js';
import { ecrireEvenement } from '../offline/sync.js';
import { Button, Field, Modal, useToast } from '../ui/index.js';

/**
 * E-04 — Nouvelle consultation prénatale.
 *
 * Six champs, pas sept. Le formulaire doit se remplir en quarante secondes
 * pendant que le presentateur parle : chaque champ superflu coute du temps
 * de demonstration.
 */
const HEURE_PAR_DEFAUT = '09:00';

export default function NewVisit({ ouvert, code, grossesse, sessionId, onFermer, onEnregistre }) {
  const { identite, clinic } = useContexte();
  const toast = useToast();

  const [valeurs, setValeurs] = useState(() => champsInitiaux(grossesse));
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState(null);

  function poser(nom, valeur) {
    setValeurs((v) => ({ ...v, [nom]: valeur }));
  }

  async function enregistrer(e) {
    e.preventDefault();
    setErreur(null);

    if (!valeurs.terme_sa) {
      setErreur('Le terme est obligatoire.');
      return;
    }

    setEnCours(true);
    try {
      const resultat = await ecrireEvenement(code, {
        ...identite,
        session_id: sessionId,
        event_type: 'consultation_prenatale',
        pregnancy_id: grossesse?.id || null,
        occurred_at: new Date().toISOString(),
        payload: {
          terme_sa: Number(valeurs.terme_sa),
          poids_kg: valeurs.poids_kg ? Number(valeurs.poids_kg) : undefined,
          tension_systolique: valeurs.tension_systolique ? Number(valeurs.tension_systolique) : undefined,
          tension_diastolique: valeurs.tension_diastolique ? Number(valeurs.tension_diastolique) : undefined,
          hauteur_uterine_cm: valeurs.hauteur_uterine_cm ? Number(valeurs.hauteur_uterine_cm) : undefined,
          observations: valeurs.observations?.trim() || undefined,
        },
      });

      if (valeurs.prochain_rdv) {
        // L'heure par défaut est celle d'ouverture des consultations. Elle
        // reste modifiable : une structure peut recevoir l'après-midi.
        await api.planifierRdv({
          clinic_id: identite.clinic_id,
          patient_code: code,
          appointment_type: 'cpn',
          scheduled_at: `${valeurs.prochain_rdv}T${valeurs.heure_rdv || HEURE_PAR_DEFAUT}:00`,
        });
      }

      toast(
        resultat.hors_ligne
          ? 'Enregistrée hors ligne · partira au retour du réseau'
          : `Consultation enregistrée · signée ${clinic?.name}`,
      );
      setValeurs(champsInitiaux(grossesse));
      onEnregistre(resultat.evenement || null);
    } catch (err) {
      setErreur(err.message);
    } finally {
      setEnCours(false);
    }
  }

  return (
    <Modal ouvert={ouvert} titre="Nouvelle consultation prénatale" onFermer={onFermer} largeur="max-w-2xl">
      <form onSubmit={enregistrer} className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-4">
          <Field
            libelle="Terme"
            type="number"
            inputMode="numeric"
            suffixe="SA"
            value={valeurs.terme_sa}
            onChange={(e) => poser('terme_sa', e.target.value)}
            autoFocus
          />
          <Field
            libelle="Poids"
            type="number"
            step="0.1"
            suffixe="kg"
            value={valeurs.poids_kg}
            onChange={(e) => poser('poids_kg', e.target.value)}
          />
        </div>

        <div className="grid grid-cols-3 gap-4">
          <Field
            libelle="TA systolique"
            type="number"
            suffixe="mmHg"
            value={valeurs.tension_systolique}
            onChange={(e) => poser('tension_systolique', e.target.value)}
          />
          <Field
            libelle="TA diastolique"
            type="number"
            suffixe="mmHg"
            value={valeurs.tension_diastolique}
            onChange={(e) => poser('tension_diastolique', e.target.value)}
          />
          <Field
            libelle="Hauteur utérine"
            type="number"
            suffixe="cm"
            value={valeurs.hauteur_uterine_cm}
            onChange={(e) => poser('hauteur_uterine_cm', e.target.value)}
          />
        </div>

        <Field libelle="Observations">
          <textarea
            rows={2}
            value={valeurs.observations}
            onChange={(e) => poser('observations', e.target.value)}
            placeholder="Grossesse évoluant normalement"
            className="py-2"
          />
        </Field>

        <div className="grid grid-cols-[1fr_auto] gap-4">
          <Field
            libelle="Prochain rendez-vous"
            type="date"
            aide="Laisser vide pour ne pas planifier de rendez-vous."
            value={valeurs.prochain_rdv}
            onChange={(e) => poser('prochain_rdv', e.target.value)}
          />
          <Field
            libelle="Heure"
            type="time"
            step="900"
            className="w-32"
            value={valeurs.heure_rdv}
            onChange={(e) => poser('heure_rdv', e.target.value)}
          />
        </div>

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
            Enregistrer la consultation
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function champsInitiaux(grossesse) {
  return {
    terme_sa: grossesse?.terme_sa ?? '',
    poids_kg: '',
    tension_systolique: '',
    tension_diastolique: '',
    hauteur_uterine_cm: '',
    observations: '',
    prochain_rdv: '',
    heure_rdv: HEURE_PAR_DEFAUT,
  };
}
