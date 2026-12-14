/**
 * **Registry des référentiels** — table de correspondance
 * `resource name → { Details, Form }` pour la section
 * `/admin/reference`.
 *
 * **Contrat d'enregistrement** — Chaque ressource déclare ses propres
 * composants Details/Form. Exemple de forme d'une entrée :
 *
 *   ```tsx
 *   import { CountriesDetails } from '../countries/details';
 *   import { CountriesForm } from '../countries/form';
 *
 *   export const referenceRegistry: ResourceRegistry = {
 *     countries: {
 *       labelKey: 'admin.reference.countries.singular',
 *       Details: CountriesDetails,
 *       Form: CountriesForm,
 *     },
 *   };
 *   ```
 *
 * **Composants** — Chaque ressource déclare ses propres `details.tsx` et
 * `form.tsx`. Les taux de change sont volontairement sans formulaire :
 * la table backend est append-only et ne permet ni création, ni édition,
 * ni suppression par l’interface.
 *
 * **Convention de nommage** — la clé DOIT correspondre au segment URL
 * juste après `/admin/reference` :
 *   - `/admin/reference/countries`           → `"countries"`
 *   - `/admin/reference/currencies`          → `"currencies"`
 *   - `/admin/reference/locales`             → `"locales"`
 *   - `/admin/reference/exchange-rates`      → `"exchange-rates"`
 *   - `/admin/reference/identifier-schemes`  → `"identifier-schemes"`
 *   - `/admin/reference/tax-authorities`     → `"tax-authorities"`
 *   - `/admin/reference/tax-centres`         → `"tax-centres"`
 *
 * ⚠️ **`labelKey` — clé i18n du label singulier** — Utilisé pour les
 *    titres composites ("Détails · Pays"). Ajouter en i18n :
 *      - `admin.reference.countries.singular` : "Pays"
 *      - `admin.reference.currencies.singular` : "Devise"
 *      - `admin.reference.locales.singular` : "Locale"
 *      - `admin.reference.exchangeRates.singular` : "Taux"
 *      - `admin.reference.identifierSchemes.singular` : "Schéma"
 *      - `admin.reference.taxAuthorities.singular` : "Administration"
 *      - `admin.reference.taxCentres.singular` : "Centre fiscal"
 *
 * Dépend de :
 *   - **@/components/layout/resource-overlay** : `ResourceRegistry` (type)
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/admin/reference/layout.tsx`
 */

import { ResourceRegistry } from '@/components/layout/resource-overlay';
import { CountriesDetails } from '../countries/details';
import { CountriesForm } from '../countries/form';
import { CurrenciesDetails } from '../currencies/details';
import { CurrenciesForm } from '../currencies/form';
import { LocalesDetails } from '../locales/details';
import { LocalesForm } from '../locales/form';
import { ExchangeRatesDetails } from '../exchange-rates/details';
import { IdentifierSchemesDetails } from '../identifier-schemes/details';
import { IdentifierSchemesForm } from '../identifier-schemes/form';
import { TaxAuthoritiesDetails } from '../tax-authorities/details';
import { TaxAuthoritiesForm } from '../tax-authorities/form';
import { TaxCentresDetails } from '../tax-centres/details';
import { TaxCentresForm } from '../tax-centres/form';

// ════════════════════════════════════════════════════════════════════════════
// REGISTRY
// ════════════════════════════════════════════════════════════════════════════

/**
 * Registry des référentiels et composants dédiés par ressource.
 */
export const referenceRegistry: ResourceRegistry = {
  countries: {
    labelKey: 'admin.reference.countries.singular',
    Details: CountriesDetails,
    Form: CountriesForm,
  },
  currencies: {
    labelKey: 'admin.reference.currencies.singular',
    Details: CurrenciesDetails,
    Form: CurrenciesForm,
  },
  locales: {
    labelKey: 'admin.reference.locales.singular',
    Details: LocalesDetails,
    Form: LocalesForm,
  },
  'exchange-rates': {
    labelKey: 'admin.reference.exchangeRates.singular',
    Details: ExchangeRatesDetails,
  },
  'identifier-schemes': {
    labelKey: 'admin.reference.identifierSchemes.singular',
    Details: IdentifierSchemesDetails,
    Form: IdentifierSchemesForm,
  },
  'tax-authorities': {
    labelKey: 'admin.reference.taxAuthorities.singular',
    Details: TaxAuthoritiesDetails,
    Form: TaxAuthoritiesForm,
  },
  'tax-centres': {
    labelKey: 'admin.reference.taxCentres.singular',
    Details: TaxCentresDetails,
    Form: TaxCentresForm,
  },
};
