/**
 * Rôle : éditeur d’un rattachement administratif initial dans l’onboarding.
 *
 * L’éditeur est un dialogue sur ordinateur et un drawer sur mobile. Il ne
 * modifie que le brouillon local : le flow parent conserve la liste et envoie
 * tous les rattachements ensemble lors de la création de l’organisation.
 */
'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import {
  Add01Icon,
  Building03Icon,
  Cancel01Icon,
  Delete02Icon,
  FloppyDiskIcon,
  StarIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import type {
  IdentifierSchemeResponse,
  TaxAuthorityResponse,
  TaxCentreResponse,
} from '@workspace/contracts';
import { ResourceFormField } from '@/components/form/form-field';
import { TaxAuthorityLogo } from '@/components/common/tax-authority-logo';
import { Button } from '@workspace/ui/components/button';
import { Input } from '@workspace/ui/components/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@workspace/ui/components/select';
import { useIsMobile } from '@workspace/ui/hooks/use-mobile';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@workspace/ui/components/dialog';
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from '@workspace/ui/components/drawer';

/** Brouillon local d’un rattachement et de ses informations initiales. */
export interface OrganizationOnboardingAuthorityDraft {
  /** Clé stable utilisée par React; elle ne représente pas un identifiant DB. */
  key: string;
  /** UUID de l’administration de référence sélectionnée. */
  authorityId: string;
  /** UUID du centre local choisi, vide si aucun centre ne s’applique. */
  centreId: string;
  /** Indique le rattachement par défaut de l’organisation. */
  isPrimary: boolean;
  /** Date d’affiliation au format ISO `YYYY-MM-DD`, éventuellement vide. */
  registeredAt: string;
  /** Identifiants initiaux, chacun associé à un schéma de référence. */
  identifiers: Array<{ schemeCode: string; value: string; isPrimary: boolean }>;
  /** Affectations initiales de régimes et leurs dates de validité. */
  regimes: Array<{ regimeId: string; from: string; to: string }>;
}

/** Régime disponible pour le pays courant et le type d’administration. */
export interface AuthorityRegimeOption {
  id: string;
  label: string;
  authorityKind: string;
}

/** Propriétés contrôlées de l’éditeur de rattachement. */
export interface OrganizationAuthorityEditorProps {
  open: boolean;
  draft: OrganizationOnboardingAuthorityDraft | null;
  authorities: TaxAuthorityResponse[];
  /** UUID des administrations déjà liées par une autre fiche du brouillon. */
  existingAuthorityIds: string[];
  centres: TaxCentreResponse[];
  identifierSchemes: IdentifierSchemeResponse[];
  regimes: AuthorityRegimeOption[];
  isAuthoritiesLoading: boolean;
  isCentresLoading: boolean;
  isSchemesLoading: boolean;
  isSchemesError: boolean;
  isRegimesLoading: boolean;
  isRegimesError: boolean;
  isSubmitting: boolean;
  onOpenChange: (open: boolean) => void;
  onDraftChange: (draft: OrganizationOnboardingAuthorityDraft) => void;
  onSave: (draft: OrganizationOnboardingAuthorityDraft) => void;
}

const EMPTY_CHOICE = '__none__';
const GENERIC_IDENTIFIER_PATTERN = /^[A-Za-z0-9./-]{3,40}$/;

/**
 * Vérifie un identifiant selon le schéma confirmé, ou applique la règle
 * générique historique lorsque le référentiel n’a pas confirmé de format.
 */
export function matchesIdentifierFormat(value: string, scheme: IdentifierSchemeResponse): boolean {
  if (value.length < 3 || value.length > 40) return false;
  if (!scheme.formatConfirmed || !scheme.formatRegex) {
    return GENERIC_IDENTIFIER_PATTERN.test(value);
  }

  try {
    return new RegExp(`^(?:${scheme.formatRegex})$`).test(value);
  } catch {
    return false;
  }
}

/**
 * Édite les choix dépendants d’une administration avant de les ajouter à la
 * liste de création de l’organisation.
 *
 * @param props Données de référence filtrées et callbacks du flow parent.
 * @returns Le dialogue desktop ou le drawer mobile, selon la largeur d’écran.
 */
