<!--
  Rôle : Template PR GitHub pour le monorepo GUC.
  Couvre : contexte, type de changement, tests, docs, sécurité,
  migrations DB, checklist finale.
  Référence : CONTRIBUTING.md, SECURITY.md, commitlint.config.js.
-->

## 📌 Contexte

<!--
  Décrire en 2-4 phrases :
    - le POURQUOI (problème, besoin métier, ticket)
    - le QUOI (feature, correctif, refactor)
    - le scope impacté (auth, facturation, DB, marketplace, …)

  Éviter le "quoi" en détail — le diff le montre. Se concentrer sur le
  "pourquoi" et les décisions de conception.
-->

**Ticket / issue** : <!-- #123, GUC-456, ou "N/A" -->

**Résumé** :

---

## 🏷️ Type de changement

<!-- Coche une seule case principale. Aligné sur `commitlint.config.js`. -->

- [ ] `feat` — nouvelle fonctionnalité
- [ ] `fix` — correction de bug
- [ ] `refactor` — refactoring sans changement fonctionnel
- [ ] `perf` — amélioration de performance
- [ ] `docs` — documentation uniquement
- [ ] `test` — tests uniquement
- [ ] `build` / `ci` — outillage, CI, dépendances
- [ ] `chore` — maintenance
- [ ] `style` — formatage (pas de changement de logique)
- [ ] `revert` — annulation d'un commit précédent
- [ ] `merge` — fusion de branche (si `merge` ajouté à `type-enum`)
- [ ] ⚠️ **Breaking change** (impacte l'API publique, le schéma DB ou le contrat client)

---

## 🎯 Scope(s) touché(s)

<!-- Coche tout ce qui s'applique. Aligné sur `scope-enum`. -->

**Applications**

- [ ] `api`
- [ ] `web`
- [ ] `services` — `tax-engine` / `document-intelligence` / `reconciliation` / `pdf-renderer`

**Packages partagés**

- [ ] `ui`
- [ ] `contracts`
- [ ] `config`

**Infrastructure**

- [ ] `database` (migrations, seeds, scripts)
- [ ] `deploy`
- [ ] `ci`
- [ ] `docs`
- [ ] `scripts`
- [ ] `deps` (mise à jour dépendances)
- [ ] `root`

---

## 🧪 Tests

### Backend (`apps/api`)

- [ ] `pnpm --filter api typecheck` → **0 erreur**
- [ ] `pnpm --filter api test` → **tous verts**
- [ ] Tests ajoutés pour les nouveaux use-cases / services / controllers
- [ ] Tests ajoutés pour les cas d'erreur (400 / 401 / 403 / 404 / 409 / 422 / 429)
- [ ] Aucun test marqué `.skip` ou `.todo` introduit dans ce PR

### Web (`apps/web`)

- [ ] `pnpm --filter web typecheck` → **0 erreur**
- [ ] `pnpm --filter web build` → **succès**
- [ ] `pnpm --filter web test` → **tous verts** (si applicable)
- [ ] Composants critiques testés (formulaires, guards de route, states d'erreur)

### Base de données

- [ ] `pnpm db:refresh` → **succès complet** (migrations + comments + down + tests SQL)
- [ ] Migrations `up` **ET** `down` vérifiés (`verify_rollbacks.sh` → **24/24 PASS**)
- [ ] Aucun objet sans commentaire (`generate_comments.py --check` → **Couverture complète**)

### Services FastAPI (`apps/services`)

- [ ] `pnpm --filter <service> test` → **tous verts**
- [ ] Endpoints documentés et validés par tests d'intégration (si applicable)

---

## 📚 Documentation

- [ ] **JSDoc / docstrings** à jour sur toutes les fonctions publiques nouvelles ou modifiées
- [ ] **README.md** du module mis à jour (si nouveau module ou changement d'API)
- [ ] **OpenAPI** (`/docs` en dev) reflète les nouveaux endpoints / DTOs
- [ ] **Dictionnaire de données** (`database/docs/04-dictionnaire-donnees.md`) régénéré si schéma DB modifié
- [ ] **ERD** (`database/diagrams/*.mmd`) régénéré si tables / FK ajoutées
- [ ] **CHANGELOG.md** mis à jour (sous `## [Unreleased]`)
- [ ] **CONTRIBUTING.md** mis à jour si nouvelle convention introduite
- [ ] **`.env.example`** mis à jour si nouvelle variable d'environnement
- [ ] **`descriptions.py`** (source des COMMENT ON) mis à jour si nouvelle table / colonne

---

## 🔒 Sécurité

### Authentification & autorisation

- [ ] Routes self-service utilisent `@CurrentContext()` — **jamais** un ID lu depuis le body
- [ ] Routes publiques marquées `@Public()` — **et uniquement celles-là**
- [ ] Routes protégées déclarent `@RequirePermission(...)` si permission requise
- [ ] Routes plateforme utilisent `PlatformRoleGuard` (localement, **pas** `APP_GUARD`)
- [ ] Routes applications tierces utilisent `AppTokenGuard` (localement)
- [ ] Guards testés (couvert par les specs du controller)

### Isolation multi-tenant

- [ ] Toutes les requêtes SQL scopées via `ctx.organizationIds` (RLS) — **jamais** de `WHERE organization_id = <valeur client>`
- [ ] Si une méthode doit bypass RLS (`queryAsSystem`), elle est **justifiée** en JSDoc et **limitée** aux lookups publics / workers
- [ ] Aucun accès cross-org possible sans `admin` (testé)

### Secrets & PII

- [ ] Aucun secret en clair dans le code (jetons, clés, mots de passe)
- [ ] Secrets sensibles stockés dans Supabase Vault; les colonnes métier contiennent uniquement des références `vault://<uuid>`
- [ ] MSISDN / téléphone hashés en HMAC-SHA256 (`msisdn_hash`) — jamais le numéro brut
- [ ] Aucun PII (email, téléphone, nom complet) dans les logs — masqué ou `debug` uniquement
- [ ] Aucun PII dans les messages d'erreur exposés au client (RFC 9457 `detail`)
- [ ] Aucun PII dans les `audit_events.metadata` — minimisation appliquée

### Validation & injection

- [ ] Tous les inputs passent par `ZodValidationPipe` (body / query / params)
- [ ] Toutes les requêtes SQL sont paramétrées (`$1`, `$2`, …) — **jamais d'interpolation**
- [ ] Aucun `eval`, `Function(...)`, `innerHTML` avec input utilisateur
- [ ] Cookies `httpOnly` + `Secure` (prod) + `SameSite=Lax`
- [ ] Anti-énumération respectée sur les endpoints sensibles (`login`, `password-reset`, `verify`)

---

## 🗄️ Migrations DB

<!-- Skip cette section si aucune migration n'est ajoutée. -->

**Migrations ajoutées / modifiées**

- [ ] Fichier(s) : `database/migrations/XXXX_name.sql`
- [ ] **Réversibles** : `down/XXXX_name.down.sql` généré + testé
- [ ] **Idempotence** : `IF NOT EXISTS` / `ON CONFLICT DO NOTHING` quand pertinent
- [ ] **RLS** : policies ajoutées pour les nouvelles tables sensibles
- [ ] **Append-only** : trigger `reject_mutation()` posé sur les tables d'audit / preuve
- [ ] **Trigger `updated_at`** : `set_updated_at()` posé sur les tables avec `updated_at`
- [ ] **Index** : `CREATE INDEX IF NOT EXISTS` sur les colonnes filtrées / triées
- [ ] **Commentaires** : `COMMENT ON` pour tables / colonnes / contraintes / index / triggers
- [ ] **`EXCLUDED_FROM_0022`** mis à jour dans `generate_comments.py` si objets créés après 0022
- [ ] **`generate_docs.py`** `DOMAINS` mis à jour si nouvelle table
- [ ] **`annotate_migrations.py`** `HEADERS` / `DETAILED_HEADERS` mis à jour
- [ ] **`generate_down.py`** `MANUAL` mis à jour si `DROP COLUMN` / `RENAME COLUMN` / `DROP CONSTRAINT`

---

## 🖼️ Captures d'écran

<!-- Obligatoire pour les changements UI. Supprimer sinon. -->

| Avant        | Après        |
| ------------ | ------------ |
| _screenshot_ | _screenshot_ |

**Vérifié sur** :

- [ ] Chrome / Edge (desktop)
- [ ] Firefox (desktop)
- [ ] Safari (desktop)
- [ ] Mobile (Chrome Android / Safari iOS)
- [ ] Dark mode
- [ ] RTL (arabe)

---

## 🧠 Notes pour le reviewer

<!--
  Points d'attention :
    - décisions de conception non triviales
    - zones à risque (RLS, cascade, idempotence)
    - TODO laissés volontairement (avec numéro de phase)
    - alternatives écartées et pourquoi
-->

**Décisions notables** :

**Points à vérifier en priorité** :

**TODO restants (volontaires)** :

- [ ] _Ex. : rate limiting USSD in-memory → Redis en Phase 4_

---

## ✅ Checklist finale (avant `Ready for review`)

- [ ] Branche à jour avec `develop` (ou `main` si hotfix)
- [ ] `pnpm typecheck` global → **0 erreur**
- [ ] `pnpm lint` → **0 erreur**
- [ ] `pnpm build` → **succès**
- [ ] Commits squashés / rebased sur `develop` (Conventional Commits respectés)
- [ ] Aucun commit de `WIP`, `fixup!`, `squash!` restant
- [ ] Aucun `console.log` / `print()` de debug restant
- [ ] Aucun fichier `.env` / `.env.local` commité
- [ ] Aucun fichier `node_modules` / `dist` / `.next` commité
- [ ] **Self-review** effectuée (relire chaque ligne du diff)
- [ ] PRs dépendantes liées si applicable
- [ ] PR passée de _Draft_ à _Ready for review_

---

## 🔗 PRs / issues liées

- Closes #
- Related to #
- Blocks #
- Blocked by #

---

<!--
  ⚠️ Le merge sera fait en **squash merge** par défaut sur `main`
  (voir CONTRIBUTING.md). Le message de squash doit suivre
  Conventional Commits (ex. `feat(api): auth backend v1`).
-->```

---

## Points d'attention sur ce template

| Section                           | Justification                                                               |
| --------------------------------- | --------------------------------------------------------------------------- |
| **Type de changement**            | Reprend `type-enum` de `commitlint.config.js` — cohérence commit ↔ PR       |
| **Scope(s)**                      | Reprend `scope-enum` — un reviewer peut filtrer les PR par scope            |
| **Backend / Web / DB / Services** | Sépare les tests par app — le reviewer sait où regarder                     |
| **Sécurité multi-tenant**         | Cœur du modèle GUC — l'oubli d'un `WHERE organization_id` = fuite cross-org |
| **Secrets & PII**                 | Conformité RGPD + CNIL — audit trail doit rester minimisé                   |
| **Migrations DB**                 | Vérifie le cycle complet `up` / `down` / `comments` / `docs` / `annotate`   |
| **Notes reviewer**                | Force l'auteur à signaler les zones à risque (RLS, cascade, idempotence)    |
| **Checklist finale**              | Bloque les commits `WIP` / `fixup!` / `.env` accidentels                    |
| **Squash merge**                  | Cohérent avec l'option A recommandée pour `develop → main`                  |

---

## Où le placer

```bash
mkdir -p ~/GUC/.github
cat > ~/GUC/.github/pull_request_template.md <<'EOF'
…contenu ci-dessus…
EOF
```
