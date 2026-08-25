import { useEffect, useState } from 'react';
import { useContexte } from '../lib/contexte.jsx';
import api from '../lib/api.js';
import { Button, Chip, EmptyState } from '../ui/index.js';
import { age, formatDateCourte } from '../lib/format.js';

/**
 * E-02 — Liste des patientes.
 *
 * Ne montre que les patientes rattachees a la structure selectionnee.
 * Le bouton « Rechercher un dossier externe » est visible des cet ecran :
 * il annonce la portabilite avant meme qu'on en parle.
 */
export default function PatientList({ onOuvrir, onNouvelle, onRechercheExterne, onRelais, onSupervision }) {
  const { clinicId, clinic } = useContexte();
  const [patientes, setPatientes] = useState(null);

  useEffect(() => {
    if (!clinicId) return;
    setPatientes(null);
    api.patientesDe(clinicId).then(setPatientes);
  }, [clinicId]);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-titre font-semibold text-sable-900">Patientes suivies</h1>
          <p className="text-base text-sable-600">
            {clinic?.name} · dossiers rattachés à cette structure
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variante="contour" onClick={onSupervision}>
            Supervision
          </Button>
          <Button variante="contour" onClick={onRelais}>
            Relais communautaire
          </Button>
          <Button variante="contour" onClick={onRechercheExterne}>
            Rechercher un dossier externe
          </Button>
          <Button onClick={onNouvelle}>Nouvelle patiente</Button>
        </div>
      </div>

      {patientes === null ? (
        <Squelette />
      ) : patientes.length === 0 ? (
        <EmptyState
          titre="Aucune patiente rattachée"
          detail="Les dossiers créés dans cette structure apparaîtront ici."
          action={<Button onClick={onNouvelle}>Créer le premier dossier</Button>}
        />
      ) : (
        <div className="overflow-hidden rounded-carte border border-sable-300 bg-white shadow-carte">
          <table className="w-full text-base">
            <thead>
              <tr className="border-b border-sable-300 bg-sable-100">
                <Entete>Nom</Entete>
                <Entete>Code</Entete>
                <Entete>Situation</Entete>
                <Entete>Prochain RDV</Entete>
                <Entete />
              </tr>
            </thead>
            <tbody>
              {patientes.map((p) => (
                <tr
                  key={p.id}
                  onClick={() => onOuvrir(p.patient_code)}
                  className="cursor-pointer border-b border-sable-200 transition-colors last:border-0 hover:bg-sarcelle-50"
                >
                  <td className="px-4 py-3">
                    <span className="font-medium text-sable-900">
                      {p.first_name} {p.last_name}
                    </span>
                    <span className="ml-2 text-petit text-sable-600">
                      {age(p.birth_date)} ans · {p.village}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-base text-sable-800">
                    {p.patient_code}
                  </td>
                  <td className="px-4 py-3">
                    {p.terme_sa != null ? (
                      <Chip ton="sarcelle">Enceinte · {p.terme_sa} SA</Chip>
                    ) : (
                      <span className="text-sable-600">Pas de grossesse en cours</span>
                    )}
                  </td>
                  <td className="tabulaire px-4 py-3 text-sable-800">
                    {p.prochain_rdv ? formatDateCourte(p.prochain_rdv) : '—'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <span aria-hidden="true" className="text-sable-600">›</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Entete({ children }) {
  return (
    <th className="px-4 py-2.5 text-left font-mono text-micro font-semibold uppercase text-sable-600">
      {children}
    </th>
  );
}

function Squelette() {
  return (
    <div className="flex flex-col gap-2 rounded-carte border border-sable-300 bg-white p-4">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-11 animate-pulse rounded-champ bg-sable-100" />
      ))}
    </div>
  );
}
