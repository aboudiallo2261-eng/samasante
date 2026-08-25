const VARIANTES = {
  plein:
    'bg-sarcelle-600 text-white border-sarcelle-600 hover:bg-sarcelle-700 hover:border-sarcelle-700',
  contour:
    'bg-white text-sable-800 border-sable-400 hover:border-sable-500 hover:bg-sable-50',
  danger:
    'bg-urgence-600 text-white border-urgence-600 hover:bg-urgence-700 hover:border-urgence-700',
  discret:
    'bg-transparent text-sable-700 border-transparent hover:bg-sable-100',
};

const TAILLES = {
  normale: 'h-10 px-4 text-base',
  grande: 'h-12 px-6 text-corps',
};

export default function Button({
  variante = 'plein',
  taille = 'normale',
  charge = false,
  disabled = false,
  className = '',
  children,
  ...props
}) {
  const inactif = disabled || charge;
  return (
    <button
      disabled={inactif}
      className={[
        'inline-flex items-center justify-center gap-2 rounded-champ border font-medium',
        'transition-colors duration-150',
        'disabled:opacity-50 disabled:cursor-not-allowed',
        VARIANTES[variante],
        TAILLES[taille],
        className,
      ].join(' ')}
      {...props}
    >
      {charge && (
        <span
          aria-hidden="true"
          className="h-3.5 w-3.5 rounded-full border-2 border-current border-r-transparent animate-spin"
        />
      )}
      {children}
    </button>
  );
}
