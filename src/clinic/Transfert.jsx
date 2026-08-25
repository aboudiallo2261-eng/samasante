import { useState } from 'react';
import { useContexte } from '../lib/contexte.jsx';
import api from '../lib/api.js';
import { Button, Field, Modal, useToast } from '../ui/index.js';

/**
 * F-13 — Transfert de rattachement.
 *
 * L'écran le plus court du produit, et l'un des plus parlants. RG-11 : un
 * changement de rattachement ne modifie aucun événement clinique. Transférer
 * ne déplace rien — cela clôt un lien et en ouvre un autre.
 *
 * Le compte d'événements conservés s'affiche après coup, exprès : c'est la
 * preuve visible que le dossier n'a pas bougé, seulement les droits d'accès.
 *
 * Les enfants mineurs suivent leur mère. L'écran les nomme AVANT de confirmer :
 * transférer trois dossiers quand le soignant croit en transférer un seul
 * serait un effet de bord, même s'il est le bon.
 */
export default function Transfert({ ouvert, code, patiente, rattachement, enfants = [], sessionId, onFermer, onTransfere }) {
  const { identite, clinics, clinicId } = useContexte();
  const toast = useToast();

  const [vers, setVers] = useState('');
  const [motif, setMotif] = useState('');
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState(null);
  const [resultat, setResultat] = useState(null);

  const destinations = clinics.filter((c) => c.id !== rattachement?.id);

  // La même règle que le serveur, pour l'annoncer — jamais pour la décider :
  // c'est la réponse du serveur qui fait foi, et elle est affichée ensuite.
  const suivent = enfants
    .map((c) => c.enfant)
    .filter((e) => e.clinic_id && e.clinic_id === rattachement?.id);
  const restent = enfants
    .map((c) => c.enfant)
    .filter((e) => !e.clinic_id || e.clinic_id !== rattachement?.id);

  async function transferer(e) {
    e.preventDefault();
    setErreur(null);
    if (!vers) return setErreur('Choisissez la structure de destination.');

    setEnCours(true);
    try {
      const r = await api.transferer(code, {
        ...identite,
        session_id: sessionId,
        vers_clinic_id: vers,
        motif,
      });
      setResultat(r);
      toast(`Suivi transféré vers ${r.vers}`);
    } catch (err) {
      setErreur(err.message);
    } finally {
      setEnCours(false);
    }
  }

  function fermer() {
    setVers(''); setMotif(''); setResultat(null); setErreur(null);
    onFermer();
    if (resultat) onTransfere();
  }

  return (
    <Modal ouvert={ouvert} titre="Transférer le suivi" onFermer={fermer}>
      {resultat ? (
        <>
          <p className="rounded-champ border-l-[3px] border-sarcelle-600 bg-sarcelle-50 px-4 py-3 text-corps text-sarcelle-700">
            Le suivi de {patiente} est désormais rattaché à <strong>{resultat.vers}</strong>.
          </p>

          {resultat.enfants_transferes?.length > 0 && (
            <div className="flex flex-col gap-2 rounded-carte border border-sable-300 bg-white p-4">
              <span className="font-mono text-micro font-semibold uppercase text-sable-600">
                {resultat.enfants_transferes.length === 1
                  ? 'Le dossier de son enfant a suivi'
                  : `Les dossiers de ses ${resultat.enfants_transferes.length} enfants ont suivi`}
              </span>
              <ul className="flex flex-col gap-1">
                {resultat.enfants_transferes.map((e) => (
                  <li key={e.patient_code} className="flex flex-wrap items-baseline gap-x-2 text-base text-sable-800">
                    <span className="font-medium text-sable-900">{e.prenom} {e.nom}</span>
                    <span className="font-mono text-sarcelle-700">{e.patient_code}</span>
                    <span className="text-sable-600">
                      {e.evenements_conserves > 0
                        ? `· ${e.evenements_conserves} événement${e.evenements_conserves > 1 ? 's' : ''} intact${e.evenements_conserves > 1 ? 's' : ''}`
                        : '· aucun acte encore enregistré'}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-base text-sable-700">
                Chaque enfant garde son propre dossier et son propre journal d'accès. Le transfert
                y est inscrit séparément.
              </p>
            </div>
          )}

          <div className="flex flex-col gap-2 rounded-carte border border-sable-300 bg-sable-50 p-4">
            <span className="font-mono text-micro font-semibold uppercase text-sable-600">
              Ce qui n'a pas bougé
            </span>
            <p className="text-base text-sable-800">
              <span className="tabulaire text-section font-semibold text-sable-900">
                {resultat.evenements_conserves}
              </span>{' '}
              événement{resultat.evenements_conserves > 1 ? 's' : ''} clinique
              {resultat.evenements_conserves > 1 ? 's' : ''}, intact
              {resultat.evenements_conserves > 1 ? 's' : ''}. Aucune donnée médicale n'a été déplacée ni
              recopiée : seul le rattachement a changé, et avec lui les droits d'accès.
              {resultat.depuis && ` ${resultat.depuis} devra désormais demander l'autorisation de la patiente.`}
            </p>
          </div>

          <div className="flex justify-end border-t border-sable-200 pt-4">
            <Button onClick={fermer}>Fermer</Button>
          </div>
        </>
      ) : (
        <form onSubmit={transferer} className="flex flex-col gap-4">
          <p className="text-base text-sable-600">
            {patiente} est suivie par {rattachement?.name || 'aucune structure'}. Le transfert
            ne déplace aucune donnée médicale.
          </p>

          <Field libelle="Nouvelle structure de rattachement">
            <select value={vers} onChange={(e) => setVers(e.target.value)} className="h-10">
              <option value="">Choisir une structure…</option>
              {destinations.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}{c.id === clinicId ? ' (votre structure)' : ''}
                </option>
              ))}
            </select>
          </Field>

          {suivent.length > 0 && (
            <div className="flex flex-col gap-2 rounded-champ border-l-[3px] border-sarcelle-600 bg-sarcelle-50 px-4 py-3">
              <span className="font-mono text-micro font-semibold uppercase text-sarcelle-700">
                {suivent.length === 1 ? "L'enfant suit sa mère" : 'Les enfants suivent leur mère'}
              </span>
              <ul className="flex flex-col gap-1">
                {suivent.map((e) => (
                  <li key={e.patient_code} className="flex flex-wrap items-baseline gap-x-2 text-base text-sable-800">
                    <span className="font-medium text-sable-900">{e.nom}</span>
                    <span className="font-mono text-sarcelle-700">{e.patient_code}</span>
                  </li>
                ))}
              </ul>
              <p className="text-base text-sable-700">
                {suivent.length === 1 ? 'Son dossier' : 'Leurs dossiers'} sera{suivent.length > 1 ? 'ont' : ''} rattaché
                {suivent.length > 1 ? 's' : ''} à la nouvelle structure, sans qu'aucun acte ne soit déplacé.
              </p>
            </div>
          )}

          {restent.length > 0 && (
            <div className="flex flex-col gap-1 rounded-champ border border-sable-300 bg-sable-50 px-4 py-3">
              <span className="font-mono text-micro font-semibold uppercase text-sable-600">
                Ne suit pas
              </span>
              <ul className="flex flex-col gap-1">
                {restent.map((e) => (
                  <li key={e.patient_code} className="text-base text-sable-700">
                    <span className="font-medium text-sable-900">{e.nom}</span>{' '}
                    <span className="font-mono text-sable-600">{e.patient_code}</span> —{' '}
                    {e.rattachement
                      ? `suivi par ${e.rattachement}`
                      : 'aucun rattachement actif'}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <Field
            libelle="Motif"
            placeholder="Déménagement chez sa mère"
            aide="Facultatif, mais consigné au journal."
            value={motif}
            onChange={(e) => setMotif(e.target.value)}
          />

          {erreur && (
            <p className="rounded-champ border border-urgence-200 bg-urgence-50 px-3 py-2 text-base text-urgence-700">
              {erreur}
            </p>
          )}

          <div className="flex justify-end gap-2 border-t border-sable-200 pt-4">
            <Button type="button" variante="contour" onClick={fermer}>Annuler</Button>
            <Button type="submit" charge={enCours}>Transférer le suivi</Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
