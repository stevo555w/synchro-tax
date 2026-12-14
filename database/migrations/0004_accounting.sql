-- =============================================================================
-- Migration 0004 : comptabilité de trésorerie, tiers et pièces justificatives
-- Prérequis : 0001 (types comptables), 0003 (organisations et utilisateurs)
-- Contenu :
--   * catégories de recettes et dépenses et périodes comptables
--   * clients et fournisseurs rattachés à une organisation
--   * documents avec métadonnées, empreinte et stockage référencé
--   * écritures immuables après validation, corrigées par une trace liée
-- =============================================================================
SET LOCAL search_path = public, extensions;

-- Catégories de recettes et de dépenses propres à une organisation. Pas de catégories globales
-- tant que D-005 est ouverte.
CREATE TABLE accounting_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  kind entry_kind NOT NULL,
  code text NOT NULL CHECK (code ~ '^[a-z0-9_]+$'),
  label text NOT NULL CHECK (char_length(btrim(label)) BETWEEN 1 AND 120),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, kind, code),
  UNIQUE (id, organization_id)
);

-- Périodes comptables clôturées ou ouvertes, sans chevauchement. Une période clôturée refuse toute
-- nouvelle validation sans correction tracée.
CREATE TABLE accounting_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  period daterange NOT NULL,
  status period_status NOT NULL DEFAULT 'open',
  closed_at timestamptz,
  closed_by uuid REFERENCES users (id),
  CONSTRAINT accounting_periods_bounded CHECK (NOT isempty(period) AND NOT lower_inf(period) AND NOT upper_inf(period)),
  CONSTRAINT accounting_periods_closure CHECK ((status = 'closed') = (closed_at IS NOT NULL AND closed_by IS NOT NULL)),
  CONSTRAINT accounting_periods_no_overlap EXCLUDE USING gist (organization_id WITH =, period WITH &&)
);

-- Clients et fournisseurs dans une seule table avec indicateurs de rôle (H-05, D-006).
CREATE TABLE business_parties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 250),
  is_customer boolean NOT NULL DEFAULT false,
  is_supplier boolean NOT NULL DEFAULT false,
  phone text CHECK (phone IS NULL OR phone ~ '^\+[1-9][0-9]{7,14}$'),
  email text CHECK (email IS NULL OR email = lower(email)),
  city text,
  address text,
  logo_url text CHECK (logo_url IS NULL OR logo_url ~ '^https://'),
  niu text CHECK (niu IS NULL OR (niu = upper(niu) AND niu ~ '^[A-Z0-9]{5,30}$')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  UNIQUE (id, organization_id),
  CONSTRAINT business_parties_has_role CHECK (is_customer OR is_supplier)
);
CREATE INDEX business_parties_org_idx ON business_parties (organization_id) WHERE archived_at IS NULL;
CREATE INDEX business_parties_name_trgm_idx ON business_parties USING gin (name gin_trgm_ops);
-- BEFORE update : Met à jour updated_at à chaque modification.
CREATE TRIGGER business_parties_set_updated_at BEFORE UPDATE ON business_parties FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMENT ON COLUMN business_parties.logo_url IS
  'URL HTTPS du logo du tiers (entreprise cliente/fournisseur). Affiché dans le portail client et les documents commerciaux.';

  
-- Métadonnées des pièces justificatives. Le fichier est hors base, référencé par storage_key
-- opaque. Suppression logique uniquement.
CREATE TABLE documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  uploaded_by uuid NOT NULL REFERENCES users (id),
  kind document_kind NOT NULL,
  original_filename text NOT NULL CHECK (char_length(original_filename) BETWEEN 1 AND 255),
  mime_type text NOT NULL CHECK (mime_type ~ '^[a-z]+/[a-z0-9.+-]+$'),
  size_bytes bigint NOT NULL CHECK (size_bytes > 0),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  storage_key text NOT NULL UNIQUE,
  scan_status scan_status NOT NULL DEFAULT 'pending',
  scanned_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  deleted_by uuid REFERENCES users (id),
  UNIQUE (id, organization_id),
  CONSTRAINT documents_scanned_has_date CHECK (scan_status = 'pending' OR scanned_at IS NOT NULL),
  CONSTRAINT documents_deletion CHECK ((deleted_at IS NULL) = (deleted_by IS NULL))
);
CREATE INDEX documents_org_created_idx ON documents (organization_id, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX documents_hash_idx ON documents (organization_id, sha256);

-- Recettes et dépenses (UC-03). Une écriture sortie du brouillon est immuable : toute modification
-- passe par une écriture de correction tracée.
CREATE TABLE accounting_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  entry_number text NOT NULL,
  kind entry_kind NOT NULL,
  entry_date date NOT NULL,
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  currency char(3) NOT NULL DEFAULT 'XAF' REFERENCES currencies (code),
  category_id uuid NOT NULL,
  description text NOT NULL CHECK (char_length(btrim(description)) BETWEEN 1 AND 500),
  payment_method payment_method,
  party_id uuid,
  status entry_status NOT NULL DEFAULT 'draft',
  created_by uuid NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  validated_at timestamptz,
  validated_by uuid REFERENCES users (id),
  corrects_entry_id uuid,
  correction_reason text,
  cancelled_at timestamptz,
  cancelled_by uuid REFERENCES users (id),
  cancellation_reason text,
  UNIQUE (organization_id, entry_number),
  UNIQUE (id, organization_id),
  FOREIGN KEY (category_id, organization_id) REFERENCES accounting_categories (id, organization_id),
  FOREIGN KEY (party_id, organization_id) REFERENCES business_parties (id, organization_id),
  FOREIGN KEY (corrects_entry_id, organization_id) REFERENCES accounting_entries (id, organization_id),
  CONSTRAINT accounting_entries_validated_trace CHECK (status = 'draft' OR status = 'cancelled' OR (validated_at IS NOT NULL AND validated_by IS NOT NULL)),
  CONSTRAINT accounting_entries_cancelled_trace CHECK ((status = 'cancelled') = (cancelled_at IS NOT NULL AND cancellation_reason IS NOT NULL AND cancelled_by IS NOT NULL)),
  CONSTRAINT accounting_entries_correction_reason CHECK (corrects_entry_id IS NULL OR char_length(btrim(COALESCE(correction_reason, ''))) >= 3),
  CONSTRAINT accounting_entries_not_self_correcting CHECK (corrects_entry_id IS NULL OR corrects_entry_id <> id)
);
CREATE INDEX accounting_entries_org_date_idx ON accounting_entries (organization_id, entry_date DESC, id);
CREATE INDEX accounting_entries_org_kind_status_idx ON accounting_entries (organization_id, kind, status, entry_date);
CREATE INDEX accounting_entries_category_idx ON accounting_entries (category_id);
CREATE INDEX accounting_entries_party_idx ON accounting_entries (party_id) WHERE party_id IS NOT NULL;
CREATE INDEX accounting_entries_corrects_idx ON accounting_entries (corrects_entry_id) WHERE corrects_entry_id IS NOT NULL;
CREATE INDEX accounting_entries_duplicate_idx ON accounting_entries (organization_id, entry_date, amount, kind, party_id) WHERE status <> 'cancelled';
CREATE INDEX accounting_entries_description_trgm_idx ON accounting_entries USING gin (description gin_trgm_ops);
-- BEFORE update : Met à jour updated_at à chaque modification.
CREATE TRIGGER accounting_entries_set_updated_at BEFORE UPDATE ON accounting_entries FOR EACH ROW EXECUTE FUNCTION set_updated_at();
