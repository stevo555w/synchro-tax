-- Retour arrière de 0024_organization_marketplace : généré par database/scripts/generate_down.py, ne pas modifier à la main.
SET LOCAL search_path = public, extensions;

DROP TRIGGER IF EXISTS organizations_marketplace_publish ON organizations;
ALTER TABLE invitations DROP CONSTRAINT IF EXISTS invitations_role_kind;
ALTER TABLE organizations DROP CONSTRAINT IF EXISTS organizations_public_needs_slug;
ALTER TABLE organizations DROP CONSTRAINT IF EXISTS organizations_slug_check;
ALTER TABLE invitations DROP COLUMN IF EXISTS invitation_kind CASCADE;
ALTER TABLE business_parties DROP COLUMN IF EXISTS signup_at CASCADE;
ALTER TABLE business_parties DROP COLUMN IF EXISTS invited_by CASCADE;
ALTER TABLE business_parties DROP COLUMN IF EXISTS signup_source CASCADE;
ALTER TABLE business_parties DROP COLUMN IF EXISTS user_id CASCADE;
ALTER TABLE organizations DROP COLUMN IF EXISTS marketplace_published_at CASCADE;
ALTER TABLE organizations DROP COLUMN IF EXISTS sort_order CASCADE;
ALTER TABLE organizations DROP COLUMN IF EXISTS is_featured CASCADE;
ALTER TABLE organizations DROP COLUMN IF EXISTS is_marketplace_public CASCADE;
ALTER TABLE organizations DROP COLUMN IF EXISTS theme CASCADE;
ALTER TABLE organizations DROP COLUMN IF EXISTS login_background_url CASCADE;
ALTER TABLE organizations DROP COLUMN IF EXISTS login_hero_text CASCADE;
ALTER TABLE organizations DROP COLUMN IF EXISTS long_description CASCADE;
ALTER TABLE organizations DROP COLUMN IF EXISTS short_description CASCADE;
ALTER TABLE organizations DROP COLUMN IF EXISTS contact_phone CASCADE;
ALTER TABLE organizations DROP COLUMN IF EXISTS contact_email CASCADE;
ALTER TABLE organizations DROP COLUMN IF EXISTS website_url CASCADE;
ALTER TABLE organizations DROP COLUMN IF EXISTS cover_url CASCADE;
ALTER TABLE organizations DROP COLUMN IF EXISTS logo_url CASCADE;
ALTER TABLE organizations DROP COLUMN IF EXISTS slug CASCADE;
DROP VIEW IF EXISTS v_public_catalog_items CASCADE;
DROP VIEW IF EXISTS v_public_organizations CASCADE;
DROP FUNCTION IF EXISTS organizations_marketplace_publish_guard() CASCADE;

-- Supprimer la vue publique de la marketplace.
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
    ALTER COLUMN role_id SET NOT NULL;
