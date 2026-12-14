-- ═══════════════════════════════════════════════════════════════════════════
-- Provisionnement des secrets d'intégration dans Supabase Vault
-- Prérequis : migration 0025 (store_secret / resolve_secret / delete_secret)
-- Idempotent : skip si le secret_reference existe et pointe vers un secret
--              Vault valide. Remplace les FICTIF_A_REMPLACER avant prod.
-- ═══════════════════════════════════════════════════════════════════════════
SET search_path = public, extensions;

-- ─────────────────────────────────────────────────────────────────────────
-- 1. SendGrid — API key + defaultFrom + webhook verification key
-- ─────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
  v_existing  text;
  v_secret_id uuid;
BEGIN
  SELECT secret_reference INTO v_existing
    FROM public.integration_connections
   WHERE code = 'sendgrid_production';

  IF v_existing IS NULL
     OR v_existing NOT LIKE 'vault://%'
     OR v_existing LIKE 'vault://00000000-0000-4000-8000-00000000000%' THEN
    v_secret_id := public.store_secret(
      '{"apiKey":"SG.FICTIF_A_REMPLACER","defaultFrom":{"email":"no-reply@guc.cm","name":"GUC"},"webhookPublicKey":"FICTIF_A_REMPLACER"}',
      'sendgrid_production_' || substr(gen_random_uuid()::text, 1, 8),
      'SendGrid Production — API key + expéditeur par défaut + clé de vérification webhook'
    );

    UPDATE public.integration_connections
       SET secret_reference = 'vault://' || v_secret_id::text,
           updated_at = now()
     WHERE code = 'sendgrid_production';

    RAISE NOTICE 'sendgrid_production: provisionné → vault://%', v_secret_id;
  ELSE
    RAISE NOTICE 'sendgrid_production: déjà provisionné (%), skip', v_existing;
  END IF;
END $$;

-- ─────────────────────────────────────────────────────────────────────────
-- 2. Resend — API key + defaultFrom
-- ─────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
  v_existing  text;
  v_secret_id uuid;
BEGIN
  SELECT secret_reference INTO v_existing
    FROM public.integration_connections
   WHERE code = 'resend_production';

  IF v_existing IS NULL
     OR v_existing NOT LIKE 'vault://%'
     OR v_existing LIKE 'vault://00000000-0000-4000-8000-00000000000%' THEN
    v_secret_id := public.store_secret(
      '{"apiKey":"re_FICTIF_A_REMPLACER","defaultFrom":{"email":"no-reply@guc.cm","name":"GUC"}}',
      'resend_production_' || substr(gen_random_uuid()::text, 1, 8),
      'Resend Production — API key + expéditeur par défaut'
    );

    UPDATE public.integration_connections
       SET secret_reference = 'vault://' || v_secret_id::text,
           updated_at = now()
     WHERE code = 'resend_production';

    RAISE NOTICE 'resend_production: provisionné → vault://%', v_secret_id;
  ELSE
    RAISE NOTICE 'resend_production: déjà provisionné (%), skip', v_existing;
  END IF;
END $$;

-- ─────────────────────────────────────────────────────────────────────────
-- 3. Mailgun — API key + domain + defaultFrom + webhook signing key
-- ─────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
  v_existing  text;
  v_secret_id uuid;
BEGIN
  SELECT secret_reference INTO v_existing
    FROM public.integration_connections
   WHERE code = 'mailgun_production';

  IF v_existing IS NULL
     OR v_existing NOT LIKE 'vault://%'
     OR v_existing LIKE 'vault://00000000-0000-4000-8000-00000000000%' THEN
    v_secret_id := public.store_secret(
      '{"apiKey":"key-FICTIF_A_REMPLACER","domain":"mg.guc.cm","defaultFrom":{"email":"no-reply@guc.cm","name":"GUC"},"webhookSigningKey":"FICTIF_A_REMPLACER"}',
      'mailgun_production_' || substr(gen_random_uuid()::text, 1, 8),
      'Mailgun Production — API key + domaine + expéditeur + clé signature webhook'
    );

    UPDATE public.integration_connections
       SET secret_reference = 'vault://' || v_secret_id::text,
           updated_at = now()
     WHERE code = 'mailgun_production';

    RAISE NOTICE 'mailgun_production: provisionné → vault://%', v_secret_id;
  ELSE
    RAISE NOTICE 'mailgun_production: déjà provisionné (%), skip', v_existing;
  END IF;
END $$;

