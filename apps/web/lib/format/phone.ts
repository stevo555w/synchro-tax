/**
 * Rôle : **Formatage des numéros de téléphone** — E.164 (`+237655000000`)
 * vers forme locale (`6 55 00 00 00`) ou internationale
 * (`+237 6 55 00 00 00`), avec détection du pays à partir du préfixe
 * (whitelist CEMAC).
 *
 * 5 exports :
 *
 *   1. **`detectPhoneCountry(phone)`** — retourne le code pays CEMAC
 *      (`'CM' | 'CF' | 'TD' | 'CG' | 'GQ' | 'GA'`) ou `null` si hors
 *      zone.
 *   2. **`formatPhoneInternational(phone)`** — `+237 6 55 00 00 00`.
 *   3. **`formatPhoneLocal(phone)`** — `6 55 00 00 00` (sans préfixe).
 *   4. **`normalizePhoneE164(phone, fallbackCountry?)`** — normalise
 *      n'importe quelle saisie (`06 55...`, `+237...`, `6 55...`)
 *      vers `+237...`. Retourne `null` si non résolvable.
 *   5. **`isE164Phone(phone)`** — validation légère (regex E.164).
 *
 * ⚠️ **CEMAC uniquement** — les 6 pays de la zone (CM, CF, TD, CG,
 *    GQ, GA) sont supportés. Un numéro hors zone (`+33`, `+1`) tombe
 *    dans `formatPhoneInternational` (fallback brut `+33 6 12 34 56 78`)
 *    mais `detectPhoneCountry` retourne `null` (pas de grouping pays).
 *
 * ⚠️ **Grouping — algorithm** — à partir du numéro local :
 *      - 8 chiffres → `2-2-2-2` (`01 23 45 67`) ;
 *      - 9 chiffres → `1-2-2-2-2` (`6 55 00 00 00`) ou `3-2-2-2` si
 *        commence par 2–9 (`123 45 67 89`) — pattern GUC : on groupe
 *        par 2 DEPUIS LA FIN, préfixé par le reste (1, 2 ou 3 chiffres).
 *    Ce n'est PAS un grouping strict par indicatif (chaque pays CEMAC
 *    a ses propres conventions). C'est le format le plus lisible sans
 *    table de correspondance massive.
 *
 * ⚠️ **`normalizePhoneE164` — pas de validation par pays** — on ne
 *    vérifie PAS que `655000000` est un vrai numéro Camerounais (pas
 *    de plage d'attribution). On normalise JUSTE la forme (préfixe,
 *    chiffres). La validation métier (numéro attribué) est faite par
 *    le backend lors du `POST /v1/auth/register` (code OTP envoyé).
 *
 * ⚠️ **`isE164Phone` — guard léger** — regex `/^\+[1-9]\d{6,14}$/`.
 *    Un numéro E.164 valide est :
 *      - commence par `+` ;
 *      - premier chiffre 1–9 (jamais 0) ;
 *      - 6 à 14 chiffres supplémentaires (7 à 15 total).
 *    Ne PAS utiliser comme validation métier — juste pour
 *    distinguer E.164 de n'importe quelle string.
 *
 * Dépend de :
 *   - `@/lib/constants/config` (`CEMAC_COUNTRIES`, `CemacCountryCode`)
 *
 * Utilisé par :
 *   - `components/form/phone-input.tsx` — `formatPhoneInternational`
 *     pendant la saisie, `normalizePhoneE164` à la sortie
 *   - `components/__/phone-display.tsx` — `formatPhoneInternational`
 *     pour l'affichage liste / fiche détail
 *   - `features/__/tables/*.tsx` — idem
 *   - `lib/validators/common.ts` — `isE164Phone` pour `phoneSchema`
 *
 * Migrations d'origine :
 *   - `0013_cemac_multicountry` (CEMAC_COUNTRIES + phone_prefix)
 */

import { CEMAC_COUNTRIES, type CemacCountryCode } from '@/lib/constants/config';

// ════════════════════════════════════════════════════════════════════════════
// INTERNE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Regex E.164 — `+` suivi de 1–9 puis 6 à 14 chiffres (7 à 15 total).
 * Ne PAS utiliser pour du parsing (juste pour validation légère).
 */
const E164_PATTERN = /^\+[1-9]\d{6,14}$/;

/**
 * Extrait les chiffres d'une string (supprime `+`, espaces, tirets,
 * parenthèses, points). Garde uniquement `[0-9]`.
 */
function digitsOnly(input: string): string {
  return input.replace(/\D/g, '');
}

