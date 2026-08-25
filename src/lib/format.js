// Mise en forme francaise, centralisee.
// Aucun ecran ne formate une date a la main.

export function formatDateCourte(valeur) {
  if (!valeur) return '—';
  return new Date(valeur).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function formatDateHeure(valeur) {
  if (!valeur) return '—';
  const d = new Date(valeur);
  return `${d.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
}

export function formatHeure(valeur) {
  if (!valeur) return '—';
  return new Date(valeur).toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** 09h00 — la forme utilisee dans les SMS et sur l'ecran USSD. */
export function formatHeureH(valeur) {
  if (!valeur) return '—';
  return formatHeure(valeur).replace(':', 'h');
}

/** Age en annees revolues. */
export function age(dateNaissance) {
  if (!dateNaissance) return null;
  const n = new Date(dateNaissance);
  const aujourdhui = new Date();
  let a = aujourdhui.getFullYear() - n.getFullYear();
  const m = aujourdhui.getMonth() - n.getMonth();
  if (m < 0 || (m === 0 && aujourdhui.getDate() < n.getDate())) a--;
  return a;
}

/** Terme en semaines d'amenorrhee, depuis la date des dernieres regles. */
export function termeSA(lmpDate) {
  if (!lmpDate) return null;
  const ms = Date.now() - new Date(lmpDate).getTime();
  return Math.floor(ms / (7 * 24 * 3600 * 1000));
}

/**
 * Le groupe sanguin ne s'affiche JAMAIS sans sa source (RG-12).
 * Un groupe declare par la patiente n'a pas la valeur d'un groupe de laboratoire,
 * et tout soignant present dans un jury le remarquera.
 */
export function formatGroupeSanguin(patient) {
  if (!patient?.blood_group) return 'Non renseigné';
  const { blood_group, blood_group_source, blood_group_clinic, blood_group_date } = patient;
  if (blood_group_source === 'labo') {
    const details = [
      blood_group_clinic ? `laboratoire ${blood_group_clinic}` : 'laboratoire',
      blood_group_date ? formatDateCourte(blood_group_date) : null,
    ]
      .filter(Boolean)
      .join(', ');
    return `${blood_group} (${details})`;
  }
  return `${blood_group} (déclaré, non vérifié)`;
}

/** 771234567 -> 77 ** ** 567 */
export function masquerTelephone(tel) {
  if (!tel) return '—';
  const t = String(tel).replace(/\s/g, '');
  if (t.length < 6) return t;
  return `${t.slice(0, 2)} ** ** ${t.slice(-3)}`;
}

export function formatTelephone(tel) {
  if (!tel) return '—';
  const t = String(tel).replace(/\s/g, '');
  return t.replace(/(\d{2})(\d{3})(\d{2})(\d{2})/, '$1 $2 $3 $4');
}
