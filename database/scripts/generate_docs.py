#!/usr/bin/env python3
"""Génère le dictionnaire de données et les diagrammes ERD depuis le catalogue PostgreSQL.

Usage : DATABASE_URL=postgresql://... python3 generate_docs.py <dossier docs> <dossier diagrammes>
Le schéma doit être migré jusqu'à la dernière migration. Les fichiers produits ne se modifient pas à la main.

Produit :
  - 04-dictionnaire-donnees.md : doc complète du schéma, regroupée par domaine métier.
    Chaque domaine contient ses tables (colonnes, contraintes, index, triggers),
    ses fonctions et ses types énumérés. Les fonctions portent leur description
    métier, leur signature, leur type de retour et la liste des triggers qui
    les appellent — pour distinguer les fonctions appelables depuis le backend
    (retour ≠ trigger) des fonctions purement trigger. Le domaine "core" regroupe
    les fonctions transverses (mise à jour d'horodatage, chaîne d'audit, contexte).
  - 03-diagrammes-erd.md : diagrammes entité-association Mermaid par domaine.
  - diagrams/erd_<slug>.mmd et diagrams/erd_complet.mmd : sources Mermaid.
"""

import json
import os
import re
import subprocess
import sys
from collections import defaultdict

DOCS = sys.argv[1]
DIAGRAMS = sys.argv[2]
DSN = os.environ.get("DATABASE_URL_DIRECT") or os.environ["DATABASE_URL"]

# ════════════════════════════════════════════════════════════════════════════
# DOMAINES MÉTIER (ordre = ordre de lecture du dictionnaire)
# ════════════════════════════════════════════════════════════════════════════
DOMAINS = [
    (
        "identite",
        "Identité, sessions et canaux",
        [
            "users",
            "user_consents",
            "verification_challenges",
            "user_sessions",
            "devices",
            "mfa_factors",
            "mfa_recovery_codes",
            "ussd_sessions",
            "user_identity_providers",
        ],
    ),
    (
        "reference",
        "Référentiels : pays, langues, devises, administrations, identifiants",
        [
            "countries",
            "locales",
            "currencies",
            "exchange_rates",
            "tax_authorities",
            "tax_centres",
            "identifier_schemes",
        ],
    ),
    (
        "organisations",
        "Organisations, rôles, accès et branding",
        [
            "organizations",
            "organization_verifications",
            "organization_identifiers",
            "fiscal_years",
            "roles",
            "permissions",
            "role_permissions",
            "organization_memberships",
            "access_grants",
            "platform_role_assignments",
            "invitations",
        ],
    ),
    (
        "comptabilite",
        "Comptabilité de trésorerie, tiers et pièces",
        [
            "accounting_categories",
            "accounting_periods",
            "accounting_entries",
            "business_parties",
            "documents",
            "document_links",
            "document_timestamps",
            "document_sequences",
        ],
    ),
    (
        "facturation",
        "Facturation, règlements, avances et avoirs",
        [
            "invoices",
            "invoice_lines",
            "invoice_payments",
            "invoice_deliveries",
            "customer_advances",
            "advance_applications",
            "credit_note_applications",
        ],
    ),
    (
        "fiscalite",
        "Référentiel fiscal, obligations et calculs",
        [
            "tax_regimes",
            "organization_regime_assignments",
            "tax_obligation_types",
            "tax_rule_sets",
            "tax_rules",
            "tax_rule_test_cases",
            "organization_obligations",
            "tax_calculations",
            "tax_calculation_entries",
        ],
    ),
    (
        "declarations",
        "Dossiers de déclaration",
        ["declaration_cases", "declaration_events", "declaration_review_flags"],
    ),
    (
        "paiements",
        "Paiements et reçus",
        ["payment_providers", "payment_attempts", "payment_events", "payment_receipts"],
    ),
    (
        "ledger",
        "Plan comptable et partie double",
        [
            "account_plans",
            "ledger_accounts",
            "accounting_category_accounts",
            "journals",
            "journal_entries",
            "journal_lines",
        ],
    ),
    (
        "tresorerie",
        "Trésorerie et imports",
        ["financial_accounts", "account_transactions", "import_batches", "import_rows"],
    ),
    ("paie", "Personnel et paie", ["employees", "payroll_runs", "payroll_lines"]),
    (
        "marketplace",
        "Marketplace : catégories, produits, attributs et vitrine publique",
        [
            "product_types",
            "product_categories",
            "organization_product_categories",
            "product_attribute_definitions",
            "catalog_items",
            "catalog_item_images",
            "catalog_item_attribute_values",
            "product_type_suggestions",
        ],
    ),
    (
        "integrations",
        "Intégrations : annuaire, capacités, routage, échanges, add-ons",
        [
            "integration_providers",
            "integration_connections",
            "integration_capability_types",
            "integration_capabilities",
            "integration_routes",
            "integration_health",
            "integration_inbound_events",
            "integration_exchanges",
            "integration_plans",
            "integration_subscriptions",
        ],
    ),
    (
        "applications",
        "Plateforme d'applications (modèle Shopify)",
        [
            "api_scopes",
            "api_rate_limit_policies",
            "app_listings",
            "app_versions",
            "app_credentials",
            "app_installations",
            "app_installation_events",
            "app_access_tokens",
            "oauth_authorization_codes",
            "webhook_topics",
            "webhook_subscriptions",
            "webhook_deliveries",
            "metafield_definitions",
            "metafield_values",
            "extension_points",
            "app_extensions",
            "app_plans",
            "app_subscriptions",
        ],
    ),
    (
        "plateforme",
        "Audit, support, notifications, conformité et exploitation",
        [
            "audit_events",
            "support_tickets",
            "support_ticket_messages",
            "notifications",
            "notification_deliveries",
            "notification_preferences",
            "message_templates",
            "outbox_events",
            "api_idempotency_keys",
            "data_requests",
            "retention_policies",
            "state_transitions",
        ],
    ),
    # Domaine sans table : uniquement fonctions/types transverses.
    (
        "core",
        "Fonctions transverses et utilitaires de base de données",
        [],
    ),
]

