# ADR 0002 — Services FastAPI internes

**Statut : accepté**

## Contexte

NestJS est l'unique propriétaire de la persistance métier, de l'autorisation
et des transactions multi-tables. Certaines opérations justifient un runtime
Python indépendant : calcul de formules fiscales contrôlées, OCR et parsing de
fichiers, rapprochement probabiliste, génération de documents et exports.

Les services ne reçoivent que les données nécessaires à une opération. Ils
n'ouvrent pas de connexion PostgreSQL, n'appliquent pas de droits métier et ne
choisissent pas les décisions qui requièrent une validation utilisateur. Les
contrats HTTP restent internes à chaque service; ils ne sont pas un OpenAPI
partagé avec les contrats publics NestJS de `packages/contracts`.

Le schéma de référence est `database/migrations` (voir
[`database/docs/09-deploiement-supabase.md`](../../database/docs/09-deploiement-supabase.md)).
Les fichiers sous `infrastructure/supabase/migrations` sont exportés depuis ce
dossier.

## Décision

Maintenir quatre services FastAPI avec des frontières séparées et des
responsabilités limitées :

| Service                 | Verbe              | Contrat métier et tables de référence                                                                                                        | Port |
| ----------------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- | ---: |
| `tax-engine`            | Calculer et tester | `tax_rule_sets.version`; formules JSON `tax_rules`; jeux `inputs`/`expected` de `tax_rule_test_cases`; résultat destiné à `tax_calculations` | 8001 |
| `document-intelligence` | Extraire           | Propositions d'import et extraction de justificatifs; `documents`, `import_batches`, `import_rows` restent gérés par NestJS                  | 8002 |
| `reconciliation`        | Proposer           | `account_transactions` signées et `accounting_entries` positives; suggestions de rapprochement et groupes de doublons                        | 8003 |
| `pdf-renderer`          | Rendre et exporter | Champs déjà enregistrés de `invoices`, `invoice_lines`, `payment_receipts`, `declaration_cases` et `tax_calculations`; PDF, XLSX et CSV      | 8004 |

### 1. `tax-engine`

Le moteur exécute une grammaire de formules JSON autorisées et renvoie le
montant, la devise/version de règle utile et une explication structurée. Les
formules ne sont jamais interprétées comme du code. `tax_rule_sets` porte le
`code` et le `version`; `tax_rules` ne possède pas de version propre. Les
contrats de calcul et de validation de cas de test sont décrits dans
[`apps/services/tax-engine/README.md`](../../apps/services/tax-engine/README.md).

Le moteur n'accède pas à `tax_rules` ni à `tax_rule_test_cases`, ne publie pas
un jeu de règles et ne fixe pas `tax_calculations.is_official` ou
`is_demonstration`. NestJS vérifie le contexte métier puis persiste le résultat,
l'explication et les entrées dans `tax_calculations`; les montants sont
stockés en `numeric(18,2)`.

### 2. `document-intelligence`

Le service extrait du texte de justificatifs et propose des lignes depuis les
relevés CSV, XLSX ou PDF. Une empreinte aide le dédoublonnage mais ne constitue
pas une décision de rejet. Les formats scannés ou ambigus sont signalés plutôt
que complétés par supposition. Les limites de taille, pages et lignes figurent
dans [`apps/services/document-intelligence/README.md`](../../apps/services/document-intelligence/README.md).

NestJS reste seul responsable d'écrire les imports et mouvements après
validation humaine. Le service ne crée ni `import_batches`, ni `import_rows`,
ni `account_transactions`, et ne choisit pas de catégorie ou de tiers.

**Exception de compatibilité documentée :** des routes historiques de scan et
d'horodatage RFC 3161 sont encore consommées par NestJS. Elles utilisent
Redis/ARQ, Supabase Storage, ClamAV et un fournisseur TSA, sans accès
PostgreSQL ni écriture de tables métier. Elles ne sont pas strictement
stateless; leur migration vers les adaptateurs NestJS reste une évolution
distincte. Les routes de parsing/extraction demeurent sans état.

### 3. `reconciliation`

Pour `account_transactions`, le signe de `amount` détermine le sens : positif
pour `income`, négatif pour `expense`. `accounting_entries.amount` est
strictement positif. Une suggestion n'est éligible que si la devise et le
montant absolu correspondent, si l'écriture est validée et si son `kind`
correspond au signe. Les autres candidats restent explicitement inéligibles.

La détection de doublons compare montants, dates, libellés, tiers et sens selon
le contrat borné du service. Le service ne met jamais à jour
`account_transactions.accounting_entry_id` ou `match_status`; NestJS et
l'utilisateur décident et persistent. Les pondérations, limites et raisons
exposées sont détaillées dans
[`apps/services/reconciliation/README.md`](../../apps/services/reconciliation/README.md).

### 4. `pdf-renderer`

Le renderer prend des données déjà autorisées et déjà calculées, puis produit
des factures, devis, avoirs, reçus et synthèses de déclaration avec des
templates internes. Les totaux et taxes transmis sont formatés sans être
recalculés. Le service ne choisit aucun numéro métier, statut fiscal ou
confirmation de paiement.

Les exports tabulaires prennent des lignes et colonnes bornées et produisent
PDF, XLSX ou CSV. Les modèles, la neutralisation des formules de tableur, les
langues `fr`, `en`, `es`, `pt`, `ar` et le support RTL sont détaillés dans
[`apps/services/pdf-renderer/README.md`](../../apps/services/pdf-renderer/README.md).
Les templates, polices et styles sont internes; aucun HTML, asset ou URL
arbitraire n'est accepté.

## Sécurité et exploitation

- Toute route métier requiert un HMAC avec `SERVICE_HMAC_SECRET` (minimum 32
  caractères) et une fenêtre anti-rejeu. Les sondes `GET /health` sont
  publiques. Le format exact, la clé d'idempotence et les limites sont
  spécifiés dans le README du service concerné.
- Les secrets et payloads ne sont pas journalisés par les contrats de service.
- Les images Docker exécutent les processus sous un UID non-root.
- Les routes de traitement bornent le corps et le travail avant d'allouer ou de
  produire des sorties volumineuses. Les appels invalides échouent explicitement.
- Aucun contrat privé FastAPI ne doit être ajouté au package de contrats publics
  NestJS. L'accès HTTP à la documentation OpenAPI est une décision par service;
  il n'est pas nécessaire pour partager les modèles de requête/réponse internes.
- La propagation de correlation ID n'est pas commune à tous les services; elle
  existe dans le callback du flux historique de scan de
  `document-intelligence`.

## État d'intégration et conséquences

Les URL et contrôles de santé des quatre services sont configurés côté NestJS.
Cette décision et cette livraison complètent les services Python, pas les
clients métier NestJS : `calculate` et `match-transactions` restent à intégrer,
et le renderer n'a pas encore de client NestJS. Les routes historiques de scan
et TSA de `document-intelligence` sont les seules retenues pour compatibilité
avec les consommateurs existants. Cette intégration se fera séparément; elle
ne change pas le rôle de NestJS comme unique écrivain.

La séparation implique quatre images et contrats à vérifier. Chaque service
dispose de son README, de tests de contrat, de lint/type-check et d'une image
non-root. Toute nouvelle frontière FastAPI doit être justifiée par un ADR et
ne doit pas dupliquer une opération métier triviale ou une intégration
prestataire qui appartient à NestJS.
