#!/usr/bin/env python3
"""Génère les retours arrière (migrations/down) en lisant les migrations.

Pour chaque migration : supprime ses déclencheurs, index, contraintes et colonnes ajoutés,
restaure les fonctions et vues qu'elle a remplacées (CREATE OR REPLACE) dans leur version
précédente, puis supprime les vues, tables, types, séquences et fonctions qu'elle a créés.
Les cas qu'on ne peut pas déduire (colonnes supprimées, index remplacés...) sont déclarés dans
MANUAL. Les migrations 0011 et 0012 ont un retour arrière écrit à la main.
Limite connue : PostgreSQL ne sait pas retirer une valeur d'énumération ; la valeur 'app' de
actor_type ajoutée par 0019 reste après un retour arrière.
"""

import glob
import os
import re

ROOT = os.path.join(os.path.dirname(__file__), "..", "migrations")
FILES = sorted(glob.glob(os.path.join(ROOT, "[0-9]*.sql")))
NAMES = [os.path.basename(f)[:-4] for f in FILES]

MANUAL = {
    "0013_cemac_multicountry": {
        "pre": """ALTER TABLE organizations ADD COLUMN niu text CHECK (niu IS NULL OR (niu = upper(niu) AND niu ~ '^[A-Z0-9]{5,30}$'));
UPDATE organizations o SET niu = i.value FROM organization_identifiers i WHERE i.organization_id = o.id AND i.scheme_code = 'cm_niu';
CREATE UNIQUE INDEX organizations_niu_active_key ON organizations (niu) WHERE niu IS NOT NULL AND closed_at IS NULL;
ALTER TABLE business_parties DROP CONSTRAINT IF EXISTS business_parties_identifier_pair;
ALTER TABLE business_parties DROP COLUMN IF EXISTS tax_identifier_scheme CASCADE;
ALTER TABLE business_parties RENAME COLUMN tax_identifier TO niu;
ALTER TABLE users ADD CONSTRAINT users_locale_check CHECK (locale IN ('fr','en'));
ALTER TABLE tax_rule_sets DROP CONSTRAINT IF EXISTS tax_rule_sets_no_overlapping_validity;
ALTER TABLE tax_rule_sets DROP CONSTRAINT IF EXISTS tax_rule_sets_country_code_version_key;
ALTER TABLE tax_rule_sets DROP COLUMN IF EXISTS country_code CASCADE;
ALTER TABLE tax_rule_sets DROP COLUMN IF EXISTS authority_id CASCADE;
ALTER TABLE tax_rule_sets ADD CONSTRAINT tax_rule_sets_code_version_key UNIQUE (code, version);
ALTER TABLE tax_rule_sets ADD CONSTRAINT tax_rule_sets_no_overlapping_validity EXCLUDE USING gist (code WITH =, valid_during WITH &&) WHERE (status = 'validated' AND NOT is_demonstration);""",
        "post": "",
        "skip_columns": {
            ("tax_rule_sets", "country_code"),
            ("tax_rule_sets", "authority_id"),
            ("business_parties", "tax_identifier_scheme"),
        },
        "skip_constraints": {
            "users_locale_fk",
            "tax_rule_sets_country_code_version_key",
            "business_parties_identifier_pair",
            "tax_rule_sets_no_overlapping_validity",
        },
    },
    "0014_multicurrency": {
        "pre": "",
        "post": "DELETE FROM currencies WHERE code IN ('XOF','EUR','USD');",
        "skip_columns": set(),
        "skip_constraints": set(),
    },
    "0016_declarations_advanced": {
        "pre": "",
        "post": "CREATE UNIQUE INDEX declaration_cases_active_obligation_key ON declaration_cases (obligation_id) WHERE status <> 'cancelled';",
        "skip_columns": set(),
        "skip_constraints": set(),
    },
    "0021_rls_supabase_hardening": {
        "replace": """DO $$
DECLARE
  p record;
  -- Tables dont la RLS a été posée par 0011 (pas par 0021). Le down 0021
  -- NE DOIT PAS toucher leurs policies (0011 les gère).
  -- ⚠️ user_identity_providers ajouté au bloc 0011 (multi-provider OAuth).
  base_tables text[] := ARRAY['document_sequences','organization_verifications','organization_memberships','invitations','accounting_categories','accounting_periods','business_parties','documents','accounting_entries','organization_regime_assignments','invoices','invoice_lines','organization_obligations','tax_calculations','tax_calculation_entries','declaration_cases','declaration_events','payment_attempts','payment_receipts','invoice_payments','document_links','organizations','roles','access_grants','notifications','user_identity_providers'];
BEGIN
  FOR p IN SELECT tablename, policyname FROM pg_policies WHERE schemaname = 'public' AND NOT (tablename = ANY (base_tables)) LOOP
    EXECUTE format('DROP POLICY %I ON %I', p.policyname, p.tablename);
  END LOOP;
  FOR p IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity AND NOT (c.relname = ANY (base_tables)) LOOP
    EXECUTE format('ALTER TABLE %I DISABLE ROW LEVEL SECURITY', p.relname);
  END LOOP;
END
$$;
GRANT SELECT, INSERT, UPDATE, DELETE ON state_transitions, permissions, role_permissions, currencies TO guc_app;
REVOKE INSERT, UPDATE, DELETE ON state_transitions, permissions, role_permissions, currencies FROM guc_app;""",
    },
    "0023_integration_addons": {
        # 1) AVANT le down générique : restaurer integration_connection_id
        #    sur payment_providers (backfill depuis integration_provider_id
        #    tant qu'il existe encore).
        "pre": """ALTER TABLE payment_providers
  ADD COLUMN IF NOT EXISTS integration_connection_id uuid
    REFERENCES integration_connections (id);

UPDATE payment_providers pp
   SET integration_connection_id = (
     SELECT ic.id
       FROM integration_connections ic
      WHERE ic.provider_id = pp.integration_provider_id
        AND ic.is_enabled = TRUE
      ORDER BY ic.is_primary DESC, ic.sort_order ASC
      LIMIT 1
   )
 WHERE pp.integration_provider_id IS NOT NULL
   AND pp.integration_connection_id IS NULL;""",
        # 2) APRÈS le down générique : restaurer les colonnes supprimées
        #    par la migration (DROP/RENAME ne sont pas gérés génériquement).
        "post": """ALTER TABLE integration_connections
  RENAME COLUMN label TO name;
ALTER TABLE integration_connections
  ADD COLUMN IF NOT EXISTS organization_id uuid
    REFERENCES organizations (id);
ALTER TABLE integration_connections
  ADD COLUMN IF NOT EXISTS owner_contact text;

-- Recrée les objets supprimés par les DROP COLUMN ... CASCADE de 0023.
-- Ces objets existaient AVANT 0023 (dans l'état after 0022) et doivent
-- être restaurés pour que l'état après down 0023 = état après 0022.

CREATE INDEX IF NOT EXISTS integration_connections_org_idx
  ON integration_connections (organization_id)
  WHERE organization_id IS NOT NULL;

ALTER TABLE payment_providers
  ADD CONSTRAINT payment_providers_real_needs_connection CHECK (
    is_sandbox OR NOT is_enabled OR integration_connection_id IS NOT NULL
  );

CREATE POLICY read_platform_or_own ON integration_connections
  FOR SELECT TO guc_app
  USING (
    organization_id IS NULL
    OR organization_id = ANY (app_organization_ids())
  );

CREATE POLICY write_own ON integration_connections
  FOR ALL TO guc_app
  USING (organization_id = ANY (app_organization_ids()))
  WITH CHECK (organization_id = ANY (app_organization_ids()));""",
        "skip_columns": set(),
        "skip_constraints": set(),
    },
    "0024_organization_marketplace": {
        "pre": "",
        "post": """-- Supprimer la vue publique de la marketplace.
    DROP VIEW IF EXISTS v_public_organizations;

    -- Supprimer le trigger de publication.
    DROP TRIGGER IF EXISTS organizations_marketplace_publish ON organizations;
    DROP FUNCTION IF EXISTS organizations_marketplace_publish_guard();

    -- Restaurer le NOT NULL sur invitations.role_id (bloc générique gère mal les
    -- DROP NOT NULL — on le refait explicitement).
    -- ⚠️ Si des lignes customer/supplier existent, la restauration échouera.
    --    Dans ce cas, supprimer d'abord les invitations non-staff :
    --      DELETE FROM invitations WHERE invitation_kind <> 'staff';
    ALTER TABLE invitations
    ALTER COLUMN role_id SET NOT NULL;""",
        "skip_columns": set(),
        "skip_constraints": set(),
    },
}


