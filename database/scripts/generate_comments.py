#!/usr/bin/env python3
"""Génère la migration de commentaires complète (COMMENT ON) depuis le catalogue PostgreSQL.

Usage :
  DATABASE_URL=... python3 generate_comments.py <fichier de sortie>   écrit la migration
  DATABASE_URL=... python3 generate_comments.py --check              échoue s'il reste un objet sans commentaire

Les textes viennent de descriptions.py et des commentaires déjà présents. Les objets qui
n'ont aucune description connue sont listés : il faut les ajouter à descriptions.py.

⚠️ EXCLUSIONS — objets créés par une migration POSTÉRIEURE à 0022 :
    La migration 0022 commente les objets créés par 0001-0021. Les objets créés par
    0023 et 0024 (et suivantes) ne doivent PAS être commentés par 0022 — ils n'existent
    pas encore quand 0022 s'exécute. Leur `COMMENT ON` vit dans leur migration d'origine.

    La liste est centralisée dans `EXCLUDED_FROM_0022` (dict de sets, un set par
    catégorie : tables, columns, constraints, indexes, triggers, views, functions,
    types). Pour ajouter une exclusion (nouvelle migration 0025+) :
      1. Ajouter l'identifiant au set adéquat.
      2. Ajouter le `COMMENT ON` correspondant dans la migration d'origine.

    Le filtrage s'applique UNIQUEMENT en mode écriture (régénération de 0022).
    En mode `--check`, on ne filtre pas : on vérifie que TOUT objet de la base a un
    commentaire, qu'il vienne de 0022 ou d'une migration ultérieure.
"""

import json
import os
import re
import subprocess
import sys

sys.path.insert(0, os.path.dirname(__file__))
import descriptions as D

DSN = os.environ.get("DATABASE_URL_DIRECT") or os.environ["DATABASE_URL"]
CHECK = len(sys.argv) > 1 and sys.argv[1] == "--check"
OUT = None if CHECK else sys.argv[1]

# Filtres de "missing" utilisés en mode --check : on ne récupère que les objets
# qui n'ont pas encore de commentaire dans la base. En mode écriture, on prend
# tout.
TABLE_MISSING = " AND obj_description(c.oid, 'pg_class') IS NULL" if CHECK else ""
COLUMN_MISSING = " AND col_description(c.oid, a.attnum) IS NULL" if CHECK else ""
FUNCTION_MISSING = " AND obj_description(p.oid, 'pg_proc') IS NULL" if CHECK else ""
TRIGGER_MISSING = " AND obj_description(t.oid, 'pg_trigger') IS NULL" if CHECK else ""
TYPE_MISSING = " AND obj_description(t.oid, 'pg_type') IS NULL" if CHECK else ""
CONSTRAINT_MISSING = (
    " AND obj_description(k.oid, 'pg_constraint') IS NULL" if CHECK else ""
)
INDEX_MISSING = " AND obj_description(c.oid, 'pg_class') IS NULL" if CHECK else ""


