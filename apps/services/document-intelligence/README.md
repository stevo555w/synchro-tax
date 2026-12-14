# Document Intelligence

Service FastAPI interne pour l'OCR de justificatifs, le scan antivirus
asynchrone et les preuves RFC 3161. Il ne se connecte jamais à PostgreSQL et ne
persiste aucune donnée métier.

Les routes d'extraction (`/v1/extract-receipt` et `/v1/parse-statement`) sont
stateless. Les routes historiques de scan et d'horodatage sont une exception de
compatibilité : elles utilisent respectivement ARQ/Redis, Supabase Storage,
ClamAV et un fournisseur TSA, car l'API NestJS actuelle les appelle. Elles ne
lisent ni n'écrivent les tables métier; à terme, cette orchestration et les
intégrations de fournisseurs devront rejoindre les adaptateurs NestJS pour que
la frontière respecte strictement l'ADR.

## Routes

| Méthode | Route                            | Authentification         | Description                          |
| ------- | -------------------------------- | ------------------------ | ------------------------------------ |
| GET     | `/health`                        | Aucune                   | Sonde de santé                       |
| POST    | `/v1/documents/scan`             | HMAC + `Idempotency-Key` | Mise en file ARQ/Redis               |
| POST    | `/v1/extract-receipt`            | HMAC + `Idempotency-Key` | Extraction PDF/image avec Tesseract  |
| POST    | `/v1/parse-statement`            | HMAC + `Idempotency-Key` | Propositions depuis CSV, XLSX ou PDF |
| POST    | `/v1/documents/timestamp`        | HMAC + `Idempotency-Key` | Émission RFC 3161                    |
| POST    | `/v1/documents/timestamp/verify` | HMAC + `Idempotency-Key` | Vérification RFC 3161                |

Toutes les routes internes vérifient `X-Service-Timestamp` (fenêtre de 300 s)
et `X-Signature`, calculée sur les octets bruts :
`<timestamp>.<pathname avec /v1>.<corps HTTP exact>`. La clé partagée
`SERVICE_HMAC_SECRET` doit contenir au moins 32 caractères. Les requêtes
nécessitent également `Idempotency-Key` (8 à 120 caractères).

## Configuration

Définir ces variables dans l'environnement du service ou son `.env` local :

| Variable                    |      Obligatoire | Rôle                                      |
| --------------------------- | ---------------: | ----------------------------------------- |
| `SERVICE_HMAC_SECRET`       |              Oui | Secret partagé avec NestJS                |
| `REDIS_URL`                 | Pour scan et TSA | Redis partagé ARQ + cache d'idempotence   |
| `SUPABASE_URL`              |        Pour scan | URL du projet Supabase                    |
| `SUPABASE_SERVICE_ROLE_KEY` |        Pour scan | Lecture serveur du bucket privé           |
| `DOCUMENTS_STORAGE_BUCKET`  |              Non | Défaut `guc-documents`                    |
| `CLAMAV_HOST`               |        Pour scan | Hôte TCP du daemon `clamd`                |
| `CLAMAV_PORT`               |              Non | Défaut `3310`                             |
| `CLAMAV_TIMEOUT_SECONDS`    |              Non | Délai maximum d'une analyse               |
| `API_CALLBACK_URL`          |        Pour scan | Origine NestJS, sans `/v1` final          |
| `TSA_URL`                   |  Pour horodatage | Endpoint HTTP(S) d'une autorité RFC 3161  |
| `TSA_CA_FILE`               |  Pour horodatage | CA de confiance pour valider la réponse   |
| `TSA_AUTHORITY`             |  Pour horodatage | Identifiant stable de l'autorité          |
| `TSA_TIMEOUT_SECONDS`       |              Non | Délai TSA/OpenSSL, défaut `6` s           |
| `OCR_LANGUAGE`              |              Non | Langues Tesseract, défaut `fra+eng`       |
| `OCR_MAX_PDF_PAGES`         |              Non | Maximum de pages OCR, défaut `3`          |
| `OCR_TIMEOUT_SECONDS`       |              Non | Délai Tesseract par page, défaut `8`      |
| `OCR_TOTAL_TIMEOUT_SECONDS` |              Non | Budget total d'extraction, défaut `8.5` s |

Les services optionnels non configurés renvoient explicitement `503`; le
service ne marque jamais un document propre sans ClamAV et ne fabrique jamais
de jeton TSA. En production, utiliser TLS pour TSA, un Redis privé, le rôle
Supabase `service_role` uniquement côté serveur et un daemon ClamAV non exposé
à Internet.

## Import de relevés

`POST /v1/parse-statement` reçoit un JSON signé contenant `contentBase64`,
`filename`, `mimeType` et, de préférence, la devise ISO-4217 (`currency`).
`dateFormat` peut préciser `DMY`, `MDY` ou `YMD`; sans cette précision, les
dates numériques ambiguës sont interprétées en jour/mois et signalées.

Le parseur accepte CSV UTF-8/Windows-1252, XLSX (première feuille visible) et
PDF contenant du texte/tableaux. Il détecte les colonnes usuelles françaises
et anglaises, normalise la date, le montant et le sens, puis renvoie une
empreinte SHA-256 stable par proposition. Les lignes ambiguës ou incomplètes
sont signalées et ignorées plutôt que complétées par supposition. Les lignes
avec empreinte identique sont toutes conservées pour que NestJS et l'utilisateur
puissent décider du dédoublonnage.

Le contrat limite le contenu à 10 Mio, le classeur décompressé à 80 Mio,
l'analyse PDF à 50 pages et les propositions à 5 000 lignes. Les PDF image
scannés ne sont pas OCRisés comme relevés bancaires : ils renvoient un avertissement
et doivent passer par le flux OCR ou être fournis dans un format structuré.
Aucune ligne n'est insérée dans `account_transactions`; NestJS persiste
uniquement après la validation utilisateur.

## Exécution

```bash
# API HTTP
uv run uvicorn app.main:app --host 0.0.0.0 --port 8002

# Worker durable (processus séparé)
uv run arq app.services.scan_worker.WorkerSettings
```

Le worker lit l'objet par sa clé opaque depuis le bucket privé, vérifie le
SHA-256, l'envoie à `clamd` via `INSTREAM`, puis rappelle
`POST /v1/documents/:documentId/scan-result` avec HMAC. Redis/ARQ conserve les
travaux en attente et retente les erreurs transitoires. Seul NestJS met à jour
les tables Documents.

Le Dockerfile installe Tesseract (français/anglais), Poppler et OpenSSL. Le
daemon ClamAV, Redis, Supabase et l'autorité TSA sont des services distincts à
fournir par l'environnement de déploiement.

## Limites de l'extraction

L'extracteur lit le texte natif des PDF puis utilise Tesseract sur les images
ou PDF scannés. Il propose montant, devise, date, nom et NIU quand ils sont
reconnus; les lignes détaillées restent vides plutôt que d'être inventées.
Chaque réponse contient un avertissement : l'utilisateur doit vérifier les
propositions avant de créer une écriture comptable.
