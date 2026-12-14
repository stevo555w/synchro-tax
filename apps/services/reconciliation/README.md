# Reconciliation service

Stateless FastAPI suggestions for matching `account_transactions` to
`accounting_entries`, and for identifying likely duplicate accounting entries.
The service has no database connection and never changes accounting or treasury
records. A caller remains responsible for confirming and persisting a match.

## Routes and authentication

- `GET /health` is public and returns `{"status":"ok"}`.
- `POST /v1/match` and `POST /v1/duplicates` require service HMAC authentication.
- `SERVICE_HMAC_SECRET` must contain at least 32 characters at startup.
- Signed bytes are exactly
  `<timestamp>.<pathname>.<raw request body>` using HMAC-SHA256. Send the
  lowercase hexadecimal digest as `X-Signature: sha256=<digest>`, the
  ten-digit Unix timestamp as `X-Service-Timestamp`, and an
  `Idempotency-Key` of 8–120 characters. Timestamps must be within 300 seconds
  of the service clock, including future timestamps.
- The pathname, including `/v1`, is signed; query parameters are not. JSON must
  be signed in the exact byte representation sent on the wire.
- Request bodies are limited to 2 MiB. No request values, signatures, or secrets
  are logged.

Example signature construction:

```python
message = timestamp.encode() + b"." + pathname.encode() + b"." + raw_body
signature = "sha256=" + hmac.new(secret.encode(), message, hashlib.sha256).hexdigest()
```

## Matching contract

`POST /v1/match` takes a treasury transaction and the accounting entries
already selected by the caller. Field names are camelCase and unknown fields
are rejected.

```json
{
  "transaction": {
    "id": "00000000-0000-4000-8000-000000000001",
    "financialAccountId": "00000000-0000-4000-8000-000000000031",
    "occurredOn": "2026-03-08",
    "amount": "-12500.00",
    "currency": "XAF",
    "description": "PHARMACIE DU CENTRE",
    "matchStatus": "unmatched"
  },
  "candidates": [
    {
      "id": "00000000-0000-4000-8000-000000000011",
      "entryNumber": "DEP-2026-0001",
      "entryDate": "2026-03-08",
      "amount": "12500.00",
      "currency": "XAF",
      "kind": "expense",
      "description": "Pharmacie du Centre",
      "partyId": "00000000-0000-4000-8000-000000000021",
      "status": "validated"
    }
  ],
  "maxResults": 20
}
```

Response: `{"transactionId":"…","threshold":75,"candidates":[...]}`. Each
candidate includes its score, threshold, `eligible` flag, per-field
`scoreBreakdown`, and reason strings. Results sort by descending score,
eligibility, date distance, then entry UUID; input order cannot affect ranking.
At most 500 candidate entries are accepted; at most 100 results are returned.

```json
{
  "transactionId": "00000000-0000-4000-8000-000000000001",
  "threshold": 75,
  "candidates": [
    {
      "id": "00000000-0000-4000-8000-000000000011",
      "entryNumber": "DEP-2026-0001",
      "entryDate": "2026-03-08",
      "amount": "12500.00",
      "currency": "XAF",
      "kind": "expense",
      "score": 100,
      "threshold": 75,
      "eligible": true,
      "scoreBreakdown": {
        "amount": 40,
        "date": 25,
        "label": 25,
        "direction": 10
      },
      "reasons": ["Amounts match exactly.", "Dates match exactly."]
    }
  ]
}
```

| Component | Weight | Scoring                                                                                                                        |
| --------- | -----: | ------------------------------------------------------------------------------------------------------------------------------ |
| Amount    |     40 | Exact absolute amount: 40; difference up to 0.01: 32; within 1%: linearly scaled up to 24; otherwise 0.                        |
| Date      |     25 | Same date: 25; 1 day: 20; 2–3 days: 10; 4–7 days: 3; farther: 0.                                                               |
| Label     |     25 | Dice similarity of unique Unicode word tokens after case-folding, accent and punctuation normalization.                        |
| Direction |     10 | `income` for positive transaction amounts or `expense` for negative amounts; otherwise the candidate is rejected with score 0. |

Currency mismatch, non-validated entries, or an already-matched transaction
cannot be recommended. Amount must be exact for `eligible=true`, because the
database guard requires the matched entry to mirror the transaction amount.
Near amounts remain visible as scored, ineligible suggestions. The source
transaction schema has no party ID, so no party comparison is inferred during
transaction matching.

## Duplicate contract

`POST /v1/duplicates` takes `{"entries":[...],"minScore":75}`. Each entry uses
the accounting-entry fields above. The response follows the Accounting
`groups`, `totalGroups`, and `totalEntries` shape, adding group `score`,
`threshold`, `scoreBreakdown`, and `reasons`.

```json
{
  "groups": [
    {
      "kind": "expense",
      "amount": "12500.00",
      "currency": "XAF",
      "partyId": "00000000-0000-4000-8000-000000000021",
      "count": 2,
      "entries": [
        {
          "id": "00000000-0000-4000-8000-000000000011",
          "entryNumber": "DEP-2026-0001",
          "entryDate": "2026-03-08",
          "status": "validated",
          "description": "Pharmacie du Centre"
        },
        {
          "id": "00000000-0000-4000-8000-000000000012",
          "entryNumber": "DEP-2026-0002",
          "entryDate": "2026-03-08",
          "status": "validated",
          "description": "Pharmacie du Centre"
        }
      ],
      "score": 100,
      "threshold": 75,
      "scoreBreakdown": {
        "amount": 40,
        "date": 25,
        "label": 25,
        "party": 5,
        "direction": 5
      },
      "reasons": ["Amounts match exactly.", "Party matches."]
    }
  ],
  "totalGroups": 1,
  "totalEntries": 2
}
```

| Component | Weight | Scoring                                                                                                 |
| --------- | -----: | ------------------------------------------------------------------------------------------------------- |
| Amount    |     40 | Exact: 40; difference up to 0.01: 32; within 1%: linearly scaled up to 24; otherwise 0.                 |
| Date      |     25 | Same date: 25; 1 day: 20; 2–3 days: 10; 4–7 days: 3; farther: 0.                                        |
| Label     |     25 | Dice similarity of unique Unicode word tokens after case-folding, accent and punctuation normalization. |
| Party     |      5 | Equal party UUIDs, including `null` matching `null`; different parties are never grouped.               |
| Direction |      5 | Same `income`/`expense` kind; different kinds are never grouped.                                        |

Only pairs meeting `minScore`, with matching currency, party and kind,
non-cancelled status, amount difference at most 0.01, and dates no more than one
day apart contribute to a group. Connected pair recommendations form a group;
its score and breakdown come from the lowest-scoring participating pair, so
the component scores sum to the group score. `amount` is the representative
amount from the first deterministically sorted entry. Cancelled entries are
excluded. Entries are ordered by date then UUID, and groups by score then
earliest date and UUID.

At most 500 entries are accepted and the service rejects requests whose
theoretical pair count exceeds 50,000, before pair scoring. UUIDs in each
request must be unique. Amounts are decimal strings with at most two fractional
digits (never JSON floats), currencies are uppercase three-letter codes, and
accounting entries require positive amounts.

## Run and validate

Run locally from this directory:

```sh
uv sync --frozen
SERVICE_HMAC_SECRET='replace-with-at-least-32-characters' uv run reconciliation
```

The Docker image runs as a non-root user and listens on port 8003:

```sh
docker build -t guc-reconciliation .
docker run --rm -p 8003:8003 \
  -e SERVICE_HMAC_SECRET='replace-with-at-least-32-characters' \
  guc-reconciliation
```
