# Ordre de génération GUC — version mise à jour

> Cette section remplace intégralement l'ancien `# Ordre de génération GUC — dépendances du plus faible au plus fort`.
> Elle reflète **toutes** les nouvelles entrées du manifeste (`_frontend_lib_extras`, `_frontend_data_components`, `_frontend_form_components`, `_frontend_charts_components`, `_frontend_extra_forms_and_pages`, `_backend_integrations` étendu à 8 prestataires, `_backend_workers` étendu à 8 workers, etc.).

## Phase 0 — Prérequis système (vérifications, pas de génération)

- Node.js ≥ 22 (`nvm use`), pnpm ≥ 9
- Python ≥ 3.12, `uv`, `psql`, `supabase` CLI
- Playwright installé (`pnpm exec playwright install`)
- Base PostgreSQL migrée + seedée (`database/guc.sh reset:dev`)

## Phase 1 — Fichiers racine (aucune dépendance)

1. `.nvmrc`, `.npmrc`, `.editorconfig`, `.gitattributes`, `.gitignore`
2. `.prettierrc`, `.prettierignore`, `.lintstagedrc.json`, `commitlint.config.js`
3. `LICENSE`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `CHANGELOG.md`, `CONTRIBUTING.md`
4. `tsconfig.base.json`, `pnpm-workspace.yaml`, `turbo.json`
5. `package.json` (dépend de 4)
6. `.env.example` racine (dépend de `apps/api/src/config/env.ts` et `apps/web/env.ts` → **généré en Phase 3 et 4**)

## Phase 2 — Hooks Husky (dépendent de `package.json`)

7. `.husky/pre-commit`, `.husky/commit-msg`

## Phase 3 — Backend NestJS de bas en haut

### 3.1 Configuration (aucune dépendance applicative)

8. `apps/api/src/config/env.ts`
9. `apps/api/src/config/configuration.ts`

### 3.2 Base de données

10. `apps/api/src/database/pool.ts`
11. `apps/api/src/database/tenant-context.ts`
12. `apps/api/src/database/pg-errors.ts`
13. `apps/api/src/database/sql-repository.ts`
14. `apps/api/src/database/database.module.ts`

### 3.3 Supabase (Storage uniquement)

15. `apps/api/src/supabase/storage.service.ts`
16. `apps/api/src/supabase/supabase.module.ts`

### 3.4 Common — ordre exact imposé par les imports

17. apps/api/src/common/filters/problem-details.filter.ts
18. apps/api/src/common/pipes/zod-validation.pipe.ts
19. apps/api/src/common/decorators/require-permission.decorator.ts
20. apps/api/src/common/decorators/current-context.decorator.ts
21. apps/api/src/common/pagination/cursor.ts
22. apps/api/src/common/money/money.ts
23. apps/api/src/common/i18n/i18n.service.ts

24. apps/api/src/common/guards/session.guard.ts
25. apps/api/src/common/guards/organization.guard.ts
26. apps/api/src/common/guards/permissions.guard.ts
27. apps/api/src/common/guards/app-token.guard.ts
28. apps/api/src/common/guards/platform-role.guard.ts
29. apps/api/src/common/interceptors/correlation-id.interceptor.ts
30. apps/api/src/common/interceptors/logging.interceptor.ts
31. apps/api/src/common/interceptors/idempotency.interceptor.ts
32. apps/api/src/common/interceptors/audit.interceptor.ts
33. apps/api/src/common/health/health.controller.ts
34. apps/api/src/common/openapi/openapi.ts
35. apps/api/src/common/metrics/metrics.controller.ts
36. apps/api/src/common/common.module.ts (importe 17 → 35)

### 3.5 Intégrations — contrat + exécuteur (avant les features qui les consomment)

37. `apps/api/src/integrations/integration-adapter.ts`
38. `apps/api/src/integrations/route-executor.ts`

### 3.6 Features — dans cet ordre strict (respect des dépendances métier)

Pour **chaque** feature, dans cet ordre interne :

