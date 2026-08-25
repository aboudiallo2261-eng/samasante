import { useState } from 'react';
import { useContexte } from '../lib/contexte.jsx';
import api from '../lib/api.js';
import { Button, Card, Chip, EmptyState, Field, OtpInput, useToast } from '../ui/index.js';
import ScanCarnet from './ScanCarnet.jsx';

const MOTIFS = [
  'Consultation prénatale',
  'Suivi de grossesse',
  'Accouchement imminent',
  'Vaccination',
  'Avis médical',
];

/**
 * E-05, E-06, E-07 — recherche externe, retour minimal, saisie de l'OTP.
 *
 * Le coeur de la scene 4. Trois etapes enchainees dans un meme ecran, pour
 * que le jury suive le parcours sans changement de contexte.
 */
export default function ExternalSearch({ onRetour, onDossierOuvert, onUrgence }) {
  const { identite, clinic, ouvrirSession } = useContexte();
  const toast = useToast();

  const [etape, setEtape] = useState('recherche');
  const [criteres, setCriteres] = useState({ patient_code: '', phone: '', nom: '', village: '' });
  const [resultats, setResultats] = useState(null);
  const [cible, setCible] = useState(null);
  const [motif, setMotif] = useState(MOTIFS[0]);
  const [demande, setDemande] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [otpErrone, setOtpErrone] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [scanOuvert, setScanOuvert] = useState(false);

  const poser = (nom, valeur) => setCriteres((c) => ({ ...c, [nom]: valeur }));

  /** Repartir d'un formulaire vide : un critère resté rempli fausse l'essai suivant. */
  function nouvelleRecherche() {
    setCriteres({ patient_code: '', phone: '', nom: '', village: '' });
    setResultats(null);
    setErreur(null);
    setEtape('recherche');
  }

  async function rechercher(e) {
    e.preventDefault();
    setErreur(null);
    setEnCours(true);
    try {
      const trouves = await api.rechercher({ ...identite, ...criteres });
      setResultats(trouves);
      setEtape('resultats');
    } catch (err) {
      setErreur(err.message);
    } finally {
      setEnCours(false);
    }
  }

  async function demanderAcces(patient) {
    setErreur(null);
    setEnCours(true);
    try {
      const rep = await api.demanderAcces({
        ...identite,
        patient_code: patient.patient_code,
        reason: motif,
      });
      setCible(patient);
      setDemande({ ...rep, tentatives: 3 });
      setEtape('otp');
      toast('Code envoyé au téléphone de la patiente');
    } catch (err) {
      setErreur(err.message);
    } finally {
      setEnCours(false);
    }
  }

  async function verifier(code) {
    setErreur(null);
    setOtpErrone(false);
    try {
      const session = await api.verifierOtp(demande.session_id, code);
      ouvrirSession(cible.patient_code, session);
      toast(`Dossier ouvert · accès autorisé par la patiente`);
      onDossierOuvert(cible.patient_code);
    } catch (err) {
      setOtpErrone(true);
      setErreur(err.message);
      if (err.donnees?.attempts_left != null) {
        setDemande((d) => ({ ...d, tentatives: err.donnees.attempts_left }));
      }
      setTimeout(() => setOtpErrone(false), 400);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <Button variante="discret" onClick={onRetour} className="-ml-4 self-start">
          ‹ Patientes
        </Button>
        <h1 className="text-titre font-semibold text-sable-900">Rechercher un dossier</h1>
        <p className="text-base text-sable-600">
          Vous êtes {clinic?.name}. Un dossier suivi ailleurs n'est lisible qu'avec
          l'autorisation de la patiente.
        </p>
      </div>

      {etape === 'recherche' && (
        <form onSubmit={rechercher} className="flex flex-col gap-4">
          <Card titre="Trois façons de retrouver un dossier">
            <Field
              libelle="Code patient"
              placeholder="SS-7K4M-92"
              value={criteres.patient_code}
              onChange={(e) => poser('patient_code', e.target.value.toUpperCase())}
              autoFocus
            />
            <div className="flex items-center gap-3">
              <span className="h-px flex-1 bg-sable-200" />
              <button
                type="button"
                onClick={() => setScanOuvert(true)}
                className="rounded-champ border border-sarcelle-600 bg-white px-3 py-1.5 font-mono text-micro font-semibold uppercase text-sarcelle-700 transition-colors hover:bg-sarcelle-50"
              >
                Scanner le carnet
              </button>
              <span className="h-px flex-1 bg-sable-200" />
            </div>
            <Field
              libelle="Téléphone"
              inputMode="tel"
              placeholder="771234567"
              aide="Celui de la patiente, du mari ou d'un accompagnant."
              value={criteres.phone}
              onChange={(e) => poser('phone', e.target.value)}
            />
            <Separateur />
            <div className="grid grid-cols-2 gap-4">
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
          </Card>

          {erreur && <Erreur>{erreur}</Erreur>}

          <div className="flex items-center justify-between gap-3">
            <Button type="button" variante="danger" onClick={onUrgence}>
              ⚠ Accès d'urgence
            </Button>
            <Button type="submit" charge={enCours}>
              Rechercher
            </Button>
          </div>
        </form>
      )}

      {etape === 'resultats' && (
        <div className="flex flex-col gap-4">
          {resultats.length === 0 ? (
            <EmptyState
              titre="Aucun dossier trouvé"
              detail="Vérifiez le code ou le numéro. Aucun soin ne doit être bloqué par un échec d'identification : l'accès d'urgence et le dossier provisoire restent possibles."
            />
          ) : (
            resultats.map((p) => (
              <Card key={p.patient_code} titre="Dossier trouvé">
                <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                  <span className="text-titre font-semibold text-sable-900">{p.display_name}</span>
                  <span className="font-mono text-section font-semibold text-sarcelle-700">
                    {p.patient_code}
                  </span>
                  <span className="text-base text-sable-700">{p.age} ans</span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Chip>{p.village}</Chip>
                  {p.has_active_pregnancy && (
                    <Chip ton="sarcelle">Grossesse en cours · {p.gestational_age_weeks} SA</Chip>
                  )}
                  <Chip>Rattachée à {p.primary_clinic}</Chip>
                </div>

                {/* RG-03 : la recherche ne retourne jamais de contenu medical. */}
                {p.access_required ? (
                  <>
                    <p className="rounded-champ border-l-[3px] border-session-600 bg-session-50 px-4 py-3 text-corps text-session-900">
                      Le contenu du dossier n'est pas accessible sans l'autorisation
                      de la patiente.
                    </p>

                    <div className="flex flex-wrap items-end justify-between gap-3 border-t border-sable-200 pt-4">
                      <Field libelle="Motif de la demande" className="min-w-[240px]">
                        <select value={motif} onChange={(e) => setMotif(e.target.value)} className="h-10">
                          {MOTIFS.map((m) => (
                            <option key={m} value={m}>{m}</option>
                          ))}
                        </select>
                      </Field>
                      <Button onClick={() => demanderAcces(p)} charge={enCours}>
                        Demander l'accès
                      </Button>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-end border-t border-sable-200 pt-4">
                    <Button onClick={() => onDossierOuvert(p.patient_code)}>
                      Ouvrir le dossier
                    </Button>
                  </div>
                )}
              </Card>
            ))
          )}

          {erreur && <Erreur>{erreur}</Erreur>}

          <div className="flex justify-between gap-3">
            <Button variante="danger" onClick={onUrgence}>⚠ Accès d'urgence</Button>
            <Button variante="contour" onClick={nouvelleRecherche}>
              Nouvelle recherche
            </Button>
          </div>
        </div>
      )}

      <ScanCarnet
        ouvert={scanOuvert}
        onFermer={() => setScanOuvert(false)}
        onDossier={(code) => {
          setScanOuvert(false);
          poser('patient_code', code);
        }}
      />

      {etape === 'otp' && (
        <Card titre="Autorisation de la patiente">
          <div className="flex flex-col items-center gap-5 py-4">
            <p className="max-w-md text-center text-corps text-sable-800">
              Un code a été envoyé au téléphone de la patiente
              <span className="ml-1 font-mono font-semibold">({demande.masked_phone})</span>.
            </p>

            <div className="flex items-center gap-2">
              <span className="font-mono text-micro uppercase text-sable-600">Motif</span>
              <Chip ton="sarcelle">{motif}</Chip>
            </div>

            <OtpInput onComplet={verifier} erreur={otpErrone} />

            {erreur ? (
              <p className="text-base font-medium text-urgence-700">{erreur}</p>
            ) : (
              <p className="text-petit text-sable-600">
                Le code expire au bout de dix minutes.
              </p>
            )}

            <p className="font-mono text-micro uppercase text-sable-600">
              Tentatives restantes : {demande.tentatives}
            </p>
          </div>

          <div className="flex justify-between gap-3 border-t border-sable-200 pt-4">
            <Button variante="contour" onClick={() => setEtape('resultats')}>
              Annuler
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}

function Separateur() {
  return (
    <div className="flex items-center gap-3">
      <span className="h-px flex-1 bg-sable-200" />
      <span className="font-mono text-micro uppercase text-sable-600">ou</span>
      <span className="h-px flex-1 bg-sable-200" />
    </div>
  );
}

function Erreur({ children }) {
  return (
    <p className="rounded-champ border border-urgence-200 bg-urgence-50 px-3 py-2 text-base text-urgence-700">
      {children}
    </p>
  );
}
