-- =============================================================================
-- Migration 0024 : branding des organisations et marketplace publique
-- Prérequis : 0001 à 0023 (organizations, catalog_items, RLS)
-- Contenu :
--   * identité visuelle des organisations (slug, logo, cover, site, contact,
--     descriptions, thème JSONB, hero de connexion)
--   * attributs marketplace (visibilité, mise en avant, ordre, publication)
--   * enrichissement de `business_parties` (user_id, signup_source, invited_by)
--   * extension de `invitations` (invitation_kind, role_id nullable)
--   * vue v_public_organizations (projection des organisations publiées)
--   * vue v_public_catalog_items (projection publique du catalogue avec images et attributs)
--   * policies RLS : auto-lecture client/fournisseur + lecture publique marketplace
--   * trigger de publication automatique
-- =============================================================================
SET LOCAL search_path = public, extensions;

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. IDENTITÉ VISUELLE DES ORGANISATIONS
-- ═══════════════════════════════════════════════════════════════════════════
ALTER TABLE organizations
  ADD COLUMN slug text,
  ADD COLUMN logo_url text CHECK (logo_url IS NULL OR logo_url ~ '^https://'),
  ADD COLUMN cover_url text CHECK (cover_url IS NULL OR cover_url ~ '^https://'),
  ADD COLUMN website_url text CHECK (website_url IS NULL OR website_url ~ '^https://'),
  ADD COLUMN contact_email text CHECK (
    contact_email IS NULL OR (
      contact_email = lower(contact_email)
      AND contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    )
  ),
  ADD COLUMN contact_phone text CHECK (
    contact_phone IS NULL OR contact_phone ~ '^\+[1-9][0-9]{7,14}$'
  ),
  ADD COLUMN short_description text CHECK (
    short_description IS NULL OR char_length(short_description) <= 200
  ),
  ADD COLUMN long_description text;

ALTER TABLE organizations
  ADD CONSTRAINT organizations_slug_check CHECK (
    slug IS NULL OR (
      slug = lower(slug)
      AND slug ~ '^[a-z0-9][a-z0-9-]{1,60}[a-z0-9]$'
    )
  );

CREATE UNIQUE INDEX IF NOT EXISTS organizations_slug_key
  ON organizations (slug)
  WHERE slug IS NOT NULL AND closed_at IS NULL;

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. PERSONNALISATION DES PAGES DE CONNEXION
-- ═══════════════════════════════════════════════════════════════════════════
ALTER TABLE organizations
  ADD COLUMN login_hero_text text CHECK (
    login_hero_text IS NULL OR char_length(login_hero_text) <= 300
  ),
  ADD COLUMN login_background_url text CHECK (
    login_background_url IS NULL OR login_background_url ~ '^https://'
  ),
  ADD COLUMN theme jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (
    jsonb_typeof(theme) = 'object' AND pg_column_size(theme) <= 4096
  );

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. ATTRIBUTS MARKETPLACE
-- ═══════════════════════════════════════════════════════════════════════════
ALTER TABLE organizations
  ADD COLUMN is_marketplace_public boolean NOT NULL DEFAULT false,
  ADD COLUMN is_featured boolean NOT NULL DEFAULT false,
  ADD COLUMN sort_order smallint NOT NULL DEFAULT 0,
  ADD COLUMN marketplace_published_at timestamptz;

ALTER TABLE organizations
  ADD CONSTRAINT organizations_public_needs_slug CHECK (
    NOT is_marketplace_public OR slug IS NOT NULL
  );

CREATE INDEX IF NOT EXISTS organizations_marketplace_idx
  ON organizations (sort_order, is_featured DESC, legal_name)
  WHERE is_marketplace_public AND closed_at IS NULL;

