# Treasury

Treasury owns bank, cash and mobile-money accounts, their signed movements,
statement-import proposals and reconciliation state. It does not create
accounting entries or journal lines: accounting remains the owner of validated
entries, and Ledger remains the owner of double-entry postings. The Ledger
repository reads a financial account's `ledger_account_id` when generating a
posting.

## Boundaries and integrations

- PostgreSQL is the source of truth for Treasury state and constraints.
- `document-intelligence` parses CSV, XLSX and PDF statements into proposals.
  Nest validates the response, persists only normalized proposal data, and
  never persists the uploaded base64 file.
- `reconciliation` ranks validated accounting entries as suggestions only.
  A user must explicitly confirm a candidate; Nest and database triggers
  recheck organization, status, amount, direction and currency at confirmation.
- Both FastAPI calls use the configured shared HMAC secret. Service failures
  are returned as 502/503 responses and do not create partially applied
  database changes.
- `treasury.read` and `treasury.write` are not seeded permission codes.
  Treasury therefore uses the existing organization permissions
  `accounting.read` and `accounting.write`, enforced by `PermissionsGuard`.
- All Treasury routes are rooted under `/v1/treasury`; they take the active
  organization from the authenticated request context, never from the URL.
  `OrganizationGuard` validates the session-selected organization and
  repositories additionally filter by it through `TenantContextRunner`/RLS.
- Treasury currently has no platform-administration endpoints: these resources
  are organization-scoped and use the organization selected in the session.

## Code and contract ownership

- `treasury.types.ts` owns the strict `TreasuryContext` and the guard that
  converts an authenticated request context into a non-null tenant context.
- Each resource's `*.dto.ts` owns its Zod input schemas, inferred input types,
  OpenAPI models and shared HTTP/service response contracts. Controllers,
  services and use-cases consume those contracts rather than deriving public
  types from repository method signatures.
- Repository row projections remain implementation details of their SQL
  owners. A response shared across layers belongs in the relevant DTO file.
- `reconciliation.types.ts` owns both the runtime response schemas and the
  request/response TypeScript types for the external ranking service;
  `reconciliation.client.ts` contains only transport, signing and error
  mapping.
- `use-cases/import-statement.types.ts` owns the orchestration input assembled
  from the validated statement DTO and request metadata. The use-case returns
  the response DTO declared in `statement-import.dto.ts`.
- `treasury.permissions.ts` references only the already-seeded Accounting
  permission codes. `treasury.module.ts` wires internal providers and exports
  no repository or service for direct cross-feature access.

JSDoc on a resource documents its responsibility, tenant/security boundary,
dependencies, affected tables and migration context. Public methods document
their parameters, result contracts and expected domain exceptions. DTO
properties document both runtime validation and their OpenAPI representation.

## Main flows

### Financial accounts

Create a cash, bank, mobile-money or other account with a currency and opening
balance. Metadata can be changed while open; currency, opening balance and
opening date are intentionally immutable because they affect movement
invariants. Closing is a one-way operation and is rejected while unmatched
movements remain. Hard deletion is not exposed.

### Statement import

1. `POST /v1/treasury/imports/bank-statements` submits a supported file to
   `document-intelligence`. The parser returns normalized rows and fingerprints;
   duplicate fingerprints are marked before review.
2. The API creates an `uploaded` batch and its `import_rows`. These are
   proposals, not financial movements.
3. `GET /v1/treasury/import-rows?batchId=...` returns the proposals. The caller
   submits the selected accepted row IDs to
   `POST /v1/treasury/import-batches/:id/apply`.
4. Application locks the batch and account, transitions the batch through
   `validated` to `applied`, and creates movements in the same PostgreSQL
   transaction. Unselected proposals become rejected; repeated fingerprints
   remain duplicates. A retry with the same `Idempotency-Key` replays the
   original API response.
5. `POST /v1/treasury/import-batches/:id/cancel` cancels a batch before
   application.

