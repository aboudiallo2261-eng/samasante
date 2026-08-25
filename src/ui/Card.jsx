export default function Card({ titre, action, className = '', children }) {
  return (
    <section
      className={[
        'flex flex-col rounded-carte border border-sable-300 bg-white shadow-carte',
        className,
      ].join(' ')}
    >
      {(titre || action) && (
        <header className="flex items-center justify-between gap-4 border-b border-sable-300 px-5 py-3">
          <h2 className="font-mono text-micro font-semibold uppercase text-sable-600">
            {titre}
          </h2>
          {action}
        </header>
      )}
      <div className="flex flex-col gap-4 p-5">{children}</div>
    </section>
  );
}

/** Paire libelle / valeur, alignee, pour les blocs d'identite. */
export function Donnee({ libelle, children, accent = false }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="font-mono text-micro uppercase text-sable-600">{libelle}</span>
      <span
        className={[
          'tabulaire',
          accent ? 'text-section font-semibold' : 'text-base text-sable-900',
        ].join(' ')}
      >
        {children}
      </span>
    </div>
  );
}
