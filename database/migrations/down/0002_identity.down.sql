-- Retour arrière de 0002_identity : généré par database/scripts/generate_down.py, ne pas modifier à la main.
SET LOCAL search_path = public, extensions;

DROP TRIGGER IF EXISTS user_consents_append_only ON user_consents;
DROP TRIGGER IF EXISTS users_set_updated_at ON users;
DROP INDEX IF EXISTS user_sessions_expiry_idx;
DROP INDEX IF EXISTS user_sessions_live_idx;
DROP INDEX IF EXISTS verification_challenges_active_idx;
DROP INDEX IF EXISTS users_phone_key;
DROP INDEX IF EXISTS users_email_key;
DROP TABLE IF EXISTS user_identity_providers CASCADE;
DROP TABLE IF EXISTS user_sessions CASCADE;
DROP TABLE IF EXISTS verification_challenges CASCADE;
DROP TABLE IF EXISTS user_consents CASCADE;
DROP TABLE IF EXISTS users CASCADE;
