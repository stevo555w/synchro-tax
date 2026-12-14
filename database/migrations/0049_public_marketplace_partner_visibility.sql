-- Public marketplace queries may confirm that a publisher is active only
-- when it has a public application that is currently published. The API
-- still projects only public app listing fields; direct anon/authenticated
-- database access to app_partners remains revoked.
CREATE POLICY app_partners_public_marketplace_read
  ON app_partners FOR SELECT TO guc_app
  USING (
    status = 'active'
    AND EXISTS (
      SELECT 1
        FROM app_listings a
       WHERE a.partner_id = app_partners.id
         AND a.visibility = 'public'
         AND a.status = 'published'
    )
  );
