import { useEffect, useState } from 'react';
import { useContexte } from '../lib/contexte.jsx';
import api from '../lib/api.js';
import { Button, Chip, Modal, useToast } from '../ui/index.js';
import { formatDateCourte } from '../lib/format.js';

/**
 * F-12, F-24 — Calendrier vaccinal d'un enfant.
 *
 * Les dates ne sont pas dans le code : elles viennent de la table de règles.
 * Tant que ces règles ne sont pas validées par le Ministère, l'écran le dit —
 * en évidence, pas en petits caractères. Afficher un calendrier vaccinal
 * deviné sans le signaler serait la faute la plus grave de ce produit.
 */
const TONS = {
  fait:      { ton: 'sarcelle', libelle: 'Fait' },
  a_faire:   { ton: 'session',  libelle: 'À faire' },
  en_retard: { ton: 'urgence',  libelle: 'En retard' },
  bientot:   { ton: 'neutre',   libelle: 'À venir' },
};

export default function Vaccins({ ouvert, code, sessionId, onFermer }) {
  const { identite } = useContexte();
  const toast = useToast();

  const [calendrier, setCalendrier] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [enCours, setEnCours] = useState(null);

  const charger = () => {
    setErreur(null);
    api
      .calendrierVaccinal(code, { clinic_id: identite.clinic_id, session_id: sessionId })
      .then(setCalendrier)
      .catch((e) => setErreur(e.message));
  };

  useEffect(() => {
    if (!ouvert) return;
    setCalendrier(null);
    charger();
  }, [ouvert, code]);

  async function administrer(e) {
    setEnCours(`${e.vaccine_code}-${e.dose_number}`);
    try {
      const r = await api.enregistrerVaccin(code, {
        ...identite,
        session_id: sessionId,
        vaccine_code: e.vaccine_code,
        dose_number: e.dose_number,
      });
      setCalendrier(r.calendrier);
      toast(`${e.vaccine_code} ${e.dose_number} enregistré`);
    } catch (err) {
      toast(err.message, 'urgence');
    } finally {
      setEnCours(null);
    }
  }

  async function rappeler() {
    setEnCours('rappel');
    try {
      const r = await api.rappelVaccinal(code, identite);
      toast(`Rappel envoyé · ${r.echeance.vaccine_code} ${r.echeance.dose_number}`);
    } catch (err) {
      toast(err.message, 'urgence');
    } finally {
      setEnCours(null);
    }
  }

  const enfant = calendrier?.enfant;
  const enRetard = calendrier?.echeances.filter((e) => e.statut === 'en_retard').length || 0;

  return (
    <Modal
      ouvert={ouvert}
      titre={enfant ? `Vaccinations · ${enfant.nom}` : 'Vaccinations'}
      onFermer={onFermer}
      largeur="max-w-3xl"
    >
      {erreur ? (
        <p className="rounded-champ border border-urgence-200 bg-urgence-50 px-3 py-2 text-base text-urgence-700">
          {erreur}
        </p>
      ) : !calendrier ? (
        <div className="h-64 animate-pulse rounded-carte bg-sable-100" />
      ) : (
        <>
          {/* La provenance des règles, en évidence. */}
          {calendrier.calendrier_provisoire && (
            <p className="rounded-champ border-l-[3px] border-session-600 bg-session-50 px-4 py-3 text-base text-session-900">
              <strong>Calendrier provisoire.</strong> Ces échéances proviennent d'une table
              de règles qui n'a pas encore été validée sur le Programme Élargi de Vaccination
              en vigueur. Elles doivent être confirmées auprès du Ministère de la Santé avant
              tout usage clinique.
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Chip>{enfant.patient_code}</Chip>
            <Chip>{enfant.age_jours} jours</Chip>
            <Chip>Né le {formatDateCourte(enfant.birth_date)}</Chip>
            {enRetard > 0 && <Chip ton="urgence">{enRetard} en retard</Chip>}
          </div>

          <div className="overflow-hidden rounded-carte border border-sable-300">
            <table className="w-full text-base">
              <thead className="bg-sable-100">
                <tr className="border-b border-sable-300">
                  <Entete>Vaccin</Entete>
                  <Entete>Échéance</Entete>
                  <Entete>Au plus tard</Entete>
                  <Entete>Statut</Entete>
                  <Entete />
                </tr>
              </thead>
              <tbody>
                {calendrier.echeances.map((e) => {
                  const t = TONS[e.statut];
                  const cle = `${e.vaccine_code}-${e.dose_number}`;
                  return (
                    <tr
                      key={cle}
                      className={[
                        'border-b border-sable-200 last:border-0',
                        e.statut === 'en_retard' ? 'bg-urgence-50' : '',
                      ].join(' ')}
                    >
                      <td className="px-4 py-2.5">
                        <span className="font-mono text-base text-sable-900">
                          {e.vaccine_code} {e.dose_number}
                        </span>
                        <span className="ml-2 text-petit text-sable-600">{e.label}</span>
                      </td>
                      <td className="tabulaire px-4 py-2.5 text-sable-800">
                        {formatDateCourte(e.date_cible)}
                      </td>
                      <td className="tabulaire px-4 py-2.5 text-sable-600">
                        {formatDateCourte(e.date_limite)}
                      </td>
                      <td className="px-4 py-2.5">
                        <Chip ton={t.ton}>{t.libelle}</Chip>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {e.statut === 'fait' ? (
                          <span className="tabulaire font-mono text-micro text-sable-600">
                            {formatDateCourte(e.fait_le)}
                          </span>
                        ) : (
                          <button
                            onClick={() => administrer(e)}
                            disabled={enCours === cle}
                            className="font-mono text-micro font-semibold uppercase text-sarcelle-700 transition-colors hover:text-sarcelle-800 disabled:opacity-50"
                          >
                            {enCours === cle ? '…' : 'Enregistrer'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap justify-between gap-2 border-t border-sable-200 pt-4">
            <Button variante="contour" onClick={rappeler} charge={enCours === 'rappel'}>
              Envoyer un rappel à la mère
            </Button>
            <Button variante="contour" onClick={onFermer}>Fermer</Button>
          </div>
        </>
      )}
    </Modal>
  );
}

function Entete({ children }) {
  return (
    <th className="px-4 py-2 text-left font-mono text-micro font-semibold uppercase text-sable-600">
      {children}
    </th>
  );
}
