'use client';

import { useTranslations } from 'next-intl';

import { LoadingState } from '@/components/layout/loading-state';

/** Chargement des schémas d’identifiant nationaux du pays courant. */
export default function CountryIdentifierSchemesLoading() {
  const t = useTranslations('admin.reference.identifierSchemes.page');

  return (
    <LoadingState variant="centered" label={t('loadingSchemes')} description={t('description')} />
  );
}