def strip_comments(sql):
    return "\n".join(l for l in sql.split("\n") if not l.strip().startswith("--"))


def split_statements(sql):
    out, buf, i, n = [], [], 0, len(sql)
    in_dollar = None
    in_quote = False
    while i < n:
        ch = sql[i]
        if in_dollar:
            if sql.startswith(in_dollar, i):
                buf.append(in_dollar)
                i += len(in_dollar)
                in_dollar = None
                continue
            buf.append(ch)
            i += 1
            continue
        if in_quote:
            buf.append(ch)
            if ch == "'":
                if i + 1 < n and sql[i + 1] == "'":
                    buf.append("'")
                    i += 2
                    continue
                in_quote = False
            i += 1
            continue
        m = re.match(r"\$(\w*)\$", sql[i:])
        if ch == "$" and m:
            in_dollar = m.group(0)
            buf.append(in_dollar)
            i += len(in_dollar)
            continue
        if ch == "'":
            in_quote = True
            buf.append(ch)
            i += 1
            continue
        if ch == ";":
            stmt = "".join(buf).strip()
            if stmt:
                out.append(stmt)
            buf = []
            i += 1
            continue
        buf.append(ch)
        i += 1
    tail = "".join(buf).strip()
    if tail:
        out.append(tail)
    return out


