import type { AdminUserSessionDeviceClass } from './table/types';

export type AdminUserSessionBrowser =
  'brave' | 'chrome' | 'edge' | 'firefox' | 'opera' | 'safari' | 'samsung' | 'unknown';

export type AdminUserSessionOperatingSystem =
  'android' | 'chromeOs' | 'ios' | 'linux' | 'macos' | 'unknown' | 'windows';

export interface UserAgentSummary {
  browser: AdminUserSessionBrowser;
  operatingSystem: AdminUserSessionOperatingSystem;
  device: AdminUserSessionDeviceClass;
}

/**
 * Interprète le User-Agent à titre indicatif pour les vues d'administration.
 * La valeur vient du client et ne constitue jamais une preuve de sécurité.
 *
 * @param userAgent Valeur brute du navigateur, potentiellement absente.
 * @returns Famille de navigateur, système et appareil détectée.
 */
export function summarizeUserAgent(userAgent: string | null | undefined): UserAgentSummary {
  const value = userAgent?.toLowerCase() ?? '';

  const browser: AdminUserSessionBrowser = /edg(e|a|ios)?\//.test(value)
    ? 'edge'
    : value.includes('opr/') || value.includes('opera')
      ? 'opera'
      : value.includes('brave')
        ? 'brave'
        : value.includes('samsungbrowser')
          ? 'samsung'
          : value.includes('firefox') || value.includes('fxios')
            ? 'firefox'
            : value.includes('chrome') || value.includes('crios')
              ? 'chrome'
              : value.includes('safari')
                ? 'safari'
                : 'unknown';

  const operatingSystem: AdminUserSessionOperatingSystem = /iphone|ipad|ipod/.test(value)
    ? 'ios'
    : value.includes('android')
      ? 'android'
      : value.includes('windows')
        ? 'windows'
        : /macintosh|mac os/.test(value)
          ? 'macos'
          : value.includes('cros')
            ? 'chromeOs'
            : value.includes('linux')
              ? 'linux'
              : 'unknown';

  const device: AdminUserSessionDeviceClass = !value
    ? 'unknown'
    : /ipad|tablet|kindle|silk/.test(value) ||
        (value.includes('android') && !value.includes('mobile'))
      ? 'tablet'
      : /mobile|iphone|ipod|windows phone/.test(value)
        ? 'mobile'
        : 'desktop';

  return { browser, operatingSystem, device };
}
