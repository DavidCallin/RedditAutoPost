import { auth } from '@/lib/auth';
import { chargerActivites, filtresDepuisParams, TYPES_ACTIVITE, FUSEAU } from '@/lib/activite';

const ETATS: Record<string, string> = { ok: 'Fait', echec: 'Échec', alerte: 'À surveiller', info: 'Info' };
const LIBELLES = Object.fromEntries(TYPES_ACTIVITE.map(t => [t.value, t.label]));

/** Cellule CSV (séparateur « ; » pour Excel en français) ; neutralise les formules */
function cellule(v: string): string {
  const s = /^[=+\-@]/.test(v) ? `'${v}` : v;
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Historique d'activité au format CSV, mêmes filtres que la page */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) return new Response('Non authentifié', { status: 401 });

  const p = Object.fromEntries(new URL(req.url).searchParams);
  const filtres = filtresDepuisParams(p, session.user);
  const activites = await chargerActivites({ ...filtres, max: 5000 });

  const date = new Intl.DateTimeFormat('fr-FR', { timeZone: FUSEAU, dateStyle: 'short', timeStyle: 'short' });
  const origine = new URL(req.url).origin;
  const lignes = [
    ['Date (Paris)', 'Type', 'Action', 'Détail', 'Compte', 'Utilisateur', 'État', 'Lien'],
    ...activites.map(a => [
      date.format(a.date),
      LIBELLES[a.type] || a.type,
      a.titre,
      a.detail,
      a.compte ? `u/${a.compte}` : '',
      a.utilisateur,
      ETATS[a.etat] || a.etat,
      a.lien.startsWith('/') ? `${origine}${a.lien}` : a.lien,
    ]),
  ];
  const csv = '\uFEFF' + lignes.map(l => l.map(cellule).join(';')).join('\r\n');
  const jour = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="activite-${filtres.jours}j-${jour}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
