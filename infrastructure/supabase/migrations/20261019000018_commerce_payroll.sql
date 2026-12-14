-- =============================================================================
-- Migration 0018 : marketplace (catalogue, catégories, attributs) et paie
-- Prérequis : 0004 (tiers et comptabilité), 0006 (factures), 0017 (comptes et journaux)
-- Contenu :
--   * product_types (référentiel global des types de produits)
--   * product_categories (catégories hiérarchiques par organisation)
--   * product_attribute_definitions (couleur, taille, matière, etc.)
--   * catalogue d'articles enrichi (catégorie, type, slug, métadonnées, tags, stock)
--   * catalog_item_images (galerie multi-images par article)
--   * catalog_item_attribute_values (valeurs d'attributs par article)
--   * product_type_suggestions (historique des suggestions IA)
--   * avances clients et imputations sur facture avec traçabilité
--   * employés, périodes de paie et lignes de rémunération
--   * transitions contrôlées pour la finalisation et l'annulation des paies
-- =============================================================================
SET LOCAL search_path = public, extensions;



-- Référentiel global des types de produits (t-shirt, téléphone, légume...) avec indices
-- d'attributs par défaut pour le frontend.
CREATE TABLE product_types (
  code text PRIMARY KEY CHECK (code ~ '^[a-z][a-z0-9_]{1,40}$'),
  label text NOT NULL CHECK (char_length(btrim(label)) BETWEEN 1 AND 60),
  scope product_type_scope NOT NULL,
  icon_name text CHECK (icon_name IS NULL OR char_length(icon_name) <= 60),
  attribute_hints jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (
    jsonb_typeof(attribute_hints) = 'object'
    AND pg_column_size(attribute_hints) <= 2048
  ),
  is_active boolean NOT NULL DEFAULT true,
  sort_order smallint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX product_types_scope_idx ON product_types (scope) WHERE is_active;

COMMENT ON TABLE product_types IS
  'Référentiel global des types de produits (t-shirt, téléphone, légume...) avec indices d''attributs par défaut pour le frontend.';
COMMENT ON COLUMN product_types.attribute_hints IS
  'Indices d''attributs suggérés pour ce type : ex. {"size":"select","color":"color"}. Le frontend s''en sert pour construire le formulaire.';

-- ═══════════════════════════════════════════════════════════════════════════
-- MARKETPLACE : catégories hiérarchiques par organisation
-- ═══════════════════════════════════════════════════════════════════════════
CREATE TABLE product_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  parent_id uuid,
  code text NOT NULL CHECK (code ~ '^[a-z0-9_]{1,40}$'),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  description text CHECK (description IS NULL OR char_length(description) <= 2000),
  image_url text CHECK (image_url IS NULL OR image_url ~ '^https://'),
  icon_name text CHECK (icon_name IS NULL OR char_length(icon_name) <= 60),
  sort_order smallint NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  UNIQUE (organization_id, code),
  FOREIGN KEY (parent_id, organization_id)
    REFERENCES product_categories (id, organization_id),
  CONSTRAINT product_categories_no_self_parent CHECK (
    parent_id IS NULL OR parent_id <> id
  )
);

CREATE INDEX product_categories_org_idx ON product_categories (organization_id)
  WHERE is_active;
CREATE INDEX product_categories_parent_idx ON product_categories (parent_id)
  WHERE parent_id IS NOT NULL;

-- BEFORE update : Met à jour updated_at à chaque modification.
CREATE TRIGGER product_categories_set_updated_at
  BEFORE UPDATE ON product_categories
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMENT ON TABLE product_categories IS
  'Catégories de produits d''une organisation, hiérarchiques, avec image et icône de couverture pour la marketplace.';


-- Catalogue des produits et services d'une organisation, repris dans les lignes de facture.
CREATE TABLE catalog_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  kind catalog_item_kind NOT NULL,
  sku text CHECK (sku IS NULL OR sku ~ '^[A-Za-z0-9._-]{1,40}$'),
  -- Colonne générée : normalisation upper+trim pour unicité insensible à la casse
  sku_normalized text GENERATED ALWAYS AS (upper(btrim(sku))) STORED,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 200),
  slug text CHECK (
    slug IS NULL OR (
      slug = lower(slug)
      AND slug ~ '^[a-z0-9][a-z0-9-]{1,60}[a-z0-9]$'
    )
  ),
  description text,
  unit text,
  unit_price numeric(18,4) NOT NULL CHECK (unit_price >= 0),
  currency char(3) NOT NULL REFERENCES currencies (code),
  image_url text CHECK (image_url IS NULL OR image_url ~ '^https://'),
  default_tax_rate_percent numeric(7,4) CHECK (
    default_tax_rate_percent IS NULL
    OR default_tax_rate_percent BETWEEN 0 AND 100
  ),
  -- Marketplace enrichi
  category_id uuid,
  product_type_code text REFERENCES product_types (code),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (
    jsonb_typeof(metadata) = 'object' AND pg_column_size(metadata) <= 8192
  ),
  tags text[] NOT NULL DEFAULT '{}',
  is_featured boolean NOT NULL DEFAULT false,
  view_count integer NOT NULL DEFAULT 0 CHECK (view_count >= 0),
  stock_quantity integer CHECK (stock_quantity IS NULL OR stock_quantity >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  CONSTRAINT catalog_items_category_fk FOREIGN KEY (category_id, organization_id) REFERENCES product_categories (id, organization_id)
);

