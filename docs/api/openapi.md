> Rôle : conventions des contrats HTTP et de la documentation OpenAPI.

# Contrats OpenAPI

## Source de vérité

Les contrôleurs Nest décrivent les opérations avec `@ApiTags`,
`@ApiOperation`, `@ApiParam`, `@ApiQuery`, `@ApiBody` et `@ApiResponse`.
Les schémas Zod restent la validation d'exécution des requêtes; les classes
Swagger déclarées dans les fichiers `*.dto.ts` documentent leurs propriétés
et les réponses sérialisées. Toute modification d'une route ou d'un DTO doit
mettre à jour ces deux contrats.

Les tags et leur description fonctionnelle sont déclarés dans
[`apps/api/src/common/openapi/openapi.ts`](../../apps/api/src/common/openapi/openapi.ts).
Chaque tag utilisé par un contrôleur doit y être déclaré. Les ressources et
les propriétés doivent avoir des descriptions suffisamment précises pour
générer des types client compréhensibles.

## Génération

Pour mettre à jour le document et les types clients, démarrer l'API en mode
développement puis exécuter depuis la racine :

```sh
pnpm contracts:generate
```

Le script récupère `/docs-json` depuis `API_PUBLIC_URL` (par défaut
`http://localhost:3001`), met à jour `packages/contracts/openapi.json`, puis
génère `packages/contracts/src/api.ts` et `packages/contracts/src/resources.ts`.
`pnpm contracts:update` ne récupère pas le document : il ne convient que si le
fichier OpenAPI source a déjà été mis à jour.

## Règles des contrats

- Documenter les paramètres de query avec leur format HTTP, leurs valeurs
  possibles, bornes, valeurs par défaut et règles de pagination.
- Décrire chaque propriété des corps et des réponses : format, nullabilité,
  contraintes, unités et sémantique métier.
- Garder les montants décimaux et les identifiants PostgreSQL `bigint` en
  chaînes afin de préserver leur précision.
- Référencer une classe de réponse explicite pour chaque succès et documenter
  les erreurs métier pertinentes (400, 401, 403, 404, 409, 502/503).
- N'exposer ni secrets ni champs internes; les DTO de réponse ne doivent pas
  être remplacés par des projections SQL internes.
- Les routes org-scoped prennent l'organisation depuis le contexte authentifié;
  ne pas ajouter d'identifiant d'organisation dans leur chemin ou leur corps.

## Treasury

Les contrats Treasury exposent ces opérations sous `/v1/treasury` :

| Ressource                 | Opérations                                                        |
| ------------------------- | ----------------------------------------------------------------- |
| `financial-accounts`      | Liste/détail, création, modification des métadonnées et clôture   |
| `balances`                | Résumé paginé des soldes de l'organisation active                 |
| `account-transactions`    | Liste/détail, saisie, suggestions et transitions de rapprochement |
| `imports/bank-statements` | Analyse d'un relevé et création de propositions                   |
| `import-batches`          | Liste/détail, application atomique et annulation                  |
| `import-rows`             | Liste/détail des propositions et erreurs de parsing               |

Les écritures mutantes exigent `Idempotency-Key`. Les permissions sont
`accounting.read` et `accounting.write`. Le parsing des relevés ne crée pas de
mouvement : les propositions sont révisées puis appliquées explicitement.
