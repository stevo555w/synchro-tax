/**
 * Maximum time after server-side expiry during which the refresh endpoint
 * may rotate an otherwise active, non-revoked session.
 */
export const SESSION_REFRESH_GRACE_SECONDS = 7 * 24 * 60 * 60;

export const ALLOW_EXPIRED_SESSION_REFRESH_KEY =
  'auth.allowExpiredSessionRefresh';