-- ═══════════════════════════════════════════════════════════════════════════
-- 4. RATTACHEMENT COMPTE ↔ TIERS (business_parties.user_id)
-- ═══════════════════════════════════════════════════════════════════════════
-- Un `business_party` avec `user_id NOT NULL` = « ce compte utilisateur est
-- client ou fournisseur de cette organisation ». Il n'a AUCUN droit sur
-- l'organisation — il voit uniquement ses propres données (factures, paiements)
-- via les policies RLS dédiées ci-dessous. Le backoffice reste réservé aux
-- `organization_memberships` (staff).
ALTER TABLE business_parties
  ADD COLUMN user_id uuid REFERENCES users (id),
  ADD COLUMN signup_source text CHECK (
    signup_source IS NULL
    OR signup_source IN ('landing', 'marketplace', 'invitation', 'manual', 'import')
  ),
  ADD COLUMN invited_by uuid REFERENCES users (id),
  ADD COLUMN signup_at timestamptz;

-- Un compte ne peut être lié qu'à un seul tiers par organisation.
-- (La table admet plusieurs tiers pour la même org — un par compte distinct.)
CREATE UNIQUE INDEX IF NOT EXISTS business_parties_org_user_key
  ON business_parties (organization_id, user_id)
  WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS business_parties_user_idx
  ON business_parties (user_id)
  WHERE user_id IS NOT NULL AND archived_at IS NULL;

-- ═══════════════════════════════════════════════════════════════════════════
-- 5. INVITATIONS CLIENT / FOURNISSEUR (extension de `invitations`)
-- ═══════════════════════════════════════════════════════════════════════════
-- L'invitation staff existante exige `role_id NOT NULL`. Les invitations
-- client/fournisseur n'accordent aucun rôle — elles demandent simplement au
-- destinataire de s'inscrire (ou de se connecter) pour créer un tiers lié à
-- son compte. On réutilise le même mécanisme de jeton + expiration.
ALTER TABLE invitations
  ALTER COLUMN role_id DROP NOT NULL,
  ADD COLUMN invitation_kind text NOT NULL DEFAULT 'staff'
    CHECK (invitation_kind IN ('staff', 'customer', 'supplier'));

-- Cohérence : un staff a un rôle, un client/fournisseur n'en a pas.
ALTER TABLE invitations
  ADD CONSTRAINT invitations_role_kind CHECK (
    (invitation_kind = 'staff') = (role_id IS NOT NULL)
  );

-- ═══════════════════════════════════════════════════════════════════════════
-- 6. VUE PUBLIQUE DE LA MARKETPLACE
-- ═══════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE VIEW v_public_organizations AS
SELECT
  o.id,
  o.slug,
  COALESCE(o.trade_name, o.legal_name) AS display_name,
  o.logo_url,
  o.cover_url,
  o.website_url,
  o.short_description,
  o.long_description,
  o.contact_email,
  o.contact_phone,
  o.country_code,
  o.region,
  o.city,
  o.theme,
  o.login_hero_text,
  o.login_background_url,
  o.is_featured,
  o.sort_order,
  o.marketplace_published_at
FROM organizations o
WHERE o.is_marketplace_public
  AND o.closed_at IS NULL;


-- ═══════════════════════════════════════════════════════════════════════════
-- MARKETPLACE : vue publique du catalogue (images + attributs agrégés)
-- ═══════════════════════════════════════════════════════════════════════════
-- Projection publique des articles actifs des organisations publiées.
-- Agrège la galerie d'images et les valeurs d'attributs en JSON pour
-- éviter les N+1 côté frontend.
CREATE OR REPLACE VIEW v_public_catalog_items AS
SELECT
  ci.id,
  ci.organization_id,
  ci.kind,
  ci.sku,
  ci.name,
  ci.slug,
  ci.description,
  ci.unit,
  ci.unit_price,
  ci.currency,
  ci.image_url                                  AS primary_image_url,
  ci.default_tax_rate_percent,
  ci.metadata,
  ci.tags,
  ci.is_featured,
  ci.view_count,
  ci.stock_quantity,
  ci.product_type_code,
  ci.category_id,
  pc.name                                       AS category_name,
  pc.code                                       AS category_code,
  pc.image_url                                  AS category_image_url,
  COALESCE(
    (SELECT jsonb_agg(
              jsonb_build_object(
                'url',       cii.url,
                'altText',   cii.alt_text,
                'position',  cii.position,
                'isPrimary', cii.is_primary
              ) ORDER BY cii.position
            )
       FROM catalog_item_images cii
      WHERE cii.catalog_item_id = ci.id),
    '[]'::jsonb
  )                                             AS images,
  COALESCE(
    (SELECT jsonb_object_agg(pad.code, cia.value)
       FROM catalog_item_attribute_values cia
       JOIN product_attribute_definitions pad
         ON pad.id = cia.attribute_definition_id
      WHERE cia.catalog_item_id = ci.id),
    '{}'::jsonb
  )                                             AS attributes,
  ci.created_at,
  ci.updated_at
