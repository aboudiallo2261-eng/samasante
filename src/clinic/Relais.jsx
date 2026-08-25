import { useEffect, useState } from 'react';
import { useContexte } from '../lib/contexte.jsx';
import api from '../lib/api.js';
import { Button, Card, Chip, EmptyState, Field, Modal, useToast } from '../ui/index.js';
import { formatDateCourte, formatTelephone } from '../lib/format.js';

/**
 * F-31 à F-34 — Le relais communautaire.
 *
 * L'écran le plus dépouillé du produit, et c'est un choix, pas un manque.
 * Un relais accompagne, elle ne soigne pas : elle a besoin de savoir qui
 * n'est pas venue, jamais pourquoi. Aucune constante, aucun antécédent,
 * aucun groupe sanguin ne remonte ici — le serveur ne les envoie même pas.
 *
 * Le cahier des charges appelle ce rôle « le levier d'adoption le plus solide
 * du projet ». C'est la Bajenu Gox qui, au village, fera venir les femmes.
 */
const TONS_ALERTE = {
  rdv_manque: 'session',
  sans_nouvelles: 'urgence',
  vaccin_retard: 'urgence',
  perdue_de_vue: 'urgence',
};

export default function Relais({ onRetour }) {
  const { identite, clinicId, clinic } = useContexte();
  const toast = useToast();

  const [relais, setRelais] = useState([]);
  const [choisi, setChoisi] = useState(null);
  const [groupe, setGroupe] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [visiteDe, setVisiteDe] = useState(null);
  const [signalementDe, setSignalementDe] = useState(null);
  const [ajoutOuvert, setAjoutOuvert] = useState(false);

  useEffect(() => {
    if (!clinicId) return;
    api.relaisDe(clinicId).then((liste) => {
      setRelais(liste);
      setChoisi(liste[0]?.id || null);
    }).catch((e) => setErreur(e.message));
  }, [clinicId]);

  const charger = () => {
    if (!choisi) return;
    api.groupeDuRelais(choisi).then(setGroupe).catch((e) => setErreur(e.message));
  };

  useEffect(() => {
    setGroupe(null);
    charger();
  }, [choisi]);

  if (erreur) {
    return (
      <div className="flex flex-col gap-4">
        <Button variante="discret" onClick={onRetour} className="-ml-4 self-start">‹ Retour</Button>
        <EmptyState titre="Groupe inaccessible" detail={erreur} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <Button variante="discret" onClick={onRetour} className="-ml-4 self-start">
            ‹ Patientes
          </Button>
          <h1 className="text-titre font-semibold text-sable-900">Relais communautaire</h1>
          <p className="text-base text-sable-600">
            {clinic?.name} · les femmes suivies au village
          </p>
        </div>

        {relais.length > 1 && (
          <Field libelle="Relais" className="min-w-[220px]">
            <select value={choisi || ''} onChange={(e) => setChoisi(e.target.value)} className="h-10">
              {relais.map((r) => (
                <option key={r.id} value={r.id}>{r.full_name} · {r.suivies} suivies</option>
              ))}
            </select>
          </Field>
        )}
      </div>

      {relais.length === 0 ? (
        <EmptyState
          titre="Aucun relais dans cette structure"
          detail="Les relais communautaires se créent depuis la gestion des comptes, avec le rôle « relais »."
        />
      ) : !groupe ? (
        <div className="h-64 animate-pulse rounded-carte bg-sable-100" />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-carte border border-sable-300 bg-white px-5 py-4 shadow-carte">
            <div className="flex flex-col gap-0.5">
              <span className="text-corps font-semibold text-sable-900">
                {groupe.relais.full_name}
              </span>
              <span className="font-mono text-petit text-sable-600">
                {groupe.relais.matricule} · {formatTelephone(groupe.relais.phone)}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Chip>{groupe.femmes.length} femmes suivies</Chip>
              {groupe.a_signaler > 0
                ? <Chip ton="urgence">{groupe.a_signaler} à voir</Chip>
                : <Chip ton="sarcelle">Rien à signaler</Chip>}
              <Button variante="contour" onClick={() => setAjoutOuvert(true)}>
                Ajouter une femme
              </Button>
            </div>
          </div>

          {groupe.femmes.length === 0 ? (
            <EmptyState
              titre="Aucune femme dans ce groupe"
              detail="Rattachez les femmes du village que ce relais accompagne."
              action={<Button onClick={() => setAjoutOuvert(true)}>Ajouter une femme</Button>}
            />
          ) : (
            <ul className="flex flex-col gap-3">
              {groupe.femmes.map((f) => (
                <li
                  key={f.patient_code}
                  className={[
                    'flex flex-col gap-3 rounded-carte border-l-[3px] bg-white px-5 py-4',
                    'border-y border-r border-y-sable-300 border-r-sable-300 shadow-carte',
                    f.alertes.length ? 'border-l-urgence-600' : 'border-l-sarcelle-600',
                  ].join(' ')}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-3">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="text-corps font-medium text-sable-900">{f.nom}</span>
                      <span className="font-mono text-base text-sarcelle-700">{f.patient_code}</span>
                      <span className="text-base text-sable-600">{f.village}</span>
                      {f.terme_sa != null && <Chip ton="sarcelle">{f.terme_sa} SA</Chip>}
                    </div>
                    <span className="tabulaire font-mono text-petit text-sable-600">
                      {formatTelephone(f.telephone)}
                    </span>
                  </div>

                  {f.alertes.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {f.alertes.map((a) => (
                        <Chip key={a.type} ton={TONS_ALERTE[a.type] || 'session'}>{a.libelle}</Chip>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-sable-200 pt-3">
                    <span className="text-base text-sable-700">
                      {f.prochain_rdv
                        ? `Prochain rendez-vous le ${formatDateCourte(f.prochain_rdv)}`
                        : 'Aucun rendez-vous prévu'}
                      {f.enfants.length > 0 && ` · ${f.enfants.length} enfant${f.enfants.length > 1 ? 's' : ''}`}
                    </span>
                    <div className="flex gap-2">
                      <button
                        onClick={() => setVisiteDe(f)}
                        className="font-mono text-micro font-semibold uppercase text-sarcelle-700 transition-colors hover:text-sarcelle-800"
                      >
                        Visite à domicile
                      </button>
                      <button
                        onClick={() => setSignalementDe(f)}
                        className="font-mono text-micro font-semibold uppercase text-urgence-700 transition-colors hover:text-urgence-900"
                      >
                        Perdue de vue
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <p className="text-base text-sable-600">
            Cet écran ne montre aucun contenu médical — ni constante, ni antécédent, ni
            groupe sanguin. Un relais accompagne, elle ne soigne pas : elle a besoin de
            savoir qui n'est pas venue, pas de savoir pourquoi.
          </p>
        </>
      )}

      <VisiteDomicile
        femme={visiteDe}
        identite={identite}
        onFermer={() => setVisiteDe(null)}
        onEnregistre={() => { setVisiteDe(null); charger(); toast('Visite enregistrée'); }}
      />

      <Signalement
        femme={signalementDe}
        identite={identite}
        onFermer={() => setSignalementDe(null)}
        onSignale={() => { setSignalementDe(null); charger(); toast('Signalement enregistré', 'urgence'); }}
      />

      <AjoutAuGroupe
        ouvert={ajoutOuvert}
        relaisId={choisi}
        identite={identite}
        onFermer={() => setAjoutOuvert(false)}
        onAjoute={() => { setAjoutOuvert(false); charger(); toast('Femme ajoutée au groupe'); }}
      />
    </div>
  );
}

/** F-34 — Visite à domicile. Une visite est un acte, pas une note de passage. */
function VisiteDomicile({ femme, identite, onFermer, onEnregistre }) {
  const [observations, setObservations] = useState('');
  const [revue, setRevue] = useState(true);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState(null);

  async function enregistrer(e) {
    e.preventDefault();
    setEnCours(true);
    try {
      await api.visiteDomicile(femme.patient_code, { ...identite, revue, observations });
      setObservations('');
      setRevue(true);
      onEnregistre();
    } catch (err) {
      setErreur(err.message);
    } finally {
      setEnCours(false);
    }
  }

  return (
    <Modal ouvert={!!femme} titre={`Visite à domicile · ${femme?.nom || ''}`} onFermer={onFermer}>
      <form onSubmit={enregistrer} className="flex flex-col gap-4">
        <p className="text-base text-sable-600">
          La visite entre au journal clinique, signée par le relais qui l'a faite.
        </p>

        <label className="flex items-center gap-3 rounded-champ border border-sable-300 px-4 py-3">
          <input
            type="checkbox"
            checked={revue}
            onChange={(e) => setRevue(e.target.checked)}
            className="h-4 w-4 accent-sarcelle-600"
          />
          <span className="text-corps text-sable-900">Je l'ai vue</span>
        </label>

        <Field libelle="Observations">
          <textarea
            rows={3}
            value={observations}
            onChange={(e) => setObservations(e.target.value)}
            placeholder="Rencontrée chez elle, va bien, viendra à la prochaine consultation"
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
          <Button type="submit" charge={enCours}>Enregistrer la visite</Button>
        </div>
      </form>
    </Modal>
  );
}

/** F-33 — Signalement d'une femme perdue de vue. */
function Signalement({ femme, identite, onFermer, onSignale }) {
  const [motif, setMotif] = useState('');
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState(null);

  async function signaler(e) {
    e.preventDefault();
    setEnCours(true);
    try {
      await api.signalerPerdueDeVue(femme.patient_code, { ...identite, motif });
      setMotif('');
      onSignale();
    } catch (err) {
      setErreur(err.message);
    } finally {
      setEnCours(false);
    }
  }

  return (
    <Modal ouvert={!!femme} titre={`Signaler ${femme?.nom || ''} perdue de vue`} onFermer={onFermer}>
      <form onSubmit={signaler} className="flex flex-col gap-4">
        <p className="text-base text-sable-700">
          Le relais est souvent la seule à savoir qu'une femme a cessé de venir. Le
          signalement apparaîtra aussi à la structure de santé.
        </p>

        <Field
          libelle="Ce que vous savez"
          placeholder="Partie chez sa belle-mère, plus vue depuis deux mois"
          value={motif}
          onChange={(e) => setMotif(e.target.value)}
          autoFocus
        />

        {erreur && (
          <p className="rounded-champ border border-urgence-200 bg-urgence-50 px-3 py-2 text-base text-urgence-700">
            {erreur}
          </p>
        )}

        <div className="flex justify-end gap-2 border-t border-sable-200 pt-4">
          <Button type="button" variante="contour" onClick={onFermer}>Annuler</Button>
          <Button type="submit" variante="danger" charge={enCours}>Signaler</Button>
        </div>
      </form>
    </Modal>
  );
}

/** F-31 — Rattacher une femme au groupe d'un relais. */
function AjoutAuGroupe({ ouvert, relaisId, identite, onFermer, onAjoute }) {
  const [code, setCode] = useState('');
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState(null);

  async function ajouter(e) {
    e.preventDefault();
    setErreur(null);
    setEnCours(true);
    try {
      await api.ajouterAuGroupe(relaisId, { ...identite, patient_code: code });
      setCode('');
      onAjoute();
    } catch (err) {
      setErreur(err.message);
    } finally {
      setEnCours(false);
    }
  }

  return (
    <Modal ouvert={ouvert} titre="Ajouter une femme au groupe" onFermer={onFermer}>
      <form onSubmit={ajouter} className="flex flex-col gap-4">
        <Field
          libelle="Code patient"
          placeholder="SS-7K4M-92"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          autoFocus
        />

        {erreur && (
          <p className="rounded-champ border border-urgence-200 bg-urgence-50 px-3 py-2 text-base text-urgence-700">
            {erreur}
          </p>
        )}

        <div className="flex justify-end gap-2 border-t border-sable-200 pt-4">
          <Button type="button" variante="contour" onClick={onFermer}>Annuler</Button>
          <Button type="submit" charge={enCours}>Ajouter</Button>
        </div>
      </form>
    </Modal>
  );
}
