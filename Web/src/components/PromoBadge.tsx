import { Badge } from '@/components/ui/badge';
import { NIVEAUX_PROMO, type NiveauPromo } from '@/lib/cta';

const VARIANTES: Record<NiveauPromo, 'success' | 'warning' | 'destructive' | 'outline'> = {
  autorisee: 'success',
  commentaire: 'warning',
  interdite: 'destructive',
  inconnue: 'outline',
};

/** Badge « Promo OK / Promo en commentaire / Promo interdite » d'après les règles du subreddit */
export function PromoBadge({ niveau, raison, explicite, className = 'text-[10px]' }: {
  niveau: NiveauPromo;
  raison?: string;
  explicite?: boolean;
  className?: string;
}) {
  const libelle = niveau === 'autorisee' && explicite ? 'Promo bienvenue' : NIVEAUX_PROMO[niveau].court;
  return (
    <span title={raison || NIVEAUX_PROMO[niveau].label}>
      <Badge variant={VARIANTES[niveau]} className={className}>{libelle}</Badge>
    </span>
  );
}
