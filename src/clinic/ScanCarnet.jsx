import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Button, Chip, Modal } from '../ui/index.js';
import { anciennete, clePublique, lireCharge, verifier } from '../lib/qr-client.js';
import { formatDateCourte, formatTelephone } from '../lib/format.js';

/**
 * F-06 — Lecture du QR du carnet.
 *
 * Aucun appel au serveur pendant la lecture : la charge est dans le QR, la
 * clé publique est sur le poste. C'est le seul chemin qui fonctionne sans
 * Internet et sans GSM — celui du village où il n'y a ni l'un ni l'autre.
 */
const ZONE = 'zone-scan-carnet';

export default function ScanCarnet({ ouvert, onFermer, onDossier }) {
  const [charge, setCharge] = useState(null);
  const [signature, setSignature] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [manuel, setManuel] = useState('');
  const lecteur = useRef(null);
  const cle = useRef(null);

  useEffect(() => {
    if (!ouvert) return;
    clePublique().then((k) => { cle.current = k; });
    return () => arreter();
  }, [ouvert]);

  async function arreter() {
    try {
      if (lecteur.current?.isScanning) await lecteur.current.stop();
      lecteur.current?.clear();
    } catch { /* le lecteur peut déjà être arrêté */ }
    lecteur.current = null;
  }

  async function demarrerCamera() {
    setErreur(null);
    try {
      lecteur.current = new Html5Qrcode(ZONE);
      await lecteur.current.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (texte) => { traiter(texte); arreter(); },
        () => { /* image sans QR : normal, on continue */ },
      );
    } catch {
      setErreur(
        "La caméra n'est pas accessible sur cet appareil. Collez le contenu du QR ci-dessous.",
      );
    }
  }

  function traiter(texte) {
    const lue = lireCharge(texte);
    if (!lue) {
      setErreur("Ce QR n'est pas un carnet SamaSanté.");
      return;
    }
    setErreur(null);
    setCharge(lue);
    setSignature(verifier(lue, cle.current));
  }

  function reprendre() {
    setCharge(null);
    setSignature(null);
    setManuel('');
    setErreur(null);
  }

  const age = charge ? anciennete(charge) : null;

  return (
    <Modal
      ouvert={ouvert}
      titre="Lire le carnet"
      onFermer={() => { arreter(); reprendre(); onFermer(); }}
      largeur="max-w-xl"
    >
      {!charge ? (
        <>
          <p className="text-base text-sable-600">
            La lecture ne demande aucun réseau : tout est dans le QR, et la signature
            se vérifie avec la clé publique déjà présente sur ce poste.
          </p>

          <div id={ZONE} className="overflow-hidden rounded-carte bg-sable-900" />

          {erreur && (
            <p className="rounded-champ border border-session-200 bg-session-50 px-3 py-2 text-base text-session-900">
              {erreur}
            </p>
          )}

          <div className="flex flex-col gap-2">
            <label className="font-mono text-micro font-semibold uppercase text-sable-700">
              Ou coller le contenu du QR
            </label>
            <textarea
              rows={3}
              value={manuel}
              onChange={(e) => setManuel(e.target.value)}
              placeholder='{"v":1,"id":"SS-7K4M-92",…}'
              className="w-full rounded-champ border border-sable-400 bg-white px-3 py-2 font-mono text-petit text-sable-900"
            />
          </div>

          <div className="flex justify-between gap-2 border-t border-sable-200 pt-4">
            <Button variante="contour" onClick={demarrerCamera}>Utiliser la caméra</Button>
            <Button disabled={!manuel.trim()} onClick={() => traiter(manuel.trim())}>
              Lire ce contenu
            </Button>
          </div>
        </>
      ) : (
        <>
          {/* RG-17 : on avertit, on ne bloque pas. */}
          {signature?.valide ? (
            <p className="rounded-champ border-l-[3px] border-sarcelle-600 bg-sarcelle-50 px-4 py-3 text-base text-sarcelle-700">
              Signature vérifiée hors ligne. Ce carnet a bien été émis par SamaSanté.
            </p>
          ) : (
            <p className="rounded-champ border-l-[3px] border-session-600 bg-session-50 px-4 py-3 text-base text-session-900">
              <strong>Signature non vérifiée</strong> — {signature?.raison} Les informations
              restent affichées : un carnet légitime peut avoir été réédité. Recoupez-les
              avant tout geste.
            </p>
          )}

          {age?.perime && (
            <p className="rounded-champ border-l-[3px] border-session-600 bg-session-50 px-4 py-3 text-base text-session-900">
              Ce carnet a été imprimé il y a {age.jours} jours. Les informations ont pu changer.
            </p>
          )}

          <section className="flex flex-col rounded-carte border border-sable-300 bg-white">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-sable-300 px-5 py-3">
              <span className="font-mono text-micro font-semibold uppercase text-sable-600">
                Lu sur le carnet · hors ligne
              </span>
              <Chip ton={signature?.valide ? 'sarcelle' : 'session'}>{charge.id}</Chip>
            </header>

            <dl className="flex flex-col">
              <Ligne libelle="Patiente">{charge.n}{charge.a ? `, ${charge.a} ans` : ''}</Ligne>
              <Ligne libelle="Groupe sanguin" fort>
                {charge.bg
                  ? `${charge.bg} (${charge.bgs === 'labo' ? 'laboratoire' : 'déclaré, non vérifié'})`
                  : 'Non renseigné'}
              </Ligne>
              <Ligne libelle="Allergies" alerte={!!charge.al}>{charge.al || 'Aucune connue'}</Ligne>
              <Ligne libelle="Grossesse">
                {charge.gr ? `${charge.gr.sa} SA${charge.gr.par ? `, ${charge.gr.par}e grossesse` : ''}` : 'Aucune en cours'}
              </Ligne>
              <Ligne libelle="Antécédents">{charge.at?.join(', ') || 'Aucun signalé'}</Ligne>
              <Ligne libelle="Structure">{charge.cl || '—'}</Ligne>
              <Ligne libelle="Téléphone">{formatTelephone(charge.tel)}</Ligne>
              <Ligne libelle="Imprimé le">{formatDateCourte(charge.d)}</Ligne>
            </dl>
          </section>

          <div className="flex flex-wrap justify-between gap-2 border-t border-sable-200 pt-4">
            <Button variante="contour" onClick={reprendre}>Lire un autre carnet</Button>
            <Button onClick={() => { arreter(); onDossier(charge.id); }}>
              Rechercher ce dossier
            </Button>
          </div>
        </>
      )}
    </Modal>
  );
}

function Ligne({ libelle, children, fort = false, alerte = false }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-b border-sable-200 px-5 py-2.5 last:border-0">
      <dt className="w-32 flex-none font-mono text-micro uppercase text-sable-600">{libelle}</dt>
      <dd className={[
        'tabulaire',
        fort ? 'text-corps font-semibold' : 'text-base',
        alerte ? 'font-semibold text-urgence-700' : 'text-sable-900',
      ].join(' ')}>
        {children}
      </dd>
    </div>
  );
}
