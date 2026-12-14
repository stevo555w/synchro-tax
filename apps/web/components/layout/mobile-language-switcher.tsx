'use client';

import { useLocale, useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';

type SwitchablePath =
  | '/'
  | '/about'
  | '/features'
  | '/marketplace'
  | '/support'
  | '/login'
  | '/register'
  | '/password/reset';

function LocaleLinks({ href, mobile = false }: { href: SwitchablePath; mobile?: boolean }) {
  const locale = useLocale();
  const accessibility = useTranslations('common.accessibility');
  const containerClass = mobile
    ? 'flex items-center rounded-md bg-[#eff4ff] p-1'
    : 'flex items-center rounded-lg bg-[#eff4ff] p-0.5';
  const linkClass = (selected: boolean) =>
    `rounded ${mobile ? 'px-3 py-1.5' : 'px-2 py-1'} text-xs ${
      selected ? 'bg-white font-semibold text-[#002546] shadow-sm' : 'text-[#64748b]'
    }`;

  return (
    <div aria-label={accessibility('language')} className={containerClass} role="group">
      <Link
        aria-current={locale === 'fr' ? 'page' : undefined}
        className={linkClass(locale === 'fr')}
        href={href}
        locale="fr"
      >
        FR
      </Link>
      <Link
        aria-current={locale === 'en' ? 'page' : undefined}
        className={linkClass(locale === 'en')}
        href={href}
        locale="en"
      >
        EN
      </Link>
    </div>
  );
}

export function DesktopLanguageSwitcher({ href }: { href: SwitchablePath }) {
  return <LocaleLinks href={href} />;
}

export function MobileLanguageSwitcher({ href }: { href: SwitchablePath }) {
  const t = useTranslations('navigation');

  return (
    <div className="mt-1 flex items-center justify-between border-t border-[#e2e8f0] px-3 pt-3">
      <span className="text-sm font-medium text-[#475569]">{t('language')}</span>
      <LocaleLinks href={href} mobile />
    </div>
  );
}