CREATE UNIQUE INDEX catalog_items_sku_normalized_key
  ON catalog_items (organization_id, sku_normalized)
  WHERE sku_normalized IS NOT NULL;
CREATE UNIQUE INDEX catalog_items_org_slug_key
  ON catalog_items (organization_id, slug)
  WHERE slug IS NOT NULL;
CREATE INDEX catalog_items_name_trgm_idx ON catalog_items USING gin (name gin_trgm_ops);
CREATE INDEX catalog_items_category_idx ON catalog_items (category_id)
  WHERE category_id IS NOT NULL;
CREATE INDEX catalog_items_product_type_idx ON catalog_items (product_type_code)
  WHERE product_type_code IS NOT NULL;
CREATE INDEX catalog_items_featured_idx
  ON catalog_items (organization_id, is_featured DESC, created_at DESC)
  WHERE is_active AND is_featured;
CREATE INDEX catalog_items_tags_idx ON catalog_items USING gin (tags);

-- BEFORE update : Met à jour updated_at à chaque modification.
CREATE TRIGGER catalog_items_set_updated_at
  BEFORE UPDATE ON catalog_items
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMENT ON COLUMN catalog_items.image_url IS
  'URL HTTPS de l''image principale du produit/service (dénormalisation de la galerie pour affichage rapide).';
COMMENT ON COLUMN catalog_items.slug IS
  'Identifiant URL-safe unique par organisation, pour la page marketplace de l''article.';
COMMENT ON COLUMN catalog_items.sku_normalized IS
  'SKU normalisé (majuscules, espaces retirés) — généré automatiquement pour l''unicité insensible à la casse.';
COMMENT ON COLUMN catalog_items.metadata IS
  'Métadonnées libres JSON de l''article (max 8 Ko), pour les attributs spécifiques à l''activité non couverts par product_attribute_definitions.';
COMMENT ON COLUMN catalog_items.tags IS
  'Étiquettes libres pour la recherche marketplace (index GIN).';
COMMENT ON COLUMN catalog_items.is_featured IS
  'Vrai si l''article est mis en avant dans la marketplace de l''organisation.';
COMMENT ON COLUMN catalog_items.view_count IS
  'Compteur de vues de la page marketplace de l''article (analytics).';
COMMENT ON COLUMN catalog_items.stock_quantity IS
  'Quantité en stock (optionnel — NULL si le suivi de stock n''est pas activé pour cet article).';
  




-- Définitions d'attributs par organisation (couleur, taille, matière, etc.) — chaque organisation
-- peut définir ses propres axes d'attributs.
CREATE TABLE product_attribute_definitions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  code text NOT NULL CHECK (code ~ '^[a-z][a-z0-9_]{1,40}$'),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  value_type product_attribute_value_type NOT NULL,
  possible_values jsonb CHECK (
    possible_values IS NULL
    OR (jsonb_typeof(possible_values) = 'array' AND jsonb_array_length(possible_values) > 0)
  ),
  is_required boolean NOT NULL DEFAULT false,
  sort_order smallint NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  UNIQUE (organization_id, code),
  CONSTRAINT product_attribute_select_needs_values CHECK (
    value_type NOT IN ('select', 'multiselect') OR possible_values IS NOT NULL
  ),
  CONSTRAINT product_attribute_no_values_for_scalar CHECK (
    value_type IN ('select', 'multiselect') OR possible_values IS NULL
  )
);

