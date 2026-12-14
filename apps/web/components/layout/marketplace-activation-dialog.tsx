'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import {
  ArrowLeft01Icon,
  ArrowRight01Icon,
  Globe02Icon,
  Store01Icon,
  UserGroupIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@workspace/ui/components/dialog';
import { Button } from '@workspace/ui/components/button';
import { Input } from '@workspace/ui/components/input';
import { Spinner } from '@/components/common/loading';
import { FormAlert } from '@/components/form/form-alert';
import { WELCOME_SLIDES } from '@/features/me/organizations/organization-welcome-carousel';
import { useOrganization, usePublishOrganizationMarketplace } from '@/features/organizations/hooks';
import { useRouter } from '@/i18n/navigation';
import { toApiError } from '@/lib/api/errors';
import { PERMISSION } from '@/lib/constants/permissions';
import { orgPaths } from '@/lib/constants/routes';
import { meKeys } from '@/lib/state/query-keys';
import { MARKETPLACE_ACTIVATION_EVENT } from '@/components/marketplace/marketplace-activation';
import { useAuth } from '@/providers/auth-provider';
import { cn } from '@workspace/ui/lib/utils';

const FEATURE_CARDS = [
  { id: 'catalog', icon: Store01Icon, imageIndex: 2 },
  { id: 'discoverability', icon: Globe02Icon, imageIndex: 0 },
  { id: 'contact', icon: UserGroupIcon, imageIndex: 1 },
] as const;

function createSlug(value: string): string {
  const slug = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 62)
    .replace(/-+$/g, '');

  return slug.length >= 3 ? slug : 'mon-organisation';
}