# ════════════════════════════════════════════════════════════════════════════
# MAPPING : nom de fonction → slug de domaine
# ════════════════════════════════════════════════════════════════════════════
FUNCTION_DOMAINS = {
    # ── Core (plomberie) ────────────────────────────────────────────────────
    "set_updated_at": "core",
    "reject_mutation": "core",
    "enforce_state_transition": "core",
    "next_sequence_value": "core",
    "bump_row_version": "core",
    "audit_digest": "core",
    "audit_events_chain": "core",
    "verify_audit_chain": "core",
    "app_user_id": "core",
    "app_organization_ids": "core",
    "publish_domain_event": "core",
    "resolve_secret": "core",
    # ── Référence (FX) ──────────────────────────────────────────────────────
    "fx_rate": "reference",
    "fx_tolerance": "reference",
    "sync_ensure_currency": "reference",
    # ── Organisations ───────────────────────────────────────────────────────
    "organization_tax_authority_guard": "organisations",
    "organization_identifier_guard": "organisations",
    "organization_close_identifiers": "organisations",
    "organization_keeps_owner": "organisations",
    "organization_base_currency_guard": "organisations",
    "organization_close_pending_invitations": "organisations",
    "organizations_marketplace_publish_guard": "organisations",
    "access_scope_guard": "organisations",
    "membership_revocation_cascade": "organisations",
    # ── Comptabilité ────────────────────────────────────────────────────────
    "accounting_entry_guard": "comptabilite",
    "accounting_entry_fx": "comptabilite",
    "accounting_entry_account_guard": "comptabilite",
    "accounting_entry_flag_declarations": "comptabilite",
    "document_guard": "comptabilite",
    "document_link_guard": "comptabilite",
    "document_timestamp_guard": "comptabilite",
    "publish_entry_event": "comptabilite",
    # ── Facturation ─────────────────────────────────────────────────────────
    "invoice_guard": "facturation",
    "invoice_line_guard": "facturation",
    "invoice_payment_guard": "facturation",
    "invoice_fx": "facturation",
    "invoice_payment_fx": "facturation",
    "invoice_settled_amount": "facturation",
    "advance_application_guard": "facturation",
    "customer_advance_guard": "facturation",
    "credit_note_application_guard": "facturation",
    "publish_invoice_event": "facturation",
    # ── Paiements ───────────────────────────────────────────────────────────
    "payment_attempt_guard": "paiements",
    "payment_event_guard": "paiements",
    "payment_receipt_guard": "paiements",
    "publish_payment_event": "paiements",
    # ── Fiscalité ───────────────────────────────────────────────────────────
    "organization_obligation_guard": "fiscalite",
    "tax_calculation_guard": "fiscalite",
    "tax_calculation_entry_guard": "fiscalite",
    "tax_rule_set_guard": "fiscalite",
    "tax_rule_set_insert_guard": "fiscalite",
    "tax_rule_lock": "fiscalite",
    # ── Déclarations ────────────────────────────────────────────────────────
    "declaration_case_guard": "declarations",
    "declaration_case_history": "declarations",
    "publish_declaration_event": "declarations",
    # ── Ledger ──────────────────────────────────────────────────────────────
    "ledger_account_guard": "ledger",
    "journal_entry_guard": "ledger",
    "journal_line_guard": "ledger",
    "publish_journal_event": "ledger",
    # ── Trésorerie ──────────────────────────────────────────────────────────
    "account_transaction_guard": "tresorerie",
    # ── Paie ────────────────────────────────────────────────────────────────
    "payroll_run_guard": "paie",
    "payroll_line_guard": "paie",
    "publish_payroll_event": "paie",
    # ── Marketplace ─────────────────────────────────────────────────────────
    "catalog_item_primary_image_sync": "marketplace",
    # ── Intégrations ────────────────────────────────────────────────────────
    "integration_capability_guard": "integrations",
    "integration_route_guard": "integrations",
    "integration_inbound_guard": "integrations",
    "resolve_integration_route": "integrations",
    "record_integration_result": "integrations",
    # ── Applications ────────────────────────────────────────────────────────
    "app_version_guard": "applications",
    "app_installation_guard": "applications",
    "app_installation_history": "applications",
    "app_access_token_guard": "applications",
    "app_installation_cleanup": "applications",
    "app_subscription_guard": "applications",
    "webhook_subscription_guard": "applications",
    "webhook_delivery_guard": "applications",
    "record_webhook_result": "applications",
    "metafield_owner_exists": "applications",
    "metafield_value_guard": "applications",
}