CREATE INDEX product_attribute_definitions_org_idx
  ON product_attribute_definitions (organization_id)
  WHERE is_active;

-- BEFORE update : Met à jour updated_at à chaque modification.
CREATE TRIGGER product_attribute_definitions_set_updated_at
  BEFORE UPDATE ON product_attribute_definitions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMENT ON TABLE product_attribute_definitions IS
  'Définitions d''attributs par organisation (couleur, taille, matière, etc.) — chaque organisation peut définir ses propres axes d''attributs.';
COMMENT ON COLUMN product_attribute_definitions.possible_values IS
  'Valeurs possibles pour les types select et multiselect : ex. ["XS","S","M","L","XL"] ou ["#FF0000","#0000FF"].';
COMMENT ON COLUMN product_attribute_definitions.value_type IS
  'Type de valeur : texte, nombre, couleur (hex #RRGGBB), sélection unique, sélection multiple ou booléen.';

-- ═══════════════════════════════════════════════════════════════════════════
-- MARKETPLACE : galerie multi-images par article
-- ═══════════════════════════════════════════════════════════════════════════
CREATE TABLE catalog_item_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  catalog_item_id uuid NOT NULL,
  url text NOT NULL CHECK (url ~ '^https://'),
  alt_text text CHECK (alt_text IS NULL OR char_length(alt_text) <= 200),
  position smallint NOT NULL CHECK (position >= 0 AND position <= 20),
  is_primary boolean NOT NULL DEFAULT false,
  width integer CHECK (width IS NULL OR width > 0),
  height integer CHECK (height IS NULL OR height > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  UNIQUE (catalog_item_id, position),
  FOREIGN KEY (catalog_item_id, organization_id)
    REFERENCES catalog_items (id, organization_id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX catalog_item_images_primary_key
  ON catalog_item_images (catalog_item_id)
  WHERE is_primary;
CREATE INDEX catalog_item_images_item_idx
  ON catalog_item_images (catalog_item_id, position);


COMMENT ON TABLE catalog_item_images IS
  'Galerie multi-images par article — position d''affichage, texte alternatif, dimensions. Au plus une image primaire par article (index unique partiel).';


-- ═══════════════════════════════════════════════════════════════════════════
-- MARKETPLACE : sync image_url ← galerie (image primaire)
-- ═══════════════════════════════════════════════════════════════════════════
-- Invariant : catalog_items.image_url est une DÉNORMALISATION de l'image
-- primaire de la galerie (pour affichage rapide dans les listes).
--   - Galerie a une image is_primary=true → image_url = son url
--   - Galerie vide ou aucune primaire      → image_url = NULL
-- Un UPDATE direct de image_url reste autorisé (fallback "image unique
-- sans galerie"), mais sera écrasé au prochain changement de galerie.
CREATE OR REPLACE FUNCTION catalog_item_primary_image_sync() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_item_id uuid;
  v_primary_url text;
BEGIN
  v_item_id := COALESCE(NEW.catalog_item_id, OLD.catalog_item_id);

  SELECT url INTO v_primary_url
    FROM catalog_item_images
   WHERE catalog_item_id = v_item_id AND is_primary
   LIMIT 1;

  UPDATE catalog_items
     SET image_url = v_primary_url
   WHERE id = v_item_id
     AND image_url IS DISTINCT FROM v_primary_url;

  RETURN COALESCE(NEW, OLD);
END;
$$;

-- AFTER insert or delete or update : Synchronise catalog_items.image_url avec l'URL de l'image
-- is_primary=true de la galerie (NULL si aucune primaire).
CREATE TRIGGER catalog_item_images_sync
  AFTER INSERT OR UPDATE OR DELETE ON catalog_item_images
  FOR EACH ROW EXECUTE FUNCTION catalog_item_primary_image_sync();

COMMENT ON TRIGGER catalog_item_images_sync ON catalog_item_images IS
  'Synchronise catalog_items.image_url avec l''URL de l''image is_primary=true de la galerie (NULL si aucune primaire).';

  
-- ═══════════════════════════════════════════════════════════════════════════
-- MARKETPLACE : valeurs d'attributs par article
-- ═══════════════════════════════════════════════════════════════════════════
CREATE TABLE catalog_item_attribute_values (
  catalog_item_id uuid NOT NULL,
  attribute_definition_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  value jsonb NOT NULL CHECK (pg_column_size(value) <= 2048),
  PRIMARY KEY (catalog_item_id, attribute_definition_id),
  FOREIGN KEY (catalog_item_id, organization_id)
    REFERENCES catalog_items (id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (attribute_definition_id, organization_id)
    REFERENCES product_attribute_definitions (id, organization_id)
);

CREATE INDEX catalog_item_attribute_values_attr_idx
  ON catalog_item_attribute_values (attribute_definition_id);

COMMENT ON TABLE catalog_item_attribute_values IS
  'Valeurs d''attributs par article — la forme JSONB dépend du type défini dans product_attribute_definitions.';
COMMENT ON COLUMN catalog_item_attribute_values.value IS
  'Valeur de l''attribut : string pour text/color/select, number pour number, booléen pour boolean, array de strings pour multiselect.';

-- ═══════════════════════════════════════════════════════════════════════════
-- MARKETPLACE : historique des suggestions IA de type de produit
-- ═══════════════════════════════════════════════════════════════════════════
CREATE TABLE product_type_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  input_text text NOT NULL CHECK (char_length(btrim(input_text)) BETWEEN 1 AND 500),
  input_images text[] NOT NULL DEFAULT '{}',
  suggested_type_code text REFERENCES product_types (code),
  suggested_attributes jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (
    jsonb_typeof(suggested_attributes) = 'object'
    AND pg_column_size(suggested_attributes) <= 4096
  ),
  confidence numeric(3,2) CHECK (
    confidence IS NULL OR (confidence >= 0 AND confidence <= 1)
  ),
  accepted boolean,
  accepted_at timestamptz,
  created_by uuid NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_type_suggestions_accepted_trace CHECK (
    (accepted IS NULL AND accepted_at IS NULL)
    OR (accepted IS NOT NULL AND accepted_at IS NOT NULL)
  )
);

CREATE INDEX product_type_suggestions_org_idx
  ON product_type_suggestions (organization_id, created_at DESC);

COMMENT ON TABLE product_type_suggestions IS
  'Historique des suggestions de type de produit fournies par l''assistant IA — audit, feedback et base d''entraînement future.';
COMMENT ON COLUMN product_type_suggestions.input_text IS
  'Description saisie par l''utilisateur pour demander une suggestion.';
COMMENT ON COLUMN product_type_suggestions.input_images IS
  'URLs HTTPS des images fournies à l''IA pour aider à la classification.';
COMMENT ON COLUMN product_type_suggestions.suggested_type_code IS
  'Code du type de produit suggéré par l''IA.';
COMMENT ON COLUMN product_type_suggestions.suggested_attributes IS
  'Attributs extraits ou suggérés par l''IA (couleur, taille, matière, etc.).';
COMMENT ON COLUMN product_type_suggestions.confidence IS
  'Score de confiance de l''IA (0 = incertain, 1 = certain).';
COMMENT ON COLUMN product_type_suggestions.accepted IS
  'Vrai si l''utilisateur a accepté la suggestion, faux s''il l''a explicitement refusée, NULL si en attente de décision.';



ALTER TABLE invoice_lines
  ADD COLUMN catalog_item_id uuid,
  ADD CONSTRAINT invoice_lines_catalog_item_fk FOREIGN KEY (catalog_item_id, organization_id) REFERENCES catalog_items (id, organization_id);
CREATE INDEX invoice_lines_catalog_item_idx ON invoice_lines (catalog_item_id) WHERE catalog_item_id IS NOT NULL;

-- Sommes reçues d'un client avant facturation ou en excédent. Le solde restant ne change que par
-- imputation.
CREATE TABLE customer_advances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  party_id uuid NOT NULL,
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  remaining numeric(18,2) NOT NULL,
  currency char(3) NOT NULL REFERENCES currencies (code),
  received_on date NOT NULL,
  status advance_status NOT NULL DEFAULT 'open',
  source_payment_attempt_id uuid,
  accounting_entry_id uuid,
  created_by uuid NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  FOREIGN KEY (party_id, organization_id) REFERENCES business_parties (id, organization_id),
  FOREIGN KEY (source_payment_attempt_id, organization_id) REFERENCES payment_attempts (id, organization_id),
  FOREIGN KEY (accounting_entry_id, organization_id) REFERENCES accounting_entries (id, organization_id),
  CONSTRAINT customer_advances_remaining_bounds CHECK (remaining >= 0 AND remaining <= amount),
  CONSTRAINT customer_advances_status_matches CHECK (status = 'refunded' OR ((remaining = 0) = (status = 'exhausted')))
);
CREATE INDEX customer_advances_party_idx ON customer_advances (party_id, status);

-- Imputation d'une avance client sur une facture. Ajout seul.
CREATE TABLE advance_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  advance_id uuid NOT NULL,
  invoice_id uuid NOT NULL,
  amount_taken numeric(18,2) NOT NULL CHECK (amount_taken > 0),
  amount_applied numeric(18,2) NOT NULL CHECK (amount_applied > 0),
  exchange_rate numeric(20,10) NOT NULL DEFAULT 1 CHECK (exchange_rate > 0),
  applied_at timestamptz NOT NULL DEFAULT now(),
  applied_by uuid NOT NULL REFERENCES users (id),
  FOREIGN KEY (advance_id, organization_id) REFERENCES customer_advances (id, organization_id),
  FOREIGN KEY (invoice_id, organization_id) REFERENCES invoices (id, organization_id)
);
CREATE INDEX advance_applications_advance_idx ON advance_applications (advance_id);
CREATE INDEX advance_applications_invoice_idx ON advance_applications (invoice_id);
-- BEFORE delete or update : Refuse toute modification ou suppression : sert aux tables en ajout
-- seul.
CREATE TRIGGER advance_applications_append_only BEFORE UPDATE OR DELETE ON advance_applications FOR EACH ROW EXECUTE FUNCTION reject_mutation();

-- Imputation d'un avoir sur la facture qu'il crédite. Ajout seul.
CREATE TABLE credit_note_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  credit_note_id uuid NOT NULL,
  invoice_id uuid NOT NULL,
  amount_applied numeric(18,2) NOT NULL CHECK (amount_applied > 0),
  applied_at timestamptz NOT NULL DEFAULT now(),
  applied_by uuid NOT NULL REFERENCES users (id),
  FOREIGN KEY (credit_note_id, organization_id) REFERENCES invoices (id, organization_id),
  FOREIGN KEY (invoice_id, organization_id) REFERENCES invoices (id, organization_id)
);
CREATE INDEX credit_note_applications_credit_note_idx ON credit_note_applications (credit_note_id);
CREATE INDEX credit_note_applications_invoice_idx ON credit_note_applications (invoice_id);
-- BEFORE delete or update : Refuse toute modification ou suppression : sert aux tables en ajout
-- seul.
CREATE TRIGGER credit_note_applications_append_only BEFORE UPDATE OR DELETE ON credit_note_applications FOR EACH ROW EXECUTE FUNCTION reject_mutation();

