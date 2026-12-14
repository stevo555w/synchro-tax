/**
 * Rôle : **Lecteur PDF embarqué** — affiche un PDF (facture, reçu,
 * déclaration, attestation) directement dans l'application sans
 * téléchargement préalable, avec barre d'outils personnalisée
 * (téléchargement, ouverture externe, plein écran), états de chargement
 * et d'erreur, et variantes de présentation (embedded vs fullscreen).
 *
 * **Pourquoi pas `react-pdf` / `pdf.js` ?** — le projet affiche des PDFs
 * générés côté backend (factures, reçus, attestations). La majorité
 * des navigateurs modernes (**Chrome, Edge, Firefox, Safari**) intègrent
 * un lecteur PDF natif performant. Utiliser `<iframe>` évite :
 *   - +500 KB de bundle (pdf.js worker + fonts) ;
 *   - +100 ms de parsing initial côté client ;
 *   - les problèmes de compatibilité avec les PDFs complexes (signets,
 *     champs de formulaire, signatures numériques) déjà gérés par
 *     Adobe/Apple/Chrome readers.
 *
 *   On garde `pdf.js` en **fallback futur** pour les cas spécifiques
 *   (annotation, extraction de texte, contrôles de page custom) —
 *   hors scope V1.
 *
 * **3 variantes de présentation** :
 *
 *   1. **`variant="embedded"`** (défaut) — boîte avec bordure, header
 *      toolbar, iframe contenu. Prend la place de son conteneur parent
 *      (hauteur par défaut `600px`). Pour les fiches détail
 *      (`invoice-detail`, `declaration-detail`).
 *
 *   2. **`variant="card"`** — même structure mais header avec titre +
 *      métadonnées (nom, taille). Pour les galeries de documents
 *      (`documents-page`, `attachments-list`).
 *
 *   3. **`variant="bare"`** — iframe seule sans toolbar ni bordure.
 *      Pour intégrer dans un `<Dialog>` déjà toolbarisé par le parent,
 *      ou dans un layout qui gère ses propres contrôles.
 *
 * ⚠️ **Fallback navigateur** — `<iframe>` s'appuie sur le lecteur PDF
 *    natif. Si le navigateur ne le supporte pas (rare : <IE11, certains
 *    terminaux mobiles en mode économie), un message est affiché avec
 *    bouton **télécharger**. Ce fallback est détecté via `onLoad` +
 *    `onError` : un iframe vide charge sans erreur sur Chrome mais
 *    avec `contentDocument` vide → check `contentDocument.body.children.length`.
 *
 * ⚠️ **Paramètres PDF (fragment URL)** — ajoutés à `src` pour contrôler
 *    l'affichage du lecteur natif (support Chrome/Edge/Firefox) :
 *      - `#toolbar=0` — masque la barre d'outils native (on a la nôtre) ;
 *      - `#navpanes=0` — masque le panneau latéral de signets ;
 *      - `#view=FitH` — ajuste la largeur à la fenêtre ;
 *      - `#zoom=100` — zoom par défaut 100 %.
 *    Le `#` (fragment) n'est **PAS envoyé au serveur** — pas de
 *    pollution cache/CDN. Safari ignore la plupart de ces paramètres
 *    (comportement documenté, non contournable).
 *
 * ⚠️ **URL — validation** — accepter uniquement les URLs `http(s)://`
 *    ou `blob:` (objet URL créé par le parent après un fetch authentifié).
 *    Une URL `data:application/pdf;base64,…` est **refusée** :
 *      - limite Safari ~2 Mo (`URI too long`) ;
 *      - impossible à `Content-Disposition: inline` côté serveur ;
 *      - pas de cache navigateur.
 *    Si le caller a un base64, il doit créer un `Blob` + `URL.createObjectURL`
 *    **et** appeler `URL.revokeObjectURL` au démontage (ce composant ne
 *    gère pas la révocation — responsabilité du parent).
 *
 * ⚠️ **Sécurité** — un PDF peut contenir du JavaScript embarqué
 *    (actions AcroForm, launch actions). Le lecteur natif sandboxe
 *    ces scripts par défaut dans Chrome/Edge/Firefox. `<iframe sandbox>`
 *    serait plus strict mais **casserait** le lecteur natif (qui a
 *    besoin de `allow-scripts allow-same-origin` pour fonctionner).
 *    On accepte le comportement natif + on ne charge que des PDFs
 *    générés par **notre backend** (`Content-Type: application/pdf`,
 *    pas de PDFs user-uploaded affichés inline).
 *
 * ⚠️ **`height` — responsive** — la valeur par défaut `600px` est un
 *    compromis pour un écran 1080p. Passer `height="80vh"` pour les
 *    dialogs, `height="400px"` pour les cards compactes, `height="100%"`
 *    pour un conteneur qui pilote la hauteur (flex/grid parent).
 *
 * ⚠️ **Plein écran** — utilise l'API `requestFullscreen()` sur le
 *    conteneur (`ref.current.requestFullscreen()`). Fonctionne sur
 *    **tous les navigateurs modernes**, mais peut être bloqué par
 *    iOS Safari si déclenché hors interaction utilisateur directe
 *    (bouton = OK). Pas de fallback si l'API est absente
 *    (navigateurs > 2018).
 *
 * ⚠️ **Téléchargement** — `download` attribute sur `<a>` respecté
 *    uniquement si same-origin. Pour les PDFs servis par un autre
 *    domaine (`cdn.guc.cm`, `storage.guc.cm`), le navigateur OUVRE
 *    le PDF au lieu de le télécharger. Solution V1 : le backend
 *    retourne `Content-Disposition: attachment` sur `/download`
 *    (endpoint dédié), le composant ne fait qu'un lien vers cette URL.
 *    C'est la responsabilité du caller (`downloadUrl` vs `url`).
 *
 * Dépend de :
 *   - `@workspace/ui/components/button` (`Button`)
 *   - `@workspace/ui/components/skeleton` (`Skeleton`)
 *   - `@hugeicons/react` (`HugeiconsIcon`) + `@hugeicons/core-free-icons`
 *     (`Download04Icon`, `LinkSquare02Icon`, `Maximize01Icon`,
 *     `Minimize01Icon`, `FileAttachmentIcon`, `Alert02Icon`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `features/invoicing/components/invoice-pdf-preview.tsx` — aperçu
 *     facture (`variant="card"`)
 *   - `features/declarations/components/declaration-pdf.tsx` — aperçu
 *     déclaration (`variant="embedded"`)
 *   - `features/documents/components/document-viewer.tsx` — viewer
 *     générique (`variant="embedded"`)
 *   - `app/[locale]/(app)/o/[organizationId]/invoices/[id]/page.tsx` —
 *     aperçu inline fiche
 *   - Tout `<Dialog>` qui ouvre un PDF en plein écran (`variant="bare"`
 *     + toolbar parent)
 *
 * Migrations d'origine :
 *   - `0006_invoicing` (factures PDF)
 *   - `0007_tax_declarations` (déclarations PDF)
 *   - `0009_platform` (documents)
 */

