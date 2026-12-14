# Documents

Module NestJS pour l'upload privé, le scan, l'OCR, les rattachements et les
preuves d'horodatage des pièces d'une organisation.

## Contexte tenant et sécurité

- Préfixe global : `/v1`.
- Les routes utilisateurs sont sous `/documents`; aucun `organizationId` n'est
  accepté dans l'URL ou le corps. `OrganizationGuard` fournit le tenant courant
  dans `RequestContext` et `TenantContextRunner` applique la RLS.
- `documents.read` autorise les lectures, URL signées, OCR et vérification de
  preuves; `documents.write` autorise upload, suppression logique, liens et
  émission TSA.
- Toutes les mutations utilisateurs requièrent un `Idempotency-Key` de 8 à
  120 caractères. Le contrôle/replay est appliqué par l'intercepteur global.
- Les fichiers restent dans le bucket privé `guc-documents`. La clé est de la
  forme `orgs/<organization-uuid>/docs/YYYY/MM/<uuid>` et n'incorpore ni nom,
  ni empreinte, ni donnée personnelle.
- Le serveur calcule SHA-256 et valide la signature binaire quand le format
  possède une signature reconnue. Le scan antivirus reste obligatoire avant
  téléchargement, rattachement, OCR ou horodatage.
- `documents_guard` interdit le DELETE SQL et toute modification des
  métadonnées immuables. La suppression utilisateur ne renseigne que
  `deleted_at` et `deleted_by`.
- Les preuves TSA sont immuables; seule leur première date `verified_at` peut
  être inscrite. Les liens polymorphes sont vérifiés par les FK composites,
  `document_links_exactly_one_target` et les index uniques partiels.

## Routes NestJS

| Méthode | Route                                                            | Permission        | Description                                                |
| ------- | ---------------------------------------------------------------- | ----------------- | ---------------------------------------------------------- |
| GET     | `/v1/documents?limit=&cursor=&kind=&scanStatus=&sha256=&search=` | `documents.read`  | Liste active en pagination keyset                          |
| GET     | `/v1/documents/:documentId`                                      | `documents.read`  | Métadonnées, première page des liens et preuves            |
| POST    | `/v1/documents/upload`                                           | `documents.write` | Multipart `file`, `kind`, `allowDuplicate`; maximum 10 Mio |
| GET     | `/v1/documents/:documentId/download-url`                         | `documents.read`  | URL signée 300 s, uniquement si `clean`                    |
| POST    | `/v1/documents/:documentId/extract`                              | `documents.read`  | Propositions OCR pour reçu/facture propre                  |
| DELETE  | `/v1/documents/:documentId`                                      | `documents.write` | Suppression logique, réponse rejouable                     |
| GET     | `/v1/documents/links?targetType=&targetId=`                      | `documents.read`  | Pièces rattachées à une cible                              |
| POST    | `/v1/documents/:documentId/links`                                | `documents.write` | Lie à une cible discriminée                                |
| DELETE  | `/v1/documents/:documentId/links/:linkId`                        | `documents.write` | Détache un lien, conserve le document                      |
| GET     | `/v1/documents/:documentId/timestamps?limit=&cursor=`            | `documents.read`  | Liste les jetons TSA                                       |
| POST    | `/v1/documents/:documentId/timestamps`                           | `documents.write` | Demande une preuve TSA                                     |
| POST    | `/v1/documents/:documentId/timestamps/:timestampId/verify`       | `documents.read`  | Vérifie le jeton et note la première vérification          |
| POST    | `/v1/documents/:documentId/scan-result`                          | HMAC interne      | Callback terminal du scanner                               |

Une cible de lien est l'une des suivantes : `accounting_entry`, `invoice`,
`declaration_case`, `payment_attempt` (avec `targetId` UUID) ou
`organization_profile` (sans `targetId`).

## Contrat NestJS ↔ FastAPI

Le service correspondant est `apps/services/document-intelligence`. Il
implémente l'OCR local, la file de scan ARQ/Redis, le téléchargement Supabase,
le client ClamAV et les appels RFC 3161 OpenSSL. Les variables de connexion
(Redis, Supabase, ClamAV, callback NestJS et fournisseur TSA) sont propres au
déploiement et décrites dans le README du service. Tant qu'un fournisseur
requis n'est pas configuré, le service renvoie `503`; l'API ne contourne pas
ces contrôles.

Chaque requête interservice utilise :

- `X-Service-Timestamp`: époque Unix en secondes;
- `X-Signature`: `sha256=<hex HMAC-SHA256>`;
- `X-Correlation-Id` et `Idempotency-Key`;
- matière signée exacte : `<timestamp>.<pathname incluant /v1>.<corps brut>`;
- délai réseau de 10 s et au plus deux tentatives sur les opérations ayant une
  clé d'idempotence.

Routes et corps attendus :

| Route FastAPI                                              | Corps NestJS → FastAPI                                                           | Réponse attendue                                                                          |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `POST /v1/documents/scan`                                  | `{ documentId, organizationId, storageKey, mimeType, sha256, kind }`             | `{ accepted: true, jobId? }`                                                              |
| Callback Nest `POST /v1/documents/:documentId/scan-result` | `{ organizationId, documentId, status, scannedAt }` signé avec le même protocole | État terminal `clean`, `infected` ou `failed`                                             |
| `POST /v1/extract-receipt`                                 | `{ documentId, mimeType, kind, contentBase64 }`                                  | Champs OCR validés par Zod (`amount`, `currency`, `date`, fournisseur, lignes, confiance) |
| `POST /v1/documents/timestamp`                             | `{ documentId, sha256, hashAlgorithm: "sha256" }`                                | `{ authority, hashAlgorithm: "sha256", tokenBase64, stampedAt }`                          |
| `POST /v1/documents/timestamp/verify`                      | `{ documentId, sha256, authority, tokenBase64 }`                                 | `{ valid, verifiedAt? }`                                                                  |

Le callback doit signer le chemin réellement appelé, incluant l'UUID et le
préfixe `/v1`, puis les octets exacts du JSON. Nest rejette les signatures
absentes, invalides, expirées (fenêtre 300 s), les corps désynchronisés et les
résultats contradictoires. `main.ts` configure déjà `rawBody: true`.

## Persistance et limites opérationnelles

Les tables et garde-fous SQL du module préexistent dans les migrations
`0004_accounting`, `0008_payments_links`, `0010_guards_views` et
`0016_declarations_advanced`; cette implémentation ne redéfinit pas les tables.
Le scan est soumis immédiatement après l'INSERT. L'API ne marque le document
`clean` qu'après le callback HMAC du worker ClamAV. Si le service ne peut pas
accepter la demande, l'API journalise l'échec et place le document en `failed`
afin qu'il ne soit ni téléchargé, ni lié, ni exploité par OCR/TSA.

La suppression logique ne retire pas l'objet Storage : la rétention et la
suppression physique relèvent d'une politique distincte de purge. Les appels
OCR lisent au plus un objet déjà borné à 10 Mio et n'enregistrent jamais les
propositions dans la comptabilité. Le service OCR ne prédit pas de lignes
détaillées non reconnues; ses propositions exigent une validation humaine.