-- Somme réglée d'une facture : paiements confirmés, avances et avoirs imputés.
CREATE OR REPLACE FUNCTION invoice_settled_amount(p_invoice uuid, p_exclude uuid DEFAULT NULL) RETURNS numeric LANGUAGE sql STABLE AS $$
  SELECT COALESCE((SELECT sum(applied_amount) FROM invoice_payments WHERE invoice_id = p_invoice AND status = 'confirmed' AND id IS DISTINCT FROM p_exclude), 0)
       + COALESCE((SELECT sum(amount_applied) FROM advance_applications WHERE invoice_id = p_invoice), 0)
       + COALESCE((SELECT sum(amount_applied) FROM credit_note_applications WHERE invoice_id = p_invoice), 0);
$$;

-- Imputation d'une avance : même client, solde suffisant, facture non dépassée, solde mis à jour.
CREATE FUNCTION advance_application_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_advance customer_advances;
  v_invoice invoices;
BEGIN
  SELECT * INTO v_advance FROM customer_advances WHERE id = NEW.advance_id AND organization_id = NEW.organization_id FOR UPDATE;
  SELECT * INTO v_invoice FROM invoices WHERE id = NEW.invoice_id AND organization_id = NEW.organization_id FOR UPDATE;
  IF v_invoice.status <> 'issued' OR v_invoice.doc_type <> 'invoice' OR v_invoice.party_id <> v_advance.party_id THEN
    RAISE EXCEPTION 'an advance applies to an issued invoice of the same customer' USING ERRCODE = '23514';
  END IF;
  IF v_advance.status <> 'open' OR NEW.amount_taken > v_advance.remaining THEN
    RAISE EXCEPTION 'the advance does not have enough remaining balance' USING ERRCODE = '23514';
  END IF;
  IF v_advance.currency = v_invoice.currency THEN
    NEW.exchange_rate := 1;
    NEW.amount_applied := NEW.amount_taken;
  ELSIF abs(NEW.amount_applied - NEW.amount_taken * NEW.exchange_rate) > fx_tolerance(v_invoice.currency) THEN
    RAISE EXCEPTION 'amount_applied must equal amount_taken times exchange_rate within rounding' USING ERRCODE = '23514';
  END IF;
  IF invoice_settled_amount(NEW.invoice_id) + NEW.amount_applied > v_invoice.total THEN
    RAISE EXCEPTION 'the application would exceed the invoice total' USING ERRCODE = '23514';
  END IF;
  UPDATE customer_advances SET remaining = remaining - NEW.amount_taken, status = CASE WHEN remaining - NEW.amount_taken = 0 THEN 'exhausted'::advance_status ELSE status END WHERE id = NEW.advance_id;
  RETURN NEW;
