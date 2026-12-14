# Diagrammes entité-association GUC

Générés depuis le catalogue PostgreSQL par `database/scripts/generate_docs.py`. Chaque diagramme montre les clés primaires et étrangères ; les colonnes complètes sont dans le dictionnaire de données. Les tables d'autres domaines apparaissent quand une clé étrangère les relie. Le diagramme complet est dans `database/diagrams/erd_complet.mmd`.

Cardinalités : `||--o{` une ligne parente pour zéro ou plusieurs enfants (clé obligatoire) ; `|o--o{` clé facultative. Les clés étrangères composites `(id, organization_id)` sont affichées sur la colonne métier seule : elles garantissent en plus que parent et enfant appartiennent à la même organisation.

## Identité, sessions et canaux

```mermaid
erDiagram
  countries {
    char code PK
    char default_currency FK
    text default_locale FK
  }
  devices {
    uuid id PK
    uuid user_id FK
  }
  locales {
    text code PK
  }
  mfa_factors {
    uuid id PK
    uuid user_id FK
  }
  mfa_recovery_codes {
    uuid id PK
    uuid user_id FK
  }
  organizations {
    uuid id PK
    char country_code FK
    char base_currency FK
    uuid created_by FK
    uuid closed_by FK
    uuid tax_authority_id FK
    uuid tax_centre_id FK
    uuid account_plan_id FK
  }
  user_consents {
    uuid id PK
    uuid user_id FK
  }
  user_identity_providers {
    uuid id PK
    uuid user_id FK
  }
  user_sessions {
    uuid id PK
    uuid user_id FK
    uuid organization_id FK
    uuid device_id FK
  }
  users {
    uuid id PK
    text locale FK
  }
  ussd_sessions {
    uuid id PK
    char country_code FK
    uuid user_id FK
  }
  verification_challenges {
    uuid id PK
    uuid user_id FK
  }
  users ||--o{ devices : "user_id"
  users ||--o{ mfa_factors : "user_id"
  users ||--o{ mfa_recovery_codes : "user_id"
  users ||--o{ user_consents : "user_id"
  users ||--o{ user_identity_providers : "user_id"
  locales ||--o{ users : "locale"
  devices |o--o{ user_sessions : "device_id"
  organizations |o--o{ user_sessions : "organization_id"
  users ||--o{ user_sessions : "user_id"
  countries ||--o{ ussd_sessions : "country_code"
  users |o--o{ ussd_sessions : "user_id"
  users ||--o{ verification_challenges : "user_id"
```

## Référentiels : pays, langues, devises, administrations, identifiants

```mermaid
erDiagram
  countries {
    char code PK
    char default_currency FK
    text default_locale FK
  }
  currencies {
    char code PK
  }
  exchange_rates {
    uuid id PK
    char base_currency FK
    char quote_currency FK
    uuid recorded_by FK
  }
  identifier_schemes {
    text code PK
    char country_code FK
  }
  locales {
    text code PK
  }
  tax_authorities {
    uuid id PK
    char country_code FK
  }
  tax_centres {
    uuid id PK
    uuid authority_id FK
  }
  users {
    uuid id PK
    text locale FK
  }
  currencies ||--o{ countries : "default_currency"
  locales ||--o{ countries : "default_locale"
  currencies ||--o{ exchange_rates : "base_currency"
  currencies ||--o{ exchange_rates : "quote_currency"
  users |o--o{ exchange_rates : "recorded_by"
  countries |o--o{ identifier_schemes : "country_code"
  countries ||--o{ tax_authorities : "country_code"
  tax_authorities ||--o{ tax_centres : "authority_id"
```

## Organisations, rôles, accès et branding

```mermaid
erDiagram
  access_grants {
    uuid id PK
    uuid membership_id FK
    uuid role_id FK
    uuid granted_by FK
    uuid revoked_by FK
  }
  account_plans {
    uuid id PK
    char country_code FK
    uuid validated_by FK
    uuid created_by FK
  }
  countries {
    char code PK
    char default_currency FK
    text default_locale FK
  }
  currencies {
    char code PK
  }
  fiscal_years {
    uuid id PK
    uuid organization_id FK
    uuid closed_by FK
  }
  identifier_schemes {
    text code PK
    char country_code FK
  }
  invitations {
    uuid id PK
    uuid organization_id FK
    uuid role_id FK
    uuid invited_by FK
    uuid accepted_by FK
  }
  organization_identifiers {
    uuid id PK
    uuid organization_id FK
    text scheme_code FK
  }
  organization_memberships {
    uuid id PK
    uuid organization_id FK
    uuid user_id FK
    uuid revoked_by FK
  }
  organization_verifications {
    uuid id PK
    uuid organization_id FK
    uuid checked_by FK
  }
  organizations {
    uuid id PK
    char country_code FK
    char base_currency FK
    uuid created_by FK
    uuid closed_by FK
    uuid tax_authority_id FK
    uuid tax_centre_id FK
    uuid account_plan_id FK
  }
  permissions {
    text code PK
  }
  platform_role_assignments {
    uuid id PK
    uuid user_id FK
    uuid role_id FK
    uuid granted_by FK
    uuid revoked_by FK
  }
  role_permissions {
    uuid role_id PK
    text permission_code PK
  }
  roles {
    uuid id PK
    uuid organization_id FK
  }
  tax_authorities {
    uuid id PK
    char country_code FK
  }
  tax_centres {
    uuid id PK
    uuid authority_id FK
  }
  users {
    uuid id PK
    text locale FK
  }
  users ||--o{ access_grants : "granted_by"
  organization_memberships ||--o{ access_grants : "membership_id"
  users |o--o{ access_grants : "revoked_by"
  roles ||--o{ access_grants : "role_id"
  users |o--o{ fiscal_years : "closed_by"
  organizations ||--o{ fiscal_years : "organization_id"
  users |o--o{ invitations : "accepted_by"
  users ||--o{ invitations : "invited_by"
  organizations ||--o{ invitations : "organization_id"
  roles |o--o{ invitations : "role_id"
  organizations ||--o{ organization_identifiers : "organization_id"
  identifier_schemes ||--o{ organization_identifiers : "scheme_code"
  organizations ||--o{ organization_memberships : "organization_id"
  users |o--o{ organization_memberships : "revoked_by"
  users ||--o{ organization_memberships : "user_id"
  account_plans |o--o{ organizations : "account_plan_id"
  currencies ||--o{ organizations : "base_currency"
  users |o--o{ organizations : "closed_by"
  countries ||--o{ organizations : "country_code"
  users ||--o{ organizations : "created_by"
  tax_authorities |o--o{ organizations : "tax_authority_id"
  tax_centres |o--o{ organizations : "tax_centre_id, tax_authority_id"
  users |o--o{ organization_verifications : "checked_by"
  organizations ||--o{ organization_verifications : "organization_id"
  users ||--o{ platform_role_assignments : "granted_by"
  users |o--o{ platform_role_assignments : "revoked_by"
  roles ||--o{ platform_role_assignments : "role_id"
  users ||--o{ platform_role_assignments : "user_id"
  permissions ||--o{ role_permissions : "permission_code"
  roles ||--o{ role_permissions : "role_id"
  organizations |o--o{ roles : "organization_id"
```