def top_level_split(text, sep=","):
    parts, depth, cur = [], 0, []
    for ch in text:
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
        if ch == sep and depth == 0:
            parts.append("".join(cur).strip())
            cur = []
        else:
            cur.append(ch)
    if "".join(cur).strip():
        parts.append("".join(cur).strip())
    return parts


def fn_signature(stmt):
    m = re.match(
        r"CREATE (?:OR REPLACE )?FUNCTION (\w+)\((.*?)\)\s*(?:RETURNS|LANGUAGE)",
        stmt,
        re.DOTALL,
    )
    name, args = m.group(1), m.group(2)
    types = []
    for a in top_level_split(args):
        a = re.sub(r"\s+DEFAULT\s+.*$", "", a, flags=re.DOTALL).strip()
        toks = a.split(None, 1)
        types.append(toks[1] if len(toks) > 1 else toks[0])
    return name, ", ".join(types)


parsed = {}
for name, path in zip(NAMES, FILES):
    parsed[name] = split_statements(strip_comments(open(path, encoding="utf-8").read()))

defs_fn = {}
defs_view = {}


def previous_def(kind, ident, before_index):
    for j in range(before_index - 1, -1, -1):
        for stmt in reversed(parsed[NAMES[j]]):
            if kind == "fn":
                m = re.match(r"CREATE (?:OR REPLACE )?FUNCTION (\w+)\(", stmt)
                if m and m.group(1) == ident:
                    return stmt
            else:
                m = re.match(r"CREATE (?:OR REPLACE )?VIEW (\w+)", stmt)
                if m and m.group(1) == ident:
                    return stmt
    return None