END;
$$;
-- BEFORE insert : Imputation d'une avance : même client, solde suffisant, facture non dépassée,
-- solde mis à jour.
CREATE TRIGGER advance_applications_guard BEFORE INSERT ON advance_applications FOR EACH ROW EXECUTE FUNCTION advance_application_guard();

-- Une avance naît entière et son solde ne change que par imputation.
CREATE FUNCTION customer_advance_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.remaining <> NEW.amount OR NEW.status <> 'open' THEN
      RAISE EXCEPTION 'a new advance is open and entirely available' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.organization_id, NEW.party_id, NEW.amount, NEW.currency, NEW.received_on) IS DISTINCT FROM ROW(OLD.organization_id, OLD.party_id, OLD.amount, OLD.currency, OLD.received_on) THEN
    RAISE EXCEPTION 'the identity and amount of an advance are immutable' USING ERRCODE = '55000';
  END IF;
  IF NEW.remaining <> OLD.remaining AND pg_trigger_depth() < 2 THEN
    RAISE EXCEPTION 'the remaining balance changes only through applications' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;
-- BEFORE insert or update : Une avance naît entière et son solde ne change que par imputation.
CREATE TRIGGER customer_advances_guard BEFORE INSERT OR UPDATE ON customer_advances FOR EACH ROW EXECUTE FUNCTION customer_advance_guard();

