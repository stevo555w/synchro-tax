'use client';

import { siBrave, siFirefox, siGooglechrome, siOpera, siSafari } from 'simple-icons';
import type { SimpleIcon } from 'simple-icons';

import type { AdminUserSessionDeviceClass } from './table/types';
import type { AdminUserSessionBrowser } from './user-agent';

const BROWSER_LOGOS: Partial<Record<AdminUserSessionBrowser, SimpleIcon>> = {
  brave: siBrave,
  chrome: siGooglechrome,
  firefox: siFirefox,
  opera: siOpera,
  safari: siSafari,
};

/**
 * Affiche une marque de navigateur sous forme de SVG local.
 *
 * @param props Navigateur détecté et taille visuelle.
 * @returns Logo de marque, ou une illustration générique pour les navigateurs
 *   sans logo disponible dans la bibliothèque.
 */
export function BrowserBrandMark({
  browser,
  size = 20,
}: {
  browser: AdminUserSessionBrowser;
  size?: number;
}) {
  const logo = BROWSER_LOGOS[browser];

  if (logo) {
    return (
      <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" className="shrink-0">
        <path d={logo.path} fill={`#${logo.hex}`} />
      </svg>
    );
  }

  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 32 32" className="shrink-0">
      <circle cx="16" cy="16" r="13" fill="#e2e8f0" />
      {browser === 'edge' ? (
        <path
          d="M27 17c0 6-4 10-10 10-6 0-10-4-10-9 0-5 4-9 9-9 3 0 5 1 7 3-5-1-9 1-10 5 3-2 8-2 14 0Z"
          fill="#087ea4"
        />
      ) : browser === 'samsung' ? (
        <path
          d="M16 4a12 12 0 1 0 12 12A12 12 0 0 0 16 4Zm0 4a8 8 0 1 1-8 8 8 8 0 0 1 8-8Zm-1 2v7l6 3 1-2-5-2.5V10Z"
          fill="#1428a0"
        />
      ) : (
        <>
          <circle cx="16" cy="16" r="9" fill="none" stroke="#64748b" strokeWidth="2" />
          <path
            d="M7 16h18M16 7c3 3 3 15 0 18M16 7c-3 3-3 15 0 18"
            fill="none"
            stroke="#64748b"
            strokeWidth="1.5"
          />
        </>
      )}
    </svg>
  );
}

/**
 * Affiche le logo du navigateur lorsqu'il est identifié, sinon l'illustration
 * de la catégorie d'appareil comme solution de repli.
 *
 * @param props Navigateur, catégorie d'appareil et taille visuelle.
 * @returns Un seul visuel : logo de navigateur ou icône d'appareil.
 */
export function BrowserDeviceMark({
  browser,
  device,
  size = 32,
}: {
  browser: AdminUserSessionBrowser;
  device: AdminUserSessionDeviceClass;
  size?: number;
}) {
  if (browser === 'unknown') {
    return <DeviceIllustration device={device} size={size} />;
  }

  return <BrowserBrandMark browser={browser} size={size} />;
}

/**
 * Rend une illustration vectorielle de la catégorie d'appareil détectée.
 *
 * @param props Catégorie d'appareil et taille du dessin.
 * @returns Illustration décorative de téléphone, tablette ou ordinateur.
 */
export function DeviceIllustration({
  device,
  size = 38,
}: {
  device: AdminUserSessionDeviceClass;
  size?: number;
}) {
  if (device === 'mobile') {
    return (
      <svg
        aria-hidden="true"
        width={size}
        height={size}
        viewBox="0 0 48 48"
        className="shrink-0"
        fill="none"
      >
        <rect
          x="14"
          y="4"
          width="20"
          height="40"
          rx="4"
          className="stroke-current"
          strokeWidth="2.5"
        />
        <path
          d="M20 9h8M21 38h6"
          className="stroke-current"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <rect x="17" y="13" width="14" height="21" rx="1.5" className="fill-primary/10" />
      </svg>
    );
  }

  if (device === 'tablet') {
    return (
      <svg
        aria-hidden="true"
        width={size}
        height={size}
        viewBox="0 0 48 48"
        className="shrink-0"
        fill="none"
      >
        <rect
          x="8"
          y="4"
          width="32"
          height="40"
          rx="4"
          className="stroke-current"
          strokeWidth="2.5"
        />
        <rect x="12" y="9" width="24" height="29" rx="1.5" className="fill-primary/10" />
        <circle cx="24" cy="41" r="1" className="fill-current" />
      </svg>
    );
  }

  if (device === 'unknown') {
    return (
      <svg
        aria-hidden="true"
        width={size}
        height={size}
        viewBox="0 0 48 48"
        className="shrink-0"
        fill="none"
      >
        <rect
          x="5"
          y="7"
          width="38"
          height="34"
          rx="4"
          className="stroke-current"
          strokeWidth="2.5"
        />
        <path d="M5 15h38" className="stroke-current" strokeWidth="2.5" />
        <circle cx="11" cy="11" r="1" className="fill-current" />
        <circle cx="16" cy="11" r="1" className="fill-current" />
        <circle cx="21" cy="11" r="1" className="fill-current" />
        <rect x="11" y="21" width="26" height="14" rx="2" className="fill-primary/10" />
      </svg>
    );
  }

  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 48 48"
      className="shrink-0"
      fill="none"
    >
      <rect
        x="4"
        y="6"
        width="40"
        height="27"
        rx="3"
        className="stroke-current"
        strokeWidth="2.5"
      />
      <rect x="8" y="10" width="32" height="19" rx="1.5" className="fill-primary/10" />
      <path
        d="M19 41h10M24 33v8"
        className="stroke-current"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <path d="M16 42h16" className="stroke-current" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}