## Comptabilité de trésorerie, tiers et pièces

```mermaid
erDiagram
  accounting_categories {
    uuid id PK
    uuid organization_id FK
  }
  accounting_entries {
    uuid id PK
    uuid organization_id FK
    char currency FK
    uuid category_id FK
    uuid party_id FK
    uuid created_by FK
    uuid validated_by FK
    uuid corrects_entry_id FK
    uuid cancelled_by FK
    uuid exchange_rate_id FK
    uuid financial_account_id FK
    uuid journal_entry_id FK
  }
  accounting_periods {
    uuid id PK
    uuid organization_id FK
    uuid closed_by FK
  }
  business_parties {
    uuid id PK
    uuid organization_id FK
    char country_code FK
    text tax_identifier_scheme FK
    uuid user_id FK
    uuid invited_by FK
  }
  countries {
    char code PK
    char default_currency FK
    text default_locale FK
  }
  currencies {
    char code PK
  }
  declaration_cases {
    uuid id PK
    uuid organization_id FK
    uuid obligation_id FK
    uuid calculation_id FK
    uuid prepared_by FK
    uuid reviewed_by FK
    uuid submitted_by FK
    uuid created_by FK
    uuid amends_declaration_id FK
    uuid tax_authority_id FK
    uuid fiscal_year_id FK
  }
  document_links {
    uuid id PK
    uuid organization_id FK
    uuid document_id FK
    uuid accounting_entry_id FK
    uuid invoice_id FK
    uuid declaration_case_id FK
    uuid payment_attempt_id FK
    uuid linked_by FK
  }
  document_sequences {
    uuid organization_id PK
    text sequence_key PK
    integer sequence_year PK
  }
  document_timestamps {
    uuid id PK
    uuid organization_id FK
    uuid document_id FK
  }
  documents {
    uuid id PK
    uuid organization_id FK
    uuid uploaded_by FK
    uuid deleted_by FK
  }
  exchange_rates {
    uuid id PK
    char base_currency FK
    char quote_currency FK
    uuid recorded_by FK
  }
  financial_accounts {
    uuid id PK
    uuid organization_id FK
    char currency FK
    uuid ledger_account_id FK
  }
  identifier_schemes {
    text code PK
    char country_code FK
  }
  invoices {
    uuid id PK
    uuid organization_id FK
    uuid party_id FK
    char currency FK
    uuid credited_invoice_id FK
    uuid source_quote_id FK
    uuid created_by FK
    uuid issued_by FK
    uuid cancelled_by FK
    uuid exchange_rate_id FK
  }
  journal_entries {
    uuid id PK
    uuid organization_id FK
    uuid journal_id FK
    char currency FK
    uuid created_by FK
    uuid posted_by FK
    uuid reversal_entry_id FK
  }
  organizations {
    uuid id PK
    char country_code FK
    char base_currency FK
    uuid created_by FK
    uuid closed_by FK
    uuid tax_authority_id FK
    uuid tax_centre_id FK
    uuid account_plan_id FK
  }
  payment_attempts {
    uuid id PK
    uuid organization_id FK
    uuid declaration_case_id FK
    uuid provider_id FK
    char currency FK
    uuid requested_by FK
  }
  users {
    uuid id PK
    text locale FK
  }
  organizations ||--o{ accounting_categories : "organization_id"
  users |o--o{ accounting_entries : "cancelled_by"
  accounting_categories ||--o{ accounting_entries : "category_id"
  accounting_entries |o--o{ accounting_entries : "corrects_entry_id"
  users ||--o{ accounting_entries : "created_by"
  currencies ||--o{ accounting_entries : "currency"
  exchange_rates |o--o{ accounting_entries : "exchange_rate_id"
  financial_accounts |o--o{ accounting_entries : "financial_account_id"
  journal_entries |o--o{ accounting_entries : "journal_entry_id"
  organizations ||--o{ accounting_entries : "organization_id"
  business_parties |o--o{ accounting_entries : "party_id"
  users |o--o{ accounting_entries : "validated_by"
  users |o--o{ accounting_periods : "closed_by"
  organizations ||--o{ accounting_periods : "organization_id"
  countries |o--o{ business_parties : "country_code"
  users |o--o{ business_parties : "invited_by"
  organizations ||--o{ business_parties : "organization_id"
  identifier_schemes |o--o{ business_parties : "tax_identifier_scheme"
  users |o--o{ business_parties : "user_id"
  accounting_entries |o--o{ document_links : "accounting_entry_id"
  declaration_cases |o--o{ document_links : "declaration_case_id"
  documents ||--o{ document_links : "document_id"
  invoices |o--o{ document_links : "invoice_id"
  users ||--o{ document_links : "linked_by"
  organizations ||--o{ document_links : "organization_id"
  payment_attempts |o--o{ document_links : "payment_attempt_id"
  users |o--o{ documents : "deleted_by"
  organizations ||--o{ documents : "organization_id"
  users ||--o{ documents : "uploaded_by"
  organizations ||--o{ document_sequences : "organization_id"
  documents ||--o{ document_timestamps : "document_id"
  organizations ||--o{ document_timestamps : "organization_id"
```

