SET LOCAL search_path = public, extensions;

-- Return app-level aggregates only. Tenant identifiers, installation records,
-- event payloads and subscription amounts are deliberately not exposed.
CREATE OR REPLACE FUNCTION get_app_partner_activity(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_user_id IS NULL OR p_user_id IS DISTINCT FROM app_user_id() THEN
    RAISE EXCEPTION 'partner activity is only available to the authenticated account'
      USING ERRCODE = '42501';
  END IF;

  RETURN (
    SELECT jsonb_build_object(
      'period_days', 30,
      'applications', COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'app_id', a.id,
            'app_name', a.name,
            'app_code', a.code,
            'installations', (
              SELECT jsonb_build_object(
                'total', count(*),
                'pending', count(*) FILTER (WHERE i.status = 'pending'),
                'active', count(*) FILTER (WHERE i.status = 'active'),
                'suspended', count(*) FILTER (WHERE i.status = 'suspended'),
                'uninstalled', count(*) FILTER (WHERE i.status = 'uninstalled')
              )
                FROM app_installations i
               WHERE i.app_id = a.id
            ),
            'subscriptions', (
              SELECT jsonb_build_object(
                'total', count(*),
                'pending', count(*) FILTER (WHERE s.status = 'pending'),
                'active', count(*) FILTER (WHERE s.status = 'active'),
                'cancelled', count(*) FILTER (WHERE s.status = 'cancelled'),
                'expired', count(*) FILTER (WHERE s.status = 'expired')
              )
                FROM app_subscriptions s
               WHERE s.app_id = a.id
            ),
            'events_last_30_days', (
              SELECT count(*)
                FROM app_installation_events e
                JOIN app_installations i
                  ON i.id = e.installation_id
                 AND i.organization_id = e.organization_id
               WHERE i.app_id = a.id
                 AND e.occurred_at >= now() - interval '30 days'
            ),
            'recent_activity', COALESCE((
              SELECT jsonb_agg(
                jsonb_build_object(
                  'event_type', activity.event_type,
                  'activity_day', activity.activity_day,
                  'event_count', activity.event_count
                ) ORDER BY activity.activity_day DESC, activity.event_type
              )
                FROM (
                  SELECT e.event_type,
                         date_trunc('day', e.occurred_at) AS activity_day,
                         count(*)::int AS event_count
                    FROM app_installation_events e
                    JOIN app_installations i
                      ON i.id = e.installation_id
                     AND i.organization_id = e.organization_id
                   WHERE i.app_id = a.id
                     AND e.occurred_at >= now() - interval '30 days'
                   GROUP BY e.event_type, date_trunc('day', e.occurred_at)
                   ORDER BY activity_day DESC, e.event_type
                   LIMIT 30
                ) activity
            ), '[]'::jsonb)
          ) ORDER BY a.name, a.id
        ),
        '[]'::jsonb
      )
    )
      FROM app_listings a
      JOIN app_partners p ON p.id = a.partner_id
     WHERE p.account_user_id = p_user_id
       AND p.status = 'active'
  );
END;
$$;

REVOKE ALL ON FUNCTION get_app_partner_activity(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION get_app_partner_activity(uuid) TO guc_app;