The database guards enforce account currency/opening date, state transitions,
batch counters, applied timestamps and transaction-to-entry matching. An
application failure rolls back the batch transition, row changes and movement
inserts together.

### Movements and reconciliation

- All movement endpoints are rooted at `/v1/treasury/account-transactions`.
  The organization is selected by the authenticated session/context, matching
  the organization-scoped Ledger resource pattern; no organization ID is part
  of these URLs.
- Manual movements are created as `unmatched`; the client cannot set source,
  match status, batch or accounting-entry IDs.
- `POST /account-transactions/:id/match-suggestions` sends bounded, validated
  candidates to the reconciliation service. It never writes a match.
- `POST /account-transactions/:id/match` confirms one accounting entry. Only
  a validated entry of matching amount, currency and direction can be linked.
- `POST /account-transactions/:id/ignore` marks an unmatched movement ignored.
- `POST /account-transactions/:id/reopen` reopens a movement when the current
  match state permits it.
- Movement amount, date, currency and source are immutable after creation.
  Corrections should be represented by ignoring the erroneous movement and
  recording the correct one, preserving the bank audit trail.

## Routes

The route column is relative to `/v1`; none of these routes contains an
organization ID.

| Method | Route                                                  | Permission         | Purpose                       |
| ------ | ------------------------------------------------------ | ------------------ | ----------------------------- |
| GET    | `/treasury/financial-accounts`                         | `accounting.read`  | Accounts and current balances |
| GET    | `/treasury/financial-accounts/:id`                     | `accounting.read`  | Account detail and balance    |
| POST   | `/treasury/financial-accounts`                         | `accounting.write` | Create account                |
| PATCH  | `/treasury/financial-accounts/:id`                     | `accounting.write` | Edit open-account metadata    |
| POST   | `/treasury/financial-accounts/:id/close`               | `accounting.write` | Close account                 |
| GET    | `/treasury/balances`                                   | `accounting.read`  | Paginated balance summary     |
| GET    | `/treasury/account-transactions`                       | `accounting.read`  | List movements with filters   |
| GET    | `/treasury/account-transactions/:id`                   | `accounting.read`  | Movement detail               |
| POST   | `/treasury/account-transactions`                       | `accounting.write` | Record manual movement        |
| POST   | `/treasury/account-transactions/:id/match-suggestions` | `accounting.read`  | Get candidate ranking         |
| POST   | `/treasury/account-transactions/:id/match`             | `accounting.write` | Confirm a match               |
| POST   | `/treasury/account-transactions/:id/ignore`            | `accounting.write` | Ignore unmatched movement     |
| POST   | `/treasury/account-transactions/:id/reopen`            | `accounting.write` | Reopen a processed movement   |
| POST   | `/treasury/imports/bank-statements`                    | `accounting.write` | Parse and stage statement     |
| GET    | `/treasury/import-batches`                             | `accounting.read`  | List batches                  |
| GET    | `/treasury/import-batches/:id`                         | `accounting.read`  | Batch detail                  |
| POST   | `/treasury/import-batches/:id/apply`                   | `accounting.write` | Apply selected proposals      |
| POST   | `/treasury/import-batches/:id/cancel`                  | `accounting.write` | Cancel unapplied batch        |
| GET    | `/treasury/import-rows?batchId=...`                    | `accounting.read`  | List proposals and row errors |
| GET    | `/treasury/import-rows/:id`                            | `accounting.read`  | Import-row detail             |

Every mutating route requires the global `Idempotency-Key` header. Cursor
pagination is bounded to 200 rows; import-row IDs are returned as decimal
strings to preserve PostgreSQL `bigint` precision. Monetary values are
serialized as decimal strings.

## Verification

From `apps/api`:

```sh
pnpm exec vitest run src/features/treasury src/features/documents/services/document-intelligence.client.spec.ts
pnpm exec oxlint --type-aware src/features/treasury
```
