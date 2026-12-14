/**
 * Rôle : **Résolveur d'icône par nom** — convertit un identifiant
 * string (`'Building2'`, `'Users'`, `'BookOpen'`) en icône Hugeicons
 * utilisable dans le JSX, pour les interfaces pilotées par des métadonnées.
 *
 * **Pourquoi pas lucide ?** — le projet utilise
 * `@hugeicons/core-free-icons` **exclusivement** (décision
 * `packages/ui/components.json` → `"iconLibrary": "hugeicons"`).
 * Les noms canoniques sont conservés comme identifiants stables et associés
 * aux icônes Hugeicons équivalentes dans cette table.
 *
 * **2 exports** :
 *
 *   1. **`<Icon name size className? />`** — composant React qui rend
 *      l'icône correspondant au nom (ou `CircleIcon` si inconnu).
 *      C'est l'API recommandée pour les cas dynamiques
 *      (`<Icon name={group.icon} />` dans un `.map()`).
 *
 *   2. **`resolveIcon(name)`** — fonction pure qui retourne le
 *      composant hugeicons (ou `CircleIcon` fallback). Utile quand
 *      on a besoin du composant brut (passer à `<HugeiconsIcon>` avec
 *      des props custom, tester, etc.).
 *
 * ⚠️ **Subset volontaire** — le mapping couvre les noms nécessaires aux
 *    données et configurations de l’interface, dont tous les noms d'icône
 *    du référentiel de catégories Marketplace. Importer exhaustivement les
 *    ~1500 icônes hugeicons serait absurde (bundle de plusieurs Mo). Un nom
 *    inconnu tombe sur `CircleIcon` (visuellement neutre, jamais cassé).
 *
 * ⚠️ **Mapping lucide → hugeicons** — les noms à GAUCHE sont les
 *    identifiants canoniques utilisés dans les catalogues. Ce sont
 *    volontairement des noms **lucide** (plus expressifs) — les
 *    catalogues ne changent PAS. Ce fichier fait la traduction
 *    vers le composant hugeicons correspondant.
 *
 * ⚠️ **`@hugeicons/react`** — le rendu utilise `<HugeiconsIcon>` (pas
 *    `<Component />` directement) car hugeicons exporte des objets
 *    SVG (pas des composants React natifs). `<HugeiconsIcon icon={X} />`
 *    est le pattern officiel hugeicons — il pose `width`/`height`/
 *    `color` sur le `<svg>`.
 *
 * ⚠️ **Ne PAS utiliser `lucide-react`** — même si les noms y
 *    ressemblent, lucide n'est PAS dans les dépendances. Un
 *    `import { Building2 } from 'lucide-react'` casserait le build.
 *    Toujours passer par ce résolveur.
 *
 * ⚠️ **`name` — case-sensitive** — `'Building2'` (avec `B` majuscule
 *    et `2` à la fin) ≠ `'building2'`. Le mapping est un
 *    `Record<string, IconSvgElement>` — une clé inconnue retourne
 *    `CircleIcon`. Tester les noms à leur source après ajout d’une entrée.
 *
 * Dépend de :
 *   - `@hugeicons/core-free-icons` (40 icônes statiques + `CircleIcon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`, `IconSvgElement`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `components/common/metric-card.tsx` pour afficher l’icône d’une
 *     métrique configurée par données;
 *   - toute UI qui reçoit un identifiant d’icône sous forme de chaîne.
 *
 * Migrations d'origine : aucune (résolution de présentation uniquement).
 */

'use client';

