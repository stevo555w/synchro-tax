/**
 * Rôle : **Helpers de vérification de permissions** — source UNIQUE de la
 * logique d'autorisation côté UI. Fonctions pures (`has*`), normalisation
 * (`toPermissionSet`) et helpers d'appartenance (`isStaffInOrg`…).
 * **Jamais frontière de sécurité** — le vrai contrôle
 * est fait côté backend (RLS PostgreSQL + guards NestJS).
 *
 * ⚠️ **Ne JAMAIS s'appuyer sur ces helpers pour l'autorisation réelle** —
 *    un utilisateur malveillant peut appeler l'API directement en
 *    contournant le frontend. Le backend DOIT refuser (403) ce que le
 *    frontend masque. Règle : **« cacher n'est pas protéger »**.
 *
 * ⚠️ **`Session.permissions` est déjà un `Set<PermissionCode>`** — la
 *    session agrégée (voir `session.ts`) filtre via `isPermission()`
 *    et fournit l'union des permissions de toutes les orgs. Les helpers
 *    purs n'ont donc PAS à re-filtrer (sauf `toPermissionSet` qui sert
 *    aux sources non typées, ex. `{ permissions: string[] }`).
 *
 * ⚠️ **Gating org-scoped** — `Session.permissions` est l'UNION de toutes
 *    les orgs. Pour gater DANS une org (`/o/:orgId/…`), utiliser
 *    `getOrgPermissions(orgId)` (cached, filtré) et non la session.
 *
 * Dépend de :
 *   - `@/lib/constants/permissions` (`PermissionCode`, `isPermission`)
 *   - `@/lib/auth/session` (`Session` — type uniquement)
 *
 * Utilisé par :
 *   - `components/common/permission-gate.tsx` — `<PermissionGate>`
 *   - `components/layout/app-sidebar.tsx` — filtrer les items de menu
 *   - `app/[locale]/(app)/o/[organizationId]/**\/page.tsx` — guards inline
 *   - `hooks/use-permissions.ts` — Context de permissions côté client
 *
 * Migrations d'origine : aucune (helpers purs — données issues de
 * `permissions`, `role_permissions`, `access_grants`).
 */

import { isPermission, type PermissionCode } from '@/lib/constants/permissions';

import type { Session } from './session';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Ensemble de permissions validées (`PermissionCode` uniquement).
 *
 * Alias de `ReadonlySet<PermissionCode>` — utilisé partout pour que la
 * signature des helpers soit plus courte et le refactor centralisé.
 */
export type PermissionSet = ReadonlySet<PermissionCode>;

/**
 * Type union des `kind` d'appartenance à une organisation.
 * Alias de `SessionOrganization['kind']` (dérivé du contrat backend).
 */
export type SessionOrganizationKind = Session['organizations'][number]['kind'];

// ════════════════════════════════════════════════════════════════════════════
// NORMALISATION
// ════════════════════════════════════════════════════════════════════════════

/**
 * Normalise une source de permissions (`string[]` ou `ReadonlySet`) en
 * `ReadonlySet<PermissionCode>` **filtrée**.
 *
 * ⚠️ **Filtre toujours `isPermission`** — un code inconnu (backend en
 *    avance sur frontend) est ignoré. **Fail-safe** : un code inconnu
 *    ne peut pas matcher `hasPermission()` (qui est typé
 *    `PermissionCode`), donc filtrer ou non est équivalent pour les
 *    helpers. En revanche, un code inconnu exposé tel quel serait un
 *    mensonge de type — on préfère le supprimer.
 *
 * ⚠️ **Coût** — O(n) par appel. Sur `Session.permissions` (déjà
 *    `Set<PermissionCode>`, donc filtré), c'est un re-filtrage inutile
 *    mais négligeable (< 1µs pour 100 perms).
 *
 * @example
 *   ```ts
 *   toPermissionSet(['invoice.write', 'foo.bar']);  // Set { 'invoice.write' }
 *   toPermissionSet(session.permissions);           // Set { … } (re-filtré)
 *   ```
 */
export function toPermissionSet(
  raw: readonly string[] | ReadonlySet<PermissionCode>,
): PermissionSet {
  const out = new Set<PermissionCode>();
  for (const code of raw as Iterable<string>) {
    if (isPermission(code)) out.add(code);
  }
  return out;
}

// ════════════════════════════════════════════════════════════════════════════
// HELPERS PURS (synchrones)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Vérifie qu'UNE permission est accordée.
 *
 * @example
 *   ```ts
 *   const perms = await getOrgPermissions(orgId);
 *   if (hasPermission(perms, PERMISSION.INVOICES_WRITE)) return <NewInvoiceButton />;
 *   ```
 */
export function hasPermission(perms: PermissionSet, code: PermissionCode): boolean {
  return perms.has(code);
}

/**
 * Vérifie qu'AU MOINS UNE permission est accordée (OU logique).
 */
export function hasAnyPermission(perms: PermissionSet, codes: readonly PermissionCode[]): boolean {
  return codes.some((c) => perms.has(c));
}

/**
 * Vérifie que TOUTES les permissions sont accordées (ET logique).
 */
export function hasAllPermissions(perms: PermissionSet, codes: readonly PermissionCode[]): boolean {
  return codes.every((c) => perms.has(c));
}

// ════════════════════════════════════════════════════════════════════════════
// ORGANISATION KIND HELPERS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Vérifie que l'utilisateur est **staff** (membre backoffice) d'une org.
 *
 * ⚠️ **Un user peut être staff ET customer** de la même org (rare mais
 *    possible). Retourne `true` si AU MOINS une entrée `staff` existe.
 *
 * @example Router post-login
 *   ```ts
 *   const session = await requireSession(locale);
 *   const target = isStaffInOrg(session, orgId)
 *     ? orgPaths(orgId).dashboard
 *     : portalPaths.organization(orgId);
 *   ```
 */
export function isStaffInOrg(session: Session, organizationId: string): boolean {
  return session.organizations.some((o) => o.id === organizationId && o.kind === 'staff');
}

/**
 * Vérifie que l'utilisateur est **client ou fournisseur** d'une org.
 */
export function isCustomerInOrg(session: Session, organizationId: string): boolean {
  return session.organizations.some(
    (o) => o.id === organizationId && (o.kind === 'customer' || o.kind === 'supplier'),
  );
}

/**
 * Retourne tous les `kind` d'appartenance pour une org (dédupliqués).
 *
 * @example
 *   ```ts
 *   getOrgKinds(session, orgId); // ['staff'] ou ['staff', 'customer']
 *   ```
 */
export function getOrgKinds(session: Session, organizationId: string): SessionOrganizationKind[] {
  const kinds = new Set<SessionOrganizationKind>();
  for (const o of session.organizations) {
    if (o.id === organizationId) kinds.add(o.kind);
  }
  return [...kinds];
}
