'use client';

/**
 * Formulaire de déclaration organisationnelle d’une période de régime.
 *
 * La source et l’organisation sont établies côté serveur depuis la session.
 * Le formulaire n’envoie donc que l’UUID du régime et la période semi-ouverte
 * `[from, to)`; il ne permet ni réécriture ni suppression de l’historique.
 */
import { useMemo, useState, type FormEvent } from 'react';
import { z } from 'zod';
import { keepPreviousData } from '@tanstack/react-query';
import { Cancel01Icon, FloppyDiskIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import type { RegimeAssignmentsControllerCreateBody } from '@workspace/contracts';
import { Button } from '@workspace/ui/components/button';
import { Input } from '@workspace/ui/components/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@workspace/ui/components/select';

import { ErrorState } from '@/components/common/error-state';
import { Spinner } from '@/components/common/loading';
import { FormHelpDialogText } from '@/components/form/form-help';
import { ResourceFormField as FormField } from '@/components/form/form-field';
import { CountryCodeDisplay } from '@/components/tables/factory/country-display';
import { useEnabledCountries } from '@/features/reference/hooks';
import { useCreateTaxRegimeAssignment, useOrganizationTaxRegimes } from '@/features/tax/hooks';
import { useDebounce } from '@/hooks/use-debounce';
import { useRouter } from '@/i18n/navigation';
import { orgPaths } from '@/lib/constants/routes';

type ValidationKey =
  | 'form.validation.regimeRequired'
  | 'form.validation.startRequired'
  | 'form.validation.startDate'
  | 'form.validation.endDate'
  | 'form.validation.periodOrder';

/** Produit les règles locales en utilisant les textes de la feature. */
function createSchema(t: (key: ValidationKey) => string) {
  return z
    .object({
      regimeId: z.string().uuid(t('form.validation.regimeRequired')),
      from: z.string().min(1, t('form.validation.startRequired')),
      to: z.string(),
    })
    .superRefine((values, context) => {
      const validFrom = z.iso.date().safeParse(values.from).success;
      const validTo = !values.to || z.iso.date().safeParse(values.to).success;
      if (values.from && !validFrom) {
        context.addIssue({
          code: 'custom',
          path: ['from'],
          message: t('form.validation.startDate'),
        });
      }
      if (values.to && !validTo) {
        context.addIssue({
          code: 'custom',
          path: ['to'],
          message: t('form.validation.endDate'),
        });
      }
      if (values.to && validFrom && validTo && values.to <= values.from) {
        context.addIssue({
          code: 'custom',
          path: ['to'],
          message: t('form.validation.periodOrder'),
        });
      }
    });
}

type FormValues = z.infer<ReturnType<typeof createSchema>>;
type FieldName = keyof FormValues;

/** Associe la première erreur Zod à chacun des contrôles du formulaire. */
function getFieldErrors(error: z.ZodError): Partial<Record<FieldName, string>> {
  const errors: Partial<Record<FieldName, string>> = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (field === 'regimeId' || field === 'from' || field === 'to') {
      errors[field] ??= issue.message;
    }
  }
  return errors;
}

/**
 * Permet de déclarer une affectation par l’organisation active.
 *
 * @param organizationId UUID utilisé pour isoler le cache/navigation, jamais
 *   envoyé dans la requête.
 * @returns Formulaire de sélection du régime et de sa période effective.
 */
