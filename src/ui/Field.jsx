import { useId } from 'react';

export default function Field({
  libelle,
  aide,
  erreur,
  suffixe,
  className = '',
  children,
  ...props
}) {
  const id = useId();

  return (
    <div className={['flex flex-col gap-1.5', className].join(' ')}>
      <label htmlFor={id} className="font-mono text-micro font-semibold uppercase text-sable-700">
        {libelle}
      </label>

      <div className="relative">
        {children ? (
          <SlotEnfant id={id} enfant={children} />
        ) : (
          <input
            id={id}
            className={[
              'h-10 w-full rounded-champ border bg-white px-3 text-base text-sable-900',
              'placeholder:text-sable-500',
              'transition-colors duration-150',
              suffixe ? 'pr-12' : '',
              erreur
                ? 'border-urgence-600 focus:ring-urgence-600'
                : 'border-sable-400 focus:border-sarcelle-600',
            ].join(' ')}
            {...props}
          />
        )}
        {suffixe && (
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-petit text-sable-600">
            {suffixe}
          </span>
        )}
      </div>

      {erreur ? (
        <p className="text-petit text-urgence-600">{erreur}</p>
      ) : aide ? (
        <p className="text-petit text-sable-600">{aide}</p>
      ) : null}
    </div>
  );
}

function SlotEnfant({ id, enfant }) {
  // Permet de passer un <select> ou un <textarea> tout en gardant le libelle lie.
  if (typeof enfant === 'object' && enfant !== null && 'props' in enfant) {
    const Element = enfant.type;
    return (
      <Element
        {...enfant.props}
        id={id}
        className={[
          'w-full rounded-champ border border-sable-400 bg-white px-3 text-base text-sable-900',
          'transition-colors duration-150 focus:border-sarcelle-600',
          enfant.props.className || '',
        ].join(' ')}
      />
    );
  }
  return enfant;
}
