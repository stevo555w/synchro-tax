'use client';

/**
 * Rôle : dialogues de création de thème client pour l'onboarding des
 * organisations : proposition de palette OKLCH modifiable et aperçu du
 * portail d'accès client avec le thème réellement dérivé.
 *
 * Dépend de :
 *   - `next/image` pour les illustrations et les images du portail ;
 *   - `@workspace/ui/components/dialog` pour les dialogues accessibles ;
 *   - `@/lib/utils/oklch` pour générer des couleurs hexadécimales ;
 *   - `@/lib/utils/organization-theme` pour appliquer le thème complet.
 *
 * Utilisé par :
 *   - `flows/create-organization-flow.tsx` — étape d'apparence.
 */

import { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { Eye, Palette, RefreshCw, Sparkles, Store } from 'lucide-react';

import { Button } from '@workspace/ui/components/button';
import { Input } from '@workspace/ui/components/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@workspace/ui/components/dialog';
import { WELCOME_SLIDES } from '@/features/me/organizations/organization-welcome-carousel';
import { clamp, hexToOklch, isChromatic, oklchToHex } from '@/lib/utils/oklch';
import {
  deriveOrganizationThemeStyle,
  organizationFontFamilyStack,
} from '@/lib/utils/organization-theme';
import type { ThemeRequest } from '@workspace/contracts';
import { cn } from '@workspace/ui/lib/utils';

const DEFAULT_BRAND_COLOR = '#2878B8';
const THEME_TONES = [0.38, 0.46, 0.54, 0.62, 0.7] as const;
const COLOR_PATTERN = /^#[\da-f]{6}$/i;

/** Palette de marque proposée et modifiable avant son application. */
export interface OrganizationThemePalette {
  /** Couleur principale choisie par l'organisation. */
  primaryColor: string;
  /** Couleur secondaire proposée à partir de la couleur principale. */
  secondaryColor: string;
  /** Couleur d'accent proposée à partir de la couleur principale. */
  accentColor: string;
}

/**
 * Calcule les couleurs secondaires harmonisées pour une proposition donnée.
 *
 * @param primaryColor Couleur principale hexadécimale.
 * @param generation Numéro de proposition, utilisé pour renouveler les teintes.
 * @returns Une palette dont les teintes secondaires restent éditables.
 */
function proposeRelatedColors(primaryColor: string, generation: number): OrganizationThemePalette {
  const parsedColor = hexToOklch(primaryColor);
  const brand = isChromatic(parsedColor) ? parsedColor : hexToOklch(DEFAULT_BRAND_COLOR)!;
  const chroma = clamp(brand.c, 0.07, 0.16);
  const secondaryHue = (brand.h + 28 + generation * 17) % 360;
  const accentHue = (brand.h + 196 + generation * 13) % 360;

  return {
    primaryColor,
    secondaryColor: oklchToHex({
      l: clamp(brand.l + 0.04, 0.42, 0.68),
      c: chroma,
      h: secondaryHue,
    }),
    accentColor: oklchToHex({
      l: clamp(brand.l + 0.01, 0.4, 0.66),
      c: chroma,
      h: accentHue,
    }),
  };
}

/**
 * Construit une palette de nuances perceptuelles de la couleur principale.
 *
 * @param primaryColor Couleur de marque actuellement sélectionnée.
 * @returns Cinq couleurs OKLCH converties en hex pour le contrat de thème.
 */
function createTonePalette(primaryColor: string): string[] {
  const source = hexToOklch(primaryColor);
  if (!source) return [];

  const chroma = clamp(source.c, 0.07, 0.18);
  return THEME_TONES.map((lightness) => oklchToHex({ l: lightness, c: chroma, h: source.h }));
}

/** Props du dialogue de proposition de palette organisationnelle. */
export interface OrganizationThemeProposalDialogProps {
  /** État d'ouverture contrôlé par l'étape d'apparence. */
  open: boolean;
  /** Modifie l'état d'ouverture du dialogue. */
  onOpenChange: (open: boolean) => void;
  /** Couleurs déjà renseignées dans le formulaire d'organisation. */
  initialPalette: OrganizationThemePalette;
  /** Applique la palette retenue aux valeurs du formulaire principal. */
  onApply: (palette: OrganizationThemePalette) => void;
}

/**
 * Dialogue de proposition d'une palette assortie à la couleur principale
 * de l'entreprise. La couleur et les deux propositions secondaires peuvent
 * être modifiées avant d'être copiées dans le formulaire.
 *
 * @param props État contrôlé, palette initiale et callback d'application.
 * @returns Le dialogue de proposition, monté uniquement quand il est ouvert.
 */
export function OrganizationThemeProposalDialog({
  open,
  onOpenChange,
  initialPalette,
  onApply,
}: OrganizationThemeProposalDialogProps) {
  const t = useTranslations('organizations.onboarding');
  const [generation, setGeneration] = useState(0);
  const [palette, setPalette] = useState<OrganizationThemePalette>(() =>
    proposeRelatedColors(DEFAULT_BRAND_COLOR, 0),
  );
  const tonePalette = useMemo(
    () => createTonePalette(palette.primaryColor),
    [palette.primaryColor],
  );
  const illustration = WELCOME_SLIDES[0]!.image;

  useEffect(() => {
    if (!open) return;

    const primaryColor = COLOR_PATTERN.test(initialPalette.primaryColor)
      ? initialPalette.primaryColor
      : DEFAULT_BRAND_COLOR;
    const suggested = proposeRelatedColors(primaryColor, 0);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setGeneration(0);
    setPalette({
      primaryColor,
      secondaryColor: COLOR_PATTERN.test(initialPalette.secondaryColor)
        ? initialPalette.secondaryColor
        : suggested.secondaryColor,
      accentColor: COLOR_PATTERN.test(initialPalette.accentColor)
        ? initialPalette.accentColor
        : suggested.accentColor,
    });
  }, [
    initialPalette.accentColor,
    initialPalette.primaryColor,
    initialPalette.secondaryColor,
    open,
  ]);

  const updatePrimaryColor = (primaryColor: string) => {
    setPalette((current) => ({ ...current, primaryColor }));
  };

  const regeneratePalette = () => {
    const nextGeneration = generation + 1;
    setGeneration(nextGeneration);
    setPalette(proposeRelatedColors(palette.primaryColor, nextGeneration));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[min(92dvh,54rem)] w-[calc(100%-1rem)] gap-0 overflow-y-auto rounded-2xl p-0 sm:max-w-7xl">
        <div className="grid lg:grid-cols-[0.86fr_1.14fr]">
          <div className="bg-muted lg:min-h-168 relative flex min-h-52 flex-col justify-end overflow-hidden p-5 text-white sm:min-h-64 sm:p-7">
            <Image
              src={illustration}
              alt=""
              fill
              unoptimized
              sizes="(max-width: 1024px) 100vw, 42vw"
              className="object-cover"
            />
            <div className="bg-linear-to-t absolute inset-0 from-slate-950/90 via-slate-950/35 to-slate-950/10" />
            <div className="relative z-10">
              <span className="mb-4 inline-flex size-11 items-center justify-center rounded-xl border border-white/25 bg-white/10 backdrop-blur">
                <Sparkles className="size-5" aria-hidden="true" />
              </span>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-white/75">
                {t('themeProposalTitle')}
              </p>
              <p className="mt-2 max-w-md text-sm leading-relaxed text-white/85">
                {t('themeProposalDescription')}
              </p>
              <div className="mt-5 flex items-center gap-2 text-xs font-medium text-white/80">
                <Store className="size-4 shrink-0" aria-hidden="true" />
                <span>{t('themeScopeNote')}</span>
              </div>
            </div>
          </div>

          <div className="flex min-w-0 flex-col p-5 sm:p-7">
            <DialogHeader className="text-start">
              <div className="bg-primary/10 text-primary mb-2 flex size-10 items-center justify-center rounded-xl">
                <Palette className="size-5" aria-hidden="true" />
              </div>
              <DialogTitle className="text-xl font-semibold tracking-tight sm:text-2xl">
                {t('themeProposalTitle')}
              </DialogTitle>
              <DialogDescription className="text-sm leading-relaxed">
                {t('themeProposalDescription')}
              </DialogDescription>
            </DialogHeader>

            <div className="mt-6 space-y-5">
              <section className="border-border/80 bg-card rounded-xl border p-4 sm:p-5">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{t('themePrimaryQuestion')}</p>
                    <p className="text-muted-foreground mt-1 text-xs leading-relaxed">
                      {t('primaryColorHint')}
                    </p>
                  </div>
                  <label className="border-border relative size-12 shrink-0 cursor-pointer overflow-hidden rounded-xl border shadow-sm">
                    <span
                      className="absolute inset-0"
                      style={{ backgroundColor: palette.primaryColor }}
                    />
                    <Input
                      type="color"
                      aria-label={t('themePrimaryQuestion')}
                      value={palette.primaryColor}
                      onChange={(event) =>
                        updatePrimaryColor(event.currentTarget.value.toUpperCase())
                      }
                      className="absolute inset-0 size-full cursor-pointer opacity-0"
                    />
                  </label>
                </div>
              </section>

              <section className="border-border/80 rounded-xl border p-4 sm:p-5">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold">{t('themePaletteLabel')}</h3>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={regeneratePalette}
                    className="h-9 shrink-0 gap-2"
                  >
                    <RefreshCw className="size-3.5" aria-hidden="true" />
                    {t('themeRegenerate')}
                  </Button>
                </div>
                <div
                  className="mt-4 grid grid-cols-5 gap-2"
                  role="group"
                  aria-label={t('themePaletteLabel')}
                >
                  {tonePalette.map((tone, index) => (
                    <button
                      key={`${tone}-${index}`}
                      type="button"
                      aria-label={`${t('primaryColorLabel')} ${tone}`}
                      aria-pressed={tone === palette.primaryColor}
                      title={tone}
                      onClick={() => updatePrimaryColor(tone)}
                      className={cn(
                        'focus-visible:ring-ring flex min-w-0 flex-col items-center gap-2 rounded-lg p-1.5 outline-none focus-visible:ring-2',
                        tone === palette.primaryColor && 'bg-muted',
                      )}
                    >
                      <span
                        className={cn(
                          'border-border/60 block aspect-square w-full rounded-md border',
                          tone === palette.primaryColor && 'ring-primary ring-2 ring-offset-2',
                        )}
                        style={{ backgroundColor: tone }}
                      />
                      <span className="text-muted-foreground font-mono text-[9px] sm:text-[10px]">
                        {tone}
                      </span>
                    </button>
                  ))}
                </div>
                <p className="text-muted-foreground mt-3 text-xs leading-relaxed">
                  {t('themePaletteHint')}
                </p>
              </section>

              <section className="grid gap-3 sm:grid-cols-2">
                {(
                  [
                    ['secondaryColor', 'secondaryColorLabel'],
                    ['accentColor', 'accentColorLabel'],
                  ] as const
                ).map(([colorKey, labelKey]) => (
                  <label
                    key={colorKey}
                    className="border-border/80 bg-muted/20 flex items-center gap-3 rounded-xl border p-3"
                  >
                    <span
                      className="size-9 shrink-0 rounded-lg border"
                      style={{ backgroundColor: palette[colorKey] }}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-medium">{t(labelKey)}</span>
                      <span className="text-muted-foreground font-mono text-[10px]">
                        {palette[colorKey]}
                      </span>
                    </span>
                    <Input
                      type="color"
                      value={palette[colorKey]}
                      aria-label={t(labelKey)}
                      onChange={(event) => {
                        const value = event.currentTarget.value.toUpperCase();
                        setPalette((current) => ({
                          ...current,
                          [colorKey]: value,
                        }));
                      }}
                      className="size-9 shrink-0 cursor-pointer border-0 p-0"
                    />
                  </label>
                ))}
              </section>
            </div>

            <div className="mt-6 flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {t('themeCancel')}
              </Button>
              <Button
                type="button"
                onClick={() => {
                  if (!COLOR_PATTERN.test(palette.primaryColor)) return;
                  onApply(palette);
                  onOpenChange(false);
                }}
                disabled={
                  !COLOR_PATTERN.test(palette.primaryColor) ||
                  !COLOR_PATTERN.test(palette.secondaryColor) ||
                  !COLOR_PATTERN.test(palette.accentColor)
                }
                className="gap-2"
              >
                <Palette className="size-4" aria-hidden="true" />
                {t('themeApply')}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Props du dialogue d'aperçu du portail de connexion client. */
export interface OrganizationPortalPreviewDialogProps {
  /** État d'ouverture contrôlé par l'étape d'apparence. */
  open: boolean;
  /** Modifie l'état d'ouverture du dialogue. */
  onOpenChange: (open: boolean) => void;
  /** Nom affiché sur la page du portail client. */
  organizationName: string;
  /** Image du logo téléversée, si disponible. */
  logoUrl?: string;
  /** Image d'arrière-plan de connexion, prioritaire sur la couverture. */
  loginBackgroundUrl?: string;
  /** Image de couverture de la vitrine, utilisée en repli. */
  coverUrl?: string;
  /** Accroche de la page client. */
  heroText?: string;
  /** Couleurs, police et arrondi actuellement édités. */
  theme: ThemeRequest | null;
}

/**
 * Présente une maquette réaliste de la page de connexion client avec les
 * tokens réellement calculés par le thème organisationnel.
 *
 * @param props Identité, images, texte et thème courant de l'organisation.
 * @returns Un aperçu responsive du portail client sans interaction réelle.
 */
export function OrganizationPortalPreviewDialog({
  open,
  onOpenChange,
  organizationName,
  logoUrl,
  loginBackgroundUrl,
  coverUrl,
  heroText,
  theme,
}: OrganizationPortalPreviewDialogProps) {
  const t = useTranslations('organizations.onboarding');
  const { style, isCustom } = deriveOrganizationThemeStyle(theme);
  const backgroundImage = loginBackgroundUrl || coverUrl || WELCOME_SLIDES[0]!.image;
  const fontFamily = organizationFontFamilyStack(theme?.fontFamily) ?? 'inherit';
  const displayName = organizationName.trim() || t('createTitle');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          isCustom && 'organization-theme',
          'max-h-[min(94dvh,58rem)] w-[calc(100%-1rem)] gap-0 overflow-y-auto rounded-2xl p-0 sm:max-w-7xl',
        )}
        style={isCustom ? style : undefined}
      >
        <div className="p-5 pb-0 sm:px-7 sm:pt-7">
          <DialogHeader className="text-start">
            <p className="text-primary text-xs font-semibold uppercase tracking-[0.16em]">
              {t('portalPreviewBadge')}
            </p>
            <DialogTitle className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">
              {t('portalPreviewTitle')}
            </DialogTitle>
            <DialogDescription className="max-w-3xl text-sm leading-relaxed">
              {t('portalPreviewDescription')}
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="p-4 sm:p-7">
          <div className="bg-muted/30 border-border overflow-hidden rounded-2xl border shadow-sm">
            <header className="bg-card flex items-center justify-between gap-4 border-b px-4 py-3 sm:px-6">
              <div className="flex min-w-0 items-center gap-3">
                <span className="bg-primary/10 text-primary relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-xl text-sm font-bold">
                  {logoUrl ? (
                    <Image
                      src={logoUrl}
                      alt=""
                      fill
                      unoptimized
                      sizes="40px"
                      className="object-contain"
                    />
                  ) : (
                    displayName.slice(0, 1).toUpperCase()
                  )}
                </span>
                <span className="truncate text-sm font-semibold">{displayName}</span>
              </div>
              <span className="text-muted-foreground hidden items-center gap-2 text-xs sm:inline-flex">
                <span className="bg-success size-2 rounded-full" aria-hidden="true" />
                {t('portalPreviewBadge')}
              </span>
            </header>

            <div className="min-h-120 grid lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
              <section className="bg-card flex flex-col justify-center p-5 sm:p-8 lg:p-10">
                <div className="mx-auto w-full max-w-md space-y-6">
                  <div className="space-y-2">
                    <p className="text-primary text-xs font-semibold uppercase tracking-[0.15em]">
                      {t('portalPreviewBadge')}
                    </p>
                    <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                      {t('portalPreviewWelcome', { organization: displayName })}
                    </h2>
                    <p className="text-muted-foreground text-sm leading-6">
                      {heroText?.trim() || t('portalPreviewDescription')}
                    </p>
                  </div>

                  <div className="space-y-4">
                    <label className="block space-y-1.5">
                      <span className="text-sm font-medium">{t('portalPreviewEmail')}</span>
                      <span className="border-input bg-background text-muted-foreground rounded-(--radius) flex h-11 items-center border px-3 text-sm">
                        client@example.com
                      </span>
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-sm font-medium">{t('portalPreviewPassword')}</span>
                      <span className="border-input bg-background text-muted-foreground rounded-(--radius) flex h-11 items-center border px-3 text-sm tracking-[0.25em]">
                        ••••••••••
                      </span>
                    </label>
                    <button
                      type="button"
                      tabIndex={-1}
                      className="bg-primary text-primary-foreground rounded-(--radius) flex h-11 w-full items-center justify-center px-4 text-sm font-semibold shadow-sm"
                    >
                      {t('portalPreviewContinue')}
                    </button>
                  </div>

                  <div className="border-border bg-muted/25 rounded-(--radius) border p-4">
                    <p className="text-muted-foreground text-[10px] font-semibold uppercase tracking-[0.14em]">
                      {t('fontFamilyLabel')}
                    </p>
                    <p className="mt-2 text-lg font-semibold" style={{ fontFamily }}>
                      {t('fontPreviewHeading')}
                    </p>
                    <p
                      className="text-muted-foreground mt-1 text-sm leading-relaxed"
                      style={{ fontFamily }}
                    >
                      {t('fontPreviewParagraph')}
                    </p>
                  </div>
                </div>
              </section>

              <section className="bg-sidebar-primary relative flex min-h-64 flex-col justify-end overflow-hidden p-6 text-white sm:p-8 lg:min-h-0 lg:p-10">
                <Image
                  src={backgroundImage}
                  alt=""
                  fill
                  unoptimized
                  sizes="(max-width: 1024px) 100vw, 55vw"
                  className="object-cover"
                />
                <div className="bg-linear-to-t absolute inset-0 from-black/80 via-black/35 to-black/10" />
                <div className="relative z-10 max-w-xl space-y-4">
                  <span className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] backdrop-blur">
                    <Store className="size-3.5" aria-hidden="true" />
                    {t('portalPreviewBadge')}
                  </span>
                  <h3 className="text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">
                    {displayName}
                  </h3>
                  <p className="text-sm leading-relaxed text-white/85">
                    {heroText?.trim() || t('portalPreviewDescription')}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <span className="rounded-full border border-white/25 bg-white/10 px-3 py-1 text-xs backdrop-blur">
                      {t('primaryColorLabel')}
                    </span>
                    <span className="rounded-full border border-white/25 bg-white/10 px-3 py-1 text-xs backdrop-blur">
                      {theme?.fontFamily || t('themeDefaultLabel')}
                    </span>
                  </div>
                </div>
              </section>
            </div>
          </div>

          <div className="border-primary/20 bg-primary/5 text-muted-foreground mt-4 flex gap-3 rounded-xl border p-3.5 text-xs leading-relaxed">
            <Eye className="text-primary mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <p>{t('portalPreviewWorkspaceNote')}</p>
          </div>
          <p className="text-muted-foreground mt-4 text-center text-xs">{t('portalPreviewHint')}</p>
          <div className="mt-4 flex justify-end">
            <Button type="button" onClick={() => onOpenChange(false)}>
              {t('themeCancel')}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
