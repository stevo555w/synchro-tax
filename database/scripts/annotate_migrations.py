#!/usr/bin/env python3
"""Maintient les en-têtes de migration et les commentaires SQL descriptifs.

Les textes sont ceux des COMMENT ON de la base migrée : une seule source de vérité pour les
commentaires du code et ceux visibles dans les outils d'administration. L'opération est
idempotente : une instruction déjà précédée d'un commentaire n'est pas modifiée. Les en-têtes
détaillés des migrations 0001 à 0022 sont maintenus dans DETAILED_HEADERS.
Usage : DATABASE_URL=... python3 annotate_migrations.py
       python3 annotate_migrations.py --headers-only
"""

import glob
import json
import os
import re
import subprocess
import sys
import textwrap

DSN = os.environ.get("DATABASE_URL")
ROOT = os.path.join(os.path.dirname(__file__), "..", "migrations")

HEADERS = {
    "0001_foundation": "Fondations : extensions, types énumérés, machine à états générique, journaux en ajout seul, numérotation atomique.",
    "0002_identity": "Identité : comptes, consentements, codes de vérification, sessions.",
    "0003_organizations_access": "Organisations, vérification d'identité, rôles, permissions, appartenances, habilitations, invitations.",
    "0004_accounting": "Comptabilité de trésorerie : catégories, périodes, tiers, pièces justificatives, écritures immuables avec corrections tracées.",
    "0005_tax_reference": "Référentiel fiscal versionné : régimes, types d'obligation, jeux de règles validés à deux personnes, règles structurées et cas de test.",
    "0006_invoicing": "Facturation : devis, factures et avoirs avec lignes.",
    "0007_tax_declarations": "Obligations, calculs fiscaux figés et explicables, dossiers de déclaration avec preuve de confirmation et historique.",
    "0008_payments_links": "Connexions d'intégration, prestataires de paiement, tentatives idempotentes, événements vérifiés, reçus, règlements de factures, rattachement des pièces.",
    "0009_platform": "Plateforme : notifications, journal d'audit, support, file d'événements, échanges d'intégration, idempotence d'API.",
    "0010_guards_views": "Garde-fous d'intégrité (déclencheurs), chaîne d'audit, vues d'affichage dérivées.",
    "0011_row_level_security": "Rôle applicatif et sécurité au niveau des lignes pour l'isolation entre organisations.",
    "0012_comments": "Commentaires de base des premiers domaines (complétés par 0022).",
    "0013_cemac_multicountry": "Zone CEMAC et multi-pays : pays, langues, administrations et centres fiscaux, identifiants par pays, exercices fiscaux, jeux de règles par pays.",
    "0014_multicurrency": "Multi-devises : devises, taux de change historisés, montants de référence, règlements en devise, contrôles de prestataire par devise et pays.",
    "0015_integration_routing": "Intégrations réelles avec repli : annuaire des systèmes avec preuves, capacités, routes ordonnées, disjoncteur, événements entrants.",
    "0016_declarations_advanced": "Déclarations rectificatives, alertes après correction d'une écriture déclarée, horodatage des preuves, contrôle d'intégration par capacité.",
    "0017_treasury_ledger": "Trésorerie, imports, plan comptable validé, journaux et écritures en partie double, balance.",
    "0018_commerce_payroll": "Catalogue d'articles, avances et avoirs imputables, paie.",
    "0023_integration_addons": "Boutique d'add-ons d'intégration : fiche produit providers, plans tarifaires, abonnements par organisation, refactor payment_providers, scope explicite des routes.",
    "0024_organization_marketplace": "Branding des organisations, marketplace publique et rattachement compte ↔ tiers (business_parties.user_id).",
}