## Facturation, règlements, avances et avoirs

```mermaid
erDiagram
  accounting_entries {
    uuid id PK
    uuid organization_id FK
    char currency FK
    uuid category_id FK
    uuid party_id FK
    uuid created_by FK
    uuid validated_by FK
    uuid corrects_entry_id FK
    uuid cancelled_by FK
    uuid exchange_rate_id FK
    uuid financial_account_id FK
    uuid journal_entry_id FK
  }
  advance_applications {
    uuid id PK
    uuid organization_id FK
    uuid advance_id FK
    uuid invoice_id FK
    uuid applied_by FK
  }
  business_parties {
    uuid id PK
    uuid organization_id FK
    char country_code FK
    text tax_identifier_scheme FK
    uuid user_id FK
    uuid invited_by FK
  }
  catalog_items {
    uuid id PK
    uuid organization_id FK
    char currency FK
    uuid category_id FK
    text product_type_code FK
  }
  credit_note_applications {
    uuid id PK
    uuid organization_id FK
    uuid credit_note_id FK
    uuid invoice_id FK
    uuid applied_by FK
  }
  currencies {
    char code PK
  }
  customer_advances {
    uuid id PK
    uuid organization_id FK
    uuid party_id FK
    char currency FK
    uuid source_payment_attempt_id FK
    uuid accounting_entry_id FK
    uuid created_by FK
  }
  exchange_rates {
    uuid id PK
    char base_currency FK
    char quote_currency FK
    uuid recorded_by FK
  }
  invoice_deliveries {
    uuid id PK
    uuid organization_id FK
    uuid invoice_id FK
    uuid created_by FK
  }
  invoice_lines {
    uuid id PK
    uuid organization_id FK
    uuid invoice_id FK
    uuid tax_rule_id FK
    uuid catalog_item_id FK
  }
  invoice_payments {
    uuid id PK
    uuid organization_id FK
    uuid invoice_id FK
    char currency FK
    uuid payment_attempt_id FK
    uuid accounting_entry_id FK
    uuid created_by FK
    uuid exchange_rate_id FK
  }
  invoices {
    uuid id PK
    uuid organization_id FK
    uuid party_id FK
    char currency FK
    uuid credited_invoice_id FK
    uuid source_quote_id FK
    uuid created_by FK
    uuid issued_by FK
    uuid cancelled_by FK
    uuid exchange_rate_id FK
  }
  organizations {
    uuid id PK
    char country_code FK
    char base_currency FK
    uuid created_by FK
    uuid closed_by FK
    uuid tax_authority_id FK
    uuid tax_centre_id FK
    uuid account_plan_id FK
  }
  payment_attempts {
    uuid id PK
    uuid organization_id FK
    uuid declaration_case_id FK
    uuid provider_id FK
    char currency FK
    uuid requested_by FK
  }
  tax_rules {
    uuid id PK
    uuid rule_set_id FK
    uuid obligation_type_id FK
  }
  users {
    uuid id PK
    text locale FK
  }
  customer_advances ||--o{ advance_applications : "advance_id"
  users ||--o{ advance_applications : "applied_by"
  invoices ||--o{ advance_applications : "invoice_id"
  organizations ||--o{ advance_applications : "organization_id"
  users ||--o{ credit_note_applications : "applied_by"
  invoices ||--o{ credit_note_applications : "credit_note_id"
  invoices ||--o{ credit_note_applications : "invoice_id"
  organizations ||--o{ credit_note_applications : "organization_id"
  accounting_entries |o--o{ customer_advances : "accounting_entry_id"
  users ||--o{ customer_advances : "created_by"
  currencies ||--o{ customer_advances : "currency"
  organizations ||--o{ customer_advances : "organization_id"
  business_parties ||--o{ customer_advances : "party_id"
  payment_attempts |o--o{ customer_advances : "source_payment_attempt_id"
  users ||--o{ invoice_deliveries : "created_by"
  invoices ||--o{ invoice_deliveries : "invoice_id"
  organizations ||--o{ invoice_deliveries : "organization_id"
  catalog_items |o--o{ invoice_lines : "catalog_item_id"
  invoices ||--o{ invoice_lines : "invoice_id"
  tax_rules |o--o{ invoice_lines : "tax_rule_id"
  accounting_entries |o--o{ invoice_payments : "accounting_entry_id"
  users ||--o{ invoice_payments : "created_by"
  currencies ||--o{ invoice_payments : "currency"
  exchange_rates |o--o{ invoice_payments : "exchange_rate_id"
  invoices ||--o{ invoice_payments : "invoice_id"
  organizations ||--o{ invoice_payments : "organization_id"
  payment_attempts |o--o{ invoice_payments : "payment_attempt_id"
  users |o--o{ invoices : "cancelled_by"
  users ||--o{ invoices : "created_by"
  invoices |o--o{ invoices : "credited_invoice_id"
  currencies ||--o{ invoices : "currency"
  exchange_rates |o--o{ invoices : "exchange_rate_id"
  users |o--o{ invoices : "issued_by"
  organizations ||--o{ invoices : "organization_id"
  business_parties ||--o{ invoices : "party_id"
  invoices |o--o{ invoices : "source_quote_id"
```