# ════════════════════════════════════════════════════════════════════════════
# OBJETS CRÉÉS APRÈS 0022 — À NE PAS COMMENTER DANS 0022
# ════════════════════════════════════════════════════════════════════════════
# Un dict de sets, un set par catégorie. Un set vide signifie "aucune
# exclusion dans cette catégorie" (par opposition à un set absent, qui
# serait un oubli).
#
# Contrat de nommage :
#   - tables      : nom simple de la table           (ex. "integration_plans")
#   - views       : nom simple de la vue             (ex. "v_public_organizations")
#   - columns     : "table.column"                   (ex. "organizations.slug")
#   - constraints : nom de la contrainte             (ex. "organizations_slug_check")
#   - indexes     : nom de l'index                   (ex. "organizations_slug_key")
#   - triggers    : nom du trigger                   (ex. "organizations_marketplace_publish")
#   - functions   : nom de la fonction               (ex. "organizations_marketplace_publish_guard")
#   - types       : nom du type énuméré              (ex. "some_enum")
#
# Une exclusion est consultée par identifiant. Les triggers, contraintes et
# index attachés à une table exclue sont **automatiquement** exclus via la
# vérification supplémentaire `_tbl_name(...) not in EXCLUDED_FROM_0022["tables"]`
# — pas besoin de les lister un par un si leur table source est déjà exclue.
#
# ⚠️ Les colonnes ajoutées à une table NON exclue doivent être listées
#    explicitement dans "columns" (le filtre par table ne les attrape pas).
#    Idem pour les contraintes/index/triggers ajoutés à une table non exclue.
# ════════════════════════════════════════════════════════════════════════════
EXCLUDED_FROM_0022 = {
    # ══════════════════════════════════════════════════════════════════════
    # Migration 0023 — boutique d'add-ons
    # ══════════════════════════════════════════════════════════════════════
    "tables": frozenset(
        {
            "integration_plans",
            "integration_subscriptions",
            "auth_verification_deliveries",
        }
    ),
    "columns": frozenset(
        {
            # Renommée depuis `name` par 0023.
            "integration_connections.label",
            # Ajoutées à `integration_connections` par 0023.
            "integration_connections.is_primary",
            "integration_connections.sort_order",
            # Ajoutées à `integration_providers` par 0023.
            "integration_providers.short_summary",
            "integration_providers.description",
            "integration_providers.logo_url",
            "integration_providers.cover_url",
            "integration_providers.contact_email",
            "integration_providers.contact_url",
            "integration_providers.is_public",
            "integration_providers.is_featured",
            "integration_providers.sort_order",
            # Ajoutées à `payment_providers` par 0023.
            "payment_providers.integration_provider_id",
            # Ajoutée à `integration_routes` par 0023.
            "integration_routes.route_scope",
            # ══════════════════════════════════════════════════════════════════
            # Migration 0024 — branding organisations & rattachement compte↔tiers
            # ══════════════════════════════════════════════════════════════════
            # Identité visuelle et marketplace (ajoutées à `organizations`).
            "organizations.slug",
            "organizations.logo_url",
            "organizations.cover_url",
            "organizations.website_url",
            "organizations.contact_email",
            "organizations.contact_phone",
            "organizations.short_description",
            "organizations.long_description",
            "organizations.login_hero_text",
            "organizations.login_background_url",
            "organizations.theme",
            "organizations.is_marketplace_public",
            "organizations.is_featured",
            "organizations.sort_order",
            "organizations.marketplace_published_at",
            # Rattachement compte ↔ tiers (ajoutées à `business_parties`).
            "business_parties.user_id",
            "business_parties.signup_source",
            "business_parties.invited_by",
            "business_parties.signup_at",
            # Distinction staff / customer / supplier (ajoutée à `invitations`).
            "invitations.invitation_kind",
        }
    ),
    "constraints": frozenset(
        {
            # ── 0023 ──────────────────────────────────────────────────────────
            # CHECK sur `payment_providers` (remplace l'ancienne contrainte
            # `payment_providers_enabled_needs_connection` supprimée par 0023).
            "payment_providers_enabled_needs_provider",
            # FK sur `payment_providers.integration_provider_id` (colonne 0023).
            "payment_providers_integration_provider_id_fkey",
            # CHECKs sur les nouvelles colonnes de `integration_providers`.
            "integration_providers_short_summary_check",
            "integration_providers_logo_url_check",
            "integration_providers_cover_url_check",
            "integration_providers_contact_email_check",
            "integration_providers_contact_url_check",
            # CHECK sur `integration_routes.route_scope` (colonne 0023).
            "integration_routes_route_scope_check",
            # ── 0024 ──────────────────────────────────────────────────────────
            # CHECK sur `organizations.slug`.
            "organizations_slug_check",
            # CHECK sur `organizations.is_marketplace_public` (slug obligatoire).
            "organizations_public_needs_slug",
            # CHECK sur `invitations` (role_id cohérent avec invitation_kind).
            "invitations_role_kind",
            "business_parties_user_id_fkey",
            "business_parties_invited_by_fkey",
            # ── 0024 : CHECK auto-générées par ADD COLUMN … CHECK ────────────
            "organizations_logo_url_check",
            "organizations_cover_url_check",
            "organizations_website_url_check",
            "organizations_contact_email_check",
            "organizations_contact_phone_check",
            "organizations_short_description_check",
            "organizations_login_hero_text_check",
            "organizations_login_background_url_check",
            "organizations_theme_check",
            "business_parties_signup_source_check",
            "invitations_invitation_kind_check",
        }
    ),
    "indexes": frozenset(
        {
            # ── 0023 ──────────────────────────────────────────────────────────
            "integration_connections_primary_key",
            # ── 0024 ──────────────────────────────────────────────────────────
            "organizations_slug_key",
            "organizations_marketplace_idx",
            "business_parties_org_user_key",
            "business_parties_user_idx",
        }
    ),
    "triggers": frozenset(
        {
            # Sur une table déjà exclue → filtré aussi par la vérif table,
            # mais listé ici pour être explicite.
            "integration_subscriptions_set_updated_at",
            # ── 0024 : trigger de publication marketplace ─────────────────────
            "organizations_marketplace_publish",
        }
    ),
    "views": frozenset(
        {
            # ── 0024 : projection publique de la marketplace ──────────────────
            "v_public_organizations",
            "v_public_catalog_items",
        }
    ),
    "functions": frozenset(
        {
            # ── 0024 : met à jour marketplace_published_at au basculement ─────
            "organizations_marketplace_publish_guard",
        }
    ),
    "types": frozenset(),
}