import {
  Agreement01Icon,
  AppleIcon,
  Baby01Icon,
  BankIcon,
  BatteryChargingIcon,
  BedIcon,
  BeefIcon,
  BreadIcon,
  BlocksIcon,
  Book01Icon,
  BookOpen01Icon,
  BoxIcon,
  Briefcase01Icon,
  Building03Icon,
  Calendar03Icon,
  Camera01Icon,
  Car01Icon,
  ChefHatIcon,
  CheckmarkCircle02Icon,
  CircleIcon,
  Clock01Icon,
  CloudDownloadIcon,
  CreditCardIcon,
  ClothesIcon,
  CoffeeIcon,
  CroissantIcon,
  CupSodaIcon,
  CrownIcon,
  Dress01Icon,
  DumbbellIcon,
  DropletIcon,
  DrinkIcon,
  FileDownIcon,
  File02Icon,
  FishIcon,
  FlameIcon,
  FootprintsIcon,
  GamepadIcon,
  HammerIcon,
  HeadphonesIcon,
  Invoice03Icon,
  LaptopIcon,
  LeafIcon,
  Lamp01Icon,
  MilkIcon,
  MusicIcon,
  Package01Icon,
  PaletteIcon,
  PenToolIcon,
  Plug02Icon,
  RepeatIcon,
  ScissorsIcon,
  SentIcon,
  ShirtIcon,
  ShoppingBasketIcon,
  Shield01Icon,
  SmartPhone01Icon,
  SneakerIcon,
  SofaIcon,
  SparklesIcon,
  Sun01Icon,
  StoreIcon,
  TabletIcon,
  Tag01Icon,
  TruckIcon,
  TrophyIcon,
  UtensilsIcon,
  UserMultiple02Icon,
  Wallet02Icon,
  WatchIcon,
  WheatIcon,
  WrenchIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';

import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props du composant `<Icon>`.
 */
export interface IconProps {
  /** Nom canonique du catalogue (`'Building2'`, `'Users'`…). */
  name: string;
  /** Taille en pixels (défaut `16`). */
  size?: number;
  /** Classe CSS additionnelle (couleur, marges, etc.). */
  className?: string;
  /** Label accessible (défaut : absent — icône décorative). */
  'aria-label'?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// REGISTRE DES ICÔNES HUGICONS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Table de résolution `nom local → icône Hugeicons`.
 *
 * ⚠️ **Volontairement un `Record<string, IconSvgElement>`** — pas de
 *    typage strict sur les clés. Un nom absent retourne `CircleIcon`.
 *
 * ⚠️ **Ordre alphabétique** — facilite les ajouts et la revue.
 */
const ICON_RESOLUTION: Record<string, IconSvgElement> = {
  // ── Noms stockés dans `product_categories.icon_name` ──────────────
  apple: AppleIcon,
  baby: Baby01Icon,
  'battery-charging': BatteryChargingIcon,
  bed: BedIcon,
  beef: BeefIcon,
  blocks: BlocksIcon,
  book: Book01Icon,
  'book-open': BookOpen01Icon,
  box: BoxIcon,
  briefcase: Briefcase01Icon,
  calendar: Calendar03Icon,
  camera: Camera01Icon,
  car: Car01Icon,
  'check-circle': CheckmarkCircle02Icon,
  'chef-hat': ChefHatIcon,
  clock: Clock01Icon,
  'cloud-download': CloudDownloadIcon,
  cosmetic: SparklesIcon,
  croissant: CroissantIcon,
  'cup-soda': CupSodaIcon,
  digital_file: FileDownIcon,
  dress: Dress01Icon,
  drink: DrinkIcon,
  dumbbell: DumbbellIcon,
  droplet: DropletIcon,
  'file-down': FileDownIcon,
  fish: FishIcon,
  flame: FlameIcon,
  fruit: AppleIcon,
  furniture: SofaIcon,
  footprints: FootprintsIcon,
  'gamepad-2': GamepadIcon,
  headphone: HeadphonesIcon,
  hammer: HammerIcon,
  headphones: HeadphonesIcon,
  jacket: ClothesIcon,
  kitchen_utensil: UtensilsIcon,
  laptop: LaptopIcon,
  lamp: Lamp01Icon,
  meat: BeefIcon,
  music: MusicIcon,
  package: Package01Icon,
  palette: PaletteIcon,
  pants: ClothesIcon,
  'pen-tool': PenToolIcon,
  phone: SmartPhone01Icon,
  plug: Plug02Icon,
  charger: Plug02Icon,
  repeat: RepeatIcon,
  sandal: FootprintsIcon,
  scissors: ScissorsIcon,
  shirt: ShirtIcon,
  sneaker: SneakerIcon,
  smartphone: SmartPhone01Icon,
  shoe: FootprintsIcon,
  sofa: SofaIcon,
  spice: FlameIcon,
  sparkles: SparklesIcon,
  sun: Sun01Icon,
  tablet: TabletIcon,
  tag: Tag01Icon,
  tshirt: ShirtIcon,
  vegetable: LeafIcon,
  bread: BreadIcon,
  subscription: RepeatIcon,
  service_day: Briefcase01Icon,
  service_fixed: Briefcase01Icon,
  service_hour: Briefcase01Icon,
  Wheat: WheatIcon,
  Milk: MilkIcon,
  Leaf: LeafIcon,
  Coffee: CoffeeIcon,
  ShoppingBasket: ShoppingBasketIcon,
  Truck: TruckIcon,
  trophy: TrophyIcon,
  utensils: UtensilsIcon,
  watch: WatchIcon,
  wrench: WrenchIcon,
  shield: Shield01Icon,
  crown: CrownIcon,

  // ── Icônes sémantiques ─────────────────────────────────────────────
  BookOpen: BookOpen01Icon,
  Building2: Building03Icon,
  CreditCard: CreditCardIcon,
  Crown: CrownIcon,
  FileText: File02Icon,
  Handshake: Agreement01Icon,
  Landmark: BankIcon,
  Package: Package01Icon,
  Plug: Plug02Icon,
  Receipt: Invoice03Icon,
  Send: SentIcon,
  ShieldCheck: Shield01Icon,
  Store: StoreIcon,
  Users: UserMultiple02Icon,
  Wallet: Wallet02Icon,

  // ── Extensions courantes (navigation, badges, dashboards) ─────────
  Alert: CircleIcon,
  Bell: CircleIcon,
  Calendar: CircleIcon,
  Chart: CircleIcon,
  Check: CircleIcon,
  ChevronDown: CircleIcon,
  ChevronRight: CircleIcon,
  Circle: CircleIcon,
  Clock: CircleIcon,
  Cog: CircleIcon,
  Download: CircleIcon,
  Eye: CircleIcon,
  File: CircleIcon,
  Filter: CircleIcon,
  Help: CircleIcon,
  Home: CircleIcon,
  Info: CircleIcon,
  Link: CircleIcon,
  Lock: CircleIcon,
  LogOut: CircleIcon,
  Mail: CircleIcon,
  Menu: CircleIcon,
  Plus: CircleIcon,
  Search: CircleIcon,
  Settings: CircleIcon,
  Trash: CircleIcon,
  Upload: CircleIcon,
  User: CircleIcon,
  X: CircleIcon,
};

// ════════════════════════════════════════════════════════════════════════════
// API PUBLIQUE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Retourne le composant hugeicons correspondant à `name`.
 *
 * ⚠️ **Fallback `CircleIcon`** — un nom inconnu retourne un cercle
 *    neutre, jamais `undefined`.
 *
 * @param name - Nom canonique (`'Building2'`, `'Users'`…).
 * @returns Composant hugeicons (ou `CircleIcon`).
 *
 * @example
 *   ```ts
 *   const Icon = resolveIcon(group.icon);
 *   <HugeiconsIcon icon={Icon} size={16} />
 *   ```
 */
export function resolveIcon(name: string): IconSvgElement {
  return ICON_RESOLUTION[name] ?? CircleIcon;
}

/**
 * Composant React qui rend l'icône correspondant au nom.
 *
 * ⚠️ **Décoratif par défaut** — `aria-hidden="true"` sauf si
 *    `aria-label` explicite. Pour les icônes porteuses de sens
 *    (bouton sans texte), passer `aria-label="Ouvrir le menu"`.
 *
 * ⚠️ **Taille par défaut `16`** — cohérent avec les icônes shadcn
 *    (`size-4`). Passer `size={20}` pour un rendu `size-5`, etc.
 *
 * @example Icône décorative (carte de métrique)
 *   ```tsx
 *   <Icon name={group.icon} className="text-muted-foreground" />
 *   ```
 *
 * @example Icône sémantique (bouton sans texte)
 *   ```tsx
 *   <Icon name="LogOut" aria-label="Se déconnecter" />
 *   ```
 */
export function Icon({ name, size = 16, className, 'aria-label': ariaLabel }: IconProps) {
  const IconComponent = resolveIcon(name);

  return (
    <HugeiconsIcon
      icon={IconComponent}
      size={size}
      className={cn('shrink-0', className)}
      aria-hidden={ariaLabel ? undefined : 'true'}
      aria-label={ariaLabel}
    />
  );
}

Icon.displayName = 'Icon';