## Référentiel fiscal, obligations et calculs

```mermaid
erDiagram
  accounting_entries {
    uuid id PK
    uuid organization_id FK
    char currency FK
    uuid category_id FK
    uuid party_id FK
    uuid created_by FK
    uuid validated_by FK
    uuid corrects_entry_id FK
    uuid cancelled_by FK
    uuid exchange_rate_id FK
    uuid financial_account_id FK
    uuid journal_entry_id FK
  }
  countries {
    char code PK
    char default_currency FK
    text default_locale FK
  }
  currencies {
    char code PK
  }
  organization_obligations {
    uuid id PK
    uuid organization_id FK
    uuid obligation_type_id FK
    uuid rule_id FK
  }
  organization_regime_assignments {
    uuid id PK
    uuid organization_id FK
    uuid regime_id FK
    uuid assigned_by FK
  }
  organizations {
    uuid id PK
    char country_code FK
    char base_currency FK
    uuid created_by FK
    uuid closed_by FK
    uuid tax_authority_id FK
    uuid tax_centre_id FK
    uuid account_plan_id FK
  }
  payroll_runs {
    uuid id PK
    uuid organization_id FK
    char currency FK
    uuid created_by FK
    uuid finalized_by FK
  }
  tax_authorities {
    uuid id PK
    char country_code FK
  }
  tax_calculation_entries {
    uuid calculation_id PK
    uuid accounting_entry_id PK
    uuid organization_id FK
  }
  tax_calculations {
    uuid id PK
    uuid organization_id FK
    uuid obligation_id FK
    uuid rule_id FK
    char currency FK
    uuid calculated_by FK
    uuid supersedes_id FK
    uuid payroll_run_id FK
  }
  tax_obligation_types {
    uuid id PK
    char country_code FK
  }
  tax_regimes {
    uuid id PK
  }
  tax_rule_sets {
    uuid id PK
    uuid created_by FK
    uuid validated_by FK
    char country_code FK
    uuid authority_id FK
  }
  tax_rule_test_cases {
    uuid id PK
    uuid rule_id FK
  }
  tax_rules {
    uuid id PK
    uuid rule_set_id FK
    uuid obligation_type_id FK
  }
  users {
    uuid id PK
    text locale FK
  }
  tax_obligation_types ||--o{ organization_obligations : "obligation_type_id"
  organizations ||--o{ organization_obligations : "organization_id"
  tax_rules ||--o{ organization_obligations : "rule_id"
  users |o--o{ organization_regime_assignments : "assigned_by"
  organizations ||--o{ organization_regime_assignments : "organization_id"
  tax_regimes ||--o{ organization_regime_assignments : "regime_id"
  accounting_entries ||--o{ tax_calculation_entries : "accounting_entry_id"
  tax_calculations ||--o{ tax_calculation_entries : "calculation_id"
  users ||--o{ tax_calculations : "calculated_by"
  currencies ||--o{ tax_calculations : "currency"
  organization_obligations ||--o{ tax_calculations : "obligation_id"
  organizations ||--o{ tax_calculations : "organization_id"
  payroll_runs |o--o{ tax_calculations : "payroll_run_id"
  tax_rules ||--o{ tax_calculations : "rule_id"
  tax_calculations |o--o{ tax_calculations : "supersedes_id"
  countries |o--o{ tax_obligation_types : "country_code"
  tax_obligation_types ||--o{ tax_rules : "obligation_type_id"
  tax_rule_sets ||--o{ tax_rules : "rule_set_id"
  tax_authorities |o--o{ tax_rule_sets : "authority_id"
  countries ||--o{ tax_rule_sets : "country_code"
  users ||--o{ tax_rule_sets : "created_by"
  users |o--o{ tax_rule_sets : "validated_by"
  tax_rules ||--o{ tax_rule_test_cases : "rule_id"
```

## Dossiers de déclaration

