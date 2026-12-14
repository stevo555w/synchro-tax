-- Allow organization creators to read a newly created organization even
-- before its ID has been added to the authenticated tenant context.
SET LOCAL search_path = public, extensions;

CREATE POLICY organizations_creator_read
  ON organizations
  FOR SELECT
  TO guc_app
  USING (created_by = app_user_id());
