import { ProvenanceChip } from './Chip.jsx';
import { formatDateCourte } from '../lib/format.js';

/**
 * Le journal clinique.
 *
 * Chaque ligne porte un liseré gauche colore par provenance. Une consultation
 * ecrite par une structure tierce est violette : c'est la, et nulle part
 * ailleurs, que la portabilite devient visible pour le jury.
 */
export default function Timeline({ evenements, cliniqueCourante }) {
  return (
    <ol className="flex flex-col gap-3">
      {evenements.map((ev) => {
        const externe = ev.clinic_id !== cliniqueCourante;
        return (
          <li
            key={ev.id}
            className={[
              'flex flex-col gap-2 rounded-champ border-l-[3px] bg-white px-4 py-3',
              'border-y border-r border-y-sable-300 border-r-sable-300',
              externe ? 'border-l-provenance-600' : 'border-l-sable-400',
              ev.nouveau ? 'animate-apparition' : '',
            ].join(' ')}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-baseline gap-3">
                <time className="tabulaire font-mono text-petit text-sable-600">
                  {formatDateCourte(ev.occurred_at)}
                </time>
                <span className="text-base font-medium text-sable-900">
                  {libelleEvenement(ev.event_type)}
                </span>
              </div>
              <ProvenanceChip structure={ev.clinic_name} externe={externe} />
            </div>

            <p className="tabulaire text-base text-sable-800">{resume(ev)}</p>

            {ev.worker_name && (
              <p className="text-petit text-sable-600">{ev.worker_name}</p>
            )}
          </li>
        );
      })}
    </ol>
  );
}

const LIBELLES = {
  consultation_prenatale: 'Consultation prénatale',
  accouchement: 'Accouchement',
  vaccination: 'Vaccination',
  mesure: 'Mesure',
  correction: 'Correction',
  note: 'Note',
};

function libelleEvenement(type) {
  return LIBELLES[type] || type;
}

function resume(ev) {
  const p = ev.payload || {};
  if (ev.event_type === 'consultation_prenatale') {
    const bouts = [];
    if (p.terme_sa != null) bouts.push(`${p.terme_sa} SA`);
    if (p.tension_systolique && p.tension_diastolique) {
      bouts.push(`TA ${p.tension_systolique}/${p.tension_diastolique}`);
    }
    if (p.poids_kg != null) bouts.push(`${p.poids_kg} kg`);
    if (p.hauteur_uterine_cm != null) bouts.push(`HU ${p.hauteur_uterine_cm} cm`);
    const ligne = bouts.join(' · ');
    return p.observations ? `${ligne} — ${p.observations}` : ligne;
  }
  return p.observations || '—';
}