# En-têtes détaillés des migrations récentes. Ils résument explicitement les dépendances et
# les changements du fichier afin que le contexte reste visible sans lire tout le SQL.
DETAILED_HEADERS = {
    "0001_foundation": [
        "-- =============================================================================",
        "-- Migration 0001 : fondations du schéma et mécanismes transversaux",
        "-- Prérequis : aucun",
        "-- Contenu :",
        "--   * extensions PostgreSQL nécessaires et types énumérés des domaines métier",
        "--   * table commune des transitions d'état autorisées",
        "--   * fonctions communes de mise à jour, d'immuabilité et de transition d'état",
        "--   * séquences atomiques de numérotation par organisation et période",
        "-- =============================================================================",
    ],
    "0002_identity": [
        "-- =============================================================================",
        "-- Migration 0002 : identité, consentements, sessions et OAuth multi-provider",
        "-- Prérequis : 0001 (types et fonctions de base)",
        "-- Contenu :",
        "--   * comptes utilisateurs sans données fiscales ni comptables",
        "--   * consentements versionnés et preuves de vérification des contacts",
        "--   * défis à durée limitée pour inscription et actions sensibles",
        "--   * sessions avec expiration, révocation et métadonnées de connexion",
        "--   * association multi-provider OAuth 2.0 (Google, FaceBook, Apple)",
        "-- =============================================================================",
    ],
    "0003_organizations_access": [
        "-- =============================================================================",
        "-- Migration 0003 : organisations, rôles et contrôle des accès",
        "-- Prérequis : 0001 (types métier), 0002 (utilisateurs)",
        "-- Contenu :",
        "--   * organisations, devises et dossiers de vérification",
        "--   * rôles et permissions globaux ou propres à une organisation",
        "--   * appartenances, habilitations accordées et affectations de rôles plateforme",
        "--   * invitations avec expiration et suivi de leur acceptation",
        "-- =============================================================================",
    ],
    "0004_accounting": [
        "-- =============================================================================",
        "-- Migration 0004 : comptabilité de trésorerie, tiers et pièces justificatives",
        "-- Prérequis : 0001 (types comptables), 0003 (organisations et utilisateurs)",
        "-- Contenu :",
        "--   * catégories de recettes et dépenses et périodes comptables",
        "--   * clients et fournisseurs rattachés à une organisation",
        "--   * documents avec métadonnées, empreinte et stockage référencé",
        "--   * écritures immuables après validation, corrigées par une trace liée",
        "-- =============================================================================",
    ],
    "0005_tax_reference": [
        "-- =============================================================================",
        "-- Migration 0005 : référentiel fiscal versionné et cas de test des règles",
        "-- Prérequis : 0001 (types fiscaux), 0003 (organisations et accès)",
        "-- Contenu :",
        "--   * régimes fiscaux et affectations aux organisations",
        "--   * types d'obligation fiscale et périodes de validité",
        "--   * jeux de règles publiés après validation par deux personnes distinctes",
        "--   * règles structurées, paramètres et cas de test associés",
        "--   * aucun taux ni régime de référence n'est inventé ou chargé ici",
        "-- =============================================================================",
    ],
    "0006_invoicing": [
        "-- =============================================================================",
        "-- Migration 0006 : devis, factures, avoirs et lignes de document",
        "-- Prérequis : 0001 (types de document et statuts), 0003 (organisations), 0004 (tiers)",
        "-- Contenu :",
        "--   * documents commerciaux avec numérotation par organisation et exercice",
        "--   * lignes, quantités, prix, remises et taxes figées à l'émission",
        "--   * transitions de brouillon et règles d'immuabilité après émission",
        "--   * les soldes et états de paiement restent calculés par les vues dérivées",
        "-- =============================================================================",
    ],
    "0007_tax_declarations": [
        "-- =============================================================================",
        "-- Migration 0007 : obligations, calculs fiscaux et dossiers de déclaration",
        "-- Prérequis : 0003 (organisations), 0005 (régimes, obligations et règles fiscales)",
        "-- Contenu :",
        "--   * obligations par organisation, période et règle applicable",
        "--   * calculs figés avec détail des entrées et montants calculés",
        "--   * dossiers de déclaration et événements retraçant leur cycle de vie",
        "--   * confirmation externe séparée du statut interne et conservée comme preuve",
        "-- =============================================================================",
    ],
    "0008_payments_links": [
        "-- =============================================================================",
        "-- Migration 0008 : paiements, prestataires, intégrations et pièces liées",
        "-- Prérequis : 0003 (organisations et accès), 0004 (documents), 0006 (factures), 0007 (obligations)",
        "-- Contenu :",
        "--   * connexions externes sans secret en clair et prestataires de paiement",
        "--   * tentatives idempotentes, événements de paiement et reçus vérifiables",
        "--   * règlements manuels ou prestataires rattachés aux factures",
        "--   * liens entre les pièces justificatives et les objets métier",
        "-- =============================================================================",
    ],
    "0009_platform": [
        "-- =============================================================================",
        "-- Migration 0009 : services de plateforme, audit et traitements asynchrones",
        "-- Prérequis : 0001 à 0008 (utilisateurs, organisations, facturation et paiements)",
        "-- Contenu :",
        "--   * notifications et livraisons par canal",
        "--   * audit des actions, demandes de support et messages associés",
        "--   * file transactionnelle outbox pour les événements métier",
        "--   * échanges d'intégration et clés d'idempotence de l'API",
        "-- =============================================================================",
    ],
    "0010_guards_views": [
        "-- =============================================================================",
        "-- Migration 0010 : garde-fous métier, audit chaîné et vues dérivées",
        "-- Prérequis : 0001 à 0009 (tables métier et plateforme)",
        "-- Contenu :",
        "--   * déclencheurs d'intégrité et d'immuabilité pour les principales opérations",
        "--   * contrôle des transitions d'état et des droits d'accès",
        "--   * empreintes chaînées et vérification du journal d'audit",
        "--   * vues de soldes, permissions effectives, flux et données masquées",
        "-- =============================================================================",
    ],
    "0011_row_level_security": [
        "-- =============================================================================",
        "-- Migration 0011 : rôle applicatif et isolation des données par RLS",
        "-- Prérequis : 0010 (garde-fous et fonctions de contexte), 0003 (organisations et accès)",
        "-- Contenu :",
        "--   * rôle guc_app et fonctions lisant l'utilisateur et les organisations du contexte",
        "--   * politiques de lecture et d'écriture limitées aux organisations autorisées",
        "--   * protections dédiées aux rôles, habilitations et notifications",
        "-- =============================================================================",
    ],
    "0012_comments": [
        "-- =============================================================================",
        "-- Migration 0012 : commentaires initiaux du schéma et des règles métier",
        "-- Prérequis : 0001 à 0011 (objets documentés)",
        "-- Contenu :",
        "--   * descriptions des principales tables et colonnes des domaines initiaux",
        "--   * contexte fonctionnel et sensibilité des données exposées",
        "--   * complétée par la migration 0022 pour couvrir tous les objets",
        "-- =============================================================================",
    ],
    "0013_cemac_multicountry": [
        "-- =============================================================================",
        "-- Migration 0013 : prise en charge multi-pays et référentiels CEMAC",
        "-- Prérequis : 0003 (organisations), 0005 (règles fiscales), 0011 (RLS)",
        "-- Contenu :",
        "--   * pays et langues, administrations et centres fiscaux",
        "--   * identifiants fiscaux par organisation et par schéma national",
        "--   * exercices fiscaux avec règles de calendrier propres aux pays",
        "--   * migration des données antérieures vers les nouveaux identifiants",
        "-- =============================================================================",
    ],
    "0014_multicurrency": [
        "-- =============================================================================",
        "-- Migration 0014 : devises multiples, taux de change et montants de référence",
        "-- Prérequis : 0013 (pays et devises), 0004 (écritures), 0006 (factures), 0008 (paiements)",
        "-- Contenu :",
        "--   * taux de change historisés et sélection selon la date d'opération",
        "--   * devise de base par organisation et contrôles de cohérence",
        "--   * montants convertis figés pour écritures, factures et règlements",
        "--   * vérification des pays et devises pris en charge par les prestataires",
        "-- =============================================================================",
    ],
    "0015_integration_routing": [
        "-- =============================================================================",
        "-- Migration 0015 : annuaire d'intégrations, routage et mécanismes de repli",
        "-- Prérequis : 0008 (connexions), 0009 (échanges), 0013 (pays et administrations)",
        "-- Contenu :",
        "--   * fournisseurs documentés avec niveau de preuve et sources consultées",
        "--   * types de capacité, modes live et sandbox et connexions associées",
        "--   * routes ordonnées par organisation, pays ou défaut avec repli manuel ou différé",
        "--   * état de santé, disjoncteur et reprise après délai de refroidissement",
        "--   * événements entrants dédupliqués et échanges corrélés aux capacités",
        "-- =============================================================================",
    ],
    "0016_declarations_advanced": [
        "-- =============================================================================",
        "-- Migration 0016 : déclarations rectificatives et preuves de traitement",
        "-- Prérequis : 0007 (dossiers de déclaration), 0009 (événements), 0015 (capacités d'intégration)",
        "-- Contenu :",
        "--   * lien entre une déclaration rectificative et le dossier remplacé",
        "--   * alertes lorsqu'une écriture déclarée est corrigée après transmission",
        "--   * empreintes et horodatage des preuves de dépôt",
        "--   * contrôle de la capacité d'intégration utilisée lors d'une soumission",
        "-- =============================================================================",
    ],
    "0017_treasury_ledger": [
        "-- =============================================================================",
        "-- Migration 0017 : trésorerie, imports et comptabilité en partie double",
        "-- Prérequis : 0004 (catégories), 0013 (pays), 0014 (devises), 0016 (preuves fiscales)",
        "-- Contenu :",
        "--   * comptes financiers et transactions rapprochables aux écritures comptables",
        "--   * imports de relevés avec validation par ligne et détection des doublons",
        "--   * plans comptables versionnés, affectés et validés à deux personnes",
        "--   * journaux, écritures équilibrées et balance de vérification",
        "-- =============================================================================",
    ],
    "0018_commerce_payroll": [
        "-- =============================================================================",
        "-- Migration 0018 : marketplace (catalogue, catégories, attributs) et paie",
        "-- Prérequis : 0004 (tiers et comptabilité), 0006 (factures), 0017 (comptes et journaux)",
        "-- Contenu :",
        "--   * product_types (référentiel global des types de produits)",
        "--   * product_categories (catégories hiérarchiques par organisation)",
        "--   * product_attribute_definitions (couleur, taille, matière, etc.)",
        "--   * catalogue d'articles enrichi (catégorie, type, slug, métadonnées, tags, stock)",
        "--   * catalog_item_images (galerie multi-images par article)",
        "--   * catalog_item_attribute_values (valeurs d'attributs par article)",
        "--   * product_type_suggestions (historique des suggestions IA)",
        "--   * avances clients et imputations sur facture avec traçabilité",
        "--   * employés, périodes de paie et lignes de rémunération",
        "--   * transitions contrôlées pour la finalisation et l'annulation des paies",
        "-- =============================================================================",
    ],
    "0019_channels_security": [
        "-- =============================================================================",
        "-- Migration 0019 : canaux (web, mobile, USSD), sécurité des comptes, conformité",
        "-- Prérequis : 0002 (users, user_sessions), 0006 (invoices), 0009 (notifications)",
        "-- Contenu :",
        "--   * liaison facultative des comptes à un fournisseur d'identité externe (OIDC, Supabase Auth)",
        "--   * appareils, facteurs MFA, codes de secours et sessions USSD protégées",
        "--   * préférences et modèles de notification multilingues",
        "--   * livraisons de factures par courriel, WhatsApp, lien ou téléchargement",
        "--   * demandes d'exercice de droits et politiques de conservation des données",
        "--   * version de ligne pour la synchronisation hors connexion",
        "-- =============================================================================",
    ],
    "0020_app_platform": [
        "-- =============================================================================",
        "-- Migration 0020 : plateforme d'applications et d'intégrations de GUC",
        "-- Prérequis : 0009 (outbox_events), 0015 (intégrations), 0019 (acteur app et canaux)",
        "-- Contenu :",
        "--   * connexions d'intégration et identifiants propres à chaque organisation",
        "--   * catalogue d'applications, revue, versions immuables et portées OAuth",
        "--   * installations, jetons limités aux portées accordées et OAuth avec PKCE S256",
        "--   * webhooks HTTPS, livraisons avec reprises et événements dans la file outbox",
        "--   * métachamps typés, extensions d'interface et abonnements payants",
        "--   * attribution des actions d'audit aux installations d'applications",
        "-- =============================================================================",
    ],
    "0021_rls_supabase_hardening": [
        "-- =============================================================================",
        "-- Migration 0021 : isolation par organisation et durcissement Supabase",
        "-- Prérequis : 0011 (rôle guc_app, fonctions de contexte et politiques RLS), 0020 (tables applicatives)",
        "-- Contenu :",
        "--   * activation de la RLS sur les nouvelles tables avec données d'organisation",
        "--   * politiques restrictives pour les tables réservées à la plateforme",
        "--   * retrait des droits de anon et authenticated sur public, lorsque ces rôles existent",
        "--   * droits de lecture seule sur les catalogues de référence exposés à guc_app",
        "-- =============================================================================",
    ],
    "0022_comments_complete": [
        "-- =============================================================================",
        "-- Migration 0022 : commentaires complets des objets du schéma",
        "-- Prérequis : 0001 à 0021 (objets dont les commentaires sont décrits)",
        "-- Contenu :",
        "--   * commentaires des tables, colonnes, vues, fonctions, déclencheurs et types",
        "--   * commentaires des contraintes et index pour les outils d'administration et d'introspection",
        "-- Source : fichier généré par database/scripts/generate_comments.py à partir de descriptions.py.",
        "-- Cette migration ne modifie ni les données ni le comportement du schéma.",
        "-- =============================================================================",
    ],
    "0023_integration_addons": [
        "-- =============================================================================",
        "-- Migration 0023 : boutique d'add-ons d'intégration (providers, plans, abonnements)",
        "-- Prérequis : 0001 à 0022 (providers, connections, capabilities, payment_providers,",
        "--             policies RLS, commentaires)",
        "-- Contenu :",
        "--   * enrichissement de `integration_providers` (fiche produit : logo, description,",
        "--     contacts, visibilité, ordre d'affichage)",
        "--   * nettoyage de `integration_connections` (devient infra plateforme :",
        "--     suppression de `organization_id` et `owner_contact`, renommage `name` → `label`,",
        "--     ajout de `is_primary` et `sort_order`)",
        "--   * nouvelle table `integration_plans` (offres tarifaires : free, standard, enterprise)",
        "--   * nouvelle table `integration_subscriptions` (l'add-on : une org souscrit à un",
        "--     provider et à un plan)",
        "--   * refactor de `payment_providers` (FK vers `integration_providers` au lieu de",
        "--     `integration_connections`)",
        "--   * `route_scope` explicite sur `integration_routes` (platform / organization / country)",
        "--   * policies RLS et commentaires pour les nouvelles tables",
        "-- =============================================================================",
    ],
    "0024_organization_marketplace": [
        "-- =============================================================================",
        "-- Migration 0024 : branding des organisations et marketplace publique",
        "-- Prérequis : 0001 à 0023 (organizations, catalog_items, RLS)",
        "-- Contenu :",
        "--   * identité visuelle des organisations (slug, logo, cover, site, contact,",
        "--     descriptions, thème JSONB, hero de connexion)",
        "--   * attributs marketplace (visibilité, mise en avant, ordre, publication)",
        "--   * enrichissement de `business_parties` (user_id, signup_source, invited_by)",
        "--   * extension de `invitations` (invitation_kind, role_id nullable)",
        "--   * vue v_public_organizations (projection des organisations publiées)",
        "--   * vue v_public_catalog_items (projection publique du catalogue avec images et attributs)",
        "--   * policies RLS : auto-lecture client/fournisseur + lecture publique marketplace",
        "--   * trigger de publication automatique",
        "-- =============================================================================",
    ],
}


