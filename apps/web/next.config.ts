/**
 * Rôle : Configuration Next.js 16 de l'application web GUC.
 *
 * Dépend de :
 *   - `next` (types NextConfig)
 *   - `next-intl/plugin` (createNextIntlPlugin)
 *
 * À respecter :
 *   - **`turbopack: {}`** est au **top-level** depuis Next.js 16.
 *     `experimental.turbo` a été déprécié dans Next.js 15 et **supprimé**
 *     dans Next.js 16 (erreur TS si présent).[reference:0][reference:1]
 *   - **`createNextIntlPlugin()`** est **obligatoire** pour que
 *     `getMessages()` / `getTranslations()` trouvent `i18n/request.ts`.
 *     Sans ce wrapper, l'erreur `Couldn't find next-intl config file`
 *     est levée au premier rendu d'un Server Component localisé.[reference:2]
 *   - `transpilePackages: ['@workspace/ui']` permet au monorepo de
 *     résoudre les composants shadcn non compilés.
 *   - Le chemin passé au plugin est **relatif à `apps/web/`** :
 *     `./i18n/request.ts`.
 */

import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';
import { env } from '@/lib/types/env';

const withNextIntl = createNextIntlPlugin('./i18n/request.ts');

const REFERENCE_COUNTRIES_SOURCE =
  'https://raw.githubusercontent.com/mledoze/countries/master/countries.json';

const nextConfig: NextConfig = {
  transpilePackages: ['@workspace/ui'],
  turbopack: {},
  experimental: {
    globalNotFound: true,
    optimizePackageImports: ['@hugeicons/core-free-icons'],
  },
  allowedDevOrigins: ['192.168.1.43', '10.162.250.70'],

  async rewrites() {
    return [
      {
        source: '/api/reference/countries',
        destination: REFERENCE_COUNTRIES_SOURCE,
      },
    ];
  },

  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: new URL(env.NEXT_PUBLIC_SUPABASE_URL).hostname },
      { protocol: 'https', hostname: 'www.google.com', pathname: '/s2/favicons' },
      { protocol: 'https', hostname: '*.supabase.co', pathname: '/storage/**' },
      {
        protocol: 'https',
        hostname: 'cdn.jsdelivr.net',
        pathname: '/gh/devicons/devicon/icons/**',
      },
      {
        protocol: 'https',
        hostname: 'cdn.jsdelivr.net',
        pathname: '/npm/@fortawesome/fontawesome-free@6.7.2/svgs/solid/**',
      },
    ],
  },
};

export default withNextIntl(nextConfig);