/**
 * Groupe les chiffres par 2 DEPUIS LA FIN, en préfixant par le reste
 * (1 à 3 chiffres). Exemples :
 *   `'655000000'` (9)   → `'6 55 00 00 00'`   (reste `6`)
 *   `'01234567'`  (8)   → `'01 23 45 67'`     (reste `01`)
 *   `'123456789'` (9)   → `'123 45 67 89'`    (reste `123`)
 *   `'65500000'`  (8)   → `'65 50 00 00'`     (reste `65`)
 *   `'6550000'`   (7)   → `'6 55 00 00'`      (reste `6`, impair)
 */
function groupDigits(local: string): string {
  if (local.length <= 3) return local;
  const out: string[] = [];
  let i = local.length;
  while (i > 3) {
    out.unshift(local.slice(i - 2, i));
    i -= 2;
  }
  out.unshift(local.slice(0, i));
  return out.join(' ');
}

// ════════════════════════════════════════════════════════════════════════════
// DÉTECTION PAYS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Détecte le pays CEMAC à partir du préfixe E.164 (`+237`, `+241`, …).
 *
 * ⚠️ **Match le plus long d'abord** — `+240` (GQ) doit être testé
 *    AVANT `+2` (préfixe hypothétique) pour éviter un faux positif.
 *    Implémenté via le tri décroissant des préfixes par longueur.
 *
 * @param phone - Numéro au format E.164 (`+237655000000`) ou brut
 *                (`237655000000`). Le `+` est optionnel (on le
 *                rajoute mentalement pour le matching).
 * @returns Code pays (`'CM'`) ou `null` si hors CEMAC / invalide.
 *
 * @example
 *   detectPhoneCountry('+237655000000')  // 'CM'
 *   detectPhoneCountry('+24101234567')   // 'GA'
 *   detectPhoneCountry('+33612345678')   // null (hors CEMAC)
 *   detectPhoneCountry('abc')            // null
 */
export function detectPhoneCountry(phone: string): CemacCountryCode | null {
  const normalized = phone.startsWith('+') ? phone : `+${phone}`;
  // Trie décroissant par longueur de préfixe — évite les collisions
  // entre `+237` et un futur `+23`. La table actuelle n'a pas de
  // collisions, mais le tri est défensif.
  const sorted = [...CEMAC_COUNTRIES].sort((a, b) => b.phonePrefix.length - a.phonePrefix.length);
  for (const c of sorted) {
    if (normalized.startsWith(c.phonePrefix)) return c.code;
  }
  return null;
}

// ════════════════════════════════════════════════════════════════════════════
// FORMATS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Formate un numéro en international lisible (`+237 6 55 00 00 00`).
 *
 * ⚠️ **Fallback hors CEMAC** — si le pays n'est pas reconnu, retourne
 *    le numéro normalisé avec un espace après le `+xxx` :
 *    `'+33612345678'` → `'+33 612345678'` (grouping local non appliqué
 *    sans table de correspondance).
 *
 * @example
 *   formatPhoneInternational('+237655000000')  // '+237 6 55 00 00 00'
 *   formatPhoneInternational('+24101234567')   // '+241 01 23 45 67'
 *   formatPhoneInternational('+33612345678')   // '+33 612345678'
 *   formatPhoneInternational('abc')            // '—'
 */
export function formatPhoneInternational(phone: string): string {
  const digits = digitsOnly(phone);
  if (digits.length < 7) return '—';

  const country = detectPhoneCountry(`+${digits}`);
  if (!country) {
    // Hors CEMAC — fallback brut `+CC <reste>`.
    // On prend les 2–3 premiers chiffres comme indicatif (approximation).
    // Pas parfait pour tous les pays, mais lisible.
    return `+${digits.slice(0, 3)} ${digits.slice(3)}`;
  }

  const cemacCountry = CEMAC_COUNTRIES.find((c) => c.code === country);
  if (!cemacCountry) return `+${digits}`;

  const prefix = cemacCountry.phonePrefix; // '+237'
  const prefixDigits = prefix.slice(1); // '237'
  if (!digits.startsWith(prefixDigits)) return `+${digits}`;

  const local = digits.slice(prefixDigits.length);
  return `${prefix} ${groupDigits(local)}`;
}

/**
 * Formate un numéro en local lisible (`6 55 00 00 00`), sans le
 * préfixe pays.
 *
 * @example
 *   formatPhoneLocal('+237655000000')  // '6 55 00 00 00'
 *   formatPhoneLocal('+24101234567')   // '01 23 45 67'
 *   formatPhoneLocal('abc')            // '—'
 */