def update_header(name, lines):
    """Return migration lines with the maintained detailed header for this file."""
    header = DETAILED_HEADERS.get(name)
    if not header:
        return lines
    if lines and re.match(r"^-- ={10,}\s*$", lines[0]):
        end = next(
            (i for i in range(1, len(lines)) if re.match(r"^-- ={10,}\s*$", lines[i])),
            None,
        )
        if end is not None:
            return header + lines[end + 1 :]
    return header + lines


if "--headers-only" in sys.argv:
    changed = 0
    for path in sorted(glob.glob(os.path.join(ROOT, "[0-9]*.sql"))):
        name = os.path.basename(path)[:-4]
        original = open(path, encoding="utf-8").read()
        updated = "\n".join(update_header(name, original.split("\n")))
        if updated != original:
            open(path, "w", encoding="utf-8").write(updated)
            changed += 1
    print(f"{changed} en-tête(s) détaillé(s) actualisé(s)")
    raise SystemExit(0)


def query(sql):
    if not DSN:
        raise SystemExit(
            "DATABASE_URL absent ; utilisez --headers-only pour actualiser uniquement les en-têtes"
        )
    out = subprocess.run(
        [
            "psql",
            DSN,
            "-X",
            "-tA",
            "-v",
            "ON_ERROR_STOP=1",
            "-c",
            f"SELECT COALESCE(json_agg(t), '[]'::json) FROM ({sql}) t",
        ],
        check=True,
        capture_output=True,
        text=True,
        timeout=120,
    ).stdout
    return json.loads(out)


