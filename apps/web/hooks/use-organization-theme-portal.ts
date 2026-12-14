'use client';

import { useEffect } from 'react';

import type { DerivedOrganizationTheme } from '@/lib/utils/organization-theme';

/**
 * Makes a scoped organization theme available to UI portals mounted under
 * `document.body`, such as dropdowns, popovers, and dialogs.
 */
export function useOrganizationThemePortal(
  theme: Pick<DerivedOrganizationTheme, 'style' | 'isCustom'>,
): void {
  useEffect(() => {
    if (!theme.isCustom) return;

    const body = document.body;
    const hadThemeClass = body.classList.contains('organization-theme');
    const previousValues = new Map<string, string>();

    for (const [property, value] of Object.entries(theme.style)) {
      if (typeof value !== 'string') continue;

      const cssProperty = property.startsWith('--')
        ? property
        : property.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
      previousValues.set(cssProperty, body.style.getPropertyValue(cssProperty));
      body.style.setProperty(cssProperty, value);
    }

    body.classList.add('organization-theme');

    return () => {
      for (const [property, previousValue] of previousValues) {
        if (previousValue) {
          body.style.setProperty(property, previousValue);
        } else {
          body.style.removeProperty(property);
        }
      }

      if (!hadThemeClass) {
        body.classList.remove('organization-theme');
      }
    };
  }, [theme.isCustom, theme.style]);
}