# ════════════════════════════════════════════════════════════════════════════
# MAPPING : nom de type énuméré → slug de domaine
# ════════════════════════════════════════════════════════════════════════════
TYPE_DOMAINS = {
    "user_status": "identite",
    "consent_type": "identite",
    "contact_channel": "identite",
    "challenge_purpose": "identite",
    "exchange_rate_source": "reference",
    "entry_kind": "comptabilite",
    "entry_status": "comptabilite",
    "period_status": "comptabilite",
    "document_kind": "comptabilite",
    "scan_status": "comptabilite",
    "organization_kind": "organisations",
    "verification_status": "organisations",
    "verification_result": "organisations",
    "verification_source": "organisations",
    "role_scope_kind": "organisations",
    "membership_status": "organisations",
    "grant_status": "organisations",
    "invoice_doc_type": "facturation",
    "invoice_status": "facturation",
    "invoice_payment_source": "facturation",
    "invoice_payment_status": "facturation",
    "advance_status": "facturation",
    "payment_method": "paiements",
    "payment_status": "paiements",
    "payment_purpose": "paiements",
    "provider_kind": "paiements",
    "tax_frequency": "fiscalite",
    "rule_set_status": "fiscalite",
    "obligation_status": "fiscalite",
    "declaration_status": "declarations",
    "declaration_kind": "declarations",
    "declaration_event_type": "declarations",
    "confirmation_source": "declarations",
    "submission_mode": "declarations",
    "ledger_account_kind": "ledger",
    "journal_kind": "ledger",
    "journal_entry_status": "ledger",
    "financial_account_kind": "tresorerie",
    "transaction_source": "tresorerie",
    "transaction_match_status": "tresorerie",
    "import_kind": "tresorerie",
    "import_status": "tresorerie",
    "import_row_status": "tresorerie",
    "payroll_run_status": "paie",
    "catalog_item_kind": "marketplace",
    "product_type_scope": "marketplace",
    "product_attribute_value_type": "marketplace",
    "integration_kind": "integrations",
    "integration_environment": "integrations",
    "integration_mode": "integrations",
    "circuit_state": "integrations",
    "exchange_direction": "integrations",
    "api_availability": "integrations",
    "actor_type": "plateforme",
    "audit_outcome": "plateforme",
    "ticket_priority": "plateforme",
    "ticket_status": "plateforme",
    "notification_channel": "plateforme",
    "delivery_status": "plateforme",
}

