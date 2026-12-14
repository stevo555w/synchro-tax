---
name: Institutional Enterprise Anchor
colors:
  surface: '#f8f9ff'
  surface-dim: '#cbdbf5'
  surface-bright: '#f8f9ff'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#eff4ff'
  surface-container: '#e5eeff'
  surface-container-high: '#dce9ff'
  surface-container-highest: '#d3e4fe'
  on-surface: '#0b1c30'
  on-surface-variant: '#43474e'
  inverse-surface: '#213145'
  inverse-on-surface: '#eaf1ff'
  outline: '#73777f'
  outline-variant: '#c3c6cf'
  surface-tint: '#3d608a'
  primary: '#002546'
  on-primary: '#ffffff'
  primary-container: '#123b63'
  on-primary-container: '#83a6d4'
  inverse-primary: '#a6c9f9'
  secondary: '#00629f'
  on-secondary: '#ffffff'
  secondary-container: '#76bbff'
  on-secondary-container: '#004a7a'
  tertiary: '#1d252b'
  on-tertiary: '#ffffff'
  tertiary-container: '#323b41'
  on-tertiary-container: '#9ca5ac'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#d2e4ff'
  primary-fixed-dim: '#a6c9f9'
  on-primary-fixed: '#001c37'
  on-primary-fixed-variant: '#234871'
  secondary-fixed: '#d0e4ff'
  secondary-fixed-dim: '#9acbff'
  on-secondary-fixed: '#001d34'
  on-secondary-fixed-variant: '#004a79'
  tertiary-fixed: '#dbe4ec'
  tertiary-fixed-dim: '#bfc8cf'
  on-tertiary-fixed: '#141d22'
  on-tertiary-fixed-variant: '#3f484e'
  background: '#f8f9ff'
  on-background: '#0b1c30'
  surface-variant: '#d3e4fe'
typography:
  headline-xl:
    fontFamily: Manrope
    fontSize: 32px
    fontWeight: '700'
    lineHeight: 40px
    letterSpacing: -0.02em
  headline-xl-mobile:
    fontFamily: Manrope
    fontSize: 26px
    fontWeight: '700'
    lineHeight: 34px
    letterSpacing: -0.015em
  headline-lg:
    fontFamily: Manrope
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
    letterSpacing: -0.015em
  headline-md:
    fontFamily: Manrope
    fontSize: 20px
    fontWeight: '600'
    lineHeight: 28px
    letterSpacing: -0.01em
  headline-sm:
    fontFamily: Manrope
    fontSize: 16px
    fontWeight: '600'
    lineHeight: 24px
    letterSpacing: -0.005em
  body-lg:
    fontFamily: Manrope
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
    letterSpacing: 0em
  body-md:
    fontFamily: Manrope
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 20px
    letterSpacing: 0em
  body-sm:
    fontFamily: Manrope
    fontSize: 13px
    fontWeight: '400'
    lineHeight: 18px
    letterSpacing: 0em
  label-md:
    fontFamily: Manrope
    fontSize: 13px
    fontWeight: '500'
    lineHeight: 16px
    letterSpacing: 0.01em
  label-sm:
    fontFamily: Manrope
    fontSize: 11px
    fontWeight: '600'
    lineHeight: 14px
    letterSpacing: 0.04em
  tabular-numeric-lg:
    fontFamily: Manrope
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
    letterSpacing: -0.01em
  tabular-numeric-md:
    fontFamily: Manrope
    fontSize: 14px
    fontWeight: '500'
    lineHeight: 20px
    letterSpacing: 0em
rounded:
  sm: 0.125rem
  DEFAULT: 0.25rem
  md: 0.375rem
  lg: 0.5rem
  xl: 0.75rem
  full: 9999px
spacing:
  gutter: 1rem
  gutter-desktop: 1.5rem
  margin: 1rem
  margin-desktop: 2rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2rem
---

## Brand & Style

The design system projects absolute financial rigor, operational stability, and enterprise-grade authority. Built for mission-critical workflows across financial infrastructure, accounting, and institutional operations, the interface evokes confidence, transparency, and clinical efficiency. Every interaction is measured, quiet, and predictable—eliminating visual noise to elevate critical decision-making.

The visual approach synthesizes modern enterprise minimalism with data-dense institutional utility. It borrows the surgical precision of modern developer tools and leading financial platforms: crisp 1px borders, subtle surface offsets, strict tabular alignment, and an economy of color where chroma is reserved almost entirely for primary actions and semantic feedback. Surfaces feel physical and structured rather than airy or purely decorative.

## Colors

Color is deployed with deliberate restraint to maintain visual hierarchy across dense data screens:

- **Primary Brand (`#123B63`):** An authoritative deep navy. Used for core structural anchors, top navigation bars, key brand moments, and selected state highlights.
- **Primary Action (`#2878B8`):** An active, high-visibility cobalt blue dedicated to interactive targets—primary buttons, active tabs, focused states, and key transactional triggers.
- **Secondary Surface (`#EAF3FB`):** A soft, low-saturation blue tint used for subtle selections, interactive hover fills, and badge foundations.
- **Neutral Surface & Background (`#F4F7FB`):** The cool base canvas that isolates white card surfaces.
- **Surfaces (`#FFFFFF` & `#F1F5F9`):** Pure white container surfaces resting upon subtle neutral sub-surfaces for layered data density.
- **Text & Content Hierarchy:** Primary text sits at high-contrast deep slate (`#172B4D`), while metadata, secondary text, and structural icons utilize slate (`#64748B`).
- **Dividers & Structural Borders (`#E2E8F0`):** Crisp neutral borders defining compartments, tables, and card perimeters without high-contrast friction.
- **Semantic Feedback:**
  - Success: `#269B5A` (settlements, confirmations, balance additions)
  - Warning: `#E58A25` (pending holds, approaching thresholds, warnings)
  - Error: `#D64545` (reversals, failed transactions, critical validations)