def _tbl_name(tbl_path: str) -> str:
    """Normalise `public.foo` / `foo` → `foo` (nom simple) pour la comparaison."""
    return tbl_path.split(".")[-1]


def _excluded(kind: str, identifier: str) -> bool:
    """Vrai si `identifier` (dans la catégorie `kind`) est créé après 0022."""
    return identifier in EXCLUDED_FROM_0022.get(kind, frozenset())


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


def q(text):
    tag = "c"
    while f"${tag}$" in text:
        tag += "c"
    return f"${tag}${text}${tag}$"


# ════════════════════════════════════════════════════════════════════════════
# 1. REQUÊTES CATALOGUE
# ════════════════════════════════════════════════════════════════════════════
tables = query(f"""SELECT c.relname AS name, obj_description(c.oid, 'pg_class') AS current_comment FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind = 'r'{TABLE_MISSING} ORDER BY 1""")
views = query(f"""SELECT c.relname AS name, obj_description(c.oid, 'pg_class') AS current_comment FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind = 'v'{TABLE_MISSING} ORDER BY 1""")
columns = query(f"""SELECT c.relname AS tbl, a.attname AS col, format_type(a.atttypid, a.atttypmod) AS typ, t.typtype AS typtype, a.atttypid::regtype::text AS typname,
  col_description(c.oid, a.attnum) AS current_comment,
  (SELECT json_agg(e.enumlabel ORDER BY e.enumsortorder) FROM pg_enum e WHERE e.enumtypid = a.atttypid) AS enum_labels
  FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_type t ON t.oid = a.atttypid
  WHERE n.nspname = 'public' AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped{COLUMN_MISSING} ORDER BY 1, a.attnum""")
fks = query("""SELECT k.conrelid::regclass::text AS tbl, k.confrelid::regclass::text AS ref_tbl,
  (SELECT array_agg(a.attname ORDER BY x.ord) FROM unnest(k.conkey) WITH ORDINALITY x(attnum, ord) JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = x.attnum) AS cols,
  (SELECT array_agg(a.attname ORDER BY x.ord) FROM unnest(k.confkey) WITH ORDINALITY x(attnum, ord) JOIN pg_attribute a ON a.attrelid = k.confrelid AND a.attnum = x.attnum) AS ref_cols
  FROM pg_constraint k JOIN pg_namespace n ON n.oid = k.connamespace WHERE n.nspname = 'public' AND k.contype = 'f'""")
