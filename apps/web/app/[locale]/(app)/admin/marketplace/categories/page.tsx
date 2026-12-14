import { CategoriesList } from '@/features/marketplace/categories/list';

/**
 * Page d'administration du référentiel global de catégories Marketplace.
 *
 * La liste, les filtres et les vues tableau/cartes sont gérés par
 * `CategoriesList`; création, édition et détail restent dans l'overlay global.
 *
 * @returns Page complète du référentiel global.
 */
export default function Page() {
  return <CategoriesList scope="global" />;
}