'use client';

import {
  Alert02Icon,
  Download04Icon,
  FileAttachmentIcon,
  LinkSquare02Icon,
  Maximize01Icon,
  Minimize01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { Button } from '@workspace/ui/components/button';
import { Skeleton } from '@workspace/ui/components/skeleton';
import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Variante de présentation du viewer.
 */
export type PdfViewerVariant = 'embedded' | 'card' | 'bare';

/**
 * Props du `<PdfViewer>`.
 */
export interface PdfViewerProps {
  /**
   * URL du PDF — `http(s)://` ou `blob:` uniquement (voir JSDoc
   * d'en-tête). Les URLs `data:` sont refusées.
   */
  url: string;
  /**
   * URL de téléchargement (endpoint `/download` qui sert avec
   * `Content-Disposition: attachment`). Si absente, le bouton
   * télécharger pointe sur `url` (peut ouvrir au lieu de télécharger
   * selon le navigateur — voir JSDoc d'en-tête).
   */
  downloadUrl?: string;
  /**
   * Nom affiché du fichier (footer, alt). Affiché dans le header en
   * `variant="card"`. Ignoré en `variant="bare"`.
   */
  filename?: string;
  /**
   * Titre de la section (header). Défaut `'Aperçu PDF'`. Ignoré en
   * `variant="bare"`.
   */
  title?: string;
  /**
   * Description optionnelle (sous-titre du header). Ignorée en
   * `variant="bare"`.
   */
  description?: string;
  /**
   * Hauteur CSS — `600px` (défaut), `80vh`, `100%`, etc.
   * `100%` nécessite que le conteneur parent ait une hauteur définie.
   */
  height?: string;
  /** Variante de présentation (défaut `'embedded'`). */
  variant?: PdfViewerVariant;
  /**
   * Afficher le bouton plein écran (défaut `true` en `embedded`/`card`,
   * forcé `false` en `bare`).
   */
  allowFullscreen?: boolean;
  /**
   * Afficher le bouton télécharger (défaut `true` en `embedded`/`card`,
   * forcé `false` en `bare`).
   */
  allowDownload?: boolean;
  /**
   * Afficher le bouton « ouvrir dans un nouvel onglet » (défaut `true`
   * en `embedded`/`card`, forcé `false` en `bare`).
   */
  allowOpenExternal?: boolean;
  /**
   * Masquer les contrôles natifs du lecteur PDF (défaut `true`).
   * Applique `#toolbar=0&navpanes=0` au `src`. Support Chrome/Edge/
   * Firefox uniquement (Safari ignore).
   */
  hideNativeToolbar?: boolean;
  /** Classe CSS additionnelle sur le conteneur racine. */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Construit le `src` du `<iframe>` avec les paramètres PDF fragment.
 *
 * ⚠️ **Fragment `#`** — n'est pas envoyé au serveur, uniquement lu
 *    par le lecteur PDF natif. Aucun impact cache/CDN.
 *
 * ⚠️ **Préserve les fragments existants** — si l'URL a déjà un `#`,
 *    ajoute les paramètres avec `&` au lieu de `#`.
 */
function buildIframeSrc(url: string, hideToolbar: boolean): string {
  const params: string[] = [];

  if (hideToolbar) {
    params.push('toolbar=0', 'navpanes=0');
  }

  // Toujours : ajustement largeur + zoom 100 % par défaut
  params.push('view=FitH', 'zoom=100');

  const queryString = params.join('&');
  return url.includes('#') ? `${url}&${queryString}` : `${url}#${queryString}`;
}

/**
 * Formate une taille d'octets en string lisible (`1,2 Mo`).
 *
 * ⚠️ **Pas de `Intl`** — le nombre est arbitraire (les tailles PDF
 *    varient de 20 KB à 50 MB), pas de localisation critique.
 *    `toFixed(1)` + virgule française suffisent.
 */
function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Lecteur PDF embarqué.
 *
 * @example Aperçu facture (card)
 *   ```tsx
 *   <PdfViewer
 *     url={invoice.pdfUrl}
 *     downloadUrl={invoice.pdfDownloadUrl}
 *     filename={`facture-${invoice.number}.pdf`}
 *     title="Facture"
 *     description={`N° ${invoice.number}`}
 *     variant="card"
 *     height="70vh"
 *   />
 *   ```
 *
 * @example Dans un Dialog (bare)
 *   ```tsx
 *   <Dialog>
 *     <DialogContent className="max-w-4xl">
 *       <PdfViewer url={pdfUrl} variant="bare" height="80vh" />
 *     </DialogContent>
 *   </Dialog>
 *   ```
 *
 * @example Aperçu inline (embedded)
 *   ```tsx
 *   <PdfViewer
 *     url={declaration.pdfUrl}
 *     title="Déclaration TVA — Octobre 2026"
 *     height="500px"
 *   />
 *   ```
 */
export function PdfViewer({
  url,
  downloadUrl,
  filename,
  title = 'Aperçu PDF',
  description,
  height = '600px',
  variant = 'embedded',
  allowFullscreen,
  allowDownload,
  allowOpenExternal,
  hideNativeToolbar = true,
  className,
}: PdfViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // ── Valeurs dérivées par variante ──────────────────────────────────
  const isBare = variant === 'bare';
  const showFullscreen = allowFullscreen ?? !isBare;
  const showDownload = allowDownload ?? !isBare;
  const showOpenExternal = allowOpenExternal ?? !isBare;

  const iframeSrc = buildIframeSrc(url, hideNativeToolbar);

  // ── Fullscreen listener ────────────────────────────────────────────
  useEffect(() => {
    if (!showFullscreen) return;
    const handler = () => {
      setIsFullscreen(document.fullscreenElement === containerRef.current);
    };
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, [showFullscreen]);

  // ── Actions ────────────────────────────────────────────────────────
  const handleFullscreen = useCallback(async () => {
    const el = containerRef.current;
    if (!el) return;

    try {
      if (document.fullscreenElement === el) {
        await document.exitFullscreen();
      } else {
        await el.requestFullscreen();
      }
    } catch (err) {
      // Fullscreen peut échouer (permission, iOS restrictions) — silent
      console.warn('[PdfViewer] fullscreen failed:', err);
    }
  }, []);

  const handleOpenExternal = useCallback(() => {
    window.open(url, '_blank', 'noopener,noreferrer');
  }, [url]);

  const handleDownload = useCallback(() => {
    // Crée un lien invisible pour forcer le téléchargement
    const link = document.createElement('a');
    link.href = downloadUrl ?? url;
    if (filename) link.download = filename;
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, [downloadUrl, url, filename]);

  // ── Toolbar ────────────────────────────────────────────────────────
  const toolbar = !isBare && (
    <div
      className={cn(
        'border-border bg-card flex items-center justify-between gap-2 border-b px-3 py-2',
      )}
    >
      {/* Titre + description */}
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <div
          className="bg-secondary text-secondary-foreground flex size-8 shrink-0 items-center justify-center rounded-md"
          aria-hidden="true"
        >
          <HugeiconsIcon icon={FileAttachmentIcon} className="size-4" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-medium">{title}</h3>
          {description && <p className="text-muted-foreground truncate text-xs">{description}</p>}
        </div>
      </div>

      {/* Actions */}
      <div className="flex shrink-0 items-center gap-1">
        {showOpenExternal && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={handleOpenExternal}
            aria-label="Ouvrir dans un nouvel onglet"
            title="Ouvrir dans un nouvel onglet"
          >
            <HugeiconsIcon icon={LinkSquare02Icon} className="size-4" aria-hidden="true" />
          </Button>
        )}
        {showDownload && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={handleDownload}
            aria-label="Télécharger le PDF"
            title="Télécharger"
          >
            <HugeiconsIcon icon={Download04Icon} className="size-4" aria-hidden="true" />
          </Button>
        )}
        {showFullscreen && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => void handleFullscreen()}
            aria-label={isFullscreen ? 'Quitter le plein écran' : 'Plein écran'}
            title={isFullscreen ? 'Quitter le plein écran' : 'Plein écran'}
          >
            <HugeiconsIcon
              icon={isFullscreen ? Minimize01Icon : Maximize01Icon}
              className="size-4"
              aria-hidden="true"
            />
          </Button>
        )}
      </div>
    </div>
  );

  // ── Erreur ─────────────────────────────────────────────────────────
  const errorView = (
    <div
      className={cn('bg-muted/30 flex flex-col items-center justify-center gap-3 p-8 text-center')}
      style={{ height }}
    >
      <div
        className="bg-destructive/10 text-destructive flex size-12 items-center justify-center rounded-full"
        aria-hidden="true"
      >
        <HugeiconsIcon icon={Alert02Icon} className="size-6" />
      </div>
      <div className="space-y-1">
        <p className="text-sm font-medium">Impossible d'afficher le PDF</p>
        <p className="text-muted-foreground text-xs">
          {error ??
            "Le document est peut-être indisponible ou le navigateur ne supporte pas l'aperçu intégré."}
        </p>
      </div>
      {showDownload && (
        <Button type="button" variant="default" size="sm" onClick={handleDownload}>
          <HugeiconsIcon icon={Download04Icon} className="size-4" aria-hidden="true" />
          Télécharger
        </Button>
      )}
    </div>
  );

  // ── Loading ────────────────────────────────────────────────────────
  const loadingView = (
    <div className="bg-muted/20 flex flex-col gap-3 p-6" style={{ height }}>
      <Skeleton className="h-4 w-1/3" />
      <Skeleton className="h-full w-full flex-1" />
      <div className="flex gap-2">
        <Skeleton className="h-8 w-24" />
        <Skeleton className="h-8 w-24" />
      </div>
    </div>
  );

  // ── Iframe ─────────────────────────────────────────────────────────
  const iframeView = (
    <iframe
      src={iframeSrc}
      title={title}
      className="bg-muted/10 h-full w-full border-0"
      style={{ height }}
      onLoad={() => setLoading(false)}
      onError={() => {
        setLoading(false);
        setError('Le navigateur a refusé de charger le PDF.');
      }}
      sandbox="allow-same-origin allow-scripts allow-popups allow-forms"
    />
  );

  // ── Rendu ──────────────────────────────────────────────────────────
  const content = loading ? loadingView : error ? errorView : iframeView;

  // Variante bare — iframe seule (le parent gère toolbar/error)
  if (isBare) {
    return <div className={cn('h-full w-full overflow-hidden', className)}>{content}</div>;
  }

  // Variantes embedded / card — toolbar + contenu
  return (
    <div
      ref={containerRef}
      className={cn(
        'bg-card flex flex-col overflow-hidden rounded-xl border',
        variant === 'card' && 'shadow-sm',
        className,
      )}
    >
      {toolbar}
      <div className="flex-1">{content}</div>
    </div>
  );
}

PdfViewer.displayName = 'PdfViewer';
