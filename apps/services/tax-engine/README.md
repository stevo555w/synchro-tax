# Tax Engine

Internal, stateless FastAPI service for evaluating structured tax-rule formulas.
NestJS remains the owner of the official status, database access, persistence,
rule publication, and calculation records. This service only returns a proposal
and never reads or writes a database.

## Run

From this directory, set `SERVICE_HMAC_SECRET` to a secret with at least 32
UTF-8 bytes, then start the application:

```sh
uv run uvicorn app.main:app --host 0.0.0.0 --port 8001
```

The service refuses to start if the secret is missing or too short. `GET
/health` is public and returns `{"status":"ok"}`. Both POST endpoints require
`X-Service-Timestamp`, `X-Signature`, and `Idempotency-Key`. The signature is
`sha256=` followed by the lowercase hex HMAC-SHA256 digest of:

```text
<timestamp>.<request pathname including /v1>.<exact raw request body>
```

The timestamp is Unix seconds and must be within 300 seconds of the service
clock. The idempotency key must be 8–120 characters. Signed request bodies are
limited to 512 KiB. No request bodies, inputs, formula values, signatures, or
secrets are logged.

## Formula and endpoint contracts

All request objects reject unknown fields. `ruleVersion` is the positive
integer version of the NestJS-owned rule set and is passed through unchanged.
Amounts are returned as decimal strings rounded to two places using
`ROUND_HALF_UP`.

`POST /v1/calculate` accepts:

```json
{
  "ruleVersion": 1,
  "formula": {
    "type": "rate_on_base",
    "base": "validated_income",
    "rate_percent": "2"
  },
  "inputs": { "validated_income": "1234.56" }
}
```

The stored tax-rule shape `{"type":"rate_on_base","base":...,
"rate_percent":...}` is supported; the legacy equivalent
`{"type":"rate","base":...,"rate":...}` is also accepted. Inputs are a flat
object of decimal numbers or decimal strings. The expression form supports
`{"op":"input","name":"sales"}`, `{"op":"constant","value":"1.25"}`,
`add`, `subtract`, `multiply`, `divide`, `min`, `max`, and `round` nodes.
Binary arithmetic accepts `left` and `right`; `add`, `subtract`, `multiply`,
`min`, and `max` may instead use a non-empty `args` array. `round` accepts a
`value` expression and optional `places` from 0 to 6. Example:

```json
{
  "op": "multiply",
  "left": { "op": "input", "name": "income" },
  "right": { "op": "constant", "value": "0.02" }
}
```

The `percentage` formula accepts a named `base` and either `total_rate` or
both `employee_rate` and `employer_rate`; optional monthly or annual ceilings
are supported. A `progressive` formula accepts a named base, `monthly` or
`annual` period, and contiguous `brackets` starting at zero. Each bracket has
`from`, `to` (the final upper bound is `null`), and exactly one of `rate` or
`fixed`. Rates at or below 1 are treated as fractions; larger values are
treated as percentages. `country_code` is the only non-numeric input field
accepted; descriptive selectors such as `transaction_type` and `period`
belong in applicability or the formula, not in calculation inputs.

Formula depth is limited to 16, evaluation steps to 256, decimal precision to
28 significant digits, and input magnitude to 10^15. Unsupported formula types,
missing inputs, non-finite numbers, zero division, and out-of-range results are
rejected with HTTP 422. Stored `statement` and `renewal` marker formulas are
not numeric calculation formulas and are rejected explicitly.

`POST /v1/run-test-cases` accepts the same `ruleVersion` and `formula` plus
`testCases`, an array of 1–100 objects shaped like the persisted
`tax_rule_test_cases` rows: `name`, `inputs`, and `expected`. Each `expected`
object must contain an `amount`. Currency outputs (`tax_amount`,
`total_amount`, `amount`, `total_ttc`, `employee_amount`, `employer_amount`,
and `acompte`) are compared to two decimals. `rate` and `effective_rate` are
also compared at the precision written in the expected value. `total_ttc` is
produced for rate and percentage formulas based on `amount_ht`; unsupported
expected output keys are rejected rather than silently ignored. Results include
each expected and calculated primary amount, the equality result, and the
evaluation explanation.

Calculations provide an ordered explanation containing each evaluated
operation and value, followed by the final two-decimal rounding step. This is
an explanatory proposal, not an official tax assessment.

## Development and container

```sh
uv sync --group dev
uv run pytest
uv run ruff check .
uv run ruff format --check .
uv run mypy app
docker build -t guc-tax-engine .
```

The Docker image uses the locked dependencies, exposes port `8001`, and runs
as UID/GID `10001`. Configure the HMAC secret with the runtime environment;
never put it in the image.