-- ─────────────────────────────────────────────────────────────────────────
-- 4. Africa's Talking — username + apiKey + senderId
-- ─────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
  v_existing  text;
  v_secret_id uuid;
BEGIN
  SELECT secret_reference INTO v_existing
    FROM public.integration_connections
   WHERE code = 'africas_talking_production';

  IF v_existing IS NULL
     OR v_existing NOT LIKE 'vault://%'
     OR v_existing LIKE 'vault://00000000-0000-4000-8000-00000000000%' THEN
    v_secret_id := public.store_secret(
      '{"username":"guc","apiKey":"atsk_FICTIF_A_REMPLACER","senderId":"GUC"}',
      'africas_talking_production_' || substr(gen_random_uuid()::text, 1, 8),
      'Africa''s Talking Production — username + API key + sender ID SMS'
    );

    UPDATE public.integration_connections
       SET secret_reference = 'vault://' || v_secret_id::text,
           updated_at = now()
     WHERE code = 'africas_talking_production';

    RAISE NOTICE 'africas_talking_production: provisionné → vault://%', v_secret_id;
  ELSE
    RAISE NOTICE 'africas_talking_production: déjà provisionné (%), skip', v_existing;
  END IF;
END $$;

-- ─────────────────────────────────────────────────────────────────────────
-- 5. Twilio — accountSid + authToken + fromNumber
-- ─────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
  v_existing  text;
  v_secret_id uuid;
BEGIN
  SELECT secret_reference INTO v_existing
    FROM public.integration_connections
   WHERE code = 'twilio_production';

  IF v_existing IS NULL
     OR v_existing NOT LIKE 'vault://%'
     OR v_existing LIKE 'vault://00000000-0000-4000-8000-00000000000%' THEN
    v_secret_id := public.store_secret(
      '{"accountSid":"AC_FICTIF_A_REMPLACER","authToken":"FICTIF_A_REMPLACER","fromNumber":"+237600000000"}',
      'twilio_production_' || substr(gen_random_uuid()::text, 1, 8),
      'Twilio Production — Account SID + auth token + numéro expéditeur E.164'
    );

    UPDATE public.integration_connections
       SET secret_reference = 'vault://' || v_secret_id::text,
           updated_at = now()
     WHERE code = 'twilio_production';

    RAISE NOTICE 'twilio_production: provisionné → vault://%', v_secret_id;
  ELSE
    RAISE NOTICE 'twilio_production: déjà provisionné (%), skip', v_existing;
  END IF;
END $$;

-- ─────────────────────────────────────────────────────────────────────────
-- 6. OpenExchangeRates — appId
-- ─────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
  v_existing  text;
  v_secret_id uuid;
BEGIN
  SELECT secret_reference INTO v_existing
    FROM public.integration_connections
   WHERE code = 'openexchange_production';

  IF v_existing IS NULL
     OR v_existing NOT LIKE 'vault://%'
     OR v_existing LIKE 'vault://00000000-0000-4000-8000-00000000000%' THEN
    v_secret_id := public.store_secret(
      '{"appId":"FICTIF_A_REMPLACER"}',
      'openexchange_production_' || substr(gen_random_uuid()::text, 1, 8),
      'OpenExchangeRates Production — appId API FX'
    );

    UPDATE public.integration_connections
       SET secret_reference = 'vault://' || v_secret_id::text,
           updated_at = now()
     WHERE code = 'openexchange_production';

    RAISE NOTICE 'openexchange_production: provisionné → vault://%', v_secret_id;
  ELSE
    RAISE NOTICE 'openexchange_production: déjà provisionné (%), skip', v_existing;
  END IF;
END $$;

-- ─────────────────────────────────────────────────────────────────────────
-- 7. VÉRIFICATION — n'affiche jamais les valeurs, uniquement les références
-- ─────────────────────────────────────────────────────────────────────────
SELECT
  c.code                AS connection,
  c.secret_reference    AS vault_ref,
  CASE
    WHEN c.secret_reference IS NULL
      THEN 'MISSING'
    WHEN c.secret_reference LIKE 'vault://00000000-0000-4000-8000-%'
      THEN 'FAKE_UUID — re-run block for this connection'
    WHEN c.secret_reference LIKE 'vault://%'
      THEN 'OK'
    ELSE 'INVALID'
  END                   AS status
FROM public.integration_connections c
WHERE c.code IN (
  'sendgrid_production',
  'resend_production',
  'mailgun_production',
  'africas_talking_production',
  'twilio_production',
  'ecb_production',
  'openexchange_production'
)
ORDER BY c.code;