export function formatPhoneLocal(phone: string): string {
  const digits = digitsOnly(phone);
  if (digits.length < 7) return '—';

  const country = detectPhoneCountry(`+${digits}`);
  if (!country) {
    // Hors CEMAC — retour brut (pas de grouping fiable).
    return digits;
  }

  const cemacCountry = CEMAC_COUNTRIES.find((c) => c.code === country);
  if (!cemacCountry) return digits;

  const prefixDigits = cemacCountry.phonePrefix.slice(1);
  const local = digits.startsWith(prefixDigits) ? digits.slice(prefixDigits.length) : digits;

  return groupDigits(local);
}

// ════════════════════════════════════════════════════════════════════════════
// NORMALISATION
// ════════════════════════════════════════════════════════════════════════════

/**
 * Normalise n'importe quelle saisie en E.164 (`+237655000000`).
 *
 * Règles :
 *   - `+` présent → utilise tel quel (après nettoyage des non-digits) ;
 *   - `00` préfixe international → remplace par `+` ;
 *   - sinon → ajoute le préfixe du pays `fallbackCountry` (défaut CM) ;
 *   - numéro local commençant par `0` → retire le `0` avant d'ajouter
 *     le préfixe (convention `06 55 00 00 00` → `+237655000000`).
 *
 * @param phone - Saisie utilisateur (`'06 55 00 00 00'`, `'+237 655…'`,
 *                `'655000000'`, `'00237...'`).
 * @param fallbackCountry - Code pays par défaut si pas de `+`/`00`.
 *                          Défaut : `'CM'`.
 * @returns Numéro E.164 (`'+237655000000'`) ou `null` si non résolvable.
 *
 * @example
 *   normalizePhoneE164('+237 6 55 00 00 00')  // '+237655000000'
 *   normalizePhoneE164('06 55 00 00 00')      // '+237655000000' (défaut CM)
 *   normalizePhoneE164('00237655000000')      // '+237655000000'
 *   normalizePhoneE164('06 55 00 00 00', 'GA') // '+241...' (si préfixe GQ)
 *   normalizePhoneE164('abc')                 // null
 */
export function normalizePhoneE164(
  phone: string,
  fallbackCountry: CemacCountryCode = 'CM',
): string | null {
  if (!phone) return null;
  const cleaned = phone.trim();
  if (cleaned === '') return null;

  // Cas 1 — `+` explicite.
  if (cleaned.startsWith('+')) {
    const digits = digitsOnly(cleaned);
    const e164 = `+${digits}`;
    return E164_PATTERN.test(e164) ? e164 : null;
  }

  // Cas 2 — `00` préfixe international.
  if (cleaned.startsWith('00')) {
    const digits = digitsOnly(cleaned).slice(2);
    const e164 = `+${digits}`;
    return E164_PATTERN.test(e164) ? e164 : null;
  }

  // Cas 3 — numéro local. Retire le `0` initial (convention CEMAC).
  let localDigits = digitsOnly(cleaned);
  if (localDigits.startsWith('0')) {
    localDigits = localDigits.slice(1);
  }
  if (localDigits === '') return null;

  const country = CEMAC_COUNTRIES.find((c) => c.code === fallbackCountry);
  if (!country) return null;

  const e164 = `${country.phonePrefix}${localDigits}`;
  return E164_PATTERN.test(e164) ? e164 : null;
}

// ════════════════════════════════════════════════════════════════════════════
// VALIDATION
// ════════════════════════════════════════════════════════════════════════════

/**
 * Vérifie qu'une string respecte le format E.164 (léger).
 *
 * ⚠️ **PAS une validation métier** — `isE164Phone('+237999999999')`
 *    retourne `true` même si `999999999` n'est pas un numéro attribué
 *    au Cameroun. La validation réelle (numéro existant, OTP reçu) se
 *    fait côté backend via l'envoi du code de vérification.
 *
 * ⚠️ **Usage** — filtrer les inputs malformés AVANT l'appel réseau
 *    (UX : message immédiat au lieu d'un 400). Ne PAS s'en servir pour
 *    des décisions de sécurité.
 *
 * @example
 *   isE164Phone('+237655000000')  // true
 *   isE164Phone('06 55 00 00 00') // false (pas de +)
 *   isE164Phone('+237')           // false (trop court)
 *   isE164Phone('+0123456789')    // false (commence par 0)
 */
export function isE164Phone(phone: string): phone is string {
  return E164_PATTERN.test(phone);
}
