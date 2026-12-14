/** Valeurs de query acceptées par les clients HTTP navigateur et serveur. */
export type QueryValue =
  string | number | boolean | null | undefined | readonly (string | number | boolean)[];

/** Sérialise une query en conservant les tableaux comme paramètres répétés. */
export function appendQuery(path: string, query?: Record<string, QueryValue>): string {
  if (!query) return path;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null) continue;
    for (const item of Array.isArray(value) ? value : [value]) params.append(key, String(item));
  }
  const serialized = params.toString();
  if (!serialized) return path;
  const hashIndex = path.indexOf('#');
  const pathname = hashIndex < 0 ? path : path.slice(0, hashIndex);
  const hash = hashIndex < 0 ? '' : path.slice(hashIndex);
  const separator = pathname.includes('?')
    ? pathname.endsWith('?') || pathname.endsWith('&')
      ? ''
      : '&'
    : '?';
  return `${pathname}${separator}${serialized}${hash}`;
}

/** Construit une URL API ou BFF sans dépendre du runtime serveur/navigateur. */
export function buildApiUrl(
  path: string,
  apiBaseUrl: string,
  query?: Record<string, QueryValue>,
): string {
  const base =
    /^https?:\/\//i.test(path) || path.startsWith('/api/')
      ? path
      : `${apiBaseUrl.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
  return appendQuery(base, query);
}
