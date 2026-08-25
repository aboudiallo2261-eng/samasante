import { useEffect, useState } from 'react';
import { ContexteProvider, useContexte } from './lib/contexte.jsx';
import { ToastProvider } from './ui/index.js';
import ContextBar from './clinic/ContextBar.jsx';
import PatientList from './clinic/PatientList.jsx';
import PatientRecord from './clinic/PatientRecord.jsx';
import NewPatient from './clinic/NewPatient.jsx';
import ExternalSearch from './clinic/ExternalSearch.jsx';
import EmergencyPanel from './clinic/EmergencyPanel.jsx';
import Relais from './clinic/Relais.jsx';
import Supervision from './clinic/Supervision.jsx';
import Phone from './phone/Phone.jsx';
import PhoneRail from './phone/PhoneRail.jsx';
import api from './lib/api.js';

// Le telephone du mari, partage par Aicha et Fatou : c'est ce numero qui
// declenche l'ecran de desambiguisation USSD (RG-15).
//
// Il reste le numero par defaut, et le choix N'EST PAS conserve d'un
// chargement a l'autre. Volontairement : un presentateur qui bascule sur un
// autre numero pendant la scene 5 et oublie de revenir verrait l'OTP de la
// scene 4 arriver sur un telephone invisible. Un oubli se repare tout seul
// au rechargement.
const TELEPHONE_DEMO = '771234567';

const CLE_PANNEAU = 'samasante.telephone';

export default function App() {
  return (
    <ToastProvider>
      <ContexteProvider>
        <Ecran />
      </ContexteProvider>
    </ToastProvider>
  );
}

function Ecran() {
  const { chargement } = useContexte();
  const [vue, setVue] = useState({ nom: 'liste' });

  // L'etat du panneau survit au rafraichissement, et reste propre a l'onglet :
  // la scene 4 recharge l'onglet A au moment decisif.
  const [panneauOuvert, setPanneauOuvert] = useState(
    () => sessionStorage.getItem(CLE_PANNEAU) !== 'replie',
  );
  const [fermeALe, setFermeALe] = useState(() => Date.now());

  // Numéros disponibles, lus en base. Aucun n'est écrit en dur dans l'écran.
  const [numeros, setNumeros] = useState([]);
  const [numero, setNumero] = useState(TELEPHONE_DEMO);

  useEffect(() => {
    api.telephones().then((liste) => {
      setNumeros(liste);
      if (!liste.some((n) => n.phone === TELEPHONE_DEMO) && liste[0]) {
        setNumero(liste[0].phone);
      }
    }).catch(() => {});
  }, []);

  const proprietaires = numeros.find((n) => n.phone === numero)?.proprietaires || ['Aïcha'];

  useEffect(() => {
    sessionStorage.setItem(CLE_PANNEAU, panneauOuvert ? 'ouvert' : 'replie');
  }, [panneauOuvert]);

  function replier() {
    setFermeALe(Date.now());
    setPanneauOuvert(false);
  }

  if (chargement) {
    return (
      <div className="flex h-screen items-center justify-center">
        <p className="font-mono text-micro uppercase text-sable-600">Chargement…</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <ContextBar />

      <div className="mx-auto flex max-w-[1400px] gap-5 p-5 lg:gap-6 lg:p-6">
        {/* Panneau clinique */}
        <main className="min-w-0 flex-1">
          {vue.nom === 'liste' && (
            <PatientList
              onOuvrir={(code) => setVue({ nom: 'fiche', code })}
              onNouvelle={() => setVue({ nom: 'nouvelle' })}
              onRechercheExterne={() => setVue({ nom: 'recherche' })}
              onRelais={() => setVue({ nom: 'relais' })}
              onSupervision={() => setVue({ nom: 'supervision' })}
            />
          )}

          {vue.nom === 'fiche' && (
            <PatientRecord code={vue.code} onRetour={() => setVue({ nom: 'liste' })} />
          )}

          {vue.nom === 'nouvelle' && (
            <NewPatient
              onCree={(code) => setVue({ nom: 'fiche', code })}
              onAnnuler={() => setVue({ nom: 'liste' })}
            />
          )}

          {vue.nom === 'recherche' && (
            <ExternalSearch
              onRetour={() => setVue({ nom: 'liste' })}
              onDossierOuvert={(code) => setVue({ nom: 'fiche', code })}
              onUrgence={() => setVue({ nom: 'urgence' })}
            />
          )}

          {vue.nom === 'relais' && (
            <Relais onRetour={() => setVue({ nom: 'liste' })} />
          )}

          {vue.nom === 'supervision' && (
            <Supervision onRetour={() => setVue({ nom: 'liste' })} />
          )}

          {vue.nom === 'urgence' && (
            <EmergencyPanel
              onRetour={() => setVue({ nom: 'liste' })}
              onDossierProvisoire={(code) => setVue({ nom: 'fiche', code })}
            />
          )}
        </main>

        {/* Panneau téléphone — repliable, jamais absent.
            Sous 1024 px il se superpose au lieu de disparaitre : certaines
            salles sont encore equipees de projecteurs en 1024 x 768. */}
        {panneauOuvert ? (
          <aside
            className={[
              'flex-none',
              'max-lg:fixed max-lg:inset-y-0 max-lg:right-0 max-lg:z-30 max-lg:w-[300px]',
              'max-lg:overflow-y-auto max-lg:border-l max-lg:border-sable-300',
              'max-lg:bg-sable-50 max-lg:p-4 max-lg:shadow-flottant',
              'lg:w-[284px] xl:w-telephone',
            ].join(' ')}
          >
            <div className="lg:sticky lg:top-[calc(theme(spacing.barre)+1.5rem)]">
              <Phone
                key={numero}
                numero={numero}
                numeros={numeros}
                onNumero={setNumero}
                proprietaire={proprietaires.join(' et ')}
                onReplier={replier}
              />
            </div>
          </aside>
        ) : (
          <div className="flex-none">
            <div className="sticky top-[calc(theme(spacing.barre)+1.5rem)]">
              <PhoneRail
                numero={numero}
                ferméDepuis={fermeALe}
                onOuvrir={() => setPanneauOuvert(true)}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