1. `{feature}/{table}.repository.ts` (pour **chaque** table)
2. `{feature}/{table}.dto.ts`
3. `{feature}/{table}.service.ts`
4. `{feature}/{table}.controller.ts`
5. `{feature}/{table}.controller.spec.ts` + `{feature}/{table}.service.spec.ts`
6. `{feature}/use-cases/{uc}.use-case.ts` + `{feature}/use-cases/{uc}.use-case.spec.ts`
7. `{feature}/{feature}.permissions.ts`
8. `{feature}/{feature}.module.ts`

Ordre des features :

| #   | Feature          | Tables | Use cases |
| --- | ---------------- | ------ | --------- |
| 39  | `auth`           | 8      | 8         |
| 40  | `organizations`  | 7      | 6         |
| 41  | `reference`      | 7      | 2         |
| 42  | `access-control` | 4      | 2         |
| 43  | `accounting`     | 6      | 7         |
| 44  | `documents`      | 3      | 5         |
| 45  | `invoicing`      | 7      | 7         |
| 46  | `tax`            | 9      | 5         |
| 47  | `declarations`   | 3      | 7         |
| 48  | `payments`       | 4      | 4         |
| 49  | `ledger`         | 6      | 5         |
| 50  | `treasury`       | 4      | 4         |
| 51  | `payroll`        | 3      | 2         |
| 52  | `integrations`   | 8      | 4         |
| 53  | `app-platform`   | 19     | 9         |
| 54  | `notifications`  | 4      | 3         |
| 55  | `support`        | 2      | 3         |
| 56  | `compliance`     | 6      | 5         |

### 3.7 Workers (dépendent des features)

57. `apps/api/src/workers/outbox-publisher.cron.ts`
58. `apps/api/src/workers/notification-dispatcher.cron.ts`
59. `apps/api/src/workers/payment-reconciler.cron.ts`
60. `apps/api/src/workers/audit-chain-verifier.cron.ts`
61. `apps/api/src/workers/expiry-purger.cron.ts`
62. `apps/api/src/workers/obligation-generator.cron.ts`
63. `apps/api/src/workers/sync-exchange-rates.cron.ts`
64. `apps/api/src/workers/webhook-delivery.cron.ts`

### 3.8 Adaptateurs d'intégration (dépendent du `route-executor`)

Pour **chaque** prestataire (8 au total), 5 fichiers dans l'ordre :

- `{slug}.mapper.ts` → `{slug}.client.ts` → `{slug}.module.ts` → `{slug}.webhook.controller.ts` → `{slug}.spec.ts`

65-69. `notchpay` (payment.collect, payment.status, payment.disburse)
70-74. `mtn-momo-cm` (payment.collect, payment.status, payment.refund)
75-79. `orange-money-webpay` (payment.collect, payment.status)
80-84. `cm-dgi-atom` (tax.declaration.submit, tax.declaration.status, tax.attestation.fetch)
85-89. `sms-gateway` (messaging.sms.send)
90-94. `email-gateway` (messaging.email.send)
95-99. `whatsapp-gateway` (messaging.whatsapp.send)
100-104. `fx-rates-provider` (fx.rates.fetch)

### 3.9 Module Auth transverse + bootstrap

105. `apps/api/src/auth/auth.module.ts`
106. `apps/api/src/app.module.ts` (importe tous les modules ci-dessus)
107. `apps/api/src/main.ts`

### 3.10 Tests backend

108. `apps/api/test/jest-e2e.json`
109. `apps/api/test/app.e2e-spec.ts`

## Phase 4 — Frontend Next.js

### 4.1 Configuration

111. `apps/web/.env.example`

### 4.2 i18n

112. `apps/web/i18n/routing.ts` (expose `routing`, `Locale`, `DEFAULT_LOCALE`, `isLocale`)
113. `apps/web/i18n/request.ts`
114. `apps/web/i18n/navigation.ts`
     115-119. `apps/web/messages/{fr,en,es,pt,ar}.json`

### 4.3 `lib/` — ordre exact (chaque fichier ne dépend que des précédents)