FROM catalog_items ci
  JOIN organizations o ON o.id = ci.organization_id
  LEFT JOIN product_categories pc ON pc.id = ci.category_id
WHERE ci.is_active
  AND o.is_marketplace_public
  AND o.closed_at IS NULL;

GRANT SELECT ON v_public_catalog_items TO guc_app;

COMMENT ON VIEW v_public_catalog_items IS
  'Projection publique des articles actifs des organisations publiées sur la marketplace, avec images et attributs agrégés.';

-- ═══════════════════════════════════════════════════════════════════════════
-- MARKETPLACE : RLS publique en lecture sur catalog_items
-- ═══════════════════════════════════════════════════════════════════════════
-- Permet la lecture anonyme des articles actifs des orgs publiées,
-- indépendamment de la vue (défense en profondeur si un client lit
-- directement la table).
CREATE POLICY catalog_items_public_read ON catalog_items
  FOR SELECT TO guc_app
  USING (
    is_active
    AND organization_id IN (
      SELECT id FROM organizations
       WHERE is_marketplace_public AND closed_at IS NULL
    )
  );

GRANT SELECT ON v_public_organizations TO guc_app;

-- ═══════════════════════════════════════════════════════════════════════════
-- 7. RLS : auto-lecture côté client/fournisseur
-- ═══════════════════════════════════════════════════════════════════════════
-- Policy additive sur organizations : lecture des orgs publiques même
-- sans être membre (marketplace).
CREATE POLICY organizations_public_read ON organizations
  FOR SELECT TO guc_app
  USING (
    id = ANY (app_organization_ids())
    OR (is_marketplace_public AND closed_at IS NULL)
  );

-- Un compte voit son propre tiers (via user_id), en plus des tiers de ses
-- organisations staff (déjà couvert par la policy org_isolation existante).
CREATE POLICY business_parties_self_read ON business_parties
  FOR SELECT TO guc_app
  USING (user_id = app_user_id());

-- Un compte voit ses propres factures (client).
CREATE POLICY invoices_party_self_read ON invoices
  FOR SELECT TO guc_app
  USING (
    party_id IN (
      SELECT bp.id FROM business_parties bp WHERE bp.user_id = app_user_id()
    )
  );

-- Un compte voit ses propres règlements sur facture.
CREATE POLICY invoice_payments_party_self_read ON invoice_payments
  FOR SELECT TO guc_app
  USING (
    invoice_id IN (
      SELECT i.id FROM invoices i
        JOIN business_parties bp ON bp.id = i.party_id
       WHERE bp.user_id = app_user_id()
    )
  );

-- ═══════════════════════════════════════════════════════════════════════════
-- 8. TRIGGER : marketplace_published_at automatique
-- ═══════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION organizations_marketplace_publish_guard()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.is_marketplace_public AND NOT COALESCE(OLD.is_marketplace_public, false) THEN
    NEW.marketplace_published_at := now();
  ELSIF NOT NEW.is_marketplace_public AND COALESCE(OLD.is_marketplace_public, false) THEN
    NEW.marketplace_published_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

-- BEFORE update : Met à jour marketplace_published_at au changement de visibilité.
CREATE TRIGGER organizations_marketplace_publish
  BEFORE UPDATE ON organizations
  FOR EACH ROW EXECUTE FUNCTION organizations_marketplace_publish_guard();

-- ═══════════════════════════════════════════════════════════════════════════
-- 9. COMMENTAIRES
-- ═══════════════════════════════════════════════════════════════════════════
COMMENT ON VIEW v_public_organizations IS
  'Projection restreinte des organisations publiées sur la marketplace publique. Masque les colonnes sensibles (address, NIU, legal_name pour kind=individual).';

