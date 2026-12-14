/**
 * Rôle : **Manipulation OKLCH côté client** — parse `#rrggbb` → OKLCH,
 * formatte `oklch(L C H [/ alpha])`. Utilisé par
 * `deriveOrganizationThemeVars()` pour dériver la palette complète du
 * thème d'une organisation à partir de ses couleurs brutes.
 *
 * OKLCH est l'espace colorimétrique du design system (déclaré dans
 * `packages/ui/src/styles/globals.css`) :
 *   - `L` — lightness perceptuelle (0 = noir, 1 = blanc) ;
 *   - `C` — chroma (0 = gris, ~0.13 = couleur moyenne saturée,
 *     ~0.30+ = neon) ;
 *   - `H` — hue en degrés (0-360).
 *
 * ⚠️ **Pourquoi OKLCH et pas HSL** — en HSL, `hsl(0, 90%, 50%)` (rouge)
 *    et `hsl(220, 90%, 50%)` (bleu) ont la même "lightness" théorique
 *    mais des luminances WCAG très différentes (le bleu pur est ~0.07
 *    de luminance, le rouge ~0.21). Résultat : impossible de dériver
 *    un foreground équilibré par hue sans casser le contraste. OKLCH
 *    normalise la perception — un L=0.55 est perçu "mid-tone" quel
 *    que soit le hue.
 *
 * ⚠️ **Conversion précisément calibrée** — les coefficients matriciels
 *    (Björn Ottosson, 2020) sont exacts au 4ᵉ chiffre significatif.
 *    Une erreur de 0.001 sur `L` = ~2 % de luminance perçue =
 *    contraste WCAG décalé d'environ 0.1. On garde les valeurs
 *    originales.
 *
 * ⚠️ **Pas de dépendance externe** — `culori`, `colorjs.io`, `chroma-js`
 *    ajouteraient 30-80 kB au bundle client. L'implémentation
 *    inline (60 lignes) est exacte, testable, et zéro-dépendance.
 *
 * Dépend de : rien (pur TypeScript).
 *
 * Utilisé par :
 *   - `apps/web/lib/utils/organization-theme.ts`
 */

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Représentation OKLCH d'une couleur.
 *
 *   - `L` : lightness perceptuelle, `[0, 1]`.
 *   - `C` : chroma, `[0, ~0.37]` en pratique pour les sRGB (les hues
 *     très saturés comme le vert pur atteignent 0.30).
 *   - `H` : hue en degrés, `[0, 360)`.
 */
export interface Oklch {
  l: number;
  c: number;
  h: number;
}

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Seuil de détection d'une couleur "achromatique" (gris, noir, blanc).
 *
 * ⚠️ **0.015** — en dessous, la conversion OKLCH retourne un hue
 *    stable mais **arbitraire** (Math.atan2 de deux nombres proches
 *    de 0). Un `#000000` pur donne H=0 mais ce n'est pas "rouge".
 *    Utiliser ce seuil avant de considérer un hue comme significatif.
 */
export const ACHROMATIC_CHROMA_THRESHOLD = 0.015;

// ════════════════════════════════════════════════════════════════════════════
// PARSING
// ════════════════════════════════════════════════════════════════════════════

/**
 * Convertit un canal sRGB (0-255) en sRGB linéaire (0-1).
 *
 * ⚠️ **Non-optionnel** — la transformation linéaire est OBLIGATOIRE
 *    pour la conversion sRGB → OKLab. Sauter cette étape produit des
 *    couleurs ~10-20 % plus saturées que la réalité.
 */
function srgbChannelToLinear(channel: number): number {
  const normalized = channel / 255;
  return normalized <= 0.04045 ? normalized / 12.92 : Math.pow((normalized + 0.055) / 1.055, 2.4);
}

/**
 * Parse une chaîne hex `#rrggbb` ou `#rgb` en tuple RGB 0-255.
 *
 * @returns `null` si la chaîne n'est pas un hex valide.
 */
