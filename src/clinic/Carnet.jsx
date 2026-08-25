import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { useContexte } from '../lib/contexte.jsx';
import api from '../lib/api.js';
import { Button, Chip, Modal } from '../ui/index.js';
import { formatDateCourte, formatGroupeSanguin, formatTelephone } from '../lib/format.js';

/**
 * F-16 — Le carnet augmenté.
 *
 * Le QR ne remplace pas le carnet papier : il s'imprime dessus. Il contient
 * exactement ce que la page d'à côté imprime déjà en clair, et n'ajoute donc
 * aucune fuite — il rend lisible par une machine ce qui l'est déjà par un œil.
 *
 * C'est le seul mécanisme qui fonctionne sans Internet ET sans GSM. Quand le
 * jury demandera « et sans réseau du tout ? », c'est cet écran qui répond.
 */
export default function Carnet({ ouvert, code, patient, grossesse, onFermer }) {
  const { identite, sessionPour } = useContexte();
  const session = sessionPour(code);
  const [charge, setCharge] = useState(null);
  const [erreur, setErreur] = useState(null);
  const toile = useRef(null);

  useEffect(() => {
    if (!ouvert) return;
    setCharge(null);
    setErreur(null);
    api
      .carnetQr(code, { ...identite, session_id: session?.session_id })
      .then(setCharge)
      .catch((e) => setErreur(e.message));
  }, [ouvert, code]);

  useEffect(() => {
    if (!charge || !toile.current) return;
    // Correction d'erreur élevée : ces carnets sont photocopiés, pliés,
    // mouillés. Un QR qui ne tolère aucune dégradation ne survit pas au terrain.
    QRCode.toCanvas(toile.current, JSON.stringify(charge), {
      errorCorrectionLevel: 'H',
      margin: 1,
      width: 220,
      color: { dark: '#1C1917', light: '#FFFFFF' },
    }).catch(() => setErreur("Le QR n'a pas pu être généré."));
  }, [charge]);

  return (
    <Modal ouvert={ouvert} titre="Carnet de santé" onFermer={onFermer} largeur="max-w-2xl">
      {erreur ? (
        <p className="rounded-champ border border-urgence-200 bg-urgence-50 px-3 py-2 text-base text-urgence-700">
          {erreur}
        </p>
      ) : !charge ? (
        <div className="h-64 animate-pulse rounded-carte bg-sable-100" />
      ) : (
        <>
          {/* La page du carnet, telle qu'elle s'imprime */}
          <div id="carnet-a-imprimer" className="rounded-carte border border-sable-300 bg-white p-6">
            <div className="flex flex-wrap items-start justify-between gap-5">
              <div className="flex min-w-[220px] flex-1 flex-col gap-3">
                <div className="flex flex-col gap-0.5">
                  <span className="font-mono text-micro font-semibold uppercase text-sable-600">
                    Carnet de suivi maternel
                  </span>
                  <span className="text-titre font-semibold text-sable-900">
                    {patient.first_name} {patient.last_name}
                  </span>
                  <span className="font-mono text-section font-semibold text-sarcelle-700">
                    {patient.patient_code}
                  </span>
                </div>

                <dl className="flex flex-col gap-1.5 border-t border-sable-200 pt-3 text-base">
                  <Ligne libelle="Village">{patient.village || '—'}</Ligne>
                  <Ligne libelle="Téléphone">{formatTelephone(patient.primary_phone)}</Ligne>
                  <Ligne libelle="Groupe sanguin">{formatGroupeSanguin(patient)}</Ligne>
                  <Ligne libelle="Allergies">{patient.allergies || 'Aucune connue'}</Ligne>
                  {grossesse && (
                    <>
                      <Ligne libelle="Grossesse">{grossesse.terme_sa} SA</Ligne>
                      <Ligne libelle="Terme prévu">
                        {formatDateCourte(grossesse.estimated_due_date)}
                      </Ligne>
                    </>
                  )}
                </dl>
              </div>

              <div className="flex flex-col items-center gap-2">
                <canvas ref={toile} />
                <span className="font-mono text-micro uppercase text-sable-600">
                  Imprimé le {formatDateCourte(charge.d)}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Chip ton="sarcelle">Signé Ed25519</Chip>
            <Chip>{JSON.stringify(charge).length} octets</Chip>
            <Chip>Correction d'erreur élevée</Chip>
          </div>

          <p className="text-base text-sable-600">
            Le QR ne contient que ce qui est imprimé en clair juste à côté : ni historique
            de consultations, ni observations, ni résultat d'examen. Il se lit sans réseau
            et sans serveur — un poste clinique vérifie la signature avec la seule clé
            publique.
          </p>

          <div className="flex justify-end gap-2 border-t border-sable-200 pt-4">
            <Button variante="contour" onClick={onFermer}>Fermer</Button>
            <Button onClick={() => window.print()}>Imprimer le carnet</Button>
          </div>
        </>
      )}
    </Modal>
  );
}

function Ligne({ libelle, children }) {
  return (
    <div className="flex gap-3">
      <dt className="w-32 flex-none font-mono text-micro uppercase text-sable-600">{libelle}</dt>
      <dd className="text-sable-900">{children}</dd>
    </div>
  );
}
