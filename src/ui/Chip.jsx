const TONS = {
  neutre:     'bg-sable-100 text-sable-700 border-sable-300',
  sarcelle:   'bg-sarcelle-100 text-sarcelle-700 border-transparent',
  provenance: 'bg-provenance-100 text-provenance-700 border-transparent',
  session:    'bg-session-50 text-session-700 border-transparent',
  urgence:    'bg-urgence-50 text-urgence-700 border-transparent',
};

export function Chip({ ton = 'neutre', className = '', children }) {
  return (
    <span
      className={[
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border',
        'px-2.5 py-0.5 font-mono text-micro font-semibold uppercase',
        TONS[ton],
        className,
      ].join(' ')}
    >
      {children}
    </span>
  );
}

/**
 * Le composant de la scene 4.
 *
 * Chaque evenement clinique affiche la structure qui l'a ecrit. Quand cette
 * structure n'est pas celle qui regarde, le jeton passe en violet. C'est ce
 * qui rend la portabilite visible au lieu d'avoir a l'expliquer.
 */
export function ProvenanceChip({ structure, externe = false }) {
  return (
    <span
      className={[
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5',
        'font-mono text-micro font-semibold',
        externe
          ? 'bg-provenance-100 text-provenance-700 border-transparent'
          : 'bg-sable-100 text-sable-600 border-sable-300',
      ].join(' ')}
      title={externe ? `Ecrit par ${structure}, structure tierce` : `Ecrit par ${structure}`}
    >
      <span
        aria-hidden="true"
        className={[
          'h-1.5 w-1.5 rounded-full',
          externe ? 'bg-provenance-600' : 'bg-sable-500',
        ].join(' ')}
      />
      {structure}
    </span>
  );
}

export default Chip;
