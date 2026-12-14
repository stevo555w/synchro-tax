/**
 * Rôle : Extrait un nom de navigateur et de système d'exploitation
 * affichable depuis le User-Agent HTTP. Cette valeur est informative,
 * contrôlée par le client et ne doit pas servir de preuve de sécurité.
 */

const BROWSER_PATTERNS: ReadonlyArray<readonly [RegExp, string]> = [
  [/(?:edg|edge)\/([\d.]+)/i, 'Microsoft Edge'],
  [/(?:opr|opera)\/([\d.]+)/i, 'Opera'],
  [/samsungbrowser\/([\d.]+)/i, 'Samsung Internet'],
  [/(?:firefox|fxios)\/([\d.]+)/i, 'Firefox'],
  [/(?:chrome|crios)\/([\d.]+)/i, 'Google Chrome'],
  [/version\/([\d.]+).*safari/i, 'Safari'],
];

const OS_PATTERNS: ReadonlyArray<readonly [RegExp, string]> = [
  [/(?:iphone|ipad|ipod).*os ([\d_]+)/i, 'iOS'],
  [/android(?:[\s/;-]+([\d.]+))?/i, 'Android'],
  [/windows nt 10/i, 'Windows 10/11'],
  [/windows nt 6\.3/i, 'Windows 8.1'],
  [/windows nt 6\.2/i, 'Windows 8'],
  [/windows nt 6\.1/i, 'Windows 7'],
  [/(?:macintosh|mac os x)/i, 'macOS'],
  [/linux/i, 'Linux'],
];

/**
 * Limite le User-Agent à la taille acceptée par `user_sessions`.
 *
 * @param userAgent Valeur d'en-tête brute, potentiellement absente.
 * @returns Au plus 512 caractères Unicode, ou `null`.
 */
export function truncateUserAgent(userAgent: string | null): string | null {
  if (!userAgent) return null;
  return Array.from(userAgent).slice(0, 512).join('');
}

/**
 * Retourne une description courte telle que « Google Chrome 131 on Linux ».
 * Retourne `null` si le navigateur n'est pas identifiable.
 */
export function describeUserAgent(userAgent: string | null): string | null {
  if (!userAgent) return null;

  const browser = BROWSER_PATTERNS.find(([pattern]) => pattern.test(userAgent));
  if (!browser) return null;

  const browserMatch = userAgent.match(browser[0]);
  const browserVersion = browserMatch?.[1]?.split('.')[0];
  const os = OS_PATTERNS.find(([pattern]) => pattern.test(userAgent));
  const osName = os?.[1];

  return [
    browser[1],
    browserVersion ? `${browserVersion}` : undefined,
    osName ? `on ${osName}` : undefined,
  ]
    .filter(Boolean)
    .join(' ');
}
