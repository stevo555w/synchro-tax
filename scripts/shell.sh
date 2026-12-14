#!/usr/bin/env bash
#
# scripts/scaffold-admin-marketplace.sh
#
# Crée les pages admin manquantes du module Marketplace.
# Idempotent : skip si le fichier existe déjà.
#
# Usage :
#   bash scripts/scaffold-admin-marketplace.sh
#   DRY_RUN=1 bash scripts/scaffold-admin-marketplace.sh  # simulation

set -euo pipefail

ROOT="apps/web/app/[locale]/(app)"
CREATED=0
SKIPPED=0
DRY_RUN="${DRY_RUN:-0}"

write_file() {
  local path="$1"
  local content="$2"
  if [ -f "$path" ]; then
    SKIPPED=$((SKIPPED + 1))
    echo "⏭  $path (existe)"
    return
  fi
  if [ "$DRY_RUN" = "1" ]; then
    echo "🔍 [dry] $path"
    CREATED=$((CREATED + 1))
    return
  fi
  mkdir -p "$(dirname "$path")"
  printf '%s' "$content" > "$path"
  CREATED=$((CREATED + 1))
  echo "✅ $path"
}

# ═══════════════════════════════════════════════════════════════
# 1. Layout du module (n'existe pas encore)
# ═══════════════════════════════════════════════════════════════

write_file "$ROOT/admin/marketplace/layout.tsx" "$(cat <<'EOF'
import { Suspense, type ReactNode } from 'react';

import { PlatformPermissionLayout } from '@/components/layout/platform-permission-layout';
import { PERMISSION } from '@/lib/constants/permissions';

/**
 * Layout du module admin — Marketplace.
 *
 * ⚠️ Gère UNIQUEMENT les référentiels GLOBAUX du catalogue :
 *    - catégories de produits (product_categories)
 *    - types de produits (product_types)
 *    - définitions d'attributs (product_attribute_definitions) ← déjà présent
 *    - suggestions de types (product_type_suggestions)
 *
 * Les éléments propres à une organisation (catalog_items,
 * catalog_item_images, catalog_item_attribute_values, settings)
 * vivent sous `o/[organizationId]/marketplace/*` — PAS ici.
 *
 * Permission : `platform.manage_marketplace` (séparée de
 * `platform.manage_users` pour distinguer curation éditoriale
 * de gestion comptes).
 */
export default function Layout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  return (
    <PlatformPermissionLayout
      permission={PERMISSION.PLATFORM_MANAGE_MARKETPLACE}
      params={params}
    >
      <Suspense fallback={null}>{children}</Suspense>
    </PlatformPermissionLayout>
  );
}
EOF
)"

# ═══════════════════════════════════════════════════════════════
# 2. Page hub
# ═══════════════════════════════════════════════════════════════

write_file "$ROOT/admin/marketplace/page.tsx" "$(cat <<'EOF'
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';

/**
 * Hub admin — Marketplace.
 *
 * Point d'entrée du module admin. Affiche une navigation vers
 * les 4 sous-ressources GLOBALES :
 *   - catégories de produits
 *   - types de produits
 *   - définitions d'attributs (déjà existant)
 *   - suggestions de types (à valider / rejeter)
 *
 * TODO: implémenter la grille de navigation + les compteurs.
 */
export default function Page() {
  return (
    <PageContainer size="wide">
      <PageHeader
        eyebrow="Administration"
        title="Marketplace — Référentiels"
        description="Catégories, types de produits et attributs partagés entre toutes les organisations."
      />
      <p className="text-muted-foreground text-sm">
        TODO : implémenter la navigation vers les sous-ressources.
      </p>
    </PageContainer>
  );
}
EOF
)"

write_file "$ROOT/admin/marketplace/loading.tsx" "$(cat <<'EOF'
export default function Loading() {
  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="bg-muted h-8 w-48 animate-pulse rounded" />
      <div className="bg-muted h-4 w-96 animate-pulse rounded" />
      <div className="bg-muted mt-4 h-64 animate-pulse rounded-lg" />
    </div>
  );
}
EOF
)"

# ═══════════════════════════════════════════════════════════════
# 3. Sous-ressources manquantes
# ═══════════════════════════════════════════════════════════════

mkroute() {
  local resource="$1"
  local label="$2"
  local dir="$ROOT/admin/marketplace/$resource"

  write_file "$dir/page.tsx" "$(cat <<EOF
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';

/**
 * Page placeholder — ${label}.
 *
 * Référentiel GLOBAL partagé entre toutes les organisations.
 *
 * TODO :
 *   1. Implémenter la table (features/marketplace/${resource}/table/*).
 *   2. Brancher les hooks CRUD (features/marketplace/hooks/*).
 *   3. Ajouter les actions de ligne + mutations (create/update/delete).
 */
export default function Page() {
  return (
    <PageContainer size="wide">
      <PageHeader
        eyebrow="Marketplace"
        title="${label}"
        description="Référentiel global, partagé entre toutes les organisations."
      />
      <p className="text-muted-foreground text-sm">
        TODO : implémenter la table + les queries + les actions.
      </p>
    </PageContainer>
  );
}
EOF
)"

  write_file "$dir/loading.tsx" "$(cat <<EOF
export default function Loading() {
  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="bg-muted h-8 w-48 animate-pulse rounded" />
      <div className="bg-muted h-4 w-96 animate-pulse rounded" />
      <div className="bg-muted mt-4 h-64 animate-pulse rounded-lg" />
    </div>
  );
}
EOF
)"
}

mkroute "categories"     "Catégories de produits"
mkroute "product-types"  "Types de produits"
mkroute "suggestions"    "Suggestions de types de produits"

# ═══════════════════════════════════════════════════════════════
# Récap
# ═══════════════════════════════════════════════════════════════

echo ""
echo "════════════════════════════════════════════════════"
echo "  Créés  : $CREATED"
echo "  Ignorés: $SKIPPED (déjà existants)"
echo "  Mode   : $([ "$DRY_RUN" = "1" ] && echo 'dry-run' || echo 'réel')"
echo "════════════════════════════════════════════════════"