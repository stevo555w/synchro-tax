# Ledger and chart-of-accounts resources

This feature owns the double-entry ledger resources and the platform chart
of accounts. It complements `features/accounting`, which owns cash receipts,
expenses, periods, and business categories.

## Data responsibilities

| Resource                 | Table(s)                                       | Scope and responsibility                                                                                                                |
| ------------------------ | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Account plans            | `account_plans`                                | Versioned official chart of accounts, source reference and HTTPS source URL, independent validation, and assignment to an organization. |
| Ledger accounts          | `ledger_accounts`                              | Shared chart accounts (`organization_id IS NULL`) plus organization-owned auxiliary accounts.                                           |
| Category-account mapping | `accounting_category_accounts`                 | Per-organization link from a system or local cash category to an account in that organization's assigned plan.                          |
| Journals and entries     | `journals`, `journal_entries`, `journal_lines` | Double-entry posting, balanced lines, source traceability, reversal, and trial balance.                                                 |

`accounting_categories` remains the business-facing receipt/expense taxonomy.
The mapping table is deliberately not redundant: a category has one useful
ledger destination per organization, while different organizations can select
different accounts (including their own auxiliary accounts).

## Account-plan lifecycle

1. A platform operator creates a plan in `draft` and provides its code,
   version, name, optional country, official source reference, and HTTPS URL.
2. The operator loads and curates global accounts while the plan remains a
   draft.
3. A different platform operator validates the plan. The API requires both
   source fields; the database enforces the independent validator and
   documented source reference. The ledger account trigger freezes shared
   accounts once the plan is validated.
4. An organization can select a validated plan that is supranational or
   matches its country. Assignment is initial-only: changing a plan later
   requires a deliberate migration/transition rather than silently changing
   the meaning of historical ledger entries.

Platform API:

| Method   | Path                                              | Purpose                                                                |
| -------- | ------------------------------------------------- | ---------------------------------------------------------------------- |
| `GET`    | `/v1/platform/ledger/accounts/plans`              | Search and paginate plans.                                             |
| `GET`    | `/v1/platform/ledger/accounts/plans/:id`          | Read plan details.                                                     |
| `POST`   | `/v1/platform/ledger/accounts/plans`              | Create a draft.                                                        |
| `PATCH`  | `/v1/platform/ledger/accounts/plans/:id`          | Edit a draft and its source.                                           |
| `POST`   | `/v1/platform/ledger/accounts/plans/:id/validate` | Validate with a second operator.                                       |
| `DELETE` | `/v1/platform/ledger/accounts/plans/:id`          | Delete a draft.                                                        |
| `GET`    | `/v1/platform/ledger/accounts?planId=:planId`     | List global accounts across plans, optionally filtered by plan.        |
| `GET`    | `/v1/platform/ledger/accounts/:id`                | Read a global account and its parent plan.                             |
| `POST`   | `/v1/platform/ledger/accounts`                    | Create a global account in a draft plan; provide `planId` in the body. |
| `PATCH`  | `/v1/platform/ledger/accounts/:id`                | Update a global account in its draft plan.                             |
| `DELETE` | `/v1/platform/ledger/accounts/:id`                | Delete a global account in its draft plan.                             |

All platform routes require `PlatformRoleGuard` and
`platform.manage_references`. This uses the existing seeded reference-management
permission; it does not introduce a new permission code.

## Ledger accounts: ownership, contracts, and lifecycle

`ledger_accounts` contient deux familles de lignes, distinguées par
`organization_id` :

| Ligne                  | `organization_id`                   | Qui la crée/modifie                                                    | Visibilité                                             |
| ---------------------- | ----------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------ |
| Compte système du plan | `NULL`                              | Administration plateforme, uniquement lorsque le plan est en brouillon | Visible en lecture aux organisations affectées au plan |
| Compte auxiliaire      | UUID de l'organisation propriétaire | Cette organisation uniquement                                          | Visible uniquement dans le plan de cette organisation  |

Cette distinction est une frontière de propriété, pas un simple filtre
d'interface. L'API organisationnelle ne reçoit jamais d'`organizationId` dans
le corps : `SessionGuard` et `OrganizationGuard` établissent le tenant depuis
la session, puis le service transmet ce tenant au repository. La requête de
lecture limite le résultat au plan validé affecté au tenant et aux comptes
dont `organization_id` est nul ou égal au tenant. Un compte d'un autre plan ou
d'une autre organisation n'est donc ni listé ni révélé par son UUID.

