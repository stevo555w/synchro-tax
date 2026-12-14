/**
 * Rôle : **Génération et affichage de QR code** — rend un QR code SVG
 * ou Canvas pour une valeur donnée (URL de facture, lien d'invitation,
 * attestation fiscale, code de secours MFA), avec niveaux de correction
 * d'erreur configurables, couleurs personnalisables et téléchargement
 * PNG optionnel.
 *
 * **Pourquoi `qrcode.react` (vs `qrcode` npm) ?** — `qrcode.react` est
 * un wrapper React natif (composants `<QRCodeSVG>` / `<QRCodeCanvas>`
 * déclaratifs), maintenu, tree-shakeable, ~8 KB gzipped. `qrcode` npm
 * est impératif (manipulation DOM manuelle) et pèse ~15 KB. Pour du
 * rendu déclaratif dans React, `qrcode.react` est le choix idiomatique.
 *
 * **2 modes de rendu** :
 *
 *   1. **`mode="canvas"`** (défaut) — `<QRCodeCanvas>`. Rendu raster,
 *      permet le téléchargement PNG direct via `canvas.toDataURL()`.
 *      Meilleur compromis pour la majorité des usages (aperçu + export).
 *
 *   2. **`mode="svg"`** — `<QRCodeSVG>`. Rendu vectoriel, net à
 *      n'importe quelle taille. **Ne permet PAS le téléchargement PNG**
 *      (mais peut être exporté en SVG via le DOM). Meilleur pour
 *      l'impression (badges, attestations PDF) ou l'affichage très
 *      grand (poster, écran).
 *
 * **4 niveaux de correction d'erreur** (`level`) :
 *
 *   - **`'L'`** (Low) — ~7 % de tolérance. **Défaut.** Usage : URL
 *     courte, affichage écran propre.
 *   - **`'M'`** (Medium) — ~15 %. Usage : lien d'invitation, partage.
 *   - **`'Q'`** (Quartile) — ~25 %. Usage : impression, autocollant,
 *     code qui peut être partiellement abîmé.
 *   - **`'H'`** (High) — ~30 %. Usage : environnement difficile
 *     (poussière, pliure), code avec logo au centre.
 *
 *   Plus le niveau est élevé, plus le QR code est dense (modules plus
 *   petits). Choisir en fonction du support d'impression/affichage.
 *
 * ⚠️ **`size` — pixels** — taille finale en px. Pour `mode="canvas"`,
 *    la résolution est `size × devicePixelRatio` (rendu Retina
 *    préservé). Pour `mode="svg"`, la taille est vectorielle (aucune
 *    perte de qualité au zoom).
 *
 * ⚠️ **`downloadFileName` — téléchargement PNG** — uniquement
 *    disponible en `mode="canvas"`. Le bouton télécharger est masqué
 *    en `mode="svg"` (comportement documenté). Pour du SVG téléchargeable,
 *    le caller doit sérialiser le SVG du DOM — hors scope V1.
 *
 * ⚠️ **`includeMargin` — quiet zone** — un QR code doit avoir une
 *    bordure blanche (quiet zone) d'au moins 4 modules pour être
 *    scannable. `qrcode.react` v4+ utilise `marginSize` (nombre de
 *    modules, 0–8) au lieu de `includeMargin` (booléen). On expose
 *    `marginSize` avec `4` par défaut (recommandation spec QR ISO/IEC
 *    18004). Passer `0` uniquement si le QR est sur fond blanc ET
 *    entouré d'espace — sinon risque de non-scan.
 *
 * ⚠️ **Couleurs — contraste** — le contraste entre `fgColor` et
 *    `bgColor` doit être **≥ 4.5:1** (recommandation spec) pour un
 *    scan fiable. Éviter :
 *      - fg trop clair sur bg clair (`gray-300` sur blanc) ;
 *      - inversion (`fg` clair sur `bg` sombre) — certains lecteurs
 *        ne détectent pas les QR inversés (Android scan OK, iOS
 *        parfois KO).
 *    Les défauts `#000000` sur `#ffffff` sont la norme la plus sûre.
 *
 * ⚠️ **`imageSettings` — logo au centre** — possible via `imageSettings`
 *    (`src`, `height`, `width`, `excavate`). Recommandé uniquement avec
 *    `level="H"` (sinon le logo occupe trop de modules). Le logo doit
 *    couvrir **< 30 %** de la surface totale. Ne PAS utiliser pour les
 *    QR de paiement (le logo peut perturber les lecteurs bancaires).
 *
 * ⚠️ **`value` — longueur** — un QR code standard (version 4-40) peut
 *    contenir jusqu'à ~4 000 caractères alphanumériques. Au-delà, le
 *    rendu devient illisible (> version 40 non supportée). Le caller
 *    doit vérifier la longueur (`value.length < 500` recommandé pour
 *    un scan mobile fiable).
 *
 * ⚠️ **Accessibilité** — un QR code est **visuel**. Toujours fournir :
 *      - **`title`** (déjà passé à `<QRCodeCanvas>` via l'API) → nom
 *        lisible par les lecteurs d'écran (« QR code : lien de
 *        paiement pour la facture FAC-2026-001 ») ;
 *      - **fallback texte** — si le contexte est critique (paiement),
 *        afficher l'URL complète sous le QR (`<code>` copiable).
 *    Ce composant porte `role="img"` + `aria-label` sur le conteneur.
 *
 * ⚠️ **Impression** — pour les PDFs (factures, reçus, attestations),
 *    utiliser `mode="svg"` (vectoriel). Un QR canvas imprimé en
 *    300 DPI devient flou (résolution fixe). Le SVG reste net à
 *    toutes les résolutions.
 *
 * Dépend de :
 *   - `qrcode.react` (`QRCodeSVG`, `QRCodeCanvas`)
 *   - `@workspace/ui/components/button` (`Button`)
 *   - `@hugeicons/react` (`HugeiconsIcon`) + `@hugeicons/core-free-icons`
 *     (`Download04Icon`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `features/invoicing/components/invoice-qr.tsx` — QR de paiement
 *     sur facture (PDF) → `mode="svg"`, `level="M"`
 *   - `features/invoicing/components/invoice-share-dialog.tsx` — QR
 *     partage lien (écran) → `mode="canvas"` + download
 *   - `features/auth/components/mfa-enroll-qr.tsx` — QR TOTP Google
 *     Authenticator → `mode="svg"`, `level="H"`
 *   - `features/organizations/components/invite-qr.tsx` — QR invitation
 *     → `mode="canvas"`, `level="Q"` + download
 *   - `features/declarations/components/attestation-qr.tsx` — QR
 *     d'attestation → `mode="svg"`, `level="H"`
 *   - `components/common/share-dialog.tsx` — partage générique
 *
 * Migrations d'origine :
 *   - `0002_identity` (MFA enroll TOTP)
 *   - `0006_invoicing` (factures QR paiement)
 *   - `0007_tax_declarations` (attestations QR)
 *   - `0011_row_level_security` (invitations)
 */

