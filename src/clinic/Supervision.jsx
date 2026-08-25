import { useEffect, useState } from 'react';
import { useContexte } from '../lib/contexte.jsx';
import api from '../lib/api.js';
import { Button, Card, Chip, EmptyState, Field, useToast } from '../ui/index.js';
import { formatDateCourte, formatTelephone } from '../lib/format.js';

/**
 * F-35, F-36, F-38 — Supervision district.
 *
 * Deux niveaux de lecture, et la frontière entre eux n'est pas cosmétique :
 *
 *   Le district voit des COMPTES. Combien de femmes en retard, pas
 *   lesquelles. Le tableau des acteurs du cahier des charges l'exige :
 *   « indicateurs agrégés, sans accès aux dossiers nominatifs ».
 *
 *   La structure voit des NOMS. Il faut un nom pour aller chercher
 *   quelqu'un, et c'est elle qui ira.
 *
 * Et c'est cet écran qui porte le modèle économique : le district ne paie pas
 * pour que les femmes soient suivies, il paie pour ces indicateurs — qu'il
 * reconstitue aujourd'hui à la main, à partir de registres papier, avec des
 * mois de retard.
 */
export default function Supervision({ onRetour }) {
  const { clinicId, clinic, clinics } = useContexte();
  const toast = useToast();

  const districts = [...new Set(clinics.map((c) => c.district).filter(Boolean))];
  const [district, setDistrict] = useState('');
  const [tableau, setTableau] = useState(null);
  const [retard, setRetard] = useState(null);
  const [erreur, setErreur] = useState(null);

  useEffect(() => {
    if (clinic?.district && !district) setDistrict(clinic.district);
  }, [clinic?.district]);

  useEffect(() => {
    setTableau(null);
    api.tableauDeBord(district || 'tous').then(setTableau).catch((e) => setErreur(e.message));
  }, [district]);

  useEffect(() => {
    if (!clinicId) return;
    api.femmesEnRetard(clinicId).then(setRetard).catch(() => setRetard(null));
  }, [clinicId]);

  async function exporter() {
    try {
      const paquet = await api.exportDhis2(district || 'tous');
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(paquet, null, 2)], { type: 'application/json' }),
      );
      const a = document.createElement('a');
      a.href = url;
      a.download = `dhis2-${paquet.orgUnit}-${paquet.period}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast('Export DHIS2 téléchargé');
    } catch (err) {
      toast(err.message, 'urgence');
    }
  }

  if (erreur) {
    return (
      <div className="flex flex-col gap-4">
        <Button variante="discret" onClick={onRetour} className="-ml-4 self-start">‹ Retour</Button>
        <EmptyState titre="Tableau de bord indisponible" detail={erreur} />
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
          <h1 className="text-titre font-semibold text-sable-900">Supervision</h1>
          <p className="text-base text-sable-600">
            Indicateurs agrégés · aucun dossier nominatif
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          {districts.length > 0 && (
            <Field libelle="District" className="min-w-[180px]">
              <select value={district} onChange={(e) => setDistrict(e.target.value)} className="h-10">
                <option value="">Tous districts</option>
                {districts.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </Field>
          )}
          <Button variante="contour" onClick={exporter}>Export DHIS2</Button>
        </div>
      </div>

      {!tableau ? (
        <div className="h-64 animate-pulse rounded-carte bg-sable-100" />
      ) : (
        <>
          {/* Les quatre chiffres qui comptent. Pas de graphique : ce sont des
              valeurs uniques, et un chiffre se lit mieux qu'une barre. */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Tuile
              libelle="Grossesses suivies"
              valeur={tableau.maternel.grossesses_en_cours}
              detail={`${tableau.structures} structures`}
            />
            <Tuile
              libelle="Présence aux rendez-vous"
              valeur={tableau.rendez_vous.taux_presence != null ? `${tableau.rendez_vous.taux_presence} %` : '—'}
              detail={tableau.rendez_vous.taux_presence != null
                ? `${tableau.rendez_vous.honores} honorés · ${tableau.rendez_vous.manques} manqués`
                : 'aucun rendez-vous échu'}
              ton={tableau.rendez_vous.manques > 0 ? 'attention' : 'bon'}
            />
            <Tuile
              libelle={`Suivi complet · ${tableau.consultations.seuil} CPN`}
              valeur={tableau.consultations.taux_suivi_complet != null ? `${tableau.consultations.taux_suivi_complet} %` : '—'}
              detail={`${tableau.consultations.par_femme} consultation${tableau.consultations.par_femme > 1 ? 's' : ''} par femme`}
            />
            <Tuile
              libelle="Femmes en retard"
              valeur={tableau.maternel.femmes_en_retard}
              detail={tableau.maternel.perdues_de_vue > 0
                ? `dont ${tableau.maternel.perdues_de_vue} perdue${tableau.maternel.perdues_de_vue > 1 ? 's' : ''} de vue`
                : 'sans acte récent'}
              ton={tableau.maternel.femmes_en_retard > 0 ? 'alerte' : 'bon'}
            />
          </div>

          <Card titre="Par structure">
            <p className="text-base text-sable-600">
              Des comptes, jamais des noms. Le district voit quelle structure décroche,
              sans savoir de quelles femmes il s'agit.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-base">
                <thead>
                  <tr className="border-b border-sable-300">
                    <Entete>Structure</Entete>
                    <Entete align="right">Patientes</Entete>
                    <Entete align="right">Grossesses</Entete>
                    <Entete>Consultations</Entete>
                    <Entete align="right">RDV manqués</Entete>
                    <Entete align="right">Urgences 30 j</Entete>
                  </tr>
                </thead>
                <tbody>
                  {tableau.structures_detail.map((s) => (
                    <tr key={s.id} className="border-b border-sable-200 last:border-0">
                      <td className="px-3 py-2.5 text-sable-900">{s.name}</td>
                      <td className="tabulaire px-3 py-2.5 text-right text-sable-800">{s.patientes}</td>
                      <td className="tabulaire px-3 py-2.5 text-right text-sable-800">{s.grossesses}</td>
                      <td className="px-3 py-2.5">
                        <Barre
                          valeur={s.consultations}
                          maximum={Math.max(1, ...tableau.structures_detail.map((x) => x.consultations))}
                        />
                      </td>
                      <td className="tabulaire px-3 py-2.5 text-right">
                        {s.rdv_manques > 0
                          ? <span className="font-medium text-session-700">{s.rdv_manques}</span>
                          : <span className="text-sable-600">0</span>}
                      </td>
                      <td className="tabulaire px-3 py-2.5 text-right">
                        {s.urgences_30j > 0
                          ? <span className="font-medium text-urgence-700">{s.urgences_30j}</span>
                          : <span className="text-sable-600">0</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* F-36 — la liste nominative, servie a la structure seulement. */}
          <Card titre={`Femmes en retard · ${clinic?.name || ''}`}>
            <p className="text-base text-sable-600">
              Cette liste porte des noms, et elle n'est visible qu'ici — pas au district.
              Il faut un nom pour aller chercher quelqu'un.
            </p>
            {!retard ? (
              <div className="h-20 animate-pulse rounded-champ bg-sable-100" />
            ) : retard.femmes.length === 0 ? (
              <p className="text-base text-sable-700">
                Aucune femme sans acte clinique depuis plus de {retard.seuil_jours} jours.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {retard.femmes.map((f) => (
                  <li
                    key={f.patient_code}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-champ border-l-[3px] border-l-session-600 border-y border-r border-y-sable-200 border-r-sable-200 bg-white px-4 py-2.5"
                  >
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="font-medium text-sable-900">{f.nom}</span>
                      <span className="font-mono text-base text-sarcelle-700">{f.patient_code}</span>
                      <span className="text-base text-sable-600">{f.village}</span>
                      <span className="font-mono text-petit text-sable-600">
                        {formatTelephone(f.telephone)}
                      </span>
                    </div>
                    <Chip ton="session">
                      {f.jours != null
                        ? `${f.jours} jours sans acte`
                        : 'aucun acte enregistré'}
                    </Chip>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <p className="text-base text-sable-600">
            Arrêté au {formatDateCourte(tableau.arrete_le)}. Ces indicateurs sont produits
            en continu — c'est ce que le district reconstitue aujourd'hui à la main, à
            partir de registres papier, avec des mois de retard.
          </p>
        </>
      )}
    </div>
  );
}

/**
 * Une valeur unique se lit mieux en chiffre qu'en graphique.
 * Le ton n'est jamais seul porteur de sens : le détail sous le chiffre dit
 * la même chose en toutes lettres.
 */
function Tuile({ libelle, valeur, detail, ton = 'neutre' }) {
  const couleur = {
    neutre: 'text-sable-900',
    bon: 'text-sarcelle-700',
    attention: 'text-session-700',
    alerte: 'text-urgence-700',
  }[ton];

  return (
    <div className="flex flex-col gap-1 rounded-carte border border-sable-300 bg-white px-5 py-4 shadow-carte">
      <span className="font-mono text-micro font-semibold uppercase text-sable-600">
        {libelle}
      </span>
      <span className={['tabulaire text-display font-semibold leading-none', couleur].join(' ')}>
        {valeur}
      </span>
      <span className="text-petit text-sable-600">{detail}</span>
    </div>
  );
}

/** Barre de magnitude, une seule teinte : il n'y a qu'une série. */
function Barre({ valeur, maximum }) {
  const largeur = Math.max(2, Math.round((valeur / maximum) * 100));
  return (
    <span className="flex items-center gap-2">
      <span className="h-2.5 w-full max-w-[120px] overflow-hidden rounded-full bg-sable-200">
        <span
          className="block h-full rounded-full bg-sarcelle-600"
          style={{ width: `${largeur}%` }}
        />
      </span>
      <span className="tabulaire font-mono text-petit text-sable-700">{valeur}</span>
    </span>
  );
}

function Entete({ children, align = 'left' }) {
  return (
    <th
      className={[
        'px-3 py-2 font-mono text-micro font-semibold uppercase text-sable-600',
        align === 'right' ? 'text-right' : 'text-left',
      ].join(' ')}
    >
      {children}
    </th>
  );
}
