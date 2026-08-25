/**
 * Etat vide.
 *
 * Ecrit en francais reel, jamais « No data ». Un jury francophone lit ces
 * phrases comme il lirait le reste du produit.
 */
export default function EmptyState({ titre, detail, action }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-carte border border-dashed border-sable-400 bg-sable-50 px-6 py-12 text-center">
      <p className="text-section font-medium text-sable-800">{titre}</p>
      {detail && <p className="max-w-md text-base text-sable-600">{detail}</p>}
      {action}
    </div>
  );
}
