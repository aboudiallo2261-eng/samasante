import { useEffect, useState } from 'react';
import api from '../lib/api.js';
import { Modal } from '../ui/index.js';
import { formatDateHeure } from '../lib/format.js';

/**
 * E-11 — Journal d'accès.
 *
 * Consultable par la patiente elle-meme. Les acces d'urgence apparaissent
 * sur fond rouge : c'est la preuve que le systeme rend des comptes, et la
 * conclusion de la scene 5.
 */
const LIBELLES = {
  creation: 'Création du dossier',
  recherche: 'Recherche',
  lecture: 'Lecture du dossier',
  ecriture: 'Écriture',
  demande_acces: "Demande d'accès",
  acces_accorde: 'Accès accordé',
  acces_refuse: 'Accès refusé',
  acces_urgence: "ACCÈS D'URGENCE",
};

export default function AccessLog({ ouvert, code, patiente, onFermer }) {
  const [lignes, setLignes] = useState(null);

  useEffect(() => {
    if (!ouvert) return;
    setLignes(null);
    api.journalAcces(code).then(setLignes).catch(() => setLignes([]));
  }, [ouvert, code]);

  return (
    <Modal ouvert={ouvert} titre={`Journal d'accès · ${patiente}`} onFermer={onFermer} largeur="max-w-3xl">
      <p className="text-base text-sable-600">
        Chaque accès au dossier est tracé. Cette liste est consultable par la patiente
        elle-même, depuis son téléphone.
      </p>

      <div className="max-h-[420px] overflow-y-auto rounded-carte border border-sable-300">
        {lignes === null ? (
          <div className="h-32 animate-pulse bg-sable-100" />
        ) : lignes.length === 0 ? (
          <p className="px-4 py-8 text-center text-base text-sable-600">
            Aucun accès enregistré.
          </p>
        ) : (
          <table className="w-full text-base">
            <thead className="sticky top-0 bg-sable-100">
              <tr className="border-b border-sable-300">
                <Entete>Date</Entete>
                <Entete>Structure</Entete>
                <Entete>Agent</Entete>
                <Entete>Action</Entete>
                <Entete>Motif</Entete>
              </tr>
            </thead>
            <tbody>
              {lignes.map((l) => {
                const urgence = l.severity === 'urgence';
                return (
                  <tr
                    key={l.id}
                    className={[
                      'border-b border-sable-200 last:border-0',
                      urgence ? 'bg-urgence-50' : '',
                    ].join(' ')}
                  >
                    <td className="tabulaire whitespace-nowrap px-4 py-2.5 font-mono text-petit text-sable-700">
                      {formatDateHeure(l.created_at)}
                    </td>
                    <td className="px-4 py-2.5 text-sable-900">{l.clinic_name || '—'}</td>
                    <td className="px-4 py-2.5 text-sable-800">{l.worker_name || '—'}</td>
                    <td
                      className={[
                        'px-4 py-2.5',
                        urgence ? 'font-semibold text-urgence-700' : 'text-sable-900',
                      ].join(' ')}
                    >
                      {LIBELLES[l.action] || l.action}
                    </td>
                    <td className="px-4 py-2.5 text-petit text-sable-700">
                      {l.detail?.reason || l.detail?.motif || l.detail?.event_type || '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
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
