export function AppPlatformStatus({ status }: { status: string }) {
  const labels: Record<string, string> = {
    draft: 'Brouillon',
    in_review: 'En revue',
    published: 'Publié',
    suspended: 'Suspendu',
    retired: 'Retiré',
    active: 'Actif',
    revoked: 'Révoqué',
    deprecated: 'Dépréciée',
  };
  const color =
    status === 'published' || status === 'active'
      ? 'border-emerald-600/30 text-emerald-700 dark:text-emerald-300'
      : status === 'in_review' || status === 'draft'
        ? 'border-amber-500/40 text-amber-700 dark:text-amber-300'
        : 'border-muted-foreground/30 text-muted-foreground';
  return (
    <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs ${color}`}>
      {labels[status] ?? status}
    </span>
  );
}

export function formatAppPlatformDate(value: string | null): string {
  return value
    ? new Intl.DateTimeFormat('fr-CA', { dateStyle: 'medium', timeZone: 'UTC' }).format(
        new Date(value),
      )
    : '—';
}
