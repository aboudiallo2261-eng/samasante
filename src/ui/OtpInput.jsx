import { useEffect, useRef, useState } from 'react';

/**
 * Saisie du code a usage unique (E-07).
 *
 * C'est le moment le plus regarde de la demonstration : le jury juge le soin
 * apporte au produit sur cet ecran precis. D'ou le comportement complet —
 * focus automatique, avance a la frappe, retour arriere intelligent, collage
 * des quatre chiffres d'un coup, secousse sur code faux.
 */
export default function OtpInput({ longueur = 4, onComplet, erreur = false, disabled = false }) {
  const [chiffres, setChiffres] = useState(() => Array(longueur).fill(''));
  const refs = useRef([]);

  useEffect(() => {
    refs.current[0]?.focus();
  }, []);

  useEffect(() => {
    if (erreur) {
      setChiffres(Array(longueur).fill(''));
      refs.current[0]?.focus();
    }
  }, [erreur, longueur]);

  function poser(index, valeur) {
    const suivant = [...chiffres];
    suivant[index] = valeur;
    setChiffres(suivant);

    if (valeur && index < longueur - 1) refs.current[index + 1]?.focus();

    const code = suivant.join('');
    if (code.length === longueur && !suivant.includes('')) onComplet?.(code);
  }

  function surTouche(index, e) {
    if (e.key === 'Backspace' && !chiffres[index] && index > 0) {
      refs.current[index - 1]?.focus();
    }
    if (e.key === 'ArrowLeft' && index > 0) refs.current[index - 1]?.focus();
    if (e.key === 'ArrowRight' && index < longueur - 1) refs.current[index + 1]?.focus();
  }

  function surCollage(e) {
    const colle = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, longueur);
    if (!colle) return;
    e.preventDefault();
    const suivant = Array(longueur).fill('');
    for (let i = 0; i < colle.length; i++) suivant[i] = colle[i];
    setChiffres(suivant);
    refs.current[Math.min(colle.length, longueur - 1)]?.focus();
    if (colle.length === longueur) onComplet?.(colle);
  }

  return (
    <div className={['flex gap-3', erreur ? 'animate-secousse' : ''].join(' ')}>
      {chiffres.map((chiffre, i) => (
        <input
          key={i}
          ref={(el) => (refs.current[i] = el)}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={1}
          value={chiffre}
          disabled={disabled}
          aria-label={`Chiffre ${i + 1} sur ${longueur}`}
          onChange={(e) => poser(i, e.target.value.replace(/\D/g, ''))}
          onKeyDown={(e) => surTouche(i, e)}
          onPaste={surCollage}
          className={[
            'h-16 w-14 rounded-champ border-2 bg-white text-center',
            'font-mono text-titre font-semibold text-sable-900',
            'transition-colors duration-150 disabled:opacity-50',
            erreur ? 'border-urgence-600' : 'border-sable-400 focus:border-sarcelle-600',
          ].join(' ')}
        />
      ))}
    </div>
  );
}
