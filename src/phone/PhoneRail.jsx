import { useEffect, useState } from 'react';
import api, { EVT_SMS } from '../lib/api.js';

/**
 * Rail du panneau téléphone replié.
 *
 * Le panneau se replie pour rendre de la largeur au panneau clinique — la
 * scène 1 n'a pas besoin du téléphone — mais il ne disparaît jamais : le
 * rail reste visible et cliquable.
 *
 * La pastille est ce qui rend le repli sans danger. Si un SMS arrive pendant
 * que le panneau est fermé — un OTP, un rappel — le rail le signale. Sans
 * elle, replier le panneau reviendrait à risquer de manquer le moment même
 * que la démonstration doit montrer.
 */
export default function PhoneRail({ numero, ferméDepuis, onOuvrir }) {
  const [nouveaux, setNouveaux] = useState(0);

  useEffect(() => {
    let vivant = true;

    async function relever() {
      try {
        const messages = await api.messages(numero);
        if (!vivant) return;
        setNouveaux(
          messages.filter((m) => new Date(m.sent_at).getTime() > ferméDepuis).length,
        );
      } catch {
        // Le rail ne doit jamais interrompre la démonstration.
      }
    }

    relever();
    const minuteur = setInterval(relever, 2000);
    window.addEventListener(EVT_SMS, relever);
    return () => {
      vivant = false;
      clearInterval(minuteur);
      window.removeEventListener(EVT_SMS, relever);
    };
  }, [numero, ferméDepuis]);

  return (
    <button
      onClick={onOuvrir}
      title="Afficher le panneau téléphone"
      className="group flex w-12 flex-none flex-col items-center gap-3 rounded-carte border border-sable-300 bg-white py-4 shadow-carte transition-colors hover:border-sable-400 hover:bg-sable-50"
    >
      <span aria-hidden="true" className="text-base leading-none text-sable-600">‹</span>

      <span className="relative flex h-6 w-6 items-center justify-center">
        <span aria-hidden="true" className="text-[15px] leading-none">📱</span>
        {nouveaux > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-sarcelle-600 px-1 font-mono text-[10px] font-semibold text-white">
            {nouveaux}
          </span>
        )}
      </span>

      <span
        className="font-mono text-micro font-semibold uppercase tracking-widest text-sable-600 group-hover:text-sable-800"
        style={{ writingMode: 'vertical-rl' }}
      >
        Téléphone
      </span>

      {nouveaux > 0 && (
        <span className="h-2 w-2 animate-pulse rounded-full bg-sarcelle-600" />
      )}
    </button>
  );
}
