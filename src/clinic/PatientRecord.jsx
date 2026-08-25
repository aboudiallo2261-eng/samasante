import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useContexte } from '../lib/contexte.jsx';
import api from '../lib/api.js';
import {
  Button,
  Card,
  Chip,
  Donnee,
  EmptyState,
  SessionBanner,
  Timeline,
  useToast,
} from '../ui/index.js';
import NewVisit from './NewVisit.jsx';
import AccessLog from './AccessLog.jsx';
import Carnet from './Carnet.jsx';
import Accouchement from './Accouchement.jsx';
import Vaccins from './Vaccins.jsx';
import Transfert from './Transfert.jsx';
import {
  age,
  formatDateCourte,
  formatGroupeSanguin,
  formatHeureH,
  formatTelephone,
} from '../lib/format.js';

/**
 * E-03 et E-08 — fiche patiente, avec ou sans session d'acces.
 *
 * Le meme ecran sert les deux cas. Quand la structure n'est pas celle de
 * rattachement, un bandeau ambre a compte a rebours s'ajoute en tete : il
 * rappelle en permanence que l'acces est temporaire et motive. C'est le
 * contraste entre cet ecran et le retour minimal qui raconte le consentement.
 */
export default function PatientRecord({ code, onRetour }) {
  const { identite, clinicId, sessionPour, fermerSession } = useContexte();
  const session = sessionPour(code);

  const [dossier, setDossier] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [saisieOuverte, setSaisieOuverte] = useState(false);
  const [journalOuvert, setJournalOuvert] = useState(false);
  const [carnetOuvert, setCarnetOuvert] = useState(false);
  const [accouchementOuvert, setAccouchementOuvert] = useState(false);
  const [transfertOuvert, setTransfertOuvert] = useState(false);
  const [vaccinsDe, setVaccinsDe] = useState(null);
  const [enfants, setEnfants] = useState([]);
  const [dernierEcrit, setDernierEcrit] = useState(null);

  const parametres = useMemo(
    () => ({ ...identite, session_id: session?.session_id }),
    [identite, session?.session_id],
  );

  // Lire un dossier ecrit une ligne au journal d'acces. La lecture n'est donc
  // pas idempotente, et deux requetes simultanees identiques produiraient deux
  // lignes pour un seul acces reel — ce que le jury verrait dans le journal.
  // On mutualise donc les requetes en vol.
  const enVol = useRef(null);

  const charger = useCallback(() => {
    setErreur(null);

    const cle = `${code}|${parametres.clinic_id}|${parametres.session_id || ''}`;
    if (enVol.current?.cle === cle) return enVol.current.promesse;

    const promesse = api
      .dossier(code, parametres)
      .then((d) => {
        setDossier(d);
        return d;
      })
      .catch((e) => setErreur(e.message))
      .finally(() => {
        if (enVol.current?.cle === cle) enVol.current = null;
      });

    enVol.current = { cle, promesse };
    return promesse;
  }, [code, parametres]);

  useEffect(() => {
    if (parametres.clinic_id) charger();
  }, [charger, parametres.clinic_id]);

  // Les enfants de la patiente, avec leur calendrier vaccinal.
  useEffect(() => {
    if (!parametres.clinic_id) return;
    api.enfants(code, parametres).then(setEnfants).catch(() => setEnfants([]));
  }, [code, parametres.clinic_id, parametres.session_id, dernierEcrit]);

  if (erreur) {
    return (
      <div className="flex flex-col gap-4">
        <Button variante="discret" onClick={onRetour} className="-ml-4 self-start">
          ‹ Retour
        </Button>
        <EmptyState
          titre="Dossier inaccessible"
          detail={erreur}
          action={<Button variante="contour" onClick={onRetour}>Revenir à la recherche</Button>}
        />
      </div>
    );
  }

  if (!dossier) {
    return <div className="h-64 animate-pulse rounded-carte bg-sable-100" />;
  }

  const { patient, grossesse, evenements, rendez_vous, rattachement } = dossier;
  const prochainRdv = rendez_vous.find(
    (r) => r.status === 'planifie' && new Date(r.scheduled_at) > new Date(),
  );

  // Marque l'evenement qui vient d'etre ecrit, pour qu'il apparaisse en fondu.
  const evenementsAffiches = evenements.map((e) => ({
    ...e,
    nouveau: e.id === dernierEcrit,
  }));

  return (
    <div className="flex flex-col gap-5">
      {session && (
        <SessionBanner
          expiresAt={session.expires_at}
          motif={session.reason}
          agent={session.agent}
          onFermer={() => {
            fermerSession(code);
            onRetour();
          }}
        />
      )}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <Button variante="discret" onClick={onRetour} className="-ml-4 self-start">
            ‹ Patientes
          </Button>
          <div className="flex flex-wrap items-baseline gap-3">
            <h1 className="text-titre font-semibold text-sable-900">
              {patient.first_name} {patient.last_name}
            </h1>
            <span className="font-mono text-section font-semibold text-sarcelle-700">
              {patient.patient_code}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variante="contour" onClick={() => setTransfertOuvert(true)}>
            Transférer
          </Button>
          <Button variante="contour" onClick={() => setCarnetOuvert(true)}>
            Carnet · QR
          </Button>
          <Button variante="contour" onClick={() => setJournalOuvert(true)}>
            Journal d'accès
          </Button>
          {grossesse && (
            <Button variante="contour" onClick={() => setAccouchementOuvert(true)}>
              Accouchement
            </Button>
          )}
          <Button onClick={() => setSaisieOuverte(true)}>Nouvelle consultation</Button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card titre="Identité">
          <div className="grid grid-cols-2 gap-4">
            <Donnee libelle="Âge">{age(patient.birth_date)} ans</Donnee>
            <Donnee libelle="Village">{patient.village || '—'}</Donnee>
            <Donnee libelle="Téléphone">{formatTelephone(patient.primary_phone)}</Donnee>
            <Donnee libelle="Rattachement">{rattachement?.name || '—'}</Donnee>
          </div>

          {/* RG-12 : le groupe sanguin ne s'affiche jamais sans sa source. */}
          <div className="flex flex-col gap-0.5 border-t border-sable-200 pt-3">
            <span className="font-mono text-micro uppercase text-sable-600">Groupe sanguin</span>
            <span className="text-base text-sable-900">{formatGroupeSanguin(patient)}</span>
          </div>

          <div className="flex flex-col gap-0.5">
            <span className="font-mono text-micro uppercase text-sable-600">Allergies</span>
            <span
              className={[
                'text-base',
                patient.allergies ? 'font-medium text-urgence-700' : 'text-sable-600',
              ].join(' ')}
            >
              {patient.allergies || 'Aucune connue'}
            </span>
          </div>
        </Card>

        <Card titre="Grossesse">
          {grossesse ? (
            <>
              <div className="flex items-baseline gap-2">
                <span className="tabulaire text-display font-semibold text-sarcelle-700">
                  {grossesse.terme_sa}
                </span>
                <span className="text-section text-sable-700">SA</span>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Donnee libelle="Accouchement prévu">
                  {formatDateCourte(grossesse.estimated_due_date)}
                </Donnee>
                <Donnee libelle="Gestité / parité">
                  {grossesse.gravidity ?? '—'} / {grossesse.parity ?? '—'}
                </Donnee>
              </div>
              {grossesse.risk_factors?.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 border-t border-sable-200 pt-3">
                  <span className="font-mono text-micro uppercase text-sable-600">Antécédents</span>
                  {grossesse.risk_factors.map((f) => (
                    <Chip key={f} ton="urgence">{f}</Chip>
                  ))}
                </div>
              )}
              {prochainRdv && (
                <div className="flex flex-wrap items-end justify-between gap-3 border-t border-sable-200 pt-3">
                  <div className="flex flex-col gap-0.5">
                    <span className="font-mono text-micro uppercase text-sable-600">
                      Prochain rendez-vous
                    </span>
                    <span className="tabulaire text-base text-sable-900">
                      {formatDateCourte(prochainRdv.scheduled_at)} à{' '}
                      {formatHeureH(prochainRdv.scheduled_at)} · {prochainRdv.clinic_name}
                    </span>
                  </div>
                  <BoutonRappel rendezVous={prochainRdv} />
                </div>
              )}
            </>
          ) : (
            <p className="text-base text-sable-600">Aucune grossesse en cours.</p>
          )}
        </Card>
      </div>

      <Card
        titre={`Journal clinique · ${evenements.length} événement${evenements.length > 1 ? 's' : ''}`}
        action={
          <button
            onClick={charger}
            className="font-mono text-micro font-semibold uppercase text-sarcelle-700 transition-colors hover:text-sarcelle-800"
          >
            Rafraîchir
          </button>
        }
      >
        {evenements.length === 0 ? (
          <EmptyState
            titre="Journal vide"
            detail="La première consultation saisie apparaîtra ici."
          />
        ) : (
          <Timeline evenements={evenementsAffiches} cliniqueCourante={clinicId} />
        )}
      </Card>

      <NewVisit
        ouvert={saisieOuverte}
        code={code}
        grossesse={grossesse}
        sessionId={session?.session_id}
        onFermer={() => setSaisieOuverte(false)}
        onEnregistre={(evenement) => {
          setSaisieOuverte(false);
          setDernierEcrit(evenement?.id || null);
          charger();
        }}
      />

      {/* Les enfants de la patiente — chacun avec son dossier propre. */}
      {enfants.length > 0 && (
        <Card titre={`Enfants · ${enfants.length}`}>
          <ul className="flex flex-col gap-2">
            {enfants.map((c) => {
              const enRetard = c.echeances.filter((e) => e.statut === 'en_retard').length;
              const aFaire = c.echeances.filter((e) => e.statut === 'a_faire').length;
              return (
                <li
                  key={c.enfant.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-champ border border-sable-300 bg-white px-4 py-3"
                >
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="text-corps font-medium text-sable-900">{c.enfant.nom}</span>
                    <span className="font-mono text-base text-sarcelle-700">
                      {c.enfant.patient_code}
                    </span>
                    <span className="text-base text-sable-600">{c.enfant.age_jours} jours</span>
                    {enRetard > 0 && <Chip ton="urgence">{enRetard} vaccin{enRetard > 1 ? 's' : ''} en retard</Chip>}
                    {enRetard === 0 && aFaire > 0 && <Chip ton="session">{aFaire} à faire</Chip>}
                    {enRetard === 0 && aFaire === 0 && <Chip ton="sarcelle">À jour</Chip>}
                  </div>
                  <button
                    onClick={() => setVaccinsDe(c.enfant.patient_code)}
                    className="font-mono text-micro font-semibold uppercase text-sarcelle-700 transition-colors hover:text-sarcelle-800"
                  >
                    Vaccinations
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <Accouchement
        ouvert={accouchementOuvert}
        code={code}
        patiente={`${patient.first_name} ${patient.last_name}`}
        sessionId={session?.session_id}
        onFermer={() => setAccouchementOuvert(false)}
        onEnfantCree={(r) => {
          setAccouchementOuvert(false);
          setDernierEcrit(r.enfant.id);
          charger();
        }}
      />

      <Vaccins
        ouvert={!!vaccinsDe}
        code={vaccinsDe}
        sessionId={session?.session_id}
        onFermer={() => setVaccinsDe(null)}
      />

      <Transfert
        ouvert={transfertOuvert}
        code={code}
        patiente={`${patient.first_name} ${patient.last_name}`}
        rattachement={rattachement}
        enfants={enfants}
        sessionId={session?.session_id}
        onFermer={() => setTransfertOuvert(false)}
        onTransfere={onRetour}
      />

      <Carnet
        ouvert={carnetOuvert}
        code={code}
        patient={patient}
        grossesse={grossesse}
        onFermer={() => setCarnetOuvert(false)}
      />

      <AccessLog
        ouvert={journalOuvert}
        code={code}
        patiente={`${patient.first_name} ${patient.last_name}`}
        onFermer={() => setJournalOuvert(false)}
      />
    </div>
  );
}

/**
 * Envoi manuel du rappel — scène 3.
 *
 * En production, l'ordonnanceur émet les rappels trois jours avant puis la
 * veille (RG-13). Ce bouton n'existe que pour la démonstration : il fait
 * tomber le SMS à la seconde où le présentateur le décide.
 */
function BoutonRappel({ rendezVous }) {
  const toast = useToast();
  const [enCours, setEnCours] = useState(false);

  async function envoyer(modele) {
    setEnCours(true);
    try {
      await api.envoyerRappel(rendezVous.id, modele);
      toast('Rappel envoyé · visible sur le téléphone');
    } catch (err) {
      toast(err.message, 'urgence');
    } finally {
      setEnCours(false);
    }
  }

  return (
    <div className="flex items-center gap-1.5">
      <Button
        variante="contour"
        onClick={() => envoyer('RDV_J3')}
        charge={enCours}
        className="h-9 px-3 text-petit"
      >
        Envoyer le rappel
      </Button>
      <button
        onClick={() => envoyer('RDV_J1')}
        disabled={enCours}
        title="Rappel de la veille"
        className="h-9 rounded-champ border border-sable-400 bg-white px-2.5 font-mono text-micro font-semibold uppercase text-sable-700 transition-colors hover:bg-sable-100 disabled:opacity-50"
      >
        J-1
      </button>
    </div>
  );
}