## Typography

The typographic hierarchy uses Manrope uniformly across headlines, body copy, and UI controls. Standardize all numeric and financial figures with OpenType tabular lining features (`tnum`, `zero`) to ensure currency ledgers (FCFA, XAF, USD) align vertically down columns without horizontal shift.

- **Headlines:** Set with tightened letter tracking and semi-bold weights for rapid executive scanning.
- **Body:** Standardized at 14px for general application views and 13px for dense data tables, preserving legibility while maximizing visible information.
- **Labels & Micro-copy:** Rendered with deliberate uppercase tracking for table headers, section titles, and status tags (`0.04em` tracking at 11px).

## Layout & Spacing

The spatial foundation is governed by a strict 8px incremental scale (with a 4px half-step for micro-elements like pill tags, icon gaps, and input insets).

- **Grid Architecture:** Desktop views utilize a 12-column fluid grid system bounded by fixed max-widths (1440px max content container) anchored with 24px (`1.5rem`) gutters. Mobile and small viewport layouts collapse into a single or 4-column flow with 16px (`1rem`) outer margins.
- **Data Density Standard:** Dashboards and transaction tables feature compact vertical spacing (table rows fixed at 44px or 48px heights, standard form controls at 36px to 40px height) to prioritize context over whitespace.
- **Reflow Rules:** Complex horizontal filter toolbars and sub-navigation clusters collapse into slide-over panels or responsive action sheets below the 768px breakpoint.

## Elevation & Depth

Visual hierarchy relies on crisp, low-contrast structural boundaries supplemented by diffuse, ambient shadows tinted with the primary navy palette (`rgba(18, 59, 99, 0.06)`). Large, dramatic elevations are avoided; depth is communicated through distinct surface tiers.

- **Level 0 (Canvas Base):** Background (`#F4F7FB`), completely un-elevated.
- **Level 1 (Card & Module Surfaces):** Primary content containers (`#FFFFFF`) framed by a 1px solid border (`#E2E8F0`) and an ambient micro-shadow (`0 1px 3px rgba(18, 59, 99, 0.04), 0 1px 2px rgba(18, 59, 99, 0.02)`).
- **Level 2 (Hover States & Dropdowns):** Context menus, popovers, and interactive panel hovers lift with an expanded footprint (`0 4px 12px -2px rgba(18, 59, 99, 0.08), 0 2px 6px -1px rgba(18, 59, 99, 0.04)`).
- **Level 3 (Modals & Command Palettes):** Critical overlays utilize a deep elevation stack (`0 12px 32px -4px rgba(18, 59, 99, 0.16)`) coupled with a muted, semi-transparent backdrop overlay (`rgba(18, 59, 99, 0.40)` with `backdrop-filter: blur(4px)`).

## Shapes

The geometric approach balances soft architectural precision with modern enterprise ergonomics:

- **Inputs, Buttons, and Minor Controls:** Fixed at 8px radius (`rounded-lg` relative to the scale), delivering an approachable yet disciplined edge.
- **Panels, Cards, and Tables:** Anchored at 12px corner radius (`rounded-xl`), creating distinct, self-contained data modules.
- **Status Pills and Counter Tags:** Full circle/pill rounding (9999px) to clearly differentiate inline status metadata from interactive clickable triggers.
- **Modal Dialogues & Flyouts:** 12px radius, preserving uniform containment.

## Components

- **Buttons:**
  - _Primary:_ Background `#2878B8`, text `#FFFFFF`, 8px radius, height 40px (36px for dense views). Hover: `#1E659E`. Active: `#185282`. Focus: 2px ring offset with `#2878B8`.
  - _Secondary:_ Background `#FFFFFF`, border 1px solid `#E2E8F0`, text `#172B4D`. Hover: `#F1F5F9`.
  - _Tertiary / Ghost:_ Transparent background, text `#64748B`. Hover: `#EAF3FB`, text `#123B63`.
- **Form Inputs & Search Fields:**
  - Background `#FFFFFF`, 1px solid `#E2E8F0`, 8px radius, text `#172B4D`. Placeholder text `#64748B`. Focused state: 1px border `#2878B8` with an ambient 3px outer glow in `rgba(40, 120, 184, 0.15)`.
- **Status Badges & Chips:**
  - Constructed with a tinted background and high-contrast text.
  - _Success (Completed, Active):_ Background `rgba(38, 155, 90, 0.12)`, text `#269B5A`.
  - _Pending (In Review):_ Background `rgba(229, 138, 37, 0.12)`, text `#B56612`.
  - _Critical (Failed, Suspended):_ Background `rgba(214, 69, 69, 0.12)`, text `#D64545`.
  - _Neutral (Draft, Archival):_ Background `#F1F5F9`, text `#64748B`.
- **Data Tables:**
  - Fixed-height header rows (36px) with uppercase labels in `#64748B` and solid bottom border `#E2E8F0`.
  - Row height: 48px, bordered with 1px hairline divider. Hover row fill: `#F8FAFC`.
  - Tabular financial cells right-aligned, monospaced numeric formatting, currency code (e.g., `XAF`) muted at 11px alongside tabular figures.
- **Cards & Data Metric Modules:**
  - Surface `#FFFFFF`, border 1px solid `#E2E8F0`, 12px radius, internal padding of 20px or 24px.
  - Key performance metrics feature subtle secondary trend indicators (`+4.2%`) paired with directional semantic icons.