for idx, name in enumerate(NAMES):
    if name in ("0011_row_level_security", "0012_comments"):
        continue
    out = [
        f"-- Retour arrière de {name} : généré par database/scripts/generate_down.py, ne pas modifier à la main.",
        "SET LOCAL search_path = public, extensions;",
        "",
    ]
    man = MANUAL.get(name, {})
    if name == "0022_comments_complete":
        text = open(FILES[idx], encoding="utf-8").read()
        body = re.sub(
            r"(COMMENT ON [^;]*? IS )\$c+\$.*?\$c+\$;",
            r"\1NULL;",
            text,
            flags=re.DOTALL,
        )
        body = "\n".join(
            l
            for l in body.split("\n")
            if l.startswith("COMMENT ON") or l.startswith("SET LOCAL")
        )
        open(
            os.path.join(ROOT, "down", f"{name}.down.sql"), "w", encoding="utf-8"
        ).write(
            f"-- Retour arrière de {name} : retire les commentaires ajoutés par la migration.\n"
            + body
            + "\n"
        )
        continue
    if name == "0021_rls_supabase_hardening":
        out.append(man["replace"])
        open(
            os.path.join(ROOT, "down", f"{name}.down.sql"), "w", encoding="utf-8"
        ).write("\n".join(out) + "\n")
        continue
    (
        triggers,
        indexes,
        constraints,
        columns,
        creates,
        funcs_new,
        funcs_replaced,
        views_replaced,
        transitions,
    ) = [], [], [], [], [], [], [], [], []
    for stmt in parsed[name]:
        m = re.match(
            r"CREATE (?:CONSTRAINT )?TRIGGER (\w+)\b.*? ON (\w+)", stmt, re.DOTALL
        )
        if m:
            triggers.append((m.group(1), m.group(2)))
            continue
        m = re.match(r"CREATE (?:UNIQUE )?INDEX (\w+) ON", stmt)
        if m:
            indexes.append(m.group(1))
            continue
        m = re.match(r"CREATE (TABLE|TYPE|SEQUENCE) (\w+)", stmt)
        if m:
            creates.append((m.group(1), m.group(2)))
            continue
        m = re.match(r"CREATE VIEW (\w+)", stmt)
        if m:
            creates.append(("VIEW", m.group(1)))
            continue
        m = re.match(r"CREATE OR REPLACE VIEW (\w+)", stmt)
        if m:
            prev = previous_def("view", m.group(1), idx)
            if prev:
                views_replaced.append(
                    prev.replace("CREATE VIEW", "CREATE OR REPLACE VIEW", 1)
                )
            else:
                creates.append(("VIEW", m.group(1)))
            continue
        if re.match(r"CREATE (?:OR REPLACE )?FUNCTION", stmt):
            fname, sig = fn_signature(stmt)
            if stmt.startswith("CREATE OR REPLACE"):
                prev = previous_def("fn", fname, idx)
                if prev:
                    funcs_replaced.append(
                        prev.replace("CREATE FUNCTION", "CREATE OR REPLACE FUNCTION", 1)
                    )
                    continue
            funcs_new.append((fname, sig))
            continue
        if stmt.startswith("ALTER TABLE") and "ADD" in stmt:
            tm = re.match(r"ALTER TABLE (\w+)", stmt)
            table = tm.group(1)
            for c in re.findall(r"ADD COLUMN (?:IF NOT EXISTS )?(\w+)", stmt):
                if (table, c) not in man.get("skip_columns", set()):
                    columns.append((table, c))
            for c in re.findall(r"ADD CONSTRAINT (\w+)", stmt):
                if c not in man.get("skip_constraints", set()):
                    constraints.append((table, c))
            continue
        m = re.match(r"INSERT INTO state_transitions .*? VALUES(.*)", stmt, re.DOTALL)
        if m:
            for ent in sorted(
                set(re.findall(r"\('(\w+)',\s*'\w+',\s*'\w+'\)", m.group(1)))
            ):
                transitions.append(ent)
    if man.get("pre"):
        out += [man["pre"], ""]
    out += [f"DROP TRIGGER IF EXISTS {t} ON {tb};" for t, tb in reversed(triggers)]
    out += [f"DROP INDEX IF EXISTS {i};" for i in reversed(indexes)]
    out += [
        f"ALTER TABLE {t} DROP CONSTRAINT IF EXISTS {c};"
        for t, c in reversed(constraints)
    ]
    out += [
        f"ALTER TABLE {t} DROP COLUMN IF EXISTS {c} CASCADE;"
        for t, c in reversed(columns)
    ]
    for v in views_replaced:
        out += [v + ";"]
    for f in funcs_replaced:
        out += ["", f + ";"]
    out += [f"DROP {k} IF EXISTS {n} CASCADE;" for k, n in reversed(creates)]
    out += [
        f"DROP FUNCTION IF EXISTS {n}({s}) CASCADE;" for n, s in reversed(funcs_new)
    ]
    if transitions:
        out += [
            f"DELETE FROM state_transitions WHERE entity = '{e}';" for e in transitions
        ]
    if name == "0001_foundation":
        out += [
            "DROP EXTENSION IF EXISTS pg_trgm CASCADE;",
            "DROP EXTENSION IF EXISTS btree_gist CASCADE;",
        ]
    if man.get("post"):
        out += ["", man["post"]]
    open(os.path.join(ROOT, "down", f"{name}.down.sql"), "w", encoding="utf-8").write(
        "\n".join(out) + "\n"
    )
print(
    "retours arrière générés pour",
    len([n for n in NAMES if n not in ("0011_row_level_security", "0012_comments")]),
    "migrations",
)
