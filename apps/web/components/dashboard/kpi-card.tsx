/**
 * Rôle : Carte KPI atomique. Props : label, value (string déjà formatée), trend (number % ou null), subtitle, href (optionnel). Affiche une flèche ↑ verte / ↓ rouge / — neutre. Utilise tokens du thème.
 *
 * À implémenter :
 *   - export function KpiCard({ label, value, trend, subtitle, href })
 *
 * À respecter :
 *   - Server Component OK.
 *   - Jamais de couleur seule — toujours flèche + texte (a11y daltoniens).
 *   - Si href fourni, wrap dans <Link> avec focus visible.
 */
import Link from 'next/link';
import { ArrowDownLeft, ArrowUpRight, Minus } from 'lucide-react';

import { Card, CardContent, CardHeader, CardTitle } from '@workspace/ui/components/card';
import { cn } from '@workspace/ui/lib/utils';

export interface KpiCardProps {
  label: string;
  value: string;
  trend?: number | null;
  subtitle?: string;
  href?: string;
}

/**
 * Carte KPI atomique du tableau de bord.
 * Affiche libellé, valeur, tendance (+X % / -X %) avec flèche,
 * sous-titre et lien optionnel.
 */
export function KpiCard({ label, value, trend, subtitle, href }: KpiCardProps) {
  const inner = (
    <Card className="h-full">
      <CardHeader className="pb-2">
        <CardTitle className="text-muted-foreground text-sm font-medium">{label}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex items-baseline gap-2">
          <span className="text-2xl font-semibold tabular-nums">{value}</span>
          {typeof trend === 'number' && (
            <span
              className={cn(
                'flex items-center gap-0.5 text-xs font-medium',
                trend > 0 && 'text-success',
                trend < 0 && 'text-error',
                trend === 0 && 'text-muted-foreground',
              )}
            >
              {trend > 0 ? (
                <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
              ) : trend < 0 ? (
                <ArrowDownLeft className="h-3 w-3" aria-hidden="true" />
              ) : (
                <Minus className="h-3 w-3" aria-hidden="true" />
              )}
              {trend > 0 ? '+' : ''}
              {trend}%
            </span>
          )}
        </div>
        {subtitle && <p className="text-muted-foreground mt-1 text-xs">{subtitle}</p>}
      </CardContent>
    </Card>
  );

  return href ? (
    <Link
      href={href}
      className="focus-visible:ring-ring block focus-visible:outline-none focus-visible:ring-2"
    >
      {inner}
    </Link>
  ) : (
    inner
  );
}