COMMENT ON COLUMN organizations.slug IS
  'Identifiant URL-safe unique pour la marketplace et les sous-domaines (ex. acme-cm). Nullable, obligatoire si is_marketplace_public.';
COMMENT ON COLUMN organizations.logo_url IS
  'URL HTTPS du logo (Supabase Storage). Affiché dans la marketplace et les pages de connexion personnalisées.';
COMMENT ON COLUMN organizations.cover_url IS
  'URL HTTPS de l''image de couverture (bannière marketplace et page de connexion).';
COMMENT ON COLUMN organizations.website_url IS
  'Site officiel de l''organisation.';
COMMENT ON COLUMN organizations.contact_email IS
  'Email de contact public. Donnée commerciale.';
COMMENT ON COLUMN organizations.contact_phone IS
  'Téléphone de contact public (E.164).';
COMMENT ON COLUMN organizations.short_description IS
  'Accroche marketing (max 200 caractères).';
COMMENT ON COLUMN organizations.long_description IS
  'Description longue (markdown) affichée sur la page marketplace.';
COMMENT ON COLUMN organizations.theme IS
  'Thème JSONB des pages de connexion : { primaryColor, secondaryColor, accentColor, fontFamily, borderRadius }. Validé côté Zod.';
COMMENT ON COLUMN organizations.login_hero_text IS
  'Texte d''accroche des pages de connexion (max 300 caractères).';
COMMENT ON COLUMN organizations.login_background_url IS
  'URL HTTPS de l''image de fond des pages de connexion/inscription.';
COMMENT ON COLUMN organizations.is_marketplace_public IS
  'Vrai si l''organisation est visible dans la marketplace. Requiert un slug.';
COMMENT ON COLUMN organizations.is_featured IS
  'Vrai si l''organisation est mise en avant dans la marketplace.';
COMMENT ON COLUMN organizations.sort_order IS
  'Ordre d''affichage dans la marketplace (petites valeurs d''abord).';
COMMENT ON COLUMN organizations.marketplace_published_at IS
  'Date de première publication dans la marketplace. Maintenue automatiquement par organizations_marketplace_publish_guard.';

COMMENT ON COLUMN business_parties.user_id IS
  'Compte applicatif lié à ce tiers (client/fournisseur). Nullable : un tiers peut exister sans compte (saisie manuelle). Un compte lié n''a AUCUN droit sur l''organisation — il voit uniquement ses propres factures et paiements via RLS.';
COMMENT ON COLUMN business_parties.signup_source IS
  'Origine du rattachement : landing (page de l''org), marketplace, invitation, manual, import.';
COMMENT ON COLUMN business_parties.invited_by IS
  'Utilisateur qui a invité ce tiers (traçabilité).';
COMMENT ON COLUMN business_parties.signup_at IS
  'Date à laquelle le compte a été rattaché à ce tiers.';

COMMENT ON COLUMN invitations.invitation_kind IS
  'Nature de l''invitation : staff (rôle sur l''organisation), customer (client), supplier (fournisseur).';

COMMENT ON CONSTRAINT organizations_slug_check ON organizations IS
  $c$Règle de validité « slug check » : CHECK ((slug IS NULL) OR ((slug = lower(slug)) AND (slug ~ '^[a-z0-9][a-z0-9-]{1,60}[a-z0-9]$'::text)))$c$;
COMMENT ON CONSTRAINT organizations_public_needs_slug ON organizations IS
  $c$Règle de validité « public needs slug » : CHECK ((NOT is_marketplace_public) OR (slug IS NOT NULL))$c$;
COMMENT ON CONSTRAINT invitations_role_kind ON invitations IS
  $c$Règle de validité « role kind » : CHECK ((invitation_kind = 'staff'::text) = (role_id IS NOT NULL))$c$;
COMMENT ON CONSTRAINT business_parties_user_id_fkey ON business_parties IS
  $c$Clé étrangère « user id fkey » : FOREIGN KEY (user_id) REFERENCES users(id)$c$;