# ════════════════════════════════════════════════════════════════════════════
# SENSIBILITÉ DES COLONNES
# ════════════════════════════════════════════════════════════════════════════
SECRET = {"password_hash", "code_hash", "token_hash", "secret_reference"}
PERSONAL = {
    "full_name",
    "email",
    "phone_e164",
    "phone",
    "ip_address",
    "user_agent",
    "legal_name",
    "trade_name",
    "address",
    "city",
    "niu",
    "invitee_email",
    "invitee_phone",
    "original_filename",
    "contact",
    "target",
}
FINANCIAL_HINT = re.compile(
    r"(amount|total|subtotal|unit_price|quantity|line_net|line_tax|discount|tax_rate)"
)


def query(sql):
    out = subprocess.run(
        [
            "psql",
            DSN,
            "-X",
            "-tA",
            "-v",
            "ON_ERROR_STOP=1",
            "-c",
            f"SELECT COALESCE(json_agg(t), '[]'::json) FROM ({sql}) t",
        ],
        check=True,
        capture_output=True,
        text=True,
        timeout=120,
    ).stdout
    return json.loads(out)


def short_type(t):
    t = (
        t.replace("timestamp with time zone", "timestamptz")
        .replace("character varying", "varchar")
        .replace("character(", "char(")
    )
    t = t.replace("double precision", "float8")
    return t


def sensitivity(table, col, comment):
    if col in SECRET:
        return "Secret"
    if col in PERSONAL:
        return "Personnelle"
    if table == "audit_events" and col == "metadata":
        return "Minimisée"
    if FINANCIAL_HINT.search(col):
        return "Financière"
    return "Technique"


# ════════════════════════════════════════════════════════════════════════════
# CHARGEMENT DU CATALOGUE
# ════════════════════════════════════════════════════════════════════════════
columns = query("""
SELECT c.relname AS tbl, a.attnum AS pos, a.attname AS col,
       format_type(a.atttypid, a.atttypmod) AS typ, a.attnotnull AS not_null,
       pg_get_expr(d.adbin, d.adrelid) AS dflt,
       col_description(c.oid, a.attnum) AS comment
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
LEFT JOIN pg_attrdef d ON d.adrelid = c.oid AND d.adnum = a.attnum
WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname <> 'schema_migrations'
ORDER BY c.relname, a.attnum""")
tables = query("""
SELECT c.relname AS tbl, obj_description(c.oid, 'pg_class') AS comment
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname <> 'schema_migrations'
ORDER BY c.relname""")
constraints = query("""
SELECT c.conrelid::regclass::text AS tbl, c.conname AS name, c.contype AS kind,
       pg_get_constraintdef(c.oid) AS def,
       (SELECT array_agg(a.attname ORDER BY k.ord) FROM unnest(c.conkey) WITH ORDINALITY k(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum) AS cols,
       c.confrelid::regclass::text AS ref_tbl,
       (SELECT array_agg(a.attname ORDER BY k.ord) FROM unnest(c.confkey) WITH ORDINALITY k(attnum, ord)
          JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.attnum) AS ref_cols,
       c.confdeltype AS del
FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
WHERE n.nspname = 'public' AND c.contype IN ('p','f','u','c','x')
  AND c.conrelid::regclass::text <> 'schema_migrations'
ORDER BY 1, 3, 2""")
indexes = query("""
SELECT tablename AS tbl, indexname AS name, indexdef AS def FROM pg_indexes
WHERE schemaname = 'public' AND tablename <> 'schema_migrations'
  AND indexname NOT IN (SELECT conname FROM pg_constraint WHERE contype IN ('p','u','x'))
ORDER BY 1, 2""")
triggers = query("""
SELECT c.relname AS tbl, t.tgname AS name, pg_get_triggerdef(t.oid) AS def
FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND NOT t.tgisinternal
ORDER BY 1, 2""")
views = query("""
SELECT c.relname AS name, obj_description(c.oid, 'pg_class') AS comment
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'v'
ORDER BY 1""")
functions = query("""
SELECT p.proname AS name,
       pg_get_function_identity_arguments(p.oid) AS args,
       pg_get_function_result(p.oid) AS result,
       obj_description(p.oid, 'pg_proc') AS comment,
       (SELECT json_agg(t.tgname ORDER BY t.tgname) FROM pg_trigger t
          WHERE t.tgfoid = p.oid AND NOT t.tgisinternal) AS trigger_names
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.prokind IN ('f','p')
ORDER BY p.proname""")
enums = query("""
SELECT t.typname AS name, obj_description(t.oid, 'pg_type') AS comment,
       (SELECT json_agg(e.enumlabel ORDER BY e.enumsortorder)
          FROM pg_enum e WHERE e.enumtypid = t.oid) AS labels
FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
WHERE n.nspname = 'public' AND t.typtype = 'e'
ORDER BY t.typname""")