export function TaxRegimeAssignmentForm({ organizationId }: { organizationId: string }) {
  const t = useTranslations('tax.regimeAssignments');
  const locale = useLocale();
  const router = useRouter();
  const schema = useMemo(() => createSchema((key) => t(key)), [t]);
  const [values, setValues] = useState<FormValues>({ regimeId: '', from: '', to: '' });
  const [regimeSearch, setRegimeSearch] = useState('');
  const debouncedRegimeSearch = useDebounce(regimeSearch, 300);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [formError, setFormError] = useState<Error | null>(null);
  const countries = useEnabledCountries();
  const regimeQuery = useOrganizationTaxRegimes(
    organizationId,
    { limit: 200, q: debouncedRegimeSearch.trim() || undefined },
    { placeholderData: keepPreviousData },
  );
  const create = useCreateTaxRegimeAssignment();
  const isPending = create.isPending;
  const countryByCode = useMemo(
    () => Object.fromEntries((countries.data ?? []).map((country) => [country.code, country])),
    [countries.data],
  );

  const setField = <K extends FieldName>(field: K, value: FormValues[K]) => {
    setValues((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => {
      const next = { ...current };
      delete next[field];
      return next;
    });
    setFormError(null);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = schema.safeParse(values);
    if (!parsed.success) {
      setFieldErrors(getFieldErrors(parsed.error));
      setFormError(new Error(t('form.invalidForm')));
      return;
    }

    setFormError(null);
    const body: RegimeAssignmentsControllerCreateBody = {
      regimeId: parsed.data.regimeId,
      validDuring: { from: parsed.data.from, to: parsed.data.to || null },
    };
    try {
      await create.mutateAsync({ body, idempotencyKey: crypto.randomUUID() });
      router.push(orgPaths(organizationId).taxRegimeAssignments);
      router.refresh();
    } catch (error) {
      setFormError(error instanceof Error ? error : new Error(t('form.saveError')));
    }
  };

  if (regimeQuery.isError) {
    return (
      <ErrorState
        error={regimeQuery.error}
        title={t('form.regimesError')}
        onRetry={() => void regimeQuery.refetch()}
        isPending={regimeQuery.isFetching}
        retryLabel={t('actions.retry')}
      />
    );
  }

  return (
    <form onSubmit={submit} noValidate className="flex min-h-full min-w-0 flex-col gap-6">
      <div className="bg-muted/30 rounded-lg p-4 text-sm">
        <p>{t('form.immutableHistory')}</p>
        <p className="text-muted-foreground mt-1">{t('form.periodSemantics')}</p>
      </div>

      {formError && (
        <ErrorState error={formError} retryable={false} variant="inline" className="max-w-none" />
      )}

      <FormField
        id="assignment-regime-search"
        label={t('form.searchRegimes')}
        description={t('form.searchHelp')}
        help={
          <FormHelpDialogText title={t('form.searchRegimes')} description={t('form.searchHelp')} />
        }
      >
        <Input
          id="assignment-regime-search"
          value={regimeSearch}
          onChange={(event) => setRegimeSearch(event.target.value)}
          disabled={isPending}
          autoComplete="off"
        />
      </FormField>

      <FormField
        id="assignment-regime"
        label={t('form.regime')}
        description={t('form.help.regime')}
        help={<FormHelpDialogText title={t('form.regime')} description={t('form.help.regime')} />}
        error={fieldErrors.regimeId}
        required
      >
        <Select
          value={values.regimeId || undefined}
          onValueChange={(value) => setField('regimeId', value ?? '')}
          disabled={isPending || regimeQuery.isPending}
        >
          <SelectTrigger id="assignment-regime" aria-invalid={Boolean(fieldErrors.regimeId)}>
            <SelectValue
              placeholder={
                regimeQuery.isPending ? t('form.loadingRegimes') : t('form.selectRegime')
              }
            />
          </SelectTrigger>
          <SelectContent>
            {regimeQuery.data?.items.map((regime) => {
              return (
                <SelectItem key={regime.id} value={regime.id}>
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate">{regime.label}</span>
                    <span className="text-muted-foreground flex items-center gap-2 font-mono text-xs">
                      {regime.code}
                      <CountryCodeDisplay
                        code={regime.countryCode}
                        countryByCode={countryByCode}
                        displayLocale={locale}
                        globalLabel={t('values.global')}
                      />
                    </span>
                  </span>
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
        {regimeQuery.data?.items.length === 0 && (
          <p className="text-muted-foreground mt-2 text-sm">{t('form.noRegimes')}</p>
        )}
        {regimeQuery.data?.nextCursor && (
          <p className="text-muted-foreground mt-2 text-xs">{t('form.moreRegimes')}</p>
        )}
      </FormField>

      {countries.isError && (
        <ErrorState
          error={countries.error}
          title={t('form.countriesError')}
          onRetry={() => void countries.refetch()}
          isPending={countries.isFetching}
          retryLabel={t('actions.retry')}
          variant="compact"
        />
      )}

      <section className="grid gap-4 sm:grid-cols-2">
        <FormField
          id="assignment-valid-from"
          label={t('form.validFrom')}
          description={t('form.help.validFrom')}
          help={
            <FormHelpDialogText
              title={t('form.validFrom')}
              description={t('form.help.validFrom')}
            />
          }
          error={fieldErrors.from}
          required
        >
          <Input
            id="assignment-valid-from"
            type="date"
            value={values.from}
            onChange={(event) => setField('from', event.target.value)}
            disabled={isPending}
            aria-invalid={Boolean(fieldErrors.from)}
          />
        </FormField>
        <FormField
          id="assignment-valid-to"
          label={t('form.validTo')}
          description={t('form.help.validTo')}
          help={
            <FormHelpDialogText title={t('form.validTo')} description={t('form.help.validTo')} />
          }
          error={fieldErrors.to}
        >
          <Input
            id="assignment-valid-to"
            type="date"
            value={values.to}
            onChange={(event) => setField('to', event.target.value)}
            disabled={isPending}
            min={values.from || undefined}
            aria-invalid={Boolean(fieldErrors.to)}
          />
        </FormField>
      </section>

      <FormHelpDialogText
        title={t('form.declarationHelpTitle')}
        triggerLabel={t('form.declarationHelpTrigger')}
      >
        {t('form.declarationHelp')}
      </FormHelpDialogText>

      <footer className="border-border/70 bg-background/95 sticky bottom-0 z-10 mt-auto flex flex-col-reverse gap-2 border-t px-1 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4 backdrop-blur-md sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="outline"
          disabled={isPending}
          onClick={() => router.push(orgPaths(organizationId).taxRegimeAssignments)}
          className="h-10 w-full gap-2 sm:w-auto"
        >
          <HugeiconsIcon icon={Cancel01Icon} className="size-4" aria-hidden />
          {t('actions.cancel')}
        </Button>
        <Button
          type="submit"
          disabled={isPending || regimeQuery.isPending}
          className="h-10 w-full gap-2 sm:w-auto"
        >
          {isPending && <Spinner className="size-4" />}
          {!isPending && <HugeiconsIcon icon={FloppyDiskIcon} className="size-4" aria-hidden />}
          {t(isPending ? 'actions.saving' : 'actions.submit')}
        </Button>
      </footer>
    </form>
  );
}