checks = query(
    """SELECT k.conrelid::regclass::text AS tbl, pg_get_constraintdef(k.oid) AS def FROM pg_constraint k JOIN pg_namespace n ON n.oid = k.connamespace WHERE n.nspname = 'public' AND k.contype = 'c'"""
)
functions = query(f"""SELECT p.proname AS name, pg_get_function_identity_arguments(p.oid) AS args, obj_description(p.oid, 'pg_proc') AS current_comment FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prokind IN ('f','p'){FUNCTION_MISSING} ORDER BY 1""")
triggers = query(f"""SELECT c.relname AS tbl, t.tgname AS name, pg_get_triggerdef(t.oid) AS def, obj_description(t.oid, 'pg_trigger') AS current_comment FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND NOT t.tgisinternal{TRIGGER_MISSING} ORDER BY 1, 2""")
types = query(f"""SELECT t.typname AS name, (SELECT json_agg(e.enumlabel ORDER BY e.enumsortorder) FROM pg_enum e WHERE e.enumtypid = t.oid) AS labels FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
  WHERE n.nspname = 'public' AND t.typtype = 'e'{TYPE_MISSING} ORDER BY 1""")
constraints = query(f"""SELECT k.conrelid::regclass::text AS tbl, k.conname AS name, k.contype AS kind, pg_get_constraintdef(k.oid) AS def FROM pg_constraint k JOIN pg_namespace n ON n.oid = k.connamespace
  WHERE n.nspname = 'public' AND k.contype IN ('c','x','u','f'){CONSTRAINT_MISSING} ORDER BY 1, 2""")
indexes = query(f"""SELECT c.relname AS name, t.relname AS tbl, pg_get_indexdef(c.oid) AS def FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_index i ON i.indexrelid = c.oid JOIN pg_class t ON t.oid = i.indrelid
  WHERE n.nspname = 'public' AND c.relkind = 'i'{INDEX_MISSING} AND NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conindid = c.oid) ORDER BY 1""")


# ════════════════════════════════════════════════════════════════════════════
# 2. FILTRAGE DES OBJETS EXCLUS (mode écriture uniquement)
# ════════════════════════════════════════════════════════════════════════════
# En mode --check, on ne filtre RIEN : on veut vérifier que TOUT objet de la
# base a un commentaire, y compris ceux portés par 0023+ (leur COMMENT ON vit
# dans leur migration d'origine, mais il doit être présent).
if not CHECK:
    excluded_tables = EXCLUDED_FROM_0022["tables"]

    tables = [t for t in tables if not _excluded("tables", t["name"])]
    views = [v for v in views if not _excluded("views", v["name"])]
    functions = [f for f in functions if not _excluded("functions", f["name"])]
    types = [t for t in types if not _excluded("types", t["name"])]

    # Colonnes : identifiant = "table.column". On filtre aussi par table
    # exclue (défense en profondeur — une nouvelle colonne 0024 sur une table
    # 0023 doit disparaître sans avoir à la lister explicitement).
    columns = [
        c
        for c in columns
        if not _excluded("columns", f"{c['tbl']}.{c['col']}")
        and c["tbl"] not in excluded_tables
    ]

    # Triggers : filtrage par nom OU par table source.
    triggers = [
        t
        for t in triggers
        if not _excluded("triggers", t["name"]) and t["tbl"] not in excluded_tables
    ]

    # Contraintes : filtrage par nom OU par table source (le `tbl` renvoyé
    # par psql est `public.foo`, d'où _tbl_name).
    constraints = [
        c
        for c in constraints
        if not _excluded("constraints", c["name"])
        and _tbl_name(c["tbl"]) not in excluded_tables
    ]

    # Index : filtrage par nom OU par table source.
    indexes = [
        i
        for i in indexes
        if not _excluded("indexes", i["name"]) and i["tbl"] not in excluded_tables
    ]

    # FK / CHECK : pas d'identifiant propre utilisé en sortie — on les filtre
    # uniquement par table source pour ne pas polluer les index fk_by_col /
    # check_values avec des colonnes exclues.
    fks = [f for f in fks if _tbl_name(f["tbl"]) not in excluded_tables]
    checks = [c for c in checks if _tbl_name(c["tbl"]) not in excluded_tables]