rel = {
    r["name"]: r["comment"]
    for r in query(
        "SELECT c.relname AS name, obj_description(c.oid, 'pg_class') AS comment FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind IN ('r','v')"
    )
}
fn = {
    r["name"]: r["comment"]
    for r in query(
        "SELECT p.proname AS name, obj_description(p.oid, 'pg_proc') AS comment FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public'"
    )
}
trg = {
    r["name"]: r["comment"]
    for r in query(
        "SELECT t.tgname AS name, obj_description(t.oid, 'pg_trigger') AS comment FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND NOT t.tgisinternal"
    )
}
typ = {
    r["name"]: r["comment"]
    for r in query(
        "SELECT t.typname AS name, obj_description(t.oid, 'pg_type') AS comment FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' AND t.typtype = 'e'"
    )
}

PATTERNS = [
    (re.compile(r"^CREATE TABLE (\w+)"), rel),
    (re.compile(r"^CREATE (?:OR REPLACE )?VIEW (\w+)"), rel),
    (re.compile(r"^CREATE (?:OR REPLACE )?FUNCTION (\w+)"), fn),
    (re.compile(r"^CREATE (?:CONSTRAINT )?TRIGGER (\w+)"), trg),
    (re.compile(r"^CREATE TYPE (\w+)"), typ),
]