```mermaid
erDiagram
  accounting_entries {
    uuid id PK
    uuid organization_id FK
    char currency FK
    uuid category_id FK
    uuid party_id FK
    uuid created_by FK
    uuid validated_by FK
    uuid corrects_entry_id FK
    uuid cancelled_by FK
    uuid exchange_rate_id FK
    uuid financial_account_id FK
    uuid journal_entry_id FK
  }
  declaration_cases {
    uuid id PK
    uuid organization_id FK
    uuid obligation_id FK
    uuid calculation_id FK
    uuid prepared_by FK
    uuid reviewed_by FK
    uuid submitted_by FK
    uuid created_by FK
    uuid amends_declaration_id FK
    uuid tax_authority_id FK
    uuid fiscal_year_id FK
  }
  declaration_events {
    bigint id PK
    uuid declaration_case_id FK
    uuid organization_id FK
    uuid actor_user_id FK
  }
  declaration_review_flags {
    uuid id PK
    uuid organization_id FK
    uuid declaration_case_id FK
    uuid accounting_entry_id FK
    uuid resolved_by FK
    uuid resolved_by_declaration_id FK
  }
  fiscal_years {
    uuid id PK
    uuid organization_id FK
    uuid closed_by FK
  }
  organization_obligations {
    uuid id PK
    uuid organization_id FK
    uuid obligation_type_id FK
    uuid rule_id FK
  }
  organizations {
    uuid id PK
    char country_code FK
    char base_currency FK
    uuid created_by FK
    uuid closed_by FK
    uuid tax_authority_id FK
    uuid tax_centre_id FK
    uuid account_plan_id FK
  }
  tax_authorities {
    uuid id PK
    char country_code FK
  }
  tax_calculations {
    uuid id PK
    uuid organization_id FK
    uuid obligation_id FK
    uuid rule_id FK
    char currency FK
    uuid calculated_by FK
    uuid supersedes_id FK
    uuid payroll_run_id FK
  }
  users {
    uuid id PK
    text locale FK
  }
  declaration_cases |o--o{ declaration_cases : "amends_declaration_id"
  tax_calculations |o--o{ declaration_cases : "calculation_id"
  users ||--o{ declaration_cases : "created_by"
  fiscal_years |o--o{ declaration_cases : "fiscal_year_id"
  organization_obligations ||--o{ declaration_cases : "obligation_id"
  organizations ||--o{ declaration_cases : "organization_id"
  users |o--o{ declaration_cases : "prepared_by"
  users |o--o{ declaration_cases : "reviewed_by"
  users |o--o{ declaration_cases : "submitted_by"
  tax_authorities |o--o{ declaration_cases : "tax_authority_id"
  users |o--o{ declaration_events : "actor_user_id"
  declaration_cases ||--o{ declaration_events : "declaration_case_id"
  accounting_entries ||--o{ declaration_review_flags : "accounting_entry_id"
  declaration_cases ||--o{ declaration_review_flags : "declaration_case_id"
  organizations ||--o{ declaration_review_flags : "organization_id"
  declaration_cases |o--o{ declaration_review_flags : "resolved_by_declaration_id"
  users |o--o{ declaration_review_flags : "resolved_by"
```

## Paiements et reçus

```mermaid
erDiagram
  currencies {
    char code PK
  }
  declaration_cases {
    uuid id PK
    uuid organization_id FK
    uuid obligation_id FK
    uuid calculation_id FK
    uuid prepared_by FK
    uuid reviewed_by FK
    uuid submitted_by FK
    uuid created_by FK
    uuid amends_declaration_id FK
    uuid tax_authority_id FK
    uuid fiscal_year_id FK
  }
  documents {
    uuid id PK
    uuid organization_id FK
    uuid uploaded_by FK
    uuid deleted_by FK
  }
  integration_providers {
    uuid id PK
  }
  organizations {
    uuid id PK
    char country_code FK
    char base_currency FK
    uuid created_by FK
    uuid closed_by FK
    uuid tax_authority_id FK
    uuid tax_centre_id FK
    uuid account_plan_id FK
  }
  payment_attempts {
    uuid id PK
    uuid organization_id FK
    uuid declaration_case_id FK
    uuid provider_id FK
    char currency FK
    uuid requested_by FK
  }
  payment_events {
    bigint id PK
    uuid payment_attempt_id FK
    uuid provider_id FK
  }
  payment_providers {
    uuid id PK
    uuid integration_provider_id FK
  }
  payment_receipts {
    uuid id PK
    uuid organization_id FK
    uuid payment_attempt_id FK
    char currency FK
    uuid document_id FK
  }
  users {
    uuid id PK
    text locale FK
  }
  currencies ||--o{ payment_attempts : "currency"
  declaration_cases |o--o{ payment_attempts : "declaration_case_id"
  organizations ||--o{ payment_attempts : "organization_id"
  payment_providers ||--o{ payment_attempts : "provider_id"
  users ||--o{ payment_attempts : "requested_by"
  payment_attempts ||--o{ payment_events : "payment_attempt_id"
  payment_providers ||--o{ payment_events : "provider_id"
  integration_providers |o--o{ payment_providers : "integration_provider_id"
  currencies ||--o{ payment_receipts : "currency"
  documents |o--o{ payment_receipts : "document_id"
  organizations ||--o{ payment_receipts : "organization_id"
  payment_attempts ||--o{ payment_receipts : "payment_attempt_id"
```

## Plan comptable et partie double

```mermaid
erDiagram
  account_plans {
    uuid id PK
    char country_code FK
    uuid validated_by FK
    uuid created_by FK
  }
  accounting_categories {
    uuid id PK
    uuid organization_id FK
  }
  accounting_category_accounts {
    uuid organization_id FK
    uuid category_id PK
    uuid ledger_account_id FK
  }
  business_parties {
    uuid id PK
    uuid organization_id FK
    char country_code FK
    text tax_identifier_scheme FK
    uuid user_id FK
    uuid invited_by FK
  }
  countries {
    char code PK
    char default_currency FK
    text default_locale FK
  }
  currencies {
    char code PK
  }
  journal_entries {
    uuid id PK
    uuid organization_id FK
    uuid journal_id FK
    char currency FK
    uuid created_by FK
    uuid posted_by FK
    uuid reversal_entry_id FK
  }
  journal_lines {
    uuid id PK
    uuid organization_id FK
    uuid journal_entry_id FK
    uuid ledger_account_id FK
    uuid party_id FK
    char original_currency FK
  }
  journals {
    uuid id PK
    uuid organization_id FK
  }
  ledger_accounts {
    uuid id PK
    uuid plan_id FK
    uuid organization_id FK
    uuid parent_id FK
  }
  organizations {
    uuid id PK
    char country_code FK
    char base_currency FK
    uuid created_by FK
    uuid closed_by FK
    uuid tax_authority_id FK
    uuid tax_centre_id FK
    uuid account_plan_id FK
  }
  users {
    uuid id PK
    text locale FK
  }
  accounting_categories ||--o{ accounting_category_accounts : "category_id"
  ledger_accounts ||--o{ accounting_category_accounts : "ledger_account_id"
  organizations ||--o{ accounting_category_accounts : "organization_id"
  countries |o--o{ account_plans : "country_code"
  users ||--o{ account_plans : "created_by"
  users |o--o{ account_plans : "validated_by"
  users ||--o{ journal_entries : "created_by"
  currencies ||--o{ journal_entries : "currency"
  journals ||--o{ journal_entries : "journal_id"
  organizations ||--o{ journal_entries : "organization_id"
  users |o--o{ journal_entries : "posted_by"
  journal_entries |o--o{ journal_entries : "reversal_entry_id"
  journal_entries ||--o{ journal_lines : "journal_entry_id"
  ledger_accounts ||--o{ journal_lines : "ledger_account_id"
  currencies |o--o{ journal_lines : "original_currency"
  business_parties |o--o{ journal_lines : "party_id"
  organizations ||--o{ journals : "organization_id"
  organizations |o--o{ ledger_accounts : "organization_id"
  ledger_accounts |o--o{ ledger_accounts : "parent_id"
  account_plans ||--o{ ledger_accounts : "plan_id"
```