- 120. `apps/web/lib/types/env.ts`
- 121. `apps/web/lib/constants/config.ts`
- 122. `apps/web/lib/constants/permissions.ts`
- 123. `apps/web/lib/constants/routes.ts`
- 124. `apps/web/lib/utils/misc.ts`
- 125. `apps/web/lib/utils/id.ts`
- 126. `apps/web/lib/utils/slug.ts`
- 127. `apps/web/lib/format/money.ts`
- 128. `apps/web/lib/format/date.ts`
- 129. `apps/web/lib/format/number.ts`
- 130. `apps/web/lib/format/phone.ts`
- 131. `apps/web/lib/state/status-tones.ts`
- 132. `apps/web/lib/validators/common.ts`
- 133. `apps/web/lib/validators/date.ts`
- 134. `apps/web/lib/validators/money.ts`
- 135. `apps/web/lib/validators/nif.ts`
- 136. `apps/web/lib/api/errors.ts`
- 137. `apps/web/lib/api/client.ts`
- 138. `apps/web/lib/api/server.ts`
- 139. `apps/web/lib/api/fetcher.ts`
- 140. `apps/web/lib/auth/permissions.ts`
- 141. `apps/web/lib/auth/session.ts`
- 142. `apps/web/lib/hooks/use-debounce.ts`
- 143. `apps/web/lib/hooks/use-media-query.ts`
- 144. `apps/web/lib/hooks/use-pagination.ts`
- 145. `apps/web/lib/hooks/use-toast.ts`
- 146. `apps/web/lib/state/query-keys.ts`
- 147. `apps/web/lib/state/store.ts`
- 148. `apps/web/lib/supabase/client.ts`
- 149. `apps/web/lib/supabase/server.ts`
- 150. `apps/web/lib/supabase/middleware.ts`
- 151. `apps/web/lib/types/api.ts`

### 4.4 Providers

152. `apps/web/providers/theme-provider.tsx` (raw fourni)
153. `apps/web/providers/query-provider.tsx`
154. `apps/web/providers/toast-provider.tsx`
155. `apps/web/providers/app-providers.tsx`

### 4.5 Styles

156. `apps/web/styles/tokens.css`

### 4.6 Composants communs (`components/common/`, 11 fichiers)

157-167. `status-badge.tsx`, `money-amount.tsx`, `permission-gate.tsx`, `audit-timeline.tsx`, `empty-state.tsx`, `error-state.tsx`, `confirm-dialog.tsx`, `copy-button.tsx`, `date-display.tsx`, `qr-code.tsx`, `pdf-viewer.tsx`

### 4.7 Composants data (`components/data/`, 9 fichiers)

168-176. `data-table.tsx`, `data-table-column-header.tsx`, `data-table-pagination.tsx`, `data-table-toolbar.tsx`, `data-table-faceted-filter.tsx`, `data-table-row-actions.tsx`, `data-table-empty.tsx`, `data-table-skeleton.tsx`, `data-table-view-options.tsx`

### 4.8 Composants feedback (`components/feedback/`, 6 fichiers)

177-182. `loading-spinner.tsx`, `skeleton-card.tsx`, `proof-badge.tsx`, `status-badge.tsx` (alias), `empty-state.tsx` (alias), `error-state.tsx` (alias)

### 4.9 Composants form (`components/form/`, 11 fichiers)

183-193. `form-field.tsx`, `form-section.tsx`, `form-actions.tsx`, `form-error.tsx`, `form-help.tsx`, `money-input.tsx`, `date-input.tsx`, `select-field.tsx`, `number-input.tsx`, `textarea-field.tsx`, `file-uploader.tsx`

### 4.10 Composants navigation (`components/navigation/`, 3 fichiers)

194-196. `command-palette.tsx`, `step-indicator.tsx`, `quick-actions.tsx`

### 4.11 Composants charts (`components/charts/`, 4 fichiers)

197-200. `line-chart.tsx`, `bar-chart.tsx`, `pie-chart.tsx`, `area-chart.tsx`

### 4.12 Composants layout (`components/layout/`, 10 fichiers)

201-210. `app-shell.tsx`, `app-sidebar.tsx`, `app-header.tsx`, `app-breadcrumb.tsx`, `app-footer.tsx`, `theme-toggle.tsx`, `locale-switcher.tsx`, `organization-switcher.tsx`, `user-menu.tsx`, `notifications-popover.tsx`

### 4.13 Composants auth (`components/auth/`, 6 fichiers)

211-216. `auth-split-layout.tsx`, `login-form.tsx`, `register-form.tsx`, `verify-form.tsx`, `password-reset-form.tsx`, `mfa-challenge-form.tsx`, `mfa-enroll-form.tsx`