# ════════════════════════════════════════════════════════════════════════════
# VALIDATION : tables sans domaine
# ════════════════════════════════════════════════════════════════════════════
domain_of = {t: (slug, title) for slug, title, ts in DOMAINS for t in ts}
missing = [t["tbl"] for t in tables if t["tbl"] not in domain_of]
if missing:
    sys.exit(f"tables sans domaine : {missing}")

# ════════════════════════════════════════════════════════════════════════════
# INDEX PAR TABLE
# ════════════════════════════════════════════════════════════════════════════
by_table_cols = defaultdict(list)
for c in columns:
    by_table_cols[c["tbl"]].append(c)
by_table_cons = defaultdict(list)
for c in constraints:
    by_table_cons[c["tbl"]].append(c)
by_table_idx = defaultdict(list)
for i in indexes:
    by_table_idx[i["tbl"]].append(i)
by_table_trg = defaultdict(list)
for t in triggers:
    by_table_trg[t["tbl"]].append(t)
table_comment = {t["tbl"]: t["comment"] for t in tables}

# Fonctions indexées par nom (pour injecter la description inline sous les triggers)
fn_by_name = {f["name"]: f for f in functions}

DEL = {
    "a": "NO ACTION",
    "r": "RESTRICT",
    "c": "CASCADE",
    "n": "SET NULL",
    "d": "SET DEFAULT",
}


def key_marks(tbl, col):
    marks = []
    for c in by_table_cons[tbl]:
        if col not in (c["cols"] or []):
            continue
        if c["kind"] == "p":
            marks.append("PK")
        elif c["kind"] == "f":
            idx = c["cols"].index(col)
            marks.append(f"FK → {c['ref_tbl']}.{c['ref_cols'][idx]}")
        elif c["kind"] == "u":
            marks.append(
                "UNIQUE"
                if len(c["cols"]) == 1
                else "UNIQUE(" + ", ".join(c["cols"]) + ")"
            )
    return "<br>".join(dict.fromkeys(marks))


def esc(text):
    return (text or "").replace("|", "\\|").replace("\n", " ")


def callable_label(result):
    """Indique si une fonction est appelable directement depuis le backend."""
    if result == "trigger":
        return "Non (trigger)"
    return "Oui"