export function OrganizationAuthorityEditor({
  open,
  draft,
  authorities,
  existingAuthorityIds,
  centres,
  identifierSchemes,
  regimes,
  isAuthoritiesLoading,
  isCentresLoading,
  isSchemesLoading,
  isSchemesError,
  isRegimesLoading,
  isRegimesError,
  isSubmitting,
  onOpenChange,
  onDraftChange,
  onSave,
}: OrganizationAuthorityEditorProps) {
  const t = useTranslations('organizations.onboarding');
  const tAuthorityKinds = useTranslations('organizations.onboarding.administrationKinds');
  const isMobile = useIsMobile();

  const availableAuthorities = useMemo(
    () =>
      authorities.filter(
        ({ id }) => id === draft?.authorityId || !existingAuthorityIds.includes(id),
      ),
    [authorities, draft?.authorityId, existingAuthorityIds],
  );
  const selectedAuthority = authorities.find(({ id }) => id === draft?.authorityId);
  const availableCentres = centres.filter(
    ({ authorityId, isActive }) => authorityId === draft?.authorityId && isActive,
  );
  const availableSchemes = identifierSchemes.filter(
    (scheme) =>
      scheme.isEnabled &&
      (scheme.authorityId === null || scheme.authorityId === draft?.authorityId) &&
      !draft?.identifiers.some(({ schemeCode }) => schemeCode === scheme.code),
  );
  const availableRegimes = regimes.filter(
    (regime) => regime.authorityKind === selectedAuthority?.kind,
  );
  const selectedSchemes = draft?.identifiers.map((item) =>
    identifierSchemes.find(({ code }) => code === item.schemeCode),
  );
  const identifiersAreValid =
    draft?.identifiers.every((identifier, index) => {
      const scheme = selectedSchemes?.[index];
      if (!scheme) return false;
      return (
        scheme.isEnabled &&
        (scheme.authorityId === null || scheme.authorityId === draft.authorityId) &&
        matchesIdentifierFormat(identifier.value.trim(), scheme)
      );
    }) ?? false;
  const regimesAreValid =
    draft?.regimes.every((assignment) => {
      const regime = regimes.find(({ id }) => id === assignment.regimeId);
      if (!regime) return false;
      return (
        regime.authorityKind === selectedAuthority?.kind &&
        Boolean(assignment.from) &&
        (!assignment.to || assignment.to > assignment.from)
      );
    }) ?? false;
  const centreIsValid =
    !draft?.centreId || availableCentres.some(({ id }) => id === draft.centreId);
  const identifiersHaveAtMostOnePrimary =
    (draft?.identifiers.filter(({ isPrimary }) => isPrimary).length ?? 0) <= 1;
  const isValid =
    Boolean(draft?.authorityId) &&
    Boolean(selectedAuthority) &&
    centreIsValid &&
    identifiersAreValid &&
    regimesAreValid &&
    identifiersHaveAtMostOnePrimary;

  if (!draft) return null;

  const updateDraft = (patch: Partial<OrganizationOnboardingAuthorityDraft>) => {
    onDraftChange({ ...draft, ...patch });
  };

  const updateIdentifier = (
    index: number,
    patch: Partial<OrganizationOnboardingAuthorityDraft['identifiers'][number]>,
  ) => {
    updateDraft({
      identifiers: draft.identifiers.map((identifier, currentIndex) =>
        currentIndex === index ? { ...identifier, ...patch } : identifier,
      ),
    });
  };

  const updateRegime = (
    index: number,
    patch: Partial<OrganizationOnboardingAuthorityDraft['regimes'][number]>,
  ) => {
    updateDraft({
      regimes: draft.regimes.map((regime, currentIndex) =>
        currentIndex === index ? { ...regime, ...patch } : regime,
      ),
    });
  };

  const authorityKindLabel = selectedAuthority
    ? {
        tax: tAuthorityKinds('tax'),
        customs: tAuthorityKinds('customs'),
        social_security: tAuthorityKinds('social_security'),
        treasury: tAuthorityKinds('treasury'),
        other: tAuthorityKinds('other'),
      }[selectedAuthority.kind]
    : null;

  const formContent = (
    <div className="space-y-5">
      <ResourceFormField
        id="organization-authority-choice"
        label={t('taxAuthorityLabel')}
        description={t('administrationAuthorityHelp')}
        required
        layout="inline"
        variant="underline"
      >
        <Select
          value={draft.authorityId || EMPTY_CHOICE}
          onValueChange={(value) => {
            const authorityId = value && value !== EMPTY_CHOICE ? value : '';
            updateDraft({
              authorityId,
              centreId: '',
              identifiers: [],
              regimes: [],
            });
          }}
          disabled={isSubmitting || isAuthoritiesLoading}
        >
          <SelectTrigger id="organization-authority-choice" className="w-full">
            <SelectValue>{selectedAuthority?.name ?? t('taxAuthorityPlaceholder')}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={EMPTY_CHOICE}>{t('taxAuthorityPlaceholder')}</SelectItem>
            {availableAuthorities.map((authority) => (
              <SelectItem key={authority.id} value={authority.id}>
                <span className="flex items-center gap-2">
                  <AuthorityLogo src={authority.logoUrl} />
                  <span>{authority.name}</span>
                  <span className="text-muted-foreground text-xs">{authority.code}</span>
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {isAuthoritiesLoading && (
          <p className="text-muted-foreground mt-2 text-xs">{t('taxAuthoritiesLoading')}</p>
        )}
        {!isAuthoritiesLoading && availableAuthorities.length === 0 && (
          <p className="text-muted-foreground mt-2 text-xs">{t('administrationAllAdded')}</p>
        )}
      </ResourceFormField>

      {selectedAuthority && (
        <>
          <div className="bg-muted/30 flex items-center gap-3 rounded-sm p-3">
            <AuthorityLogo src={selectedAuthority.logoUrl} />
            <div className="min-w-0">
              <p className="truncate font-medium">{selectedAuthority.name}</p>
              {authorityKindLabel && (
                <p className="text-muted-foreground text-xs">{authorityKindLabel}</p>
              )}
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <ResourceFormField
              id="organization-authority-centre"
              label={t('taxCentreLabel')}
              description={t('administrationCentreHelp')}
              layout="inline"
              variant="underline"
            >
              <Select
                value={draft.centreId || EMPTY_CHOICE}
                onValueChange={(value) =>
                  updateDraft({
                    centreId: value && value !== EMPTY_CHOICE ? value : '',
                  })
                }
                disabled={isSubmitting || isCentresLoading}
              >
                <SelectTrigger id="organization-authority-centre" className="w-full">
                  <SelectValue>
                    {availableCentres.find(({ id }) => id === draft.centreId)?.name ??
                      t('taxCentrePlaceholder')}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={EMPTY_CHOICE}>{t('taxOptionalChoice')}</SelectItem>
                  {availableCentres.map((centre) => (
                    <SelectItem key={centre.id} value={centre.id}>
                      {centre.name}
                      {centre.city ? ` · ${centre.city}` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {!isCentresLoading && availableCentres.length === 0 && (
                <p className="text-muted-foreground mt-2 text-xs">{t('taxCentresEmpty')}</p>
              )}
            </ResourceFormField>

            <ResourceFormField
              id="organization-authority-registered"
              label={t('administrationRegisteredAt')}
              description={t('administrationRegisteredAtHelp')}
              layout="inline"
              variant="underline"
            >
              <Input
                id="organization-authority-registered"
                type="date"
                className="h-12"
                value={draft.registeredAt}
                onChange={(event) => updateDraft({ registeredAt: event.target.value })}
                disabled={isSubmitting}
              />
            </ResourceFormField>
          </div>

          <section className="space-y-3" aria-labelledby="authority-identifiers-heading">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 id="authority-identifiers-heading" className="font-semibold">
                  {t('administrationIdentifiers')}
                </h3>
                <p className="text-muted-foreground text-xs">{t('administrationIdentifierHelp')}</p>
              </div>
              <Button
                type="button"
                variant="outline"
                className="h-10 min-w-28 gap-2 rounded-sm"
                disabled={
                  isSubmitting ||
                  !selectedAuthority ||
                  isSchemesLoading ||
                  availableSchemes.length === 0
                }
                onClick={() =>
                  updateDraft({
                    identifiers: [
                      ...draft.identifiers,
                      {
                        schemeCode: '',
                        value: '',
                        isPrimary: draft.identifiers.length === 0,
                      },
                    ],
                  })
                }
              >
                <HugeiconsIcon icon={Add01Icon} className="size-4" aria-hidden="true" />
                {t('addAdministrationIdentifier')}
              </Button>
            </div>
            {isSchemesError ? (
              <p className="text-destructive text-xs" role="alert">
                {t('administrationIdentifiersLoadError')}
              </p>
            ) : isSchemesLoading ? (
              <p className="text-muted-foreground text-xs" role="status">
                {t('administrationIdentifiersLoading')}
              </p>
            ) : availableSchemes.length === 0 && draft.identifiers.length === 0 ? (
              <p className="text-muted-foreground rounded-sm border border-dashed p-3 text-xs">
                {t('administrationNoIdentifierSchemes')}
              </p>
            ) : null}
            {draft.identifiers.map((identifier, index) => {
              const scheme =
                identifierSchemes.find(({ code }) => code === identifier.schemeCode) ?? null;
              const identifierInvalid =
                !scheme ||
                !scheme.isEnabled ||
                !matchesIdentifierFormat(identifier.value.trim(), scheme) ||
                (scheme.authorityId !== null && scheme.authorityId !== draft.authorityId);

              return (
                <div
                  key={`${draft.key}-identifier-${index}`}
                  className="border-border/70 space-y-3 rounded-sm border p-3"
                >
                  <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
                    <ResourceFormField
                      id={`organization-authority-scheme-${index}`}
                      label={t('administrationIdentifierScheme')}
                      description={t('administrationIdentifierSchemeHelp')}
                      required
                      layout="inline"
                      variant="underline"
                    >
                      <Select
                        value={identifier.schemeCode || EMPTY_CHOICE}
                        onValueChange={(value) =>
                          updateIdentifier(index, {
                            schemeCode: value && value !== EMPTY_CHOICE ? value : '',
                          })
                        }
                        disabled={isSubmitting}
                      >
                        <SelectTrigger
                          id={`organization-authority-scheme-${index}`}
                          className="w-full"
                        >
                          <SelectValue>
                            {scheme?.label ?? t('administrationIdentifierScheme')}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={EMPTY_CHOICE}>
                            {t('administrationIdentifierScheme')}
                          </SelectItem>
                          {identifierSchemes
                            .filter(
                              (option) =>
                                option.isEnabled &&
                                (option.authorityId === null ||
                                  option.authorityId === draft.authorityId) &&
                                (!draft.identifiers.some(
                                  (selected, selectedIndex) =>
                                    selectedIndex !== index && selected.schemeCode === option.code,
                                ) ||
                                  option.code === identifier.schemeCode),
                            )
                            .map((option) => (
                              <SelectItem key={option.code} value={option.code}>
                                {option.label}
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                    </ResourceFormField>
                    <ResourceFormField
                      id={`organization-authority-identifier-${index}`}
                      label={t('administrationIdentifierValue')}
                      description={t('administrationIdentifierValueHelp')}
                      error={
                        identifier.value && identifierInvalid
                          ? t('administrationIdentifierInvalid')
                          : undefined
                      }
                      required
                      layout="inline"
                      variant="underline"
                    >
                      <Input
                        id={`organization-authority-identifier-${index}`}
                        className="h-12"
                        value={identifier.value}
                        onChange={(event) => updateIdentifier(index, { value: event.target.value })}
                        placeholder={t('administrationIdentifierValue')}
                        maxLength={40}
                        disabled={isSubmitting}
                        aria-invalid={
                          Boolean(identifier.schemeCode || identifier.value) && identifierInvalid
                        }
                      />
                    </ResourceFormField>
                    <div className="flex items-center justify-end gap-1 lg:items-end">
                      <Button
                        type="button"
                        variant={identifier.isPrimary ? 'secondary' : 'ghost'}
                        size="icon-lg"
                        className="size-10 rounded-sm"
                        aria-label={
                          identifier.isPrimary
                            ? t('administrationIdentifierPrimary')
                            : t('setAdministrationIdentifierPrimary')
                        }
                        title={
                          identifier.isPrimary
                            ? t('administrationIdentifierPrimary')
                            : t('setAdministrationIdentifierPrimary')
                        }
                        disabled={isSubmitting}
                        onClick={() =>
                          updateDraft({
                            identifiers: draft.identifiers.map((item, currentIndex) => ({
                              ...item,
                              isPrimary: currentIndex === index,
                            })),
                          })
                        }
                      >
                        <HugeiconsIcon
                          icon={StarIcon}
                          aria-hidden="true"
                          className={identifier.isPrimary ? 'size-4 fill-current' : 'size-4'}
                        />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-lg"
                        className="size-10 rounded-sm"
                        aria-label={t('removeAdministrationItem')}
                        title={t('removeAdministrationItem')}
                        disabled={isSubmitting}
                        onClick={() => {
                          const remaining = draft.identifiers.filter(
                            (_item, currentIndex) => currentIndex !== index,
                          );
                          if (identifier.isPrimary && remaining.length > 0) {
                            remaining[0] = { ...remaining[0]!, isPrimary: true };
                          }
                          updateDraft({ identifiers: remaining });
                        }}
                      >
                        <HugeiconsIcon icon={Delete02Icon} className="size-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>

                  {scheme?.exampleValue && (
                    <p className="text-muted-foreground text-xs">
                      {t('administrationIdentifierExample', {
                        example: scheme.exampleValue,
                      })}
                    </p>
                  )}
                </div>
              );
            })}
          </section>

          <section className="space-y-3" aria-labelledby="authority-regimes-heading">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 id="authority-regimes-heading" className="font-semibold">
                  {t('administrationRegimes')}
                </h3>
                <p className="text-muted-foreground text-xs">{t('administrationRegimeHelp')}</p>
              </div>
              <Button
                type="button"
                variant="outline"
                className="h-10 min-w-28 gap-2 rounded-sm"
                disabled={isSubmitting || availableRegimes.length === 0}
                onClick={() =>
                  updateDraft({
                    regimes: [
                      ...draft.regimes,
                      {
                        regimeId: '',
                        from: new Date().toISOString().slice(0, 10),
                        to: '',
                      },
                    ],
                  })
                }
              >
                <HugeiconsIcon icon={Add01Icon} className="size-4" aria-hidden="true" />
                {t('addAdministrationRegime')}
              </Button>
            </div>
            {isRegimesError ? (
              <p className="text-destructive text-xs" role="alert">
                {t('administrationRegimesLoadError')}
              </p>
            ) : isRegimesLoading ? (
              <p className="text-muted-foreground text-xs" role="status">
                {t('administrationRegimesLoading')}
              </p>
            ) : availableRegimes.length === 0 && draft.regimes.length === 0 ? (
              <p className="text-muted-foreground rounded-sm border border-dashed p-3 text-xs">
                {t('administrationNoRegimeOptions')}
              </p>
            ) : null}
            {draft.regimes.map((assignment, index) => {
              const regime = regimes.find(({ id }) => id === assignment.regimeId);
              const startDateMissing = !assignment.from;
              const endDateBeforeStart = Boolean(
                assignment.to && assignment.from && assignment.to <= assignment.from,
              );

              return (
                <div
                  key={`${draft.key}-regime-${index}`}
                  className="border-border/70 grid gap-3 rounded-sm border p-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
                >
                  <ResourceFormField
                    id={`organization-authority-regime-${index}`}
                    label={t('administrationRegimePlaceholder')}
                    description={t('administrationRegimeChoiceHelp')}
                    required
                    layout="inline"
                    variant="underline"
                  >
                    <Select
                      value={assignment.regimeId || EMPTY_CHOICE}
                      onValueChange={(value) =>
                        updateRegime(index, {
                          regimeId: value && value !== EMPTY_CHOICE ? value : '',
                        })
                      }
                      disabled={isSubmitting}
                    >
                      <SelectTrigger
                        id={`organization-authority-regime-${index}`}
                        className="w-full"
                      >
                        <SelectValue>
                          {regime?.label ?? t('administrationRegimePlaceholder')}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={EMPTY_CHOICE}>
                          {t('administrationRegimePlaceholder')}
                        </SelectItem>
                        {availableRegimes.map((option) => (
                          <SelectItem key={option.id} value={option.id}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </ResourceFormField>
                  <ResourceFormField
                    id={`organization-authority-regime-from-${index}`}
                    label={t('administrationRegimeFrom')}
                    description={t('administrationRegimeFromHelp')}
                    error={
                      !assignment.from && (assignment.regimeId || assignment.to)
                        ? t('administrationRegimeStartRequired')
                        : undefined
                    }
                    required
                    layout="inline"
                    variant="underline"
                  >
                    <Input
                      id={`organization-authority-regime-from-${index}`}
                      type="date"
                      className="h-12"
                      value={assignment.from}
                      onChange={(event) => updateRegime(index, { from: event.target.value })}
                      disabled={isSubmitting}
                      aria-invalid={
                        startDateMissing && Boolean(assignment.regimeId || assignment.to)
                      }
                    />
                  </ResourceFormField>
                  <ResourceFormField
                    id={`organization-authority-regime-to-${index}`}
                    label={t('administrationRegimeTo')}
                    description={t('administrationRegimeToHelp')}
                    error={endDateBeforeStart ? t('administrationRegimeDateInvalid') : undefined}
                    layout="inline"
                    variant="underline"
                  >
                    <Input
                      id={`organization-authority-regime-to-${index}`}
                      type="date"
                      className="h-12"
                      value={assignment.to}
                      onChange={(event) => updateRegime(index, { to: event.target.value })}
                      disabled={isSubmitting}
                      aria-invalid={endDateBeforeStart}
                    />
                  </ResourceFormField>
                  <div className="flex items-center justify-end lg:items-end">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-lg"
                      className="size-10 rounded-sm"
                      aria-label={t('removeAdministrationItem')}
                      title={t('removeAdministrationItem')}
                      disabled={isSubmitting}
                      onClick={() =>
                        updateDraft({
                          regimes: draft.regimes.filter(
                            (_item, currentIndex) => currentIndex !== index,
                          ),
                        })
                      }
                    >
                      <HugeiconsIcon icon={Delete02Icon} className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </section>
        </>
      )}
    </div>
  );

  const footerActions = (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={isSubmitting}
        onClick={() => onOpenChange(false)}
        className="h-10 min-w-28 gap-2 rounded-sm"
      >
        <HugeiconsIcon icon={Cancel01Icon} className="size-4" aria-hidden="true" />
        {t('administrationCancel')}
      </Button>
      <Button
        type="button"
        disabled={isSubmitting || !isValid}
        onClick={() => onSave(draft)}
        className="h-10 min-w-28 gap-2 rounded-sm"
      >
        <HugeiconsIcon icon={FloppyDiskIcon} className="size-4" aria-hidden="true" />
        {t('administrationSave')}
      </Button>
    </>
  );

  const title = draft.authorityId ? t('administrationEdit') : t('addAdministration');

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange} showSwipeHandle>
        <DrawerContent className="max-h-[95dvh] rounded-t-sm">
          <DrawerHeader className="text-left">
            <DrawerTitle>{title}</DrawerTitle>
            <DrawerDescription>{t('administrationDialogDescription')}</DrawerDescription>
          </DrawerHeader>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">{formContent}</div>
          <DrawerFooter className="border-border border-t pt-4">{footerActions}</DrawerFooter>
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="flex max-h-[90dvh] w-[calc(100%-2rem)] max-w-5xl flex-col gap-0 overflow-hidden rounded-sm p-0 sm:max-w-5xl"
      >
        <DialogHeader className="border-border shrink-0 border-b p-5 pr-14">
          <div className="flex items-center gap-2">
            <HugeiconsIcon
              icon={Building03Icon}
              aria-hidden="true"
              className="text-primary size-4"
            />
            <DialogTitle>{title}</DialogTitle>
          </div>
          <DialogDescription>{t('administrationDialogDescription')}</DialogDescription>
          <Button
            type="button"
            variant="ghost"
            size="icon-lg"
            className="absolute right-4 top-4 size-10 rounded-sm"
            aria-label={t('administrationCancel')}
            onClick={() => onOpenChange(false)}
          >
            <HugeiconsIcon icon={Cancel01Icon} className="size-4" aria-hidden="true" />
          </Button>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto p-6">{formContent}</div>
        <DialogFooter className="border-border shrink-0 border-t p-6">{footerActions}</DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AuthorityLogo({ src }: { src: string | null | undefined }) {
  return (
    <TaxAuthorityLogo
      src={src}
      alt=""
      className="h-10 max-w-32"
      layout="intrinsic"
      fallback={
        <HugeiconsIcon
          icon={Building03Icon}
          className="text-muted-foreground size-4"
          aria-hidden="true"
        />
      }
    />
  );
}
