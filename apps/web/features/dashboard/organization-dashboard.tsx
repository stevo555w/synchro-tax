import { Link } from '@/i18n/navigation';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { requireOrganization } from '@/lib/auth/session';
import { hasPermission } from '@/lib/auth/permissions';
import { PERMISSION } from '@/lib/constants/permissions';
import type { Locale } from '@/i18n/routing';
import { serverHttp } from '@/lib/api/server';
import type { CursorPage } from '@/lib/api/pagination';
import type { DeclarationCase, DeclarationReviewFlag } from '@/features/declarations/types';
import {
  currentDoualaDate,
  formatReportAmount,
  type AccountingDashboardResponse,
  type DashboardObligation,
} from './types';

type OrgParams = { locale: string; organizationId: string };

async function safely<T>(request: Promise<T>): Promise<T | null> {
  try {
    return await request;
  } catch {
    return null;
  }
}

export async function OrganizationDashboard({ params }: { params: Promise<OrgParams> }) {
  const { locale, organizationId } = await params;
  const { session } = await requireOrganization(organizationId, locale);
  const permissions = new Set(session.organizationPermissions[organizationId] ?? []);
  const canReadAccounting = hasPermission(permissions, PERMISSION.ACCOUNTING_READ);
  const canReadTax = hasPermission(permissions, PERMISSION.TAX_READ);
  const canReadDeclarations = hasPermission(permissions, PERMISSION.DECLARATIONS_READ);
  const today = currentDoualaDate();
  const periodFrom = `${today.slice(0, 4)}-01-01`;
  const base = `/v1/organizations/${organizationId}`;

  const [accounting, obligations, cases, flags] = await Promise.all([
    canReadAccounting
      ? safely(
          serverHttp.get<AccountingDashboardResponse>(`${base}/accounting/entries/dashboard`, {
            locale: locale as Locale,
            query: { periodFrom, periodTo: today },
          }),
        )
      : Promise.resolve(undefined),
    canReadTax
      ? safely(
          serverHttp.get<DashboardObligation[]>(`${base}/tax/organization-obligations`, {
            locale: locale as Locale,
            query: { limit: 100 },
          }),
        )
      : Promise.resolve(undefined),
    canReadDeclarations
      ? safely(
          serverHttp.get<CursorPage<DeclarationCase>>(`${base}/declaration-cases`, {
            locale: locale as Locale,
            query: { limit: 100 },
          }),
        )
      : Promise.resolve(undefined),
    canReadDeclarations
      ? safely(
          serverHttp.get<DeclarationReviewFlag[]>(`${base}/declaration-review-flags`, {
            locale: locale as Locale,
            query: { openOnly: true, limit: 100 },
          }),
        )
      : Promise.resolve(undefined),
  ]);

  const actions = [
    hasPermission(permissions, PERMISSION.ACCOUNTING_WRITE) && {
      label: 'Nouvelle écriture',
      href: `/o/${organizationId}/accounting/entries/new`,
    },
    hasPermission(permissions, PERMISSION.INVOICES_WRITE) && {
      label: 'Nouvelle facture',
      href: `/o/${organizationId}/invoicing/invoices/new`,
    },
    hasPermission(permissions, PERMISSION.DOCUMENTS_WRITE) && {
      label: 'Ajouter un document',
      href: `/o/${organizationId}/documents/documents/new`,
    },
    hasPermission(permissions, PERMISSION.DECLARATIONS_PREPARE) && {
      label: 'Nouveau dossier de déclaration',
      href: `/o/${organizationId}/declarations/declaration-cases/new`,
    },
  ].filter((item): item is { label: string; href: string } => Boolean(item));

  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        eyebrow="Vue d’ensemble"
        title="Tableau de bord"
        description={`Indicateurs issus des services actifs · du ${periodFrom} au ${today}.`}
      />
      {actions.length > 0 && (
        <nav aria-label="Actions rapides" className="mb-6 flex flex-wrap gap-2">
          {actions.map((action) => (
            <Link
              key={action.href}
              href={action.href}
              className="bg-primary text-primary-foreground rounded-md px-4 py-2.5 text-sm font-medium"
            >
              {action.label}
            </Link>
          ))}
        </nav>
      )}

      {canReadAccounting && (
        <section className="mb-8 space-y-4">
          <SectionHeader title="Comptabilité" href={`/o/${organizationId}/accounting/entries`} />
          {accounting === null ? (
            <Unavailable label="Le résumé comptable est temporairement indisponible pour cette organisation." />
          ) : accounting ? (
            <>
              <div className="grid gap-4 sm:grid-cols-3">
                <Metric label="Recettes" value={accounting.totals.totalIncome} />
                <Metric label="Dépenses" value={accounting.totals.totalExpenses} />
                <Metric label="Net" value={accounting.totals.totalNet} />
              </div>
              <div className="bg-card overflow-hidden rounded-xl border">
                <div className="border-b px-5 py-4">
                  <h3 className="font-semibold">Flux mensuels</h3>
                  <p className="text-muted-foreground text-xs">
                    Montants renvoyés par le résumé comptable, en limite annuelle.
                  </p>
                </div>
                {accounting.cashflow.length === 0 ? (
                  <Empty text="Aucune donnée comptable pour la période." />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[560px] text-left text-sm">
                      <thead className="bg-muted/40 text-muted-foreground text-xs">
                        <tr>
                          <th className="px-5 py-3">Mois</th>
                          <th className="px-4 py-3 text-right">Recettes</th>
                          <th className="px-4 py-3 text-right">Dépenses</th>
                          <th className="px-5 py-3 text-right">Net</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {accounting.cashflow.slice(-6).map((row) => (
                          <tr key={row.month}>
                            <td className="px-5 py-3">{row.month}</td>
                            <td className="px-4 py-3 text-right tabular-nums">
                              {formatReportAmount(row.income)}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums">
                              {formatReportAmount(row.expenses)}
                            </td>
                            <td className="px-5 py-3 text-right tabular-nums">
                              {formatReportAmount(row.net)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          ) : (
            <NoPermissionData />
          )}
        </section>
      )}

      {canReadTax && (
        <section className="mb-8 space-y-4">
          <SectionHeader
            title="Obligations fiscales"
            href={`/o/${organizationId}/tax/obligations`}
          />
          {obligations === null ? (
            <Unavailable label="Les obligations fiscales sont temporairement indisponibles." />
          ) : obligations ? (
            obligations.length === 0 ? (
              <Empty text="Aucune obligation fiscale enregistrée." />
            ) : (
              <div className="bg-card overflow-hidden rounded-xl border">
                <div className="divide-y">
                  {obligations.slice(0, 5).map((item) => (
                    <article
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
                    >
                      <div>
                        <p className="font-medium">{item.obligation_type_id}</p>
                        <p className="text-muted-foreground text-sm">
                          {item.period_start} – {item.period_end}
                        </p>
                      </div>
                      <div className="text-right text-sm">
                        <p>Échéance {item.due_date}</p>
                        <p className="text-muted-foreground">{item.status}</p>
                      </div>
                    </article>
                  ))}
                </div>
                <p className="text-muted-foreground border-t px-5 py-3 text-xs">
                  Jusqu’à 5 éléments affichés parmi 100 récupérés.
                </p>
              </div>
            )
          ) : (
            <NoPermissionData />
          )}
        </section>
      )}

      {canReadDeclarations && (
        <section className="mb-8 space-y-4">
          <SectionHeader title="Déclarations" href={`/o/${organizationId}/declarations`} />
          {cases === null || flags === null ? (
            <Unavailable label="Les dossiers ou alertes de déclaration sont temporairement indisponibles." />
          ) : cases && flags ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <Metric
                  label="Dossiers chargés"
                  value={String(cases.items.length)}
                  detail={
                    cases.nextCursor
                      ? 'Première page · plus de résultats disponibles'
                      : 'Première page'
                  }
                />
                <Metric
                  label="Alertes de revue ouvertes"
                  value={String(flags.length)}
                  detail="Réponse API · limite 100"
                />
              </div>
              {cases.items.length > 0 && (
                <div className="bg-card overflow-hidden rounded-xl border">
                  <div className="divide-y">
                    {cases.items.slice(0, 5).map((item) => (
                      <Link
                        key={item.id}
                        href={`/o/${organizationId}/declarations/declaration-cases/${item.id}`}
                        className="hover:bg-muted/30 flex flex-wrap items-center justify-between gap-3 px-5 py-4"
                      >
                        <span className="font-medium">{item.reference}</span>
                        <span className="text-muted-foreground text-sm">{item.status}</span>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <NoPermissionData />
          )}
        </section>
      )}

      <section className="rounded-xl border border-dashed p-5">
        <h2 className="font-semibold">Activité globale</h2>
        <p className="text-muted-foreground mt-1 text-sm">
          Historique indisponible : le contrôleur des événements d’audit n’est pas enregistré dans
          le module Compliance. Les événements de déclaration restent consultables depuis leur
          historique dédié.
        </p>
      </section>
    </PageContainer>
  );
}

function SectionHeader({ title, href }: { title: string; href: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      <Link className="text-sm underline underline-offset-4" href={href}>
        Ouvrir
      </Link>
    </div>
  );
}

function Metric({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <article className="bg-card rounded-xl border p-5">
      <p className="text-muted-foreground text-sm">{label}</p>
      <p className="mt-2 text-2xl font-semibold tabular-nums">{formatReportAmount(value)}</p>
      {detail && <p className="text-muted-foreground mt-1 text-xs">{detail}</p>}
    </article>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <p className="text-muted-foreground rounded-xl border border-dashed p-5 text-sm">{text}</p>
  );
}

function Unavailable({ label }: { label: string }) {
  return (
    <p role="status" className="text-muted-foreground rounded-xl border border-dashed p-5 text-sm">
      {label}
    </p>
  );
}

function NoPermissionData() {
  return (
    <Unavailable label="La réponse de ce service n’est pas disponible pour cette organisation." />
  );
}