function parseHexToRgb(hex: string): [number, number, number] | null {
  const cleaned = hex.trim().replace(/^#/, '');
  const expanded =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned;

  if (!/^[0-9a-f]{6}$/i.test(expanded)) return null;

  const num = parseInt(expanded, 16);
  return [(num >> 16) & 0xff, (num >> 8) & 0xff, num & 0xff];
}

/**
 * Convertit un hex `#rrggbb` en OKLCH.
 *
 * @returns `null` si le hex est invalide (le caller décide du fallback).
 *
 * @example
 *   hexToOklch('#511414')   // → { l: 0.34, c: 0.12, h: 22 }
 *   hexToOklch('#2878b8')   // → { l: 0.55, c: 0.13, h: 245 }
 *   hexToOklch('#000000')   // → { l: 0, c: 0, h: 0 }
 *   hexToOklch('garbage')   // → null
 */
export function hexToOklch(hex: string): Oklch | null {
  const rgb = parseHexToRgb(hex);
  if (!rgb) return null;

  const [r, g, b] = rgb.map(srgbChannelToLinear) as [number, number, number];

  // Linear sRGB → LMS (matrice OKLab)
  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;

  // Cube root (compression non-linéaire)
  const lCube = Math.cbrt(l);
  const mCube = Math.cbrt(m);
  const sCube = Math.cbrt(s);

  // LMS' → OKLab
  const okL = 0.2104542553 * lCube + 0.793617785 * mCube - 0.0040720468 * sCube;
  const okA = 1.9779984951 * lCube - 2.428592205 * mCube + 0.4505937099 * sCube;
  const okB = 0.0259040371 * lCube + 0.7827717662 * mCube - 0.808675766 * sCube;

  // OKLab → OKLCH (polaire)
  const chroma = Math.sqrt(okA * okA + okB * okB);
  const hue = (Math.atan2(okB, okA) * 180) / Math.PI;

  return {
    l: okL,
    c: chroma,
    h: hue < 0 ? hue + 360 : hue,
  };
}

// ════════════════════════════════════════════════════════════════════════════
// FORMATTING
// ════════════════════════════════════════════════════════════════════════════

/**
 * Formate une couleur OKLCH en chaîne CSS `oklch(L C H)` ou
 * `oklch(L C H / alpha%)`.
 *
 * @param oklch        Tuple OKLCH.
 * @param alphaPercent Optionnel — opacité 0-100 (sans le `%`).
 *
 * @example
 *   oklchToCss({ l: 0.55, c: 0.13, h: 245 })       // 'oklch(0.5500 0.1300 245.00)'
 *   oklchToCss({ l: 0.96, c: 0.015, h: 245 }, 16)  // 'oklch(0.9600 0.0150 245.00 / 16%)'
 */
export function oklchToCss(oklch: Oklch, alphaPercent?: number): string {
  const alphaSuffix = alphaPercent !== undefined ? ` / ${alphaPercent.toFixed(0)}%` : '';
  return `oklch(${oklch.l.toFixed(4)} ${oklch.c.toFixed(4)} ${oklch.h.toFixed(2)}${alphaSuffix})`;
}

/**
 * Convertit une couleur OKLCH en hexadécimal sRGB, avec écrêtage des
 * canaux hors gamut. La conversion sert aux palettes éditables envoyées
 * ensuite au contrat de thème, qui attend des couleurs hexadécimales.
 *
 * @param color Couleur OKLCH à convertir.
 * @returns Une couleur hexadécimale `#RRGGBB`.
 */
export function oklchToHex(color: Oklch): string {
  const radians = (color.h * Math.PI) / 180;
  const a = color.c * Math.cos(radians);
  const b = color.c * Math.sin(radians);
  const l = color.l + 0.3963377774 * a + 0.2158037573 * b;
  const m = color.l - 0.1055613458 * a - 0.0638541728 * b;
  const s = color.l - 0.0894841775 * a - 1.291485548 * b;
  const l3 = l * l * l;
  const m3 = m * m * m;
  const s3 = s * s * s;

  const linearRgb = [
    4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
    -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
    -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3,
  ];

  const hexChannels = linearRgb.map((channel) => {
    const srgb =
      channel <= 0.0031308 ? channel * 12.92 : 1.055 * Math.pow(channel, 1 / 2.4) - 0.055;
    return Math.round(clamp(srgb, 0, 1) * 255)
      .toString(16)
      .padStart(2, '0');
  });

  return `#${hexChannels.join('').toUpperCase()}`;
}

// ════════════════════════════════════════════════════════════════════════════
// UTILITAIRES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Clampe une valeur numérique dans `[min, max]`.
 */
export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Vérifie qu'une couleur OKLCH est "chromatique" — c'est-à-dire qu'elle
 * a un hue **significatif** (pas gris, pas noir, pas blanc).
 *
 * ⚠️ **Utiliser avant tout usage du hue** — un `#000000` retourne
 *    `{ l: 0, c: 0, h: 0 }` mais le `h=0` est ARBITRAIRE (Math.atan2
 *    de (0, 0)). L'utiliser comme hue de marque donnerait un thème
 *    rouge involontaire. `isChromatic()` retourne `false` pour ces cas.
 */
export function isChromatic(oklch: Oklch | null | undefined): oklch is Oklch {
  return (
    oklch !== null &&
    oklch !== undefined &&
    Number.isFinite(oklch.c) &&
    oklch.c >= ACHROMATIC_CHROMA_THRESHOLD
  );
}