### 4.14 Composants dashboard (`components/dashboard/`, 8 fichiers)

217-224. `kpi-grid.tsx`, `kpi-card.tsx`, `trend-chart.tsx`, `chart-card.tsx`, `upcoming-deadlines.tsx`, `recent-activity.tsx`, `quick-actions.tsx`, `tax-status-widget.tsx`

### 4.15 Features frontend (une par une, dans le même ordre que §3.6)

Pour chaque feature, dans cet ordre interne :

1. `features/{fk}/api/api.ts`
2. `features/{fk}/hooks/index.ts`
3. `features/{fk}/schemas/index.ts`
4. `features/{fk}/types/index.ts`
5. `features/{fk}/utils/index.ts`
6. Pour **chaque** table avec caps : `api.ts`, `schema.ts`, `columns.tsx`, `{table}-form.tsx` (si create)
7. Pour **chaque** use case : `flows/{uc}-flow.tsx`

**225+** — couvre les 18 features.

### 4.16 Pages auth (groupe `(auth)`)

- `app/[locale]/(auth)/layout.tsx`
- `app/[locale]/(auth)/login/page.tsx`
- `app/[locale]/(auth)/register/page.tsx`
- `app/[locale]/(auth)/verify/page.tsx`
- `app/[locale]/(auth)/reset-password/page.tsx`
- `app/[locale]/(auth)/mfa/page.tsx`

### 4.17 Pages app authentifiées (groupe `(app)`)

- `app/[locale]/(app)/layout.tsx`
- `app/[locale]/(app)/error.tsx`
- `app/[locale]/(app)/loading.tsx`
- `app/[locale]/(app)/o/[organizationId]/dashboard/page.tsx`
- `app/[locale]/(app)/me/profile/page.tsx`
- `app/[locale]/(app)/me/sessions/page.tsx`
- `app/[locale]/(app)/me/notifications/page.tsx`
- `app/[locale]/(app)/me/preferences/page.tsx`
- `app/[locale]/(app)/platform/layout.tsx`
- Puis, pour **chaque** table avec caps : `page.tsx` + `[id]/page.tsx` + `new/page.tsx` (si create)

### 4.18 Formulaires et pages orphelins (`_frontend_extra_forms_and_pages`)

- `features/tax/{7 tables}/{table}-form.tsx`
- `features/notifications/{4 tables}/{table}-form.tsx`
- Pages `new/page.tsx` orphelines (tax, notifications, platform)
- `apps/web/types/global.d.ts` (déclaration module `next-intl`)

### 4.19 Routes BFF (`app/api/`)

- `app/api/auth/login/route.ts`
- `app/api/auth/logout/route.ts`
- `app/api/auth/refresh/route.ts`
- `app/api/health/route.ts`
- `app/api/webhooks/[provider]/route.ts`

### 4.20 App Router — fichiers racine

- `apps/web/app/globals.css`
- `apps/web/app/layout.tsx`
- `apps/web/app/[locale]/layout.tsx`
- `apps/web/app/[locale]/error.tsx`
- `apps/web/app/[locale]/loading.tsx`
- `apps/web/app/[locale]/not-found.tsx`
- `apps/web/app/[locale]/page.tsx`

### 4.21 Proxy (ex-middleware)

- `apps/web/proxy.ts`

## Phase 5 — Services FastAPI (4 services indépendants, 10 fichiers chacun)

Pour chaque service, dans cet ordre :

1. `pyproject.toml` (via `uv init`)
2. `app/core/config.py`
3. `app/core/security.py`
4. `app/schemas/models.py`
5. `app/api/routers/health.py`
6. `app/api/routers/main_router.py`
7. `app/services/core_service.py`
8. `app/main.py`
9. `tests/test_contract.py`
10. `Dockerfile`

Services : `tax-engine` (8001), `document-intelligence` (8002), `reconciliation` (8003), `pdf-renderer` (8004).

## Phase 6 — Packages partagés

- `packages/contracts/package.json`
- `packages/contracts/README.md`
- `packages/contracts/src/index.ts` (généré par `openapi-typescript`)
- `packages/config/README.md`

## Phase 7 — Documentation (`docs/`)