# ════════════════════════════════════════════════════════════════════════════
# RENDU : DICTIONNAIRE DE DONNÉES
# ════════════════════════════════════════════════════════════════════════════
lines = [
    "# Dictionnaire de données GUC",
    "",
    "Document généré depuis le catalogue PostgreSQL migré (migrations 0001 à 0026) "
    "par `database/scripts/generate_docs.py`. Ne pas modifier à la main : corriger "
    "la migration ou son commentaire puis régénérer.",
    "",
    (
        f"Périmètre : {len(tables)} tables, {len(views)} vues, "
        f"{len(functions)} fonctions, {len(enums)} types énumérés, "
        f"{len(triggers)} triggers, {len(constraints)} contraintes, "
        f"{len(indexes)} index."
    ),
    "",
    (
        "Sensibilité : Secret, Personnelle, Financière, Minimisée ou Technique "
        "(classement par nom de colonne, à relire avec le responsable des données, D-014)."
    ),
    "",
    (
        "Les fonctions dont le retour vaut `trigger` ne sont **pas appelables** "
        "depuis le backend : ce sont des garde-fous invoqués automatiquement par la "
        "base. Les autres fonctions sont utilisables par le backend (utilitaires, "
        "calculs, helpers). La colonne « Utilisée par » liste les triggers qui les "
        "invoquent."
    ),
    "",
]

# Sommaire
lines += ["## Sommaire", ""]
for slug, title, ts in DOMAINS:
    parts = []
    if ts:
        parts.append("tables : " + ", ".join(f"[{t}](#{t})" for t in ts))
    fns = [f for f in functions if FUNCTION_DOMAINS.get(f["name"]) == slug]
    if fns:
        parts.append(f"{len(fns)} fonction(s)")
    tys = [t for t in enums if TYPE_DOMAINS.get(t["name"]) == slug]
    if tys:
        parts.append(f"{len(tys)} type(s)")
    if parts:
        lines.append(f"- **{title}** — " + " · ".join(parts))
lines.append("- **Vues** : " + ", ".join(f"[{v['name']}](#{v['name']})" for v in views))
lines.append("")

# Fonctions non classées (sera complété après la boucle)
mapped_fns = set(FUNCTION_DOMAINS.keys())
unmapped_fns = [f for f in functions if f["name"] not in mapped_fns]
mapped_typs = set(TYPE_DOMAINS.keys())
unmapped_typs = [t for t in enums if t["name"] not in mapped_typs]

