import { ScopedTaxResourcePage } from '../../../_components/scoped-tax-resource-page';

/**
 * Reuses the existing tax resource pages beneath a country scope and
 * canonicalizes legacy nested detail links to the shared resource overlay.
 *
 * @param props Asynchronous locale, country, and optional resource segments.
 * @returns A scoped resource page or a localized overlay redirect.
 */
export default ScopedTaxResourcePage;
