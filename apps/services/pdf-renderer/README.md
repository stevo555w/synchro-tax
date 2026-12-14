# PDF renderer

Internal, stateless FastAPI service for rendering database-backed business
documents and bounded tabular exports. It performs no database access or
outbound requests. Callers send already-authorized, canonical records; request
payloads contain data only. Extra properties are rejected, and callers cannot
submit HTML, templates, stylesheets, logos, URLs, or fonts.

The invoice fields follow `invoices`/`invoice_lines` and party fields follow
`business_parties` in migrations `0006_invoicing.sql` and
`0004_accounting.sql`. Receipt fields follow `payment_receipts` from
`0008_payments_links.sql`; declaration summaries use
`declaration_cases`, `organization_obligations`, and `tax_calculations` from
`0007_tax_declarations.sql`, with declaration amendment fields from
`0016_declarations_advanced.sql` and authority/year IDs from
`0013_cemac_multicountry.sql`. The current Nest invoice/receipt DTOs and use-case
inputs are stubs and there is no Nest render client yet, so these routes accept
the persisted data plus hydrated issuer/party display details in camelCase.
No user IDs or secrets are rendered; only schema-backed document and linked
reference IDs explicitly supplied in the contract may appear.

## Routes

| Method and route              | Authentication | Result                                                               |
| ----------------------------- | -------------- | -------------------------------------------------------------------- |
| `GET /health`                 | Public         | `{"status":"ok"}`                                                    |
| `POST /v1/render/invoice`     | HMAC           | Binary `application/pdf`; invoice, quote, or credit note             |
| `POST /v1/render/receipt`     | HMAC           | Binary `application/pdf`; confirmed payment receipt                  |
| `POST /v1/render/declaration` | HMAC           | Binary `application/pdf`; declaration/obligation/calculation summary |
| `POST /v1/export/table`       | HMAC           | Binary PDF, XLSX, or CSV (`format: "pdf" \| "xlsx" \| "csv"`)        |

PDF and spreadsheet responses use an attachment filename, `Cache-Control:
no-store`, `X-Content-Type-Options: nosniff`, and `X-SHA256` (lowercase
hex-encoded SHA-256 of the response bytes). Filenames are fixed or restricted
to ASCII filename characters.

### Example invoice body

```json
{
  "locale": "fr",
  "id": "123e4567-e89b-42d3-a456-426614174000",
  "docType": "invoice",
  "number": "INV-2026-001",
  "status": "issued",
  "issueDate": "2026-12-01",
  "dueDate": "2026-12-31",
  "currency": "XAF",
  "subtotal": "1000.00",
  "taxTotal": "190.00",
  "total": "1190.00",
  "issuer": { "name": "Example company", "city": "Douala" },
  "party": { "name": "Customer", "niu": "A123456789012" },
  "lines": [
    {
      "position": 1,
      "description": "Professional services",
      "quantity": "1.0000",
      "unitPrice": "1000.0000",
      "discountAmount": "0.00",
      "taxRatePercent": "19.0000",
      "lineNet": "1000.00",
      "lineTax": "190.00"
    }
  ]
}
```

Amounts are exact decimal strings or integers (never binary floats); currencies
are three uppercase letters. The service validates record-shape constraints
such as status/number, credit-note linkage, line positions, and due dates. It
does not recalculate or reconcile subtotals, taxes, line amounts, or totals:
each supplied canonical amount (including unit price, discount, tax rate, net,
tax, subtotal, tax total, and total) is formatted as provided.

Receipt bodies contain `id`, `receiptNumber`, `paymentAttemptId`,
`providerReceiptReference`, `amount`, `currency`, optional `paymentMethod`
from the linked `payment_attempts` record, `isSandbox`, `issuedAt`, and `issuer`.
Declaration bodies contain `declarationCase`, `obligation`, and an optional
`calculation`; their fields follow the matching migration names in camelCase,
including the declaration kind, amendment link/reason, tax-authority and fiscal
year IDs from `0016_declarations_advanced.sql`. Accepted declarations require
their stored external confirmation proof. The renderers show only supplied
values and do not infer fiscal status or calculate taxes.

### Tabular export

Example:

```json
{
  "format": "xlsx",
  "locale": "en",
  "title": "Payment report",
  "fileName": "payment-report",
  "columns": ["Reference", "Amount"],
  "rows": [["PAY-2026-01", "1250.00"]]
}
```

CSV and XLSX formula-like text (`=`, `+`, `-`, or `@`, including values with
leading whitespace/control characters) is neutralized with a leading
apostrophe. XLSX string cells are explicitly written as text. Numeric XLSX
values remain numeric. The spreadsheet route never evaluates formulas.

## Authentication and configuration

Set `SERVICE_HMAC_SECRET` to at least 32 characters. Startup fails if it is
absent or too short. `.env` is supported for local development; secrets must
not be committed.

Every `/v1` request requires:

- `X-Service-Timestamp`: 10-digit Unix timestamp in seconds; maximum skew is
  300 seconds in either direction.
- `X-Signature`: `sha256=` followed by the lowercase hex HMAC-SHA256 digest.
- `Idempotency-Key`: 8–120 characters.

The signed message exactly matches document-intelligence:
`<timestamp>.<pathname>.<raw HTTP body bytes>`. The pathname includes `/v1`,
excludes the query string, and is UTF-8 encoded. No request values, payloads,
or secrets are logged. Health is the only public route.

`ARABIC_FONT_PATH` optionally selects an Arabic TrueType font. Otherwise the
renderer checks local Noto Naskh Arabic, Noto Sans Arabic, and DejaVu Sans
paths. The Docker image installs Noto and DejaVu core fonts; no font or other
asset is downloaded at runtime. Arabic text is shaped and laid out RTL.

## Built-in templates, locales, and limits

Template layouts are compiled into the service at version `1.0.0`; callers
cannot choose or upload a template. Invoice/receipt/declaration PDFs and PDF
table exports support `fr`, `en`, `es`, `pt`, and `ar` (RTL).

- Request body: 1,048,576 bytes maximum.
- Invoice lines: 1–250.
- Tabular export: at most 5,000 rows, 50 columns, and 2,048 characters per
  string cell; every row must match the column count.
- PDF table export: at most 2,500 data rows.
- Generated output: 8 MiB maximum.

Oversized requests/outputs return HTTP 413; invalid contracts or table shape
return HTTP 422. No partial output is returned.

## Development and container

```sh
uv sync --group dev
SERVICE_HMAC_SECRET='replace-with-at-least-32-characters' \
  uv run uvicorn app.main:app --host 127.0.0.1 --port 8004
uv run pytest
uv run ruff check app tests src
uv run ruff format --check app tests src
uv run mypy app tests src
```

Build from this directory with `docker build -t guc-pdf-renderer .`. The image
uses the locked runtime dependencies, includes local Arabic fonts, exposes
port 8004, and runs as UID/GID 10001.