# ── Boucle principale par domaine ──────────────────────────────────────────
for slug, title, ts in DOMAINS:
    lines += [f"## {title}", ""]

    # ── Tables ──────────────────────────────────────────────────────────────
    if ts:
        lines += ["### Tables", ""]
        for t in ts:
            lines += [
                f"#### {t}",
                "",
                esc(table_comment.get(t)) or "(sans commentaire)",
                "",
            ]
            lines += [
                "| Colonne | Type | Null | Défaut | Clés | Sensibilité | Description |",
                "|---|---|---|---|---|---|---|",
            ]
            for c in by_table_cols[t]:
                dflt = esc(c["dflt"]) if c["dflt"] else ""
                lines.append(
                    f"| `{c['col']}` | {esc(short_type(c['typ']))} | "
                    f"{'non' if c['not_null'] else 'oui'} | "
                    f"{('`' + dflt + '`') if dflt else ''} | "
                    f"{key_marks(t, c['col'])} | "
                    f"{sensitivity(t, c['col'], c['comment'])} | "
                    f"{esc(c['comment'])} |"
                )
            lines.append("")
            checks = [c for c in by_table_cons[t] if c["kind"] in ("c", "x")]
            uniques = [
                c for c in by_table_cons[t] if c["kind"] == "u" and len(c["cols"]) > 1
            ]
            fks = [c for c in by_table_cons[t] if c["kind"] == "f"]
            if fks:
                lines += ["**Clés étrangères**", ""]
                for c in fks:
                    lines.append(
                        f"- `{c['name']}` : ({', '.join(c['cols'])}) → "
                        f"{c['ref_tbl']}({', '.join(c['ref_cols'])}), "
                        f"suppression : {DEL.get(c['del'], c['del'])}"
                    )
                lines.append("")
            if uniques:
                lines += ["**Unicité composite**", ""]
                for c in uniques:
                    lines.append(f"- `{c['name']}` : ({', '.join(c['cols'])})")
                lines.append("")
            if checks:
                lines += ["**Contraintes de validité**", ""]
                for c in checks:
                    lines.append(f"- `{c['name']}` : `{esc(c['def'])}`")
                lines.append("")
            if by_table_idx[t]:
                lines += ["**Index**", ""]
                for i in by_table_idx[t]:
                    lines.append(
                        f"- `{i['name']}` : `{esc(re.sub(r'^CREATE (UNIQUE )?INDEX [a-z_0-9]+ ON public\\.', r'\\1', i['def']))}`"
                    )
                lines.append("")
            if by_table_trg[t]:
                lines += ["**Triggers**", ""]
                for g in by_table_trg[t]:
                    m = re.search(
                        r"(BEFORE|AFTER|INSTEAD OF) (.+?) ON \S+ (?:FROM \S+ )?(?:.*?)EXECUTE FUNCTION (\w+)\(",
                        g["def"],
                    )
                    if m:
                        timing, events, fn = m.groups()
                        fn_desc = (fn_by_name.get(fn) or {}).get("comment") or ""
                        suffix = f" — {esc(fn_desc)}" if fn_desc else ""
                        lines.append(
                            f"- `{g['name']}` : {timing} {events} → `{fn}()`{suffix}"
                        )
                    else:
                        lines.append(f"- `{g['name']}`")
                lines.append("")

    # ── Fonctions ──────────────────────────────────────────────────────────
    domain_fns = sorted(
        [f for f in functions if FUNCTION_DOMAINS.get(f["name"]) == slug],
        key=lambda f: f["name"],
    )
    if domain_fns:
        lines += ["### Fonctions", ""]
        lines += [
            "| Nom | Arguments | Retour | Appelable (backend) | Utilisée par (triggers) | Description |",
            "|---|---|---|---|---|---|",
        ]
        for f in domain_fns:
            args = f["args"] or "—"
            used_by = ", ".join(f"`{x}`" for x in (f["trigger_names"] or [])) or "—"
            lines.append(
                f"| `{f['name']}` | `{esc(args)}` | `{esc(f['result'])}` | "
                f"{callable_label(f['result'])} | {used_by} | {esc(f['comment'])} |"
            )
        lines.append("")

    # ── Types énumérés ─────────────────────────────────────────────────────
    domain_typs = sorted(
        [t for t in enums if TYPE_DOMAINS.get(t["name"]) == slug],
        key=lambda t: t["name"],
    )
    if domain_typs:
        lines += ["### Types (énumérations)", ""]
        lines += ["| Type | Valeurs | Description |", "|---|---|---|"]
        for t in domain_typs:
            vals = ", ".join(f"`{v}`" for v in (t["labels"] or []))
            lines.append(f"| `{t['name']}` | {vals} | {esc(t['comment'])} |")
        lines.append("")

# ── Fonctions / types non classés ──────────────────────────────────────────
if unmapped_fns or unmapped_typs:
    lines += ["## Autres (non classés par domaine)", ""]
    if unmapped_fns:
        lines += ["### Fonctions non classées", ""]
        lines += [
            "| Nom | Arguments | Retour | Appelable (backend) | Description |",
            "|---|---|---|---|---|",
        ]
        for f in sorted(unmapped_fns, key=lambda x: x["name"]):
            lines.append(
                f"| `{f['name']}` | `{esc(f['args'] or '—')}` | `{esc(f['result'])}` | "
                f"{callable_label(f['result'])} | {esc(f['comment'])} |"
            )
        lines.append("")
        print(
            f"⚠️  {len(unmapped_fns)} fonction(s) sans domaine : "
            + ", ".join(f["name"] for f in unmapped_fns),
            file=sys.stderr,
        )
    if unmapped_typs:
        lines += ["### Types non classés", ""]
        lines += ["| Type | Valeurs | Description |", "|---|---|---|"]
        for t in sorted(unmapped_typs, key=lambda x: x["name"]):
            vals = ", ".join(f"`{v}`" for v in (t["labels"] or []))
            lines.append(f"| `{t['name']}` | {vals} | {esc(t['comment'])} |")
        lines.append("")
        print(
            f"⚠️  {len(unmapped_typs)} type(s) sans domaine : "
            + ", ".join(t["name"] for t in unmapped_typs),
            file=sys.stderr,
        )

# ── Vues ───────────────────────────────────────────────────────────────────
lines += ["## Vues", ""]
for v in views:
    lines += [f"### {v['name']}", "", esc(v["comment"]), ""]