-- Imputation d'un avoir : facture visée, même devise, totaux non dépassés.
CREATE FUNCTION credit_note_application_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_note invoices;
  v_invoice invoices;
  v_used numeric;
BEGIN
  SELECT * INTO v_note FROM invoices WHERE id = NEW.credit_note_id AND organization_id = NEW.organization_id FOR UPDATE;
  SELECT * INTO v_invoice FROM invoices WHERE id = NEW.invoice_id AND organization_id = NEW.organization_id FOR UPDATE;
  IF v_note.doc_type <> 'credit_note' OR v_note.status <> 'issued' THEN
    RAISE EXCEPTION 'only an issued credit note can be applied' USING ERRCODE = '23514';
  END IF;
  IF v_invoice.doc_type <> 'invoice' OR v_invoice.status <> 'issued' OR v_invoice.id <> v_note.credited_invoice_id THEN
    RAISE EXCEPTION 'a credit note applies to the invoice it credits' USING ERRCODE = '23514';
  END IF;
  IF v_note.currency <> v_invoice.currency THEN
    RAISE EXCEPTION 'a credit note and its invoice share one currency' USING ERRCODE = '23514';
  END IF;
  SELECT COALESCE(sum(amount_applied), 0) INTO v_used FROM credit_note_applications WHERE credit_note_id = NEW.credit_note_id;
  IF v_used + NEW.amount_applied > v_note.total THEN
    RAISE EXCEPTION 'the application exceeds the credit note total' USING ERRCODE = '23514';
  END IF;
  IF invoice_settled_amount(NEW.invoice_id) + NEW.amount_applied > v_invoice.total THEN
    RAISE EXCEPTION 'the application would exceed the invoice total' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
