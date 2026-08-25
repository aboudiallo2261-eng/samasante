import { useState } from 'react';
import { useContexte } from '../lib/contexte.jsx';
import api from '../lib/api.js';
import { Button, Card, Chip, EmptyState, Field, Modal, useToast } from '../ui/index.js';

/**
 * E-09 et E-10 — accès d'urgence.
 *
 * L'urgence ne cherche pas à obtenir un consentement : elle le remplace par
 * la responsabilité a posteriori. Aucun OTP, aucune validation hiérarchique,
 * aucun délai. En contrepartie, un motif en liste fermée, une notification
 * à la patiente, et une ligne rouge au journal.
 *
 * À dire au jury : c'est la vitre d'urgence d'un extincteur. Elle se casse
 * sans clé, mais tout le monde voit qu'elle est cassée.
 */
const MOTIFS = [
  { code: 'patiente_inconsciente', libelle: 'Patiente inconsciente' },
  { code: 'hemorragie', libelle: 'Hémorragie' },
  { code: 'convulsions', libelle: 'Convulsions / éclampsie' },
  { code: 'travail_avance', libelle: 'Travail avancé' },
  { code: 'autre_urgence_vitale', libelle: 'Autre urgence vitale' },
];

export default function EmergencyPanel({ onRetour, onDossierProvisoire }) {
  const { identite, clinic } = useContexte();
  const toast = useToast();

  const [criteres, setCriteres] = useState({ phone: '', nom: '', village: '' });
  const [resultats, setResultats] = useState(null);
  const [cible, setCible] = useState(null);
  const [motif, setMotif] = useState(null);
  const [fiche, setFiche] = useState(null);
  const [alerte, setAlerte] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState(null);

  const poser = (nom, valeur) => setCriteres((c) => ({ ...c, [nom]: valeur }));

  async function rechercher(e) {
    e.preventDefault();
    setErreur(null);
    setEnCours(true);
    try {
      setResultats(await api.rechercher({ ...identite, ...criteres }));
    } catch (err) {
      setErreur(err.message);
    } finally {
      setEnCours(false);
    }
  }

  async function ouvrirFiche(code) {
    setErreur(null);
    setEnCours(true);
    try {
      const r = await api.accesUrgence({ ...identite, patient_code: code, motif: motif.code });
      setFiche(r.fiche);
      setAlerte(r.usage_anormal);
      setCible(null);
      toast('Accès enregistré · patiente et structure notifiées', 'urgence');
    } catch (err) {
      setErreur(err.message);
    } finally {
      setEnCours(false);
    }
  }

  async function creerProvisoire() {
    setEnCours(true);
    try {
      const p = await api.dossierProvisoire({ ...identite, motif: motif?.code });
      toast(`Dossier provisoire ${p.patient_code} créé`);
      onDossierProvisoire(p.patient_code);
    } catch (err) {
      setErreur(err.message);
    } finally {
      setEnCours(false);
    }
  }

  // ---- E-10 : la fiche. Sept lignes, aucune échappatoire. ----
  if (fiche) {
    return (
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <Button variante="discret" onClick={onRetour} className="-ml-4 self-start">
            ‹ Retour
          </Button>
          <h1 className="text-titre font-semibold text-urgence-700">Fiche d'urgence</h1>
        </div>

        <section className="flex flex-col rounded-carte border-2 border-urgence-600 bg-white shadow-carte">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-urgence-200 bg-urgence-50 px-5 py-3">
            <span className="font-mono text-micro font-semibold uppercase text-urgence-700">
              Information vitale
            </span>
            <Chip ton="urgence">{fiche.patient_code}</Chip>
          </header>

          <dl className="flex flex-col">
            {fiche.lignes.map((l, i) => (
              <div
                key={l.libelle}
                className={[
                  'flex flex-wrap items-baseline gap-x-4 gap-y-1 px-5 py-3',
                  i < fiche.lignes.length - 1 ? 'border-b border-sable-200' : '',
                ].join(' ')}
              >
                <dt className="w-36 flex-none font-mono text-micro uppercase text-sable-600">
                  {l.libelle}
                </dt>
                <dd
                  className={[
                    'tabulaire',
                    l.fort ? 'text-section font-semibold' : 'text-corps',
                    l.alerte ? 'font-semibold text-urgence-700' : 'text-sable-900',
                  ].join(' ')}
                >
                  {l.valeur}
                </dd>
              </div>
            ))}
          </dl>

          <footer className="flex flex-wrap items-center gap-2 border-t border-urgence-200 bg-urgence-50 px-5 py-3">
            <span className="font-mono text-micro uppercase text-urgence-700">
              Accès enregistré · notification envoyée à la patiente et à sa structure
            </span>
          </footer>
        </section>

        {/* Aucun bouton ne mène au dossier complet. L'absence est la démonstration. */}
        <p className="text-base text-sable-600">
          Sept lignes : de quoi éviter le mauvais produit ou le mauvais geste. Le dossier
          complet reste fermé — un bouton qui ouvre tout serait pressé par confort.
        </p>

        {alerte && (
          <p className="rounded-champ border-l-[3px] border-urgence-600 bg-urgence-50 px-4 py-3 text-base text-urgence-900">
            Alerte administrative : vous avez déclenché plus de trois accès d'urgence
            sur les trente derniers jours. Votre superviseur en est informé.
          </p>
        )}
      </div>
    );
  }

  // ---- Recherche et sélection ----
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <Button variante="discret" onClick={onRetour} className="-ml-4 self-start">
          ‹ Retour
        </Button>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-titre font-semibold text-sable-900">Accès d'urgence</h1>
          <Chip ton="urgence">Sans consentement</Chip>
        </div>
        <p className="text-base text-sable-600">
          {clinic?.name} · la patiente ne peut pas autoriser l'accès elle-même.
        </p>
      </div>

      <form onSubmit={rechercher}>
        <Card titre="Retrouver qui elle est">
          <p className="text-base text-sable-700">
            N'importe lequel de ces éléments lance la recherche : un numéro fourni par
            un accompagnant, ou un nom et un village.
          </p>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field
              libelle="Téléphone d'un proche"
              inputMode="tel"
              placeholder="771234567"
              value={criteres.phone}
              onChange={(e) => poser('phone', e.target.value)}
              autoFocus
            />
            <Field
              libelle="Nom"
              placeholder="DIOP"
              value={criteres.nom}
              onChange={(e) => poser('nom', e.target.value)}
            />
            <Field
              libelle="Village"
              placeholder="Ndiaganiao"
              value={criteres.village}
              onChange={(e) => poser('village', e.target.value)}
            />
          </div>
          <div className="flex justify-end border-t border-sable-200 pt-4">
            <Button type="submit" charge={enCours}>Rechercher</Button>
          </div>
        </Card>
      </form>

      {erreur && (
        <p className="rounded-champ border border-urgence-200 bg-urgence-50 px-3 py-2 text-base text-urgence-700">
          {erreur}
        </p>
      )}

      {resultats && (
        resultats.length === 0 ? (
          <EmptyState
            titre="Aucun dossier trouvé"
            detail="Aucun soin ne doit être bloqué par un échec d'identification. Ouvrez un dossier provisoire : le rattachement se fera quand la famille apportera le carnet."
            action={
              <Button variante="danger" onClick={creerProvisoire} charge={enCours}>
                Ouvrir un dossier provisoire
              </Button>
            }
          />
        ) : (
          <Card titre={`${resultats.length} résultat${resultats.length > 1 ? 's' : ''} · l'accompagnant reconnaît`}>
            <ul className="flex flex-col">
              {resultats.map((p, i) => (
                <li
                  key={p.patient_code}
                  className={[
                    'flex flex-wrap items-center justify-between gap-3 py-3',
                    i < resultats.length - 1 ? 'border-b border-sable-200' : '',
                  ].join(' ')}
                >
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="text-corps font-medium text-sable-900">{p.display_name}</span>
                    <span className="text-base text-sable-700">{p.age} ans</span>
                    <span className="text-base text-sable-600">{p.village}</span>
                    {p.has_active_pregnancy ? (
                      <Chip ton="sarcelle">enceinte {p.gestational_age_weeks} SA</Chip>
                    ) : (
                      <Chip>pas de grossesse</Chip>
                    )}
                  </div>
                  <Button variante="danger" onClick={() => setCible(p)}>
                    ⚠ Ouvrir la fiche
                  </Button>
                </li>
              ))}
            </ul>
            <div className="border-t border-sable-200 pt-4">
              <Button variante="contour" onClick={creerProvisoire} charge={enCours}>
                Aucune ne correspond · dossier provisoire
              </Button>
            </div>
          </Card>
        )
      )}

      {/* E-09 : motif obligatoire, liste fermée, aucun champ libre. */}
      <Modal
        ouvert={!!cible}
        titre="Motif de l'accès d'urgence"
        onFermer={() => { setCible(null); setMotif(null); }}
      >
        <p className="text-base text-sable-700">
          Dossier de <strong>{cible?.display_name}</strong>. Cet accès sera notifié à la
          patiente et à sa structure, et enregistré au journal.
        </p>

        <div className="flex flex-col gap-1">
          {MOTIFS.map((m) => (
            <label
              key={m.code}
              className={[
                'flex cursor-pointer items-center gap-3 rounded-champ border px-4 py-3 transition-colors',
                motif?.code === m.code
                  ? 'border-urgence-600 bg-urgence-50'
                  : 'border-sable-300 hover:bg-sable-50',
              ].join(' ')}
            >
              <input
                type="radio"
                name="motif"
                checked={motif?.code === m.code}
                onChange={() => setMotif(m)}
                className="h-4 w-4 accent-urgence-600"
              />
              <span className="text-corps text-sable-900">{m.libelle}</span>
            </label>
          ))}
        </div>

        <div className="flex justify-between gap-2 border-t border-sable-200 pt-4">
          <Button variante="contour" onClick={() => { setCible(null); setMotif(null); }}>
            Annuler
          </Button>
          <Button
            variante="danger"
            disabled={!motif}
            charge={enCours}
            onClick={() => ouvrirFiche(cible.patient_code)}
          >
            Ouvrir la fiche
          </Button>
        </div>
      </Modal>
    </div>
  );
}