## Trésorerie et imports

```mermaid
erDiagram
  account_transactions {
    uuid id PK
    uuid organization_id FK
    uuid financial_account_id FK
    char currency FK
    uuid accounting_entry_id FK
    uuid import_batch_id FK
  }
  accounting_entries {
    uuid id PK
    uuid organization_id FK
    char currency FK
    uuid category_id FK
    uuid party_id FK
    uuid created_by FK
    uuid validated_by FK
    uuid corrects_entry_id FK
    uuid cancelled_by FK
    uuid exchange_rate_id FK
    uuid financial_account_id FK
    uuid journal_entry_id FK
  }
  currencies {
    char code PK
  }
  documents {
    uuid id PK
    uuid organization_id FK
    uuid uploaded_by FK
    uuid deleted_by FK
  }
  financial_accounts {
    uuid id PK
    uuid organization_id FK
    char currency FK
    uuid ledger_account_id FK
  }
  import_batches {
    uuid id PK
    uuid organization_id FK
    uuid source_document_id FK
    uuid financial_account_id FK
    uuid created_by FK
    uuid applied_by FK
  }
  import_rows {
    bigint id PK
    uuid batch_id FK
    uuid organization_id FK
  }
  ledger_accounts {
    uuid id PK
    uuid plan_id FK
    uuid organization_id FK
    uuid parent_id FK
  }
  organizations {
    uuid id PK
    char country_code FK
    char base_currency FK
    uuid created_by FK
    uuid closed_by FK
    uuid tax_authority_id FK
    uuid tax_centre_id FK
    uuid account_plan_id FK
  }
  users {
    uuid id PK
    text locale FK
  }
  accounting_entries |o--o{ account_transactions : "accounting_entry_id"
  currencies ||--o{ account_transactions : "currency"
  financial_accounts ||--o{ account_transactions : "financial_account_id"
  import_batches |o--o{ account_transactions : "import_batch_id"
  organizations ||--o{ account_transactions : "organization_id"
  currencies ||--o{ financial_accounts : "currency"
  ledger_accounts |o--o{ financial_accounts : "ledger_account_id"
  organizations ||--o{ financial_accounts : "organization_id"
  users |o--o{ import_batches : "applied_by"
  users ||--o{ import_batches : "created_by"
  financial_accounts |o--o{ import_batches : "financial_account_id"
  organizations ||--o{ import_batches : "organization_id"
  documents |o--o{ import_batches : "source_document_id"
  import_batches ||--o{ import_rows : "batch_id"
```

## Personnel et paie

```mermaid
erDiagram
  currencies {
    char code PK
  }
  employees {
    uuid id PK
    uuid organization_id FK
  }
  organizations {
    uuid id PK
    char country_code FK
    char base_currency FK
    uuid created_by FK
    uuid closed_by FK
    uuid tax_authority_id FK
    uuid tax_centre_id FK
    uuid account_plan_id FK
  }
  payroll_lines {
    uuid id PK
    uuid organization_id FK
    uuid payroll_run_id FK
    uuid employee_id FK
  }
  payroll_runs {
    uuid id PK
    uuid organization_id FK
    char currency FK
    uuid created_by FK
    uuid finalized_by FK
  }
  users {
    uuid id PK
    text locale FK
  }
  organizations ||--o{ employees : "organization_id"
  employees ||--o{ payroll_lines : "employee_id"
  payroll_runs ||--o{ payroll_lines : "payroll_run_id"
  users ||--o{ payroll_runs : "created_by"
  currencies ||--o{ payroll_runs : "currency"
  users |o--o{ payroll_runs : "finalized_by"
  organizations ||--o{ payroll_runs : "organization_id"
```

## Marketplace : catégories, produits, attributs et vitrine publique