### Routes et query strings des comptes

| Méthode  | Route                              | Permission                                         | Contrat                                                                                                                                                                                                        |
| -------- | ---------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`    | `/v1/platform/ledger/accounts`     | `platform.manage_references` + `PlatformRoleGuard` | Liste les seuls comptes globaux; `planId` filtre un plan, `isActive` filtre l'état, `parentId` filtre le parent, `q` recherche numéro/libellé, `limit` vaut 50 par défaut (1–200) et `cursor` reprend la page. |
| `GET`    | `/v1/platform/ledger/accounts/:id` | `platform.manage_references` + `PlatformRoleGuard` | Détail global enrichi du code et du nom du plan.                                                                                                                                                               |
| `POST`   | `/v1/platform/ledger/accounts`     | `platform.manage_references` + `PlatformRoleGuard` | Crée un compte global; `planId` est requis, un parent nul crée une racine de classe.                                                                                                                           |
| `PATCH`  | `/v1/platform/ledger/accounts/:id` | `platform.manage_references` + `PlatformRoleGuard` | Modifie un compte global d'un plan en brouillon, y compris numéro, nature et parent.                                                                                                                           |
| `DELETE` | `/v1/platform/ledger/accounts/:id` | `platform.manage_references` + `PlatformRoleGuard` | Supprime physiquement un compte global de brouillon; une référence SQL bloque l'opération.                                                                                                                     |
| `GET`    | `/v1/ledger/accounts`              | `accounting.read`                                  | Page fusionnée du plan courant et des auxiliaires, avec `planId` et `planName`.                                                                                                                                |
| `GET`    | `/v1/ledger/accounts/:id`          | `accounting.read`                                  | Détail d'un compte visible du plan courant.                                                                                                                                                                    |
| `POST`   | `/v1/ledger/accounts`              | `accounting.write`                                 | Crée un auxiliaire; le parent UUID est obligatoire.                                                                                                                                                            |
| `PATCH`  | `/v1/ledger/accounts/:id`          | `accounting.write`                                 | Modifie libellé, imputabilité ou activité; ne modifie ni numéro, ni classe, ni parent.                                                                                                                         |
| `DELETE` | `/v1/ledger/accounts/:id`          | `accounting.write`                                 | Désactive logiquement un auxiliaire; ne supprime pas l'historique.                                                                                                                                             |

Les schémas Zod stricts rejettent les champs inconnus, notamment tout
`organizationId` fourni par le client. Les numéros acceptent de 1 à 10
chiffres; la classe est déterminée par le premier chiffre. Le service vérifie
qu'une racine globale comporte exactement un chiffre et qu'un numéro enfant
commence par le numéro de son parent avec au moins un chiffre supplémentaire.
La base revalide le plan, le parent, la propriété et l'état au moment de
l'INSERT/UPDATE afin de fermer la fenêtre de concurrence entre la vérification
applicative et l'écriture.

Les listes utilisent deux ordres stables distincts : `(number, id)` pour un
tenant et `(plan.code, number, id)` pour la plateforme. Le curseur base64url
est un détail de transport opaque, non un jeton d'autorisation; il est
décodé et vérifié avant d'être utilisé dans une clause SQL paramétrée. Le
filtre textuel échappe `%` et `_` pour qu'ils soient recherchés littéralement.

L'origine HTTP `system` ou `custom` est calculée à partir de la propriété de
la ligne; elle n'est pas persistée. Les comptes globaux restent consultables
par les organisations, mais leurs propriétés sont modifiables uniquement
depuis la plateforme avant validation du plan. Pour les comptes auxiliaires,
la désactivation et le retrait d'imputabilité sont refusés dès qu'une ligne
de journal, un mapping de catégorie ou un compte financier les référence. La
désactivation n'efface jamais les lignes comptabilisées ni les références
historiques.

## Organization workflows

The current organization is established by `SessionGuard`,
`OrganizationGuard`, and `PermissionsGuard` from the authenticated session.
Organization endpoints do not accept an `organizationId` path parameter or
request-body field.

| Method   | Path                                                  | Permission            | Purpose                                                        |
| -------- | ----------------------------------------------------- | --------------------- | -------------------------------------------------------------- |
| `GET`    | `/v1/ledger/accounts/plans/catalog?countryCode=:code` | Authenticated session | Read validated compatible plans before an organization exists. |
| `GET`    | `/v1/ledger/accounts/plans`                           | `accounting.read`     | List validated country-compatible plans.                       |
| `GET`    | `/v1/ledger/accounts/plans/current`                   | `accounting.read`     | Read the assigned plan, or `null`.                             |
| `POST`   | `/v1/ledger/accounts/plans/:planId/select`            | `accounting.write`    | Select once and bootstrap the ledger.                          |
| `GET`    | `/v1/ledger/accounts`                                 | `accounting.read`     | List shared plan accounts and this organization's accounts.    |
| `GET`    | `/v1/ledger/accounts/:id`                             | `accounting.read`     | Read an account in the assigned plan.                          |
| `POST`   | `/v1/ledger/accounts`                                 | `accounting.write`    | Create an organization-owned child account.                    |
| `PATCH`  | `/v1/ledger/accounts/:id`                             | `accounting.write`    | Edit an organization-owned account.                            |
| `DELETE` | `/v1/ledger/accounts/:id`                             | `accounting.write`    | Soft-disable an organization-owned account.                    |
| `GET`    | `/v1/ledger/accounting-category-accounts`             | `accounting.read`     | List system/local categories and their mapping/suggestion.     |
| `GET`    | `/v1/ledger/accounting-category-accounts/:categoryId` | `accounting.read`     | Read one category mapping.                                     |
| `PUT`    | `/v1/ledger/accounting-category-accounts/:categoryId` | `accounting.write`    | Create or replace this organization's mapping.                 |
| `DELETE` | `/v1/ledger/accounting-category-accounts/:categoryId` | `accounting.write`    | Clear the mapping without deleting the category.               |

### Journals and entries

| Method   | Path                                                | Permission            | Purpose                                           |
| -------- | --------------------------------------------------- | --------------------- | ------------------------------------------------- |
| `GET`    | `/v1/ledger/journals`                               | `accounting.read`     | List journals by code with keyset pagination.     |
| `GET`    | `/v1/ledger/journals/:id`                           | `accounting.read`     | Read a journal.                                   |
| `POST`   | `/v1/ledger/journals`                               | `accounting.write`    | Create a journal.                                 |
| `PATCH`  | `/v1/ledger/journals/:id`                           | `accounting.write`    | Update journal configuration.                     |
| `DELETE` | `/v1/ledger/journals/:id`                           | `accounting.write`    | Delete only an unused journal.                    |
| `GET`    | `/v1/ledger/journals/entries`                       | `accounting.read`     | Filter and list entries, including their lines.   |
| `GET`    | `/v1/ledger/journals/entries/:id`                   | `accounting.read`     | Read an entry and its lines.                      |
| `POST`   | `/v1/ledger/journals/entries`                       | `accounting.write`    | Create a manual draft and its lines atomically.   |
| `POST`   | `/v1/ledger/journals/entries/:id/post`              | `accounting.validate` | Validate period, balance, account scope, post.    |
| `POST`   | `/v1/ledger/journals/entries/:id/reverse`           | `accounting.validate` | Create and post a reversing entry.                |
| `DELETE` | `/v1/ledger/journals/entries/:id`                   | `accounting.write`    | Delete an unposted manual draft.                  |
| `GET`    | `/v1/ledger/journals/lines?journalEntryId=:id`      | `accounting.read`     | List all lines, optionally filtered by entry.     |
| `GET`    | `/v1/ledger/journals/entries/:journalEntryId/lines` | `accounting.read`     | Read one entry's immutable lines with pagination. |
| `GET`    | `/v1/ledger/trial-balance`                          | `accounting.read`     | Aggregate posted balances by account.             |

Mutating routes are protected by the global idempotency interceptor and
require an `Idempotency-Key`. Posting is an explicit use case and records its
audit event in the same transaction. An extourne similarly inserts and posts
the opposite lines, marks the original entry reversed, and audits the action
atomically. Business-sourced entries are not reversed here; their owning
accounting or invoicing workflow must perform the correction.

Shared accounts are read-only to organizations. Organization-owned accounts
must extend their parent's number (for example `411001` under `411`) and use a
parent from the same assigned plan. Deactivation is logical and is refused if
the account is referenced by journal lines, category mappings, or financial
accounts. Every account list is keyset-paginated by `(number, id)`.

The mapping endpoint only accepts active, postable accounts belonging to the
organization's assigned plan. A mapping is unique per `(category_id,
organization_id)`; a missing row means that the category's default account
number remains a suggestion and has not been customized by that organization.

## Parcours d'onboarding et initialisation du plan

La création d'organisation reste responsable de l'organisation, de son
adhésion propriétaire, de ses droits initiaux et de son premier exercice
fiscal. Elle ne reçoit pas de `planId` et ne réalise aucune écriture Ledger.
Cette séparation permet de créer un espace sans plan lorsque l'utilisateur
choisit de configurer sa comptabilité plus tard.

Le wizard web ajoute une étape facultative après le choix du pays et des
préférences fiscales :

1. `GET /v1/ledger/accounts/plans/catalog?countryCode=:code` retourne les
   plans validés supranationaux ou compatibles avec le pays sélectionné. Une
   session authentifiée suffit; aucun droit d'organisation n'est exigé avant
   que cette organisation existe. La réponse fournit le nom, la version, le
   pays, la date de validation et les références officielles disponibles.
2. L'utilisateur choisit explicitement un plan ou « Configurer plus tard ».
   Le report laisse `organizations.account_plan_id` à `NULL` et ne déclenche
   aucun bootstrap comptable.
3. En cas de sélection immédiate, le flow crée d'abord l'organisation puis
   l'active dans la session. Il appelle ensuite
   `POST /v1/ledger/accounts/plans/:planId/select` avec une `Idempotency-Key`.
   Cet endpoint existant est le seul propriétaire de l'affectation initiale et
   de son bootstrap transactionnel; l'organisation n'en duplique ni le SQL ni
   les règles métier.
4. La transaction valide l'état et la compatibilité pays du plan, affecte
   celui-ci une seule fois, crée les journaux standards et préremplit les
   correspondances des seules catégories **système actives** qui ont un
   `default_account_number` correspondant à un compte global actif et
   imputable du plan. Elle n'associe pas tous les comptes du plan et n'ajoute
   pas automatiquement les catégories locales de l'organisation.
5. Si la sélection post-création échoue, l'organisation reste créée. La page
   de confirmation signale l'échec et propose l'accès au Ledger; elle ne
   présente pas l'affectation comme réussie.

La correspondance de catégorie est une configuration par organisation; elle
est consommée plus tard par `GenerateFromEntryUseCase` lors de la validation
d'une recette ou d'une dépense. Ce use case interne n'est pas un endpoint et
n'est pas appelé lors de l'inscription. La création manuelle d'une écriture
reste séparée de la génération depuis un justificatif comptable; le posting,
l'extourne et la balance conservent leurs routes Ledger dédiées.

## How this feeds double-entry accounting

`accounting_category_accounts` is the bridge between the simplified cash
workflow and general ledger:

1. An accounting entry supplies its category, amount, date, and financial
   account.
2. The category mapping identifies the organization's selected ledger account;
   the category seed's default/counterparty account numbers are reference
   suggestions, not organization-specific mappings.
3. The financial account's ledger account supplies the cash/bank side.
4. A journal entry and balanced journal lines represent both sides in the
   organization's base currency. For foreign-currency cash entries, each line
   also retains the original amount, currency, and exchange rate. Posting
   validates the plan assignment, account scope/activity/postability, open
   accounting period, open fiscal year, and debit-credit equality.
5. Posted entries are immutable; corrections use a reversing entry, preserving
   the audit trail and historical reports.

The database schema and triggers are the final integrity boundary for journal
posting and account scope. Existing SYSCOHADA seed scripts populate the shared
chart and recommended category account numbers; the API does not recreate or
alter those already-applied migrations.

## Frontend integration and endpoint ownership

The platform plan detail page uses the global account route filtered by
`planId` to render/edit the chart while `status === 'draft'`. Organization
Ledger and category-mapping pages use organization routes to render the
assigned plan and adjust organization-owned mappings. These views preserve
server-side immutability and scope rules; hiding an action in the UI is not
authorization.