- `docs/README.md`
- `docs/architecture/overview.md`
- `docs/architecture/adr-0001-orm.md`
- `docs/architecture/adr-0002-fastapi-services.md`
- `docs/architecture/adr-0003-integrations-first-then-fallback.md`
- `docs/api/openapi.md`
- `docs/security/threat-model.md`
- `docs/testing/strategy.md`
- `docs/deployment/runbook.md`
- `docs/functional/README.md`

## Phase 8 — Deploy (`.github/` et `deploy/`)

- `.github/workflows/{ci,database,security}.yml`
- `.github/PULL_REQUEST_TEMPLATE.md`
- `.github/ISSUE_TEMPLATE/{bug_report,feature_request}.md`
- `deploy/vercel/vercel.json`
- `deploy/netlify/netlify.toml`
- `deploy/railway/railway.toml`
- `deploy/fly/api.fly.toml`
- `deploy/docker/{api,web,service}.Dockerfile`
- `deploy/docker/docker-compose.{dev,prod}.yml`

## Phase 9 — Scripts (`scripts/`)

- `scripts/setup.sh`
- `scripts/dev.sh`
- `scripts/build.sh`
- `scripts/supabase-link.sh`
- `scripts/seed-db.sh`
- `scripts/contracts.sh`
- `scripts/help.sh`
- `scripts/dev-services.sh`
- `scripts/build-services.sh`

## Phase 10 — Tests E2E

- `tests/e2e/playwright.config.ts`
- `tests/e2e/auth.spec.ts`
- `tests/e2e/dashboard.spec.ts`

## Phase 11 — Validation finale

- `python3 database/scaffold/verify_traceability.py`
- `pnpm env:check`
- `pnpm typecheck && pnpm lint && pnpm test && pnpm build`
- `pnpm contracts:all`
- `python3 database/scaffold/generate_tree.py --root /home/steve-junior/GUC --migrations database/migrations --dsn "$DATABASE_URL" --skip-init --skip-supabase` (re-run **dry-run** pour vérifier que tous les fichiers sont bien produits)

---

## Récapitulatif des fichiers par phase

| Phase     | Contenu                                                        | Nb fichiers          |
| --------- | -------------------------------------------------------------- | -------------------- |
| 1         | Racine                                                         | 21                   |
| 2         | Husky                                                          | 2                    |
| 3.1–3.5   | Backend bootstrap (config, db, supabase, common, integrations) | 38                   |
| 3.6       | Features backend (18 features, ~130 tables + ~80 use-cases)    | ~400                 |
| 3.7       | Workers                                                        | 8                    |
| 3.8       | Adaptateurs d'intégration (8 × 5)                              | 40                   |
| 3.9–3.10  | Auth module, AppModule, main, tests                            | 5                    |
| 4.1–4.14  | Web core (env, i18n, lib, providers, styles, composants)       | ~130                 |
| 4.15      | Features frontend (18 features)                                | ~350                 |
| 4.16–4.21 | Pages, BFF, proxy                                              | ~60                  |
| 5         | Services FastAPI (4 × 10)                                      | 40                   |
| 6         | Packages partagés                                              | 4                    |
| 7         | Docs                                                           | 10                   |
| 8         | Deploy                                                         | 20                   |
| 9         | Scripts                                                        | 10                   |
| 10        | E2E                                                            | 3                    |
| **Total** |                                                                | **≈ 1 140 fichiers** |

## Règles de génération (inchangées)

- **Aucune suppression** : `put()` skip si le fichier existe, écrase seulement avec `--force`.
- **Protection** : `database/`, `packages/ui/`, `node_modules/`, `.next/`, `.turbo/`, `.venv/`, `__pycache__/`, `.git/` sont intouchables.
- **`SHADCN_OWNED`** : `apps/web/app/globals.css` et `apps/web/app/layout.tsx` ne sont **jamais** écrasés.
- **Idempotence** : re-lancer `generate_tree.py` sans `--force` doit produire `0 créés, N ignorés`.
- **Ordre** : cet ordre garantit qu'aucun fichier n'est généré avant ses dépendances (le manifeste est construit par `build_manifest()` dans l'ordre des sections, et `put()` écrit dans l'ordre d'itération).