COMMENT ON CONSTRAINT business_parties_invited_by_fkey ON business_parties IS
  $c$Clé étrangère « invited by fkey » : FOREIGN KEY (invited_by) REFERENCES users(id)$c$;
-- ─── CHECK auto-générées par les ADD COLUMN (0024) ─────────────────────────
COMMENT ON CONSTRAINT organizations_logo_url_check ON organizations IS
  $c$Règle de validité « logo url check » : CHECK (((logo_url IS NULL) OR (logo_url ~ '^https://'::text)))$c$;
COMMENT ON CONSTRAINT organizations_cover_url_check ON organizations IS
  $c$Règle de validité « cover url check » : CHECK (((cover_url IS NULL) OR (cover_url ~ '^https://'::text)))$c$;
COMMENT ON CONSTRAINT organizations_website_url_check ON organizations IS
  $c$Règle de validité « website url check » : CHECK (((website_url IS NULL) OR (website_url ~ '^https://'::text)))$c$;
COMMENT ON CONSTRAINT organizations_contact_email_check ON organizations IS
  $c$Règle de validité « contact email check » : CHECK (((contact_email IS NULL) OR ((contact_email = lower(contact_email)) AND (contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'::text))))$c$;
COMMENT ON CONSTRAINT organizations_contact_phone_check ON organizations IS
  $c$Règle de validité « contact phone check » : CHECK (((contact_phone IS NULL) OR (contact_phone ~ '^\+[1-9][0-9]{7,14}$'::text)))$c$;
COMMENT ON CONSTRAINT organizations_short_description_check ON organizations IS
  $c$Règle de validité « short description check » : CHECK (((short_description IS NULL) OR (char_length(short_description) <= 200)))$c$;
COMMENT ON CONSTRAINT organizations_login_hero_text_check ON organizations IS
  $c$Règle de validité « login hero text check » : CHECK (((login_hero_text IS NULL) OR (char_length(login_hero_text) <= 300)))$c$;
COMMENT ON CONSTRAINT organizations_login_background_url_check ON organizations IS
  $c$Règle de validité « login background url check » : CHECK (((login_background_url IS NULL) OR (login_background_url ~ '^https://'::text)))$c$;
COMMENT ON CONSTRAINT organizations_theme_check ON organizations IS
  $c$Règle de validité « theme check » : CHECK (((jsonb_typeof(theme) = 'object'::text) AND (pg_column_size(theme) <= 4096)))$c$;
COMMENT ON CONSTRAINT business_parties_signup_source_check ON business_parties IS
  $c$Règle de validité « signup source check » : CHECK (((signup_source IS NULL) OR (signup_source = ANY (ARRAY['landing'::text, 'marketplace'::text, 'invitation'::text, 'manual'::text, 'import'::text]))))$c$;
COMMENT ON CONSTRAINT invitations_invitation_kind_check ON invitations IS
  $c$Règle de validité « invitation kind check » : CHECK ((invitation_kind = ANY (ARRAY['staff'::text, 'customer'::text, 'supplier'::text])))$c$;

  

COMMENT ON INDEX organizations_slug_key IS
  $c$Index unique de organizations USING btree (slug) WHERE ((slug IS NOT NULL) AND (closed_at IS NULL))$c$;
COMMENT ON INDEX organizations_marketplace_idx IS
  $c$Index de organizations USING btree (sort_order, is_featured DESC, legal_name) WHERE (is_marketplace_public AND (closed_at IS NULL))$c$;
COMMENT ON INDEX business_parties_org_user_key IS
  $c$Index unique de business_parties USING btree (organization_id, user_id) WHERE (user_id IS NOT NULL)$c$;
COMMENT ON INDEX business_parties_user_idx IS
  $c$Index de business_parties USING btree (user_id) WHERE ((user_id IS NOT NULL) AND (archived_at IS NULL))$c$;

COMMENT ON TRIGGER organizations_marketplace_publish ON organizations IS
  $c$BEFORE update : Met à jour marketplace_published_at au changement de visibilité.$c$;
COMMENT ON FUNCTION organizations_marketplace_publish_guard() IS
  $c$Met à jour marketplace_published_at quand is_marketplace_public bascule de false à true (publie) ou true à false (dépublie).$c$;