-- BEFORE insert : Imputation d'un avoir : facture visée, même devise, totaux non dépassés.
CREATE TRIGGER credit_note_applications_guard BEFORE INSERT ON credit_note_applications FOR EACH ROW EXECUTE FUNCTION credit_note_application_guard();

-- Solde et statut affiché des factures. Les règlements en attente ne réduisent pas le solde.
CREATE OR REPLACE VIEW v_invoice_balances AS
SELECT s.*,
  CASE
    WHEN s.status = 'draft' THEN 'draft'
    WHEN s.status = 'cancelled' THEN 'cancelled'
    WHEN s.balance <= 0 THEN 'paid'
    WHEN s.due_date IS NOT NULL AND s.due_date < CURRENT_DATE THEN 'overdue'
    WHEN s.paid_amount > 0 THEN 'partially_paid'
    WHEN s.sent_at IS NOT NULL THEN 'sent'
    ELSE 'issued'
  END AS display_status
FROM (
  SELECT i.id AS invoice_id, i.organization_id, i.number, i.status, i.party_id, i.issue_date, i.due_date, i.sent_at, i.currency, i.total,
    invoice_settled_amount(i.id) AS paid_amount,
    COALESCE(sum(p.applied_amount) FILTER (WHERE p.status = 'pending_confirmation'), 0) AS pending_amount,
    i.total - invoice_settled_amount(i.id) AS balance
  FROM invoices i
  LEFT JOIN invoice_payments p ON p.invoice_id = i.id
  WHERE i.doc_type = 'invoice'
  GROUP BY i.id
) s;

-- Registre du personnel d'une organisation. Données personnelles.
CREATE TABLE employees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  employee_number text NOT NULL CHECK (employee_number ~ '^[A-Za-z0-9._-]{1,30}$'),
  full_name text NOT NULL CHECK (char_length(btrim(full_name)) BETWEEN 2 AND 200),
  position_title text,
  hire_date date NOT NULL,
  end_date date,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, employee_number),
  UNIQUE (id, organization_id),
  CONSTRAINT employees_dates CHECK (end_date IS NULL OR end_date >= hire_date)
);

-- Paies d'une période. Le total et le nombre de salariés doivent correspondre aux lignes pour
-- finaliser. Immuable une fois finalisée.
CREATE TABLE payroll_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  period_start date NOT NULL,
  period_end date NOT NULL,
  status payroll_run_status NOT NULL DEFAULT 'draft',
  currency char(3) NOT NULL REFERENCES currencies (code),
  employee_count integer NOT NULL DEFAULT 0 CHECK (employee_count >= 0),
  gross_total numeric(18,2) NOT NULL DEFAULT 0 CHECK (gross_total >= 0),
  deductions_total numeric(18,2) NOT NULL DEFAULT 0 CHECK (deductions_total >= 0),
  created_by uuid NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  finalized_at timestamptz,
  finalized_by uuid REFERENCES users (id),
  UNIQUE (id, organization_id),
  CONSTRAINT payroll_runs_period CHECK (period_end >= period_start),
  CONSTRAINT payroll_runs_finalized_trace CHECK (status = 'draft' OR status = 'cancelled' OR (finalized_at IS NOT NULL AND finalized_by IS NOT NULL))
);
CREATE UNIQUE INDEX payroll_runs_period_key ON payroll_runs (organization_id, period_start, period_end) WHERE status <> 'cancelled';
-- BEFORE update : Contrôle des transitions d'état de l'entité payroll_run selon state_transitions.
CREATE TRIGGER payroll_runs_transition BEFORE UPDATE ON payroll_runs FOR EACH ROW EXECUTE FUNCTION enforce_state_transition('payroll_run', 'status');

