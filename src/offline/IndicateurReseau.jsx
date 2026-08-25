import { useEffect, useState } from 'react';
import { useContexte } from '../lib/contexte.jsx';
import { Chip } from '../ui/index.js';
import {
  demarrerReprise,
  enAttente,
  estHorsLigne,
  EVT_FILE,
  simulerHorsLigne,
  synchroniser,
} from './sync.js';

/**
 * État du réseau et de la file de synchronisation.
 *
 * Le basculement « hors ligne » n'est pas un gadget : dans une salle où le
 * wifi fonctionne, c'est le seul moyen de montrer ce que fait le produit
 * quand il ne fonctionne pas. Le jury voit la file se remplir, puis se vider
 * toute seule au retour du réseau — NF-04 exige que la reprise se fasse
 * « sans intervention ».
 */
export default function IndicateurReseau() {
  const { identite } = useContexte();
  const [horsLigne, setHorsLigne] = useState(estHorsLigne());
  const [attente, setAttente] = useState(0);
  const [synchro, setSynchro] = useState(false);

  useEffect(() => {
    const rafraichir = async () => {
      setHorsLigne(estHorsLigne());
      setAttente(await enAttente());
    };

    rafraichir();
    window.addEventListener(EVT_FILE, rafraichir);
    window.addEventListener('online', rafraichir);
    window.addEventListener('offline', rafraichir);
    const minuteur = setInterval(rafraichir, 2000);

    return () => {
      window.removeEventListener(EVT_FILE, rafraichir);
      window.removeEventListener('online', rafraichir);
      window.removeEventListener('offline', rafraichir);
      clearInterval(minuteur);
    };
  }, []);

  useEffect(() => {
    if (!identite.clinic_id) return;
    return demarrerReprise(identite);
  }, [identite.clinic_id, identite.worker_id]);

  async function basculer() {
    const versHorsLigne = !horsLigne;
    simulerHorsLigne(versHorsLigne);
    setHorsLigne(versHorsLigne);

    if (!versHorsLigne) {
      setSynchro(true);
      await synchroniser(identite);
      setAttente(await enAttente());
      setSynchro(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      {attente > 0 && (
        <Chip ton={horsLigne ? 'session' : 'sarcelle'}>
          {synchro ? 'Envoi…' : `${attente} en attente`}
        </Chip>
      )}

      <button
        onClick={basculer}
        title={horsLigne ? 'Rétablir le réseau' : 'Simuler une coupure réseau'}
        className={[
          'flex h-9 items-center gap-2 rounded-champ border px-3',
          'font-mono text-micro font-semibold uppercase transition-colors',
          horsLigne
            ? 'border-session-200 bg-session-50 text-session-700 hover:bg-session-100'
            : 'border-sable-400 bg-white text-sable-700 hover:bg-sable-100',
        ].join(' ')}
      >
        <span
          aria-hidden="true"
          className={[
            'h-2 w-2 rounded-full',
            horsLigne ? 'animate-pulse bg-session-600' : 'bg-sarcelle-500',
          ].join(' ')}
        />
        {horsLigne ? 'Hors ligne' : 'En ligne'}
      </button>
    </div>
  );
}