export function MarketplaceActivationDialog() {
  const t = useTranslations('organizations.marketplaceActivation');
  const router = useRouter();
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const prefersReducedMotion = useReducedMotion();
  const [request, setRequest] = useState<{ organizationId: string | null; version: number }>({
    organizationId: null,
    version: 0,
  });
  const [slugInput, setSlugInput] = useState<string | null>(null);
  const [activeFeature, setActiveFeature] = useState(0);
  const [publicationValidationError, setPublicationValidationError] = useState<string | null>(null);
  const organizationId = request.organizationId;

  useEffect(() => {
    const handleRequest = (event: Event) => {
      const { organizationId: requestedId } = (event as CustomEvent<{ organizationId: string }>)
        .detail;

      setRequest((current) => ({ organizationId: requestedId, version: current.version + 1 }));
      setSlugInput(null);
      setActiveFeature(0);
      setPublicationValidationError(null);
    };

    window.addEventListener(MARKETPLACE_ACTIVATION_EVENT, handleRequest);
    return () => window.removeEventListener(MARKETPLACE_ACTIVATION_EVENT, handleRequest);
  }, []);

  const organizationQuery = useOrganization(organizationId ?? '');
  const canPublish = Boolean(
    organizationId &&
    session?.organizationPermissions[organizationId]?.includes(PERMISSION.MARKETPLACE_PUBLISH),
  );
  const organization = organizationQuery.data;
  const open = Boolean(organizationId && !organization?.isMarketplacePublic);
  const suggestedSlug = organization
    ? organization.slug || createSlug(organization.tradeName || organization.legalName)
    : '';
  const slug = slugInput ?? suggestedSlug;
  const slugIsValid = /^[a-z0-9][a-z0-9-]{1,60}[a-z0-9]$/.test(slug);

  useEffect(() => {
    if (!organizationId || !organization?.isMarketplacePublic) return;

    router.push(orgPaths(organizationId).marketplace.root);
  }, [organization, organizationId, request.version, router]);

  const publication = usePublishOrganizationMarketplace({
    onSuccess: async () => {
      if (!organizationId) return;

      await queryClient.invalidateQueries({ queryKey: meKeys.organizations() });
      const destination = orgPaths(organizationId).marketplace;
      setPublicationValidationError(null);
      setRequest((current) => ({ organizationId: null, version: current.version + 1 }));
      router.push(destination.root);
      router.refresh();
    },
  });

  const closeDialog = (nextOpen: boolean) => {
    if (!nextOpen) {
      setRequest((current) => ({ organizationId: null, version: current.version + 1 }));
      setSlugInput(null);
      setPublicationValidationError(null);
      publication.reset();
    }
  };

  const feature = FEATURE_CARDS[activeFeature]!;
  const FeatureIcon = feature.icon;
  const slide = WELCOME_SLIDES[feature.imageIndex]!;
  const transitionDuration = prefersReducedMotion ? 0 : 0.3;

  return (
    <Dialog open={open} onOpenChange={closeDialog}>
      <DialogContent className="max-h-[min(90dvh,52rem)] w-[calc(100%-1rem)] gap-0 overflow-y-auto rounded-2xl p-0 sm:max-w-5xl">
        <div className="grid min-h-0 lg:grid-cols-[1fr_0.92fr]">
          <div className="bg-muted relative flex min-h-52 flex-col justify-end overflow-hidden p-5 text-white sm:min-h-64 sm:p-7 lg:min-h-[38rem]">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={feature.id}
                className="absolute inset-0"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: transitionDuration }}
              >
                <Image
                  src={slide.image}
                  alt=""
                  fill
                  unoptimized
                  sizes="(max-width: 1024px) 100vw, 50vw"
                  className="object-cover"
                />
              </motion.div>
            </AnimatePresence>
            <div className="bg-linear-to-t absolute inset-0 from-slate-950/90 via-slate-950/30 to-slate-950/10" />
            <div className="relative z-10">
              <span className="mb-3 inline-flex size-10 items-center justify-center rounded-xl border border-white/25 bg-slate-950/25 backdrop-blur">
                <HugeiconsIcon icon={FeatureIcon} className="size-5" aria-hidden />
              </span>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-white/75">
                {t('featureCount', { current: activeFeature + 1, total: FEATURE_CARDS.length })}
              </p>
              <h2 className="mt-2 text-xl font-semibold sm:text-2xl">
                {t(`features.${feature.id}.title`)}
              </h2>
              <p className="mt-2 max-w-lg text-sm leading-relaxed text-white/80">
                {t(`features.${feature.id}.description`)}
              </p>
              <div className="mt-5 flex items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="icon"
                  aria-label={t('previousFeature')}
                  onClick={() =>
                    setActiveFeature(
                      (current) => (current - 1 + FEATURE_CARDS.length) % FEATURE_CARDS.length,
                    )
                  }
                  className="size-9 rounded-full"
                >
                  <HugeiconsIcon icon={ArrowLeft01Icon} className="size-4" aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="icon"
                  aria-label={t('nextFeature')}
                  onClick={() =>
                    setActiveFeature((current) => (current + 1) % FEATURE_CARDS.length)
                  }
                  className="size-9 rounded-full"
                >
                  <HugeiconsIcon icon={ArrowRight01Icon} className="size-4" aria-hidden />
                </Button>
                <div className="ms-1 flex items-center gap-1.5" aria-hidden>
                  {FEATURE_CARDS.map((item, index) => (
                    <span
                      key={item.id}
                      className={cn(
                        'h-1.5 rounded-full transition-all',
                        activeFeature === index ? 'w-6 bg-white' : 'w-1.5 bg-white/55',
                      )}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="flex min-h-0 flex-col p-5 sm:p-7">
            <DialogHeader className="text-start">
              <p className="text-primary text-xs font-semibold uppercase tracking-[0.16em]">
                {t('eyebrow')}
              </p>
              <DialogTitle className="mt-2 text-2xl font-semibold tracking-tight">
                {t('dialogTitle')}
              </DialogTitle>
              <DialogDescription className="text-sm leading-relaxed">
                {t('dialogDescription')}
              </DialogDescription>
            </DialogHeader>

            <div className="mt-5 space-y-4">
              <ol className="space-y-3">
                {(['stepProfile', 'stepSlug', 'stepPublish'] as const).map((step, index) => (
                  <li key={step} className="flex gap-3">
                    <span className="bg-primary/10 text-primary flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold">
                      {index + 1}
                    </span>
                    <div>
                      <p className="text-sm font-medium">{t(`${step}.title`)}</p>
                      <p className="text-muted-foreground mt-0.5 text-xs leading-relaxed">
                        {t(`${step}.description`)}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>

              {organizationQuery.isPending ? (
                <div className="text-muted-foreground flex min-h-24 items-center justify-center gap-2 text-sm">
                  <Spinner className="size-4" />
                  {t('loading')}
                </div>
              ) : organizationQuery.error ? (
                <p
                  className="text-destructive border-destructive/20 bg-destructive/5 rounded-xl border p-3 text-sm"
                  role="alert"
                >
                  {toApiError(organizationQuery.error).detail}
                </p>
              ) : organization ? (
                <form
                  className="space-y-3"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!organizationId) {
                      setPublicationValidationError(t('errors.missingOrganization'));
                      return;
                    }
                    if (!canPublish || !slugIsValid) {
                      setPublicationValidationError(t('errors.invalidSlug'));
                      return;
                    }
                    setPublicationValidationError(null);
                    publication.mutate({ id: organizationId, body: { slug } });
                  }}
                >
                  <div className="space-y-1.5">
                    <label htmlFor="marketplace-public-slug" className="text-sm font-medium">
                      {t('slugLabel')}
                    </label>
                    <div className="bg-background focus-within:ring-ring/40 flex min-w-0 items-center rounded-lg border focus-within:ring-2">
                      <span className="text-muted-foreground hidden shrink-0 ps-3 text-xs sm:inline">
                        guc.cm/
                      </span>
                      <Input
                        id="marketplace-public-slug"
                        value={slug}
                        onChange={(event) => {
                          setSlugInput(event.target.value.toLowerCase());
                          setPublicationValidationError(null);
                        }}
                        placeholder={t('slugPlaceholder')}
                        minLength={3}
                        maxLength={62}
                        pattern="[a-z0-9][a-z0-9-]*[a-z0-9]"
                        required
                        disabled={!canPublish || publication.isPending}
                        aria-describedby="marketplace-slug-hint"
                        className="border-0 shadow-none focus-visible:ring-0"
                      />
                    </div>
                    <p id="marketplace-slug-hint" className="text-muted-foreground text-xs">
                      {t('slugHint')}
                    </p>
                  </div>

                  {!canPublish && (
                    <p className="text-muted-foreground bg-muted/60 rounded-lg p-3 text-xs leading-relaxed">
                      {t('permissionRequired')}
                    </p>
                  )}
                  <FormAlert
                    alert={
                      publicationValidationError ??
                      (publication.error ? toApiError(publication.error) : null)
                    }
                  />

                  <DialogFooter className="mt-5 flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                    <Button type="button" variant="outline" onClick={() => closeDialog(false)}>
                      {t('cancel')}
                    </Button>
                    <Button
                      type="submit"
                      disabled={!canPublish || !slugIsValid || publication.isPending}
                    >
                      {publication.isPending ? (
                        <>
                          <Spinner className="me-2 size-4" />
                          {t('publishing')}
                        </>
                      ) : (
                        t('publish')
                      )}
                    </Button>
                  </DialogFooter>
                </form>
              ) : null}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