# Écriture
open(os.path.join(DOCS, "04-dictionnaire-donnees.md"), "w", encoding="utf-8").write(
    "\n".join(lines) + "\n"
)


# ════════════════════════════════════════════════════════════════════════════
# DIAGRAMMES ERD
# ════════════════════════════════════════════════════════════════════════════
def mermaid_type(t):
    t = short_type(t)
    base = re.sub(r"\(.*?\)", "", t).replace(" ", "_").replace("[]", "_array")
    return base


def entity_block(tbl):
    keys = set()
    for c in by_table_cons[tbl]:
        if c["kind"] in ("p", "f"):
            keys.update(c["cols"])
    rows = []
    for c in by_table_cols[tbl]:
        if c["col"] in keys:
            tag = (
                "PK"
                if any(
                    k["kind"] == "p" and c["col"] in k["cols"]
                    for k in by_table_cons[tbl]
                )
                else "FK"
            )
            rows.append(f"    {mermaid_type(c['typ'])} {c['col']} {tag}")
    return [f"  {tbl} {{"] + rows + ["  }"]


def relations(subset=None):
    seen = {}
    for tbl, cons in by_table_cons.items():
        for c in cons:
            if c["kind"] != "f":
                continue
            parent = c["ref_tbl"]
            if subset is not None and tbl not in subset:
                continue
            fk_cols = [x for x in c["cols"] if x != "organization_id"] or c["cols"]
            col_nullable = any(
                not next(cc for cc in by_table_cols[tbl] if cc["col"] == x)["not_null"]
                for x in fk_cols
            )
            key = (parent, tbl, ",".join(fk_cols))
            if key in seen:
                continue
            card = "|o--o{" if col_nullable else "||--o{"
            seen[key] = f'  {parent} {card} {tbl} : "{", ".join(fk_cols)}"'
    return list(seen.values())


os.makedirs(DIAGRAMS, exist_ok=True)
index = []
for slug, title, ts in DOMAINS:
    if not ts:
        continue  # pas de diagramme ERD pour les domaines sans table (ex. core)
    subset = set(ts)
    rels = relations(subset)
    involved = set(ts)
    for r in rels:
        parts = r.split()
        involved.add(parts[0])
        involved.add(parts[2])
    body = ["erDiagram"]
    for tbl in sorted(involved):
        body += entity_block(tbl)
    body += rels
    path = os.path.join(DIAGRAMS, f"erd_{slug}.mmd")
    open(path, "w", encoding="utf-8").write("\n".join(body) + "\n")
    index.append((slug, title, "\n".join(body)))

full = ["erDiagram"]
for tbl in sorted(table_comment):
    full += entity_block(tbl)
full += relations()
open(os.path.join(DIAGRAMS, "erd_complet.mmd"), "w", encoding="utf-8").write(
    "\n".join(full) + "\n"
)

doc = [
    "# Diagrammes entité-association GUC",
    "",
    (
        "Générés depuis le catalogue PostgreSQL par `database/scripts/generate_docs.py`. "
        "Chaque diagramme montre les clés primaires et étrangères ; les colonnes complètes "
        "sont dans le dictionnaire de données. Les tables d'autres domaines apparaissent "
        "quand une clé étrangère les relie. Le diagramme complet est dans "
        "`database/diagrams/erd_complet.mmd`."
    ),
    "",
    (
        "Cardinalités : `||--o{` une ligne parente pour zéro ou plusieurs enfants (clé "
        "obligatoire) ; `|o--o{` clé facultative. Les clés étrangères composites "
        "`(id, organization_id)` sont affichées sur la colonne métier seule : elles "
        "garantissent en plus que parent et enfant appartiennent à la même organisation."
    ),
    "",
]
for slug, title, text in index:
    doc += [f"## {title}", "", "```mermaid", text, "```", ""]
open(os.path.join(DOCS, "03-diagrammes-erd.md"), "w", encoding="utf-8").write(
    "\n".join(doc) + "\n"
)

print(
    f"{len(tables)} tables, {len(views)} vues, {len(functions)} fonctions, "
    f"{len(enums)} types, {len(constraints)} contraintes, {len(indexes)} index, "
    f"{len(triggers)} triggers"
)