def wrap(text):
    return ["-- " + line for line in textwrap.wrap(text, width=96)]


changed = 0
for path in sorted(glob.glob(os.path.join(ROOT, "[0-9]*.sql"))):
    name = os.path.basename(path)[:-4]
    lines = open(path, encoding="utf-8").read().split("\n")
    original = "\n".join(lines)
    lines = update_header(name, lines)
    out = []
    if (
        name in HEADERS
        and name not in DETAILED_HEADERS
        and not (lines and lines[0].startswith("-- ===="))
    ):
        out += [
            "-- =============================================================================",
            f"-- Migration {name[:4]} : {HEADERS[name]}",
            "-- =============================================================================",
        ]
    for i, line in enumerate(lines):
        for rx, source in PATTERNS:
            m = rx.match(line)
            if m and source.get(m.group(1)):
                prev = out[-1] if out else ""
                prev_nonblank = next((x for x in reversed(out) if x.strip()), "")
                if not prev_nonblank.startswith("--") or prev.strip() == "":
                    if not (prev_nonblank.startswith("--") and prev.strip() != ""):
                        out += wrap(source[m.group(1)])
                break
        out.append(line)
    new = "\n".join(out)
    if new != original:
        open(path, "w", encoding="utf-8").write(new)
        changed += 1
print(f"{changed} migration(s) annotée(s)")