# ════════════════════════════════════════════════════════════════════════════
# 3. CONSTRUCTION DES INDEX DÉRIVÉS (fk_by_col, check_values)
# ════════════════════════════════════════════════════════════════════════════
fk_by_col = {}
for f in fks:
    for col, rc in zip(f["cols"], f["ref_cols"]):
        fk_by_col.setdefault((_tbl_name(f["tbl"]), col), (f["ref_tbl"], rc))

check_values = {}
for c in checks:
    m = re.search(r"\(?(\w+)\)?(?:::text)? = ANY \(\(?ARRAY\[(.*?)\]\)", c["def"])
    if m:
        vals = re.findall(r"'([^']+)'", m.group(2))
        check_values[(_tbl_name(c["tbl"]), m.group(1))] = vals


# ════════════════════════════════════════════════════════════════════════════
# 4. ÉMISSION DES COMMENT ON
# ════════════════════════════════════════════════════════════════════════════
missing = []
out = []


def column_text(tbl, col, enum_labels):
    text = D.COLUMN_RULES_SCOPED.get((tbl, col)) or D.COLUMN_RULES_EXACT.get(col)
    if text is None:
        if (tbl, col) in fk_by_col:
            rt, rc = fk_by_col[(tbl, col)]
            text = f"Référence vers {rt}({rc})."
        elif col.endswith("_at"):
            text = f"Date et heure : {D.humanize(col[:-3])}."
        elif col.endswith("_by"):
            text = f"Utilisateur à l'origine de l'action « {D.humanize(col[:-3])} »."
        elif col.startswith("is_"):
            text = f"Indique si {D.humanize(col[3:])}."
        elif col.endswith("_url"):
            text = f"Adresse : {D.humanize(col[:-4])}."
        elif col.endswith("_hash"):
            text = f"Empreinte : {D.humanize(col[:-5])}. Secret."
        elif col.endswith("_count"):
            text = f"Nombre : {D.humanize(col[:-6])}."
        elif col.endswith("_total") or col.endswith("_amount"):
            text = f"Montant : {D.humanize(col)}."
        else:
            return None
    if enum_labels:
        text += " Valeurs : " + ", ".join(enum_labels) + "."
    elif (tbl, col) in check_values:
        text += " Valeurs : " + ", ".join(check_values[(tbl, col)]) + "."
    return text


for t in tables:
    txt = D.TABLES.get(t["name"]) or t["current_comment"]
    if not txt:
        missing.append(f"table {t['name']}")
        continue
    out.append(f"COMMENT ON TABLE {t['name']} IS {q(txt)};")

for v in views:
    txt = D.VIEWS.get(v["name"]) or v["current_comment"]
    if not txt:
        missing.append(f"vue {v['name']}")
        continue
    out.append(f"COMMENT ON VIEW {v['name']} IS {q(txt)};")

unresolved_cols = {}
for c in columns:
    txt = column_text(c["tbl"], c["col"], c["enum_labels"])
    if txt is None and not CHECK:
        txt = c["current_comment"]
    if txt is None:
        unresolved_cols.setdefault(c["col"], []).append(c["tbl"])
        continue
    out.append(f"COMMENT ON COLUMN {c['tbl']}.{c['col']} IS {q(txt)};")
for n, tabs in sorted(unresolved_cols.items()):
    missing.append(f"colonne {n} ({', '.join(sorted(set(tabs))[:3])})")