```mermaid
erDiagram
  catalog_item_attribute_values {
    uuid catalog_item_id PK
    uuid attribute_definition_id PK
    uuid organization_id FK
  }
  catalog_item_images {
    uuid id PK
    uuid organization_id FK
    uuid catalog_item_id FK
  }
  catalog_items {
    uuid id PK
    uuid organization_id FK
    char currency FK
    uuid category_id FK
    text product_type_code FK
  }
  currencies {
    char code PK
  }
  organizations {
    uuid id PK
    char country_code FK
    char base_currency FK
    uuid created_by FK
    uuid closed_by FK
    uuid tax_authority_id FK
    uuid tax_centre_id FK
    uuid account_plan_id FK
  }
  product_attribute_definitions {
    uuid id PK
    uuid organization_id FK
  }
  product_categories {
    uuid id PK
    uuid parent_id FK
  }
  organization_product_categories {
    uuid organization_id PK, FK
    uuid category_id PK, FK
    uuid selected_by FK
  }
  product_type_suggestions {
    uuid id PK
    uuid organization_id FK
    text suggested_type_code FK
    uuid created_by FK
  }
  product_types {
    text code PK
  }
  users {
    uuid id PK
    text locale FK
  }
  product_attribute_definitions ||--o{ catalog_item_attribute_values : "attribute_definition_id"
  catalog_items ||--o{ catalog_item_attribute_values : "catalog_item_id"
  catalog_items ||--o{ catalog_item_images : "catalog_item_id"
  organization_product_categories |o--o{ catalog_items : "organization_id + category_id"
  currencies ||--o{ catalog_items : "currency"
  organizations ||--o{ catalog_items : "organization_id"
  product_types |o--o{ catalog_items : "product_type_code"
  organizations ||--o{ product_attribute_definitions : "organization_id"
  organizations ||--o{ organization_product_categories : "organization_id"
  product_categories ||--o{ organization_product_categories : "category_id"
  product_categories |o--o{ product_categories : "parent_id"
  users ||--o{ product_type_suggestions : "created_by"
  organizations ||--o{ product_type_suggestions : "organization_id"
  product_types |o--o{ product_type_suggestions : "suggested_type_code"
```

## Intégrations : annuaire, capacités, routage, échanges, add-ons

```mermaid
erDiagram
  countries {
    char code PK
    char default_currency FK
    text default_locale FK
  }
  currencies {
    char code PK
  }
  integration_capabilities {
    uuid id PK
    uuid connection_id FK
    text capability_code FK
  }
  integration_capability_types {
    text code PK
  }
  integration_connections {
    uuid id PK
    uuid provider_id FK
    char country_code FK
  }
  integration_exchanges {
    bigint id PK
    uuid connection_id FK
    text capability_code FK
  }
  integration_health {
    uuid capability_id PK
  }
  integration_inbound_events {
    bigint id PK
    uuid connection_id FK
  }
  integration_plans {
    uuid id PK
    uuid provider_id FK
    char price_currency FK
  }
  integration_providers {
    uuid id PK
  }
  integration_routes {
    uuid id PK
    text capability_code FK
    char country_code FK
    uuid organization_id FK
    uuid capability_id FK
  }
  integration_subscriptions {
    uuid id PK
    uuid organization_id FK
    uuid provider_id FK
    uuid plan_id FK
  }
  organizations {
    uuid id PK
    char country_code FK
    char base_currency FK
    uuid created_by FK
    uuid closed_by FK
    uuid tax_authority_id FK
    uuid tax_centre_id FK
    uuid account_plan_id FK
  }
  integration_capability_types ||--o{ integration_capabilities : "capability_code"
  integration_connections ||--o{ integration_capabilities : "connection_id"
  countries |o--o{ integration_connections : "country_code"
  integration_providers |o--o{ integration_connections : "provider_id"
  integration_capability_types |o--o{ integration_exchanges : "capability_code"
  integration_connections ||--o{ integration_exchanges : "connection_id"
  integration_capabilities ||--o{ integration_health : "capability_id"
  integration_connections ||--o{ integration_inbound_events : "connection_id"
  currencies ||--o{ integration_plans : "price_currency"
  integration_providers ||--o{ integration_plans : "provider_id"
  integration_capability_types ||--o{ integration_routes : "capability_code"
  integration_capabilities |o--o{ integration_routes : "capability_id"
  countries |o--o{ integration_routes : "country_code"
  organizations |o--o{ integration_routes : "organization_id"
  organizations ||--o{ integration_subscriptions : "organization_id"
  integration_plans ||--o{ integration_subscriptions : "plan_id"
  integration_providers ||--o{ integration_subscriptions : "provider_id"
```

## Plateforme d'applications (modèle Shopify)

