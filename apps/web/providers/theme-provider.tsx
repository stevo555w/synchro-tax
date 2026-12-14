'use client';

/**
 * Rôle : Provider de thème clair/sombre/système basé sur next-themes.
 * Monte aussi un raccourci clavier global (`D`) pour basculer le thème,
 * sauf quand l'utilisateur tape dans un champ de saisie.
 *
 * Dépend de :
 *   - `next-themes` (ThemeProvider + useTheme)
 *
 * À respecter :
 *   - `'use client'` OBLIGATOIRE — next-themes utilise `useEffect` et
 *     accède à `localStorage` / `matchMedia`.
 *   - `attribute="class"` → tailwind `dark:` fonctionne via la classe
 *     `.dark` sur `<html>`.
 *   - `defaultTheme="light"` → démarre sur la palette claire de DESIGN.md.
 *   - `enableSystem` → permet le mode "système" explicite.
 *   - `disableTransitionOnChange` → évite le flash de transition CSS
 *     quand on bascule (FOUC).
 *   - Le script d'initialisation intégré à `next-themes` applique le
 *     thème persisté avant le premier affichage, y compris au rechargement.
 *   - Le raccourci `D` est **ignoré** dans :
 *       - les champs de saisie (`INPUT`, `TEXTAREA`, `SELECT`),
 *       - les éléments `contentEditable`,
 *       - les combinaisons avec `Ctrl`/`Cmd`/`Alt`,
 *       - les événements `repeat` (touche maintenue).
 */

import * as React from 'react';
import { ThemeProvider as NextThemesProvider, useTheme } from 'next-themes';

/**
 * Wrapper de `NextThemesProvider` qui ajoute le raccourci clavier `D`.
 *
 * @param props Props de `NextThemesProvider` (children, attribute, etc.)
 */
function ThemeProvider({ children, ...props }: React.ComponentProps<typeof NextThemesProvider>) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="light"
      enableSystem
      disableTransitionOnChange
      {...props}
    >
      <ThemeHotkey />
      {children}
    </NextThemesProvider>
  );
}

/**
 * Détecte si l'utilisateur tape dans un champ de saisie.
 * Dans ce cas, les raccourcis clavier globaux doivent être ignorés.
 *
 * @param target Cible de l'événement clavier
 */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT'
  );
}

/**
 * Composant invisible qui écoute le raccourci `D` globalement.
 * Bascule entre `light` et `dark` (ignore `system` — l'utilisateur
 * a explicitement demandé un thème, on respecte son choix).
 */
function ThemeHotkey() {
  const { resolvedTheme, setTheme } = useTheme();

  React.useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      // Ignore si déjà géré, si touche maintenue, ou si modificateur
      if (event.defaultPrevented || event.repeat) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      // Touche `D` (insensible à la casse)
      if (typeof event.key !== 'string' || event.key.toLowerCase() !== 'd') return;

      // Ne pas interférer avec la saisie
      if (isTypingTarget(event.target)) return;

      setTheme(resolvedTheme === 'dark' ? 'light' : 'dark');
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [resolvedTheme, setTheme]);

  return null;
}

export { ThemeProvider };