-- Ligne de paie d'un salarié : brut, retenues et net. Les montants sont calculés par le moteur de
-- règles validées, la base ne fait que les garder cohérents.
CREATE TABLE payroll_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  payroll_run_id uuid NOT NULL,
  employee_id uuid NOT NULL,
  gross_amount numeric(18,2) NOT NULL CHECK (gross_amount >= 0),
  deductions_total numeric(18,2) NOT NULL CHECK (deductions_total >= 0),
  net_amount numeric(18,2) NOT NULL CHECK (net_amount >= 0),
  deductions_detail jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(deductions_detail) = 'object' AND pg_column_size(deductions_detail) <= 8192),
  UNIQUE (payroll_run_id, employee_id),
  FOREIGN KEY (payroll_run_id, organization_id) REFERENCES payroll_runs (id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (employee_id, organization_id) REFERENCES employees (id, organization_id),
  CONSTRAINT payroll_lines_net_consistency CHECK (net_amount = gross_amount - deductions_total)
);
CREATE INDEX payroll_lines_employee_idx ON payroll_lines (employee_id);

-- Paie : naissance en brouillon, totaux cohérents pour finaliser, immuabilité.
CREATE FUNCTION payroll_run_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_count integer;
  v_gross numeric;
  v_deductions numeric;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION 'only a draft payroll run can be deleted' USING ERRCODE = '55000';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'draft' THEN
      RAISE EXCEPTION 'a payroll run is created as a draft' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.status <> 'draft' AND (to_jsonb(NEW) - 'status') IS DISTINCT FROM (to_jsonb(OLD) - 'status') THEN
    RAISE EXCEPTION 'a finalized payroll run is immutable' USING ERRCODE = '55000';
  END IF;
  IF OLD.status = 'draft' AND NEW.status = 'finalized' THEN
    SELECT count(*), COALESCE(sum(gross_amount), 0), COALESCE(sum(deductions_total), 0) INTO v_count, v_gross, v_deductions FROM payroll_lines WHERE payroll_run_id = NEW.id;
    IF v_count = 0 THEN
      RAISE EXCEPTION 'a payroll run without lines cannot be finalized' USING ERRCODE = '23514';
    END IF;
    IF v_count <> NEW.employee_count OR v_gross <> NEW.gross_total OR v_deductions <> NEW.deductions_total THEN
      RAISE EXCEPTION 'the run totals do not match its lines' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
-- BEFORE insert or delete or update : Paie : naissance en brouillon, totaux cohérents pour
-- finaliser, immuabilité.
CREATE TRIGGER payroll_runs_guard BEFORE INSERT OR UPDATE OR DELETE ON payroll_runs FOR EACH ROW EXECUTE FUNCTION payroll_run_guard();

-- Une ligne de paie concerne un salarié présent sur la période et une paie en brouillon.
CREATE FUNCTION payroll_line_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_status payroll_run_status;
  v_hire date;
  v_end date;
  v_start date;
  v_stop date;
BEGIN
  SELECT status, period_start, period_end INTO v_status, v_start, v_stop FROM payroll_runs WHERE id = COALESCE(NEW.payroll_run_id, OLD.payroll_run_id);
  IF v_status IS NOT NULL AND v_status <> 'draft' THEN
    RAISE EXCEPTION 'lines of a finalized payroll run are immutable' USING ERRCODE = '55000';
  END IF;
  IF TG_OP <> 'DELETE' THEN
    SELECT hire_date, end_date INTO v_hire, v_end FROM employees WHERE id = NEW.employee_id AND organization_id = NEW.organization_id;
    IF v_hire > v_stop OR (v_end IS NOT NULL AND v_end < v_start) THEN
      RAISE EXCEPTION 'the employee was not employed during the payroll period' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;
-- BEFORE insert or delete or update : Une ligne de paie concerne un salarié présent sur la période
-- et une paie en brouillon.
CREATE TRIGGER payroll_lines_guard BEFORE INSERT OR UPDATE OR DELETE ON payroll_lines FOR EACH ROW EXECUTE FUNCTION payroll_line_guard();

ALTER TABLE tax_calculations ADD COLUMN payroll_run_id uuid;
ALTER TABLE tax_calculations ADD CONSTRAINT tax_calculations_payroll_run_fk FOREIGN KEY (payroll_run_id, organization_id) REFERENCES payroll_runs (id, organization_id);
CREATE INDEX tax_calculations_payroll_run_idx ON tax_calculations (payroll_run_id) WHERE payroll_run_id IS NOT NULL;
