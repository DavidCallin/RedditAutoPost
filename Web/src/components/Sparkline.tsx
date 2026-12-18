/**
 * Mini-courbe SVG (une seule série) rendue côté serveur.
 * Couleur via `currentColor` : la classe de texte du parent choisit la teinte (clair / sombre).
 * Chaque point porte une infobulle native (<title>).
 */
export function Sparkline({
  points,
  width = 96,
  height = 28,
  className = '',
}: {
  points: Array<{ label: string; value: number }>;
  width?: number;
  height?: number;
  className?: string;
}) {
  if (points.length < 2) return <span className="text-xs text-muted-foreground">—</span>;

  const pad = 4;
  const values = points.map(p => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const x = (i: number) => pad + (i * (width - pad * 2)) / (points.length - 1);
  const y = (v: number) => height - pad - ((v - min) * (height - pad * 2)) / span;
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const last = points[points.length - 1];

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={className}
      role="img"
      aria-label={`Score : ${points.map(p => `${p.label} ${p.value}`).join(', ')}`}
    >
      <path d={path} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      {points.map((p, i) => (
        <circle key={i} cx={x(i)} cy={y(p.value)} r={6} fill="transparent">
          <title>{`${p.label} : ${p.value}`}</title>
        </circle>
      ))}
      <circle cx={x(points.length - 1)} cy={y(last.value)} r={3} fill="currentColor" />
    </svg>
  );
}