'use client';

import { Download04Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { QRCodeCanvas, QRCodeSVG } from 'qrcode.react';
import { useCallback, useRef } from 'react';

import { Button } from '@workspace/ui/components/button';
import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Mode de rendu du QR code.
 *
 *   - `'canvas'` (défaut) — raster, supporte le téléchargement PNG ;
 *   - `'svg'` — vectoriel, net à toute taille, pas de téléchargement PNG.
 */
export type QrCodeMode = 'canvas' | 'svg';

/**
 * Niveau de correction d'erreur (tolérance de dégradation).
 *
 *   - `'L'` — Low (~7 %) ;
 *   - `'M'` — Medium (~15 %) ;
 *   - `'Q'` — Quartile (~25 %) ;
 *   - `'H'` — High (~30 %).
 */
export type QrCodeLevel = 'L' | 'M' | 'Q' | 'H';

/**
 * Props du `<QrCode>`.
 */
export interface QrCodeProps {
  /** Valeur encodée (URL, texte, données JSON). */
  value: string;
  /** Taille en pixels (défaut `200`). */
  size?: number;
  /** Niveau de correction (défaut `'L'`). */
  level?: QrCodeLevel;
  /** Mode de rendu (défaut `'canvas'`). */
  mode?: QrCodeMode;
  /** Couleur du premier plan (défaut `#000000`). */
  fgColor?: string;
  /** Couleur du fond (défaut `#ffffff`). */
  bgColor?: string;
  /**
   * Taille de la quiet zone en nombre de modules (défaut `4` — spec
   * ISO/IEC 18004). Passer `0` uniquement si le QR est entouré
   * d'espace blanc dans la mise en page.
   */
  marginSize?: number;
  /**
   * Nom du fichier pour le téléchargement PNG (défaut
   * `'qrcode.png'`). Uniquement en `mode="canvas"`.
   */
  downloadFileName?: string;
  /**
   * Afficher le bouton télécharger (défaut `true` en `mode="canvas"`,
   * forcé `false` en `mode="svg"`).
   */
  allowDownload?: boolean;
  /**
   * Label accessible (obligatoire). Décrit ce que le QR encode —
   * « Lien de paiement facture FAC-2026-001 ».
   */
  'aria-label': string;
  /** Classe CSS additionnelle sur le conteneur. */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Génération et affichage de QR code.
 *
 * @example QR de partage (écran + téléchargement)
 *   ```tsx
 *   <QrCode
 *     value="https://app.guc.cm/i/inv_abc123"
 *     size={240}
 *     level="M"
 *     mode="canvas"
 *     downloadFileName="invitation-acme.png"
 *     aria-label="QR code pour partager le lien d'invitation"
 *   />
 *   ```
 *
 * @example QR de paiement sur facture PDF (vectoriel, impression)
 *   ```tsx
 *   <QrCode
 *     value={`https://pay.guc.cm/inv/${invoice.id}`}
 *     size={120}
 *     level="M"
 *     mode="svg"
 *     aria-label={`QR code de paiement facture ${invoice.number}`}
 *   />
 *   ```
 *
 * @example QR TOTP Google Authenticator (Haute correction)
 *   ```tsx
 *   <QrCode
 *     value={totpEnroll.otpauthUrl}
 *     size={200}
 *     level="H"
 *     mode="svg"
 *     aria-label="QR code à scanner avec Google Authenticator"
 *   />
 *   ```
 *
 * @example QR avec couleurs personnalisées
 *   ```tsx
 *   <QrCode
 *     value="https://guc.cm"
 *     fgColor="#123b63"
 *     bgColor="#f8f9ff"
 *     level="Q"
 *     aria-label="QR code du site GUC"
 *   />
 *   ```
 */
export function QrCode({
  value,
  size = 200,
  level = 'L',
  mode = 'canvas',
  fgColor = '#000000',
  bgColor = '#ffffff',
  marginSize = 4,
  downloadFileName = 'qrcode.png',
  allowDownload,
  'aria-label': ariaLabel,
  className,
}: QrCodeProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  // ── Valeurs dérivées ───────────────────────────────────────────────
  const isSvg = mode === 'svg';
  const showDownload = !isSvg && (allowDownload ?? true);

  // ── Téléchargement PNG ─────────────────────────────────────────────
  const handleDownload = useCallback(() => {
    if (isSvg || !containerRef.current) return;

    // En mode canvas, `qrcode.react` rend un <canvas> dans le conteneur
    const canvas = containerRef.current.querySelector('canvas');
    if (!canvas) {
      console.warn('[QrCode] Canvas non trouvé pour le téléchargement');
      return;
    }

    try {
      const dataUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = downloadFileName;
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      console.error('[QrCode] Échec du téléchargement:', err);
    }
  }, [isSvg, downloadFileName]);

  // ── Rendu du QR ────────────────────────────────────────────────────
  const qrProps = {
    value,
    size,
    level,
    fgColor,
    bgColor,
    marginSize,
    title: ariaLabel,
  };

  const qrContent = isSvg ? <QRCodeSVG {...qrProps} /> : <QRCodeCanvas {...qrProps} />;

  return (
    <div
      className={cn('inline-flex flex-col items-center gap-3', className)}
      role="img"
      aria-label={ariaLabel}
    >
      {/* QR code */}
      <div
        ref={containerRef}
        className="bg-background inline-flex items-center justify-center rounded-lg border p-2"
        style={{ width: size + 16, height: size + 16 }}
      >
        {qrContent}
      </div>

      {/* Bouton télécharger */}
      {showDownload && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleDownload}
          aria-label={`Télécharger le QR code (${downloadFileName})`}
        >
          <HugeiconsIcon icon={Download04Icon} className="size-4" aria-hidden="true" />
          Télécharger
        </Button>
      )}
    </div>
  );
}

QrCode.displayName = 'QrCode';