```mermaid
erDiagram
  api_rate_limit_policies {
    text code PK
  }
  api_scopes {
    text code PK
    text permission_code FK
  }
  app_access_tokens {
    uuid id PK
    uuid installation_id FK
    uuid organization_id FK
    uuid user_id FK
  }
  app_credentials {
    uuid id PK
    uuid app_id FK
  }
  app_extensions {
    uuid id PK
    uuid app_version_id FK
    text extension_point FK
  }
  app_installation_events {
    bigint id PK
    uuid installation_id FK
    uuid organization_id FK
    uuid actor_user_id FK
  }
  app_installations {
    uuid id PK
    uuid organization_id FK
    uuid app_id FK
    uuid app_version_id FK
    text rate_limit_policy FK
    uuid installed_by FK
    uuid uninstalled_by FK
  }
  app_listings {
    uuid id PK
    uuid owner_organization_id FK
    uuid integration_provider_id FK
    uuid reviewed_by FK
    uuid created_by FK
  }
  app_plans {
    uuid id PK
    uuid app_id FK
    char currency FK
  }
  app_subscriptions {
    uuid id PK
    uuid installation_id FK
    uuid organization_id FK
    uuid app_id FK
    uuid plan_id FK
  }
  app_versions {
    uuid id PK
    uuid app_id FK
  }
  currencies {
    char code PK
  }
  extension_points {
    text code PK
  }
  integration_providers {
    uuid id PK
  }
  metafield_definitions {
    uuid id PK
    uuid organization_id FK
    uuid app_id FK
  }
  metafield_values {
    uuid id PK
    uuid organization_id FK
    uuid definition_id FK
  }
  oauth_authorization_codes {
    uuid id PK
    uuid app_id FK
    uuid organization_id FK
    uuid user_id FK
  }
  organizations {
    uuid id PK
    char country_code FK
    char base_currency FK
    uuid created_by FK
    uuid closed_by FK
    uuid tax_authority_id FK
    uuid tax_centre_id FK
    uuid account_plan_id FK
  }
  permissions {
    text code PK
  }
  users {
    uuid id PK
    text locale FK
  }
  webhook_deliveries {
    bigint id PK
    uuid subscription_id FK
    uuid organization_id FK
    text topic FK
  }
  webhook_subscriptions {
    uuid id PK
    uuid organization_id FK
    uuid installation_id FK
    text topic FK
  }
  webhook_topics {
    text code PK
    text required_scope FK
  }
  permissions |o--o{ api_scopes : "permission_code"
  app_installations ||--o{ app_access_tokens : "installation_id"
  users |o--o{ app_access_tokens : "user_id"
  app_listings ||--o{ app_credentials : "app_id"
  app_versions ||--o{ app_extensions : "app_version_id"
  extension_points ||--o{ app_extensions : "extension_point"
  users |o--o{ app_installation_events : "actor_user_id"
  app_installations ||--o{ app_installation_events : "installation_id"
  app_versions ||--o{ app_installations : "app_version_id, app_id"
  users ||--o{ app_installations : "installed_by"
  organizations ||--o{ app_installations : "organization_id"
  api_rate_limit_policies |o--o{ app_installations : "rate_limit_policy"
  users |o--o{ app_installations : "uninstalled_by"
  users ||--o{ app_listings : "created_by"
  integration_providers |o--o{ app_listings : "integration_provider_id"
  organizations |o--o{ app_listings : "owner_organization_id"
  users |o--o{ app_listings : "reviewed_by"
  app_listings ||--o{ app_plans : "app_id"
  currencies ||--o{ app_plans : "currency"
  app_installations ||--o{ app_subscriptions : "installation_id"
  app_plans ||--o{ app_subscriptions : "plan_id, app_id"
  app_listings ||--o{ app_versions : "app_id"
  app_listings |o--o{ metafield_definitions : "app_id"
  organizations |o--o{ metafield_definitions : "organization_id"
  metafield_definitions ||--o{ metafield_values : "definition_id"
  organizations ||--o{ metafield_values : "organization_id"
  app_listings ||--o{ oauth_authorization_codes : "app_id"
  organizations ||--o{ oauth_authorization_codes : "organization_id"
  users ||--o{ oauth_authorization_codes : "user_id"
  webhook_subscriptions ||--o{ webhook_deliveries : "subscription_id"
  webhook_topics ||--o{ webhook_deliveries : "topic"
  app_installations |o--o{ webhook_subscriptions : "installation_id"
  organizations ||--o{ webhook_subscriptions : "organization_id"
  webhook_topics ||--o{ webhook_subscriptions : "topic"
  api_scopes |o--o{ webhook_topics : "required_scope"
```

## Audit, support, notifications, conformité et exploitation

```mermaid
erDiagram
  api_idempotency_keys {
    uuid user_id PK
    text idempotency_key PK
  }
  app_installations {
    uuid id PK
    uuid organization_id FK
    uuid app_id FK
    uuid app_version_id FK
    text rate_limit_policy FK
    uuid installed_by FK
    uuid uninstalled_by FK
  }
  audit_events {
    bigint id PK
    uuid actor_user_id FK
    uuid organization_id FK
    uuid app_installation_id FK
  }
  countries {
    char code PK
    char default_currency FK
    text default_locale FK
  }
  data_requests {
    uuid id PK
    uuid user_id FK
    uuid handled_by FK
  }
  locales {
    text code PK
  }
  message_templates {
    uuid id PK
    text locale FK
  }
  notification_deliveries {
    uuid id PK
    uuid notification_id FK
  }
  notification_preferences {
    uuid user_id PK
    text event_type PK
    notification_channel channel PK
  }
  notifications {
    uuid id PK
    uuid user_id FK
    uuid organization_id FK
  }
  organizations {
    uuid id PK
    char country_code FK
    char base_currency FK
    uuid created_by FK
    uuid closed_by FK
    uuid tax_authority_id FK
    uuid tax_centre_id FK
    uuid account_plan_id FK
  }
  outbox_events {
    bigint id PK
  }
  retention_policies {
    uuid id PK
    char country_code FK
    uuid confirmed_by FK
  }
  state_transitions {
    text entity PK
    text from_state PK
    text to_state PK
  }
  support_ticket_messages {
    uuid id PK
    uuid ticket_id FK
    uuid author_user_id FK
  }
  support_tickets {
    uuid id PK
    uuid requester_user_id FK
    uuid organization_id FK
    uuid assigned_to FK
  }
  users {
    uuid id PK
    text locale FK
  }
  users ||--o{ api_idempotency_keys : "user_id"
  users |o--o{ audit_events : "actor_user_id"
  app_installations |o--o{ audit_events : "app_installation_id"
  organizations |o--o{ audit_events : "organization_id"
  users |o--o{ data_requests : "handled_by"
  users ||--o{ data_requests : "user_id"
  locales ||--o{ message_templates : "locale"
  notifications ||--o{ notification_deliveries : "notification_id"
  users ||--o{ notification_preferences : "user_id"
  organizations |o--o{ notifications : "organization_id"
  users ||--o{ notifications : "user_id"
  users |o--o{ retention_policies : "confirmed_by"
  countries |o--o{ retention_policies : "country_code"
  users ||--o{ support_ticket_messages : "author_user_id"
  support_tickets ||--o{ support_ticket_messages : "ticket_id"
  users |o--o{ support_tickets : "assigned_to"
  organizations |o--o{ support_tickets : "organization_id"
  users ||--o{ support_tickets : "requester_user_id"
```
