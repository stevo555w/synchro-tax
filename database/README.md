# GUC — Base de données PostgreSQL

Paquet de modélisation et de mise en œuvre de la base du Guichet Unique des Contribuables : schéma, migrations avec retour arrière, données de référence, jeu de démonstration, tests d'intégrité et documentation. Cible : **PostgreSQL 16**, avec les extensions `btree_gist` et `pg_trgm` (fournies par le paquet `contrib`).

Le schéma est une **proposition** construite sur le cahier de conception v1.0 et sur les maquettes. Les hypothèses qu'il met en œuvre sont listées dans `docs/database/01-hypotheses-et-decisions.md`. Aucune règle fiscale, aucun taux et aucune intégration officielle n'y est inventé.

## Contenu

```text
database/
├── migrations/            26 migrations SQL ordonnées (0001 à 0026)
│   └── down/              Retour arrière de chaque migration
├── seeds/
│   ├── reference/         Référentiels, permissions, rôles, portées OAuth, transitions d'état
│   └── dev/               Démonstration issue des maquettes (développement seulement)
├── tests/                 11 suites SQL + un test de concurrence
├── diagrams/              ERD Mermaid par domaine et complet
└── scripts/
    ├── db.sh              up, down, seed, test, test-concurrency, reset
    └── generate_docs.py   Régénère dictionnaire et ERD depuis le catalogue
docs/database/
├── 01-hypotheses-et-decisions.md
├── 02-glossaire.md
├── 03-diagrammes-erd.md          (généré)
├── 04-dictionnaire-donnees.md    (généré)
├── 05-integrite-securite.md
├── 06-matrice-uc-tables.md
└── 07-tests.md
```

## Démarrage

```bash
export DATABASE_URL="postgresql://utilisateur:motdepasse@localhost/guc"
database/scripts/db.sh up                 # applique les migrations
database/scripts/db.sh seed               # données de référence
database/scripts/db.sh seed --dev         # facultatif : données de démonstration
database/scripts/db.sh test               # sur une base sans comptes
database/scripts/db.sh test-concurrency
database/scripts/db.sh down               # annule toutes les migrations
```

Le rôle qui exécute les migrations doit pouvoir créer des extensions, des rôles et des tables. L'API se connecte avec un rôle **membre de `guc_app`**, jamais avec le propriétaire du schéma, sinon la sécurité au niveau des lignes est contournée :

```sql
CREATE ROLE guc_api LOGIN PASSWORD '...' IN ROLE guc_app;
```

## Domaines couverts

109 tables et 9 vues, regroupées ainsi : identité et sessions, organisations et accès, comptabilité et pièces, facturation et règlements clients, référentiel fiscal et calculs, dossiers de déclaration, paiements, ledger et trésorerie, intégrations, applications, audit, support, notifications et exploitation.

## Choix structurants à connaître

- **Une organisation par espace de travail**, qu'elle soit une personne physique ou une entité (H-01, décision D-004 à valider en premier).
- **Montants en `NUMERIC(18,2)`**, devise XAF au lancement.
- **Statut interne et confirmation externe séparés** pour les déclarations et les paiements : `accepted` et `succeeded` n'existent qu'avec une preuve, imposée par la base.
- **Jeux de règles fiscales versionnés, validés à deux personnes, immuables.** La table des régimes et celle des types d'obligation sont vides : à renseigner avec le validateur fiscal.
- **Corriger plutôt que supprimer** : écritures validées et factures émises sont immuables.
- **Isolation entre organisations** par clés étrangères composites et par RLS.
- **Statuts affichés dérivés** (payée, en retard, échéance proche) calculés par des vues, jamais stockés.

## Utiliser un ORM

Les migrations SQL sont la source de vérité. Les CHECK, les contraintes d'exclusion, les index partiels, les triggers et la RLS ne s'expriment pas dans un schéma Prisma ou TypeORM. Après validation du schéma, générer le modèle de l'ORM par introspection (`prisma db pull` pour Prisma) et conserver les migrations SQL comme historique. Le choix de l'ORM (D-015) reste à documenter en phase backend.

## Ce que ce paquet ne contient pas

Le code NestJS, les interfaces, la génération de documents PDF, le moteur de calcul fiscal, les adaptateurs d'intégration, le chiffrement de colonnes, les sauvegardes et la configuration d'hébergement. Voir `docs/database/01-hypotheses-et-decisions.md` pour les décisions qui les conditionnent.