for f in functions:
    txt = D.FUNCTIONS.get(f["name"]) or f["current_comment"]
    if not txt:
        missing.append(f"fonction {f['name']}")
        continue
    out.append(f"COMMENT ON FUNCTION {f['name']}({f['args']}) IS {q(txt)};")

for t in types:
    labels = ", ".join(t["labels"] or [])
    out.append(
        f"COMMENT ON TYPE {t['name']} IS {q('Énumération ' + D.humanize(t['name']) + ' : ' + labels + '.')};"
    )

for g in triggers:
    m = re.search(
        r"(BEFORE|AFTER|INSTEAD OF) (.+?) ON \S+ (?:FROM \S+ )?(?:.*?)EXECUTE FUNCTION (\w+)\((.*)\)",
        g["def"],
    )
    if not m:
        missing.append(f"déclencheur {g['name']} (format)")
        continue
    timing, events, fn, args = m.groups()
    desc = D.FUNCTIONS.get(fn)
    if not desc and g["current_comment"]:
        out.append(
            f"COMMENT ON TRIGGER {g['name']} ON {g['tbl']} IS {q(g['current_comment'])};"
        )
        continue
    if not desc:
        missing.append(f"déclencheur {g['name']} (fonction {fn})")
        continue
    if fn == "enforce_state_transition":
        desc = (
            "Contrôle des transitions d'état de l'entité "
            + args.split(",")[0].strip("' ")
            + " selon state_transitions."
        )
    out.append(
        f"COMMENT ON TRIGGER {g['name']} ON {g['tbl']} IS {q(timing + ' ' + events.lower() + ' : ' + desc)};"
    )

KIND = {
    "c": "Règle de validité",
    "u": "Unicité",
    "f": "Clé étrangère",
    "x": "Exclusion (aucun chevauchement)",
}
for k in constraints:
    suffix = (
        k["name"][len(_tbl_name(k["tbl"])) + 1 :]
        if k["name"].startswith(_tbl_name(k["tbl"]) + "_")
        else k["name"]
    )
    out.append(
        f"COMMENT ON CONSTRAINT {k['name']} ON {k['tbl']} IS {q(KIND[k['kind']] + ' « ' + D.humanize(suffix) + ' » : ' + k['def'])};"
    )

for i in indexes:
    rest = re.sub(
        r"^CREATE (UNIQUE )?INDEX \S+ ON (?:ONLY )?public\.\S+ ", "", i["def"]
    )
    uniq = "unique " if " UNIQUE " in i["def"][:20] else ""
    out.append(
        f"COMMENT ON INDEX {i['name']} IS {q('Index ' + uniq + 'de ' + i['tbl'] + ' ' + rest)};"
    )


# ════════════════════════════════════════════════════════════════════════════
# 5. RÉSULTAT
# ════════════════════════════════════════════════════════════════════════════
if missing:
    print("Descriptions manquantes dans descriptions.py :")
    for m in missing:
        print("  -", m)
    sys.exit(1)

if CHECK:
    if out:
        print(f"{len(out)} objet(s) sans commentaire")
        sys.exit(1)
    print("Couverture complète : aucun objet sans commentaire")
    sys.exit(0)

header = [
    "-- =============================================================================",
    "-- Migration 0022 : commentaires complets des objets du schéma",
    "-- Prérequis : 0001 à 0021 (objets dont les commentaires sont décrits)",
    "-- Contenu :",
    "--   * commentaires des tables, colonnes, vues, fonctions, déclencheurs et types",
    "--   * commentaires des contraintes et index pour les outils d'administration et d'introspection",
    "-- Source : fichier généré par database/scripts/generate_comments.py à partir de descriptions.py.",
    "-- Cette migration ne modifie ni les données ni le comportement du schéma.",
    "-- =============================================================================",
    "SET LOCAL search_path = public, extensions;",
    "",
]
open(OUT, "w", encoding="utf-8").write("\n".join(header + out) + "\n")
print(f"{len(out)} commentaires écrits dans {OUT}")
