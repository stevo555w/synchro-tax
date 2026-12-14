# Shared API contracts

`openapi.json` is the OpenAPI contract for the public NestJS API. The generated
`src/api.ts` exports its operation and component types. `src/resources.ts` is
generated from the same document by `scripts/generate.ts`; edit the source
OpenAPI document and generator inputs rather than hand-editing generated files.

The FastAPI services under `apps/services/` are private service-to-service
boundaries, not public browser APIs. Each service generates its own OpenAPI
document at `/openapi.json` from its Pydantic request and response models and
requires HMAC authentication on business routes. Keep those internal contracts
in the service and its NestJS integration adapter; do not merge them into the
public API schema or expose their secrets and operational details to frontend
clients. If an endpoint is promoted to a public NestJS route, add it to the
NestJS Swagger source and regenerate this package's types.

## Validation

```bash
pnpm exec tsc --noEmit --strict --skipLibCheck --target ES2022 \
  --moduleResolution Bundler --module ESNext packages/contracts/src/index.ts
```

This focused check type-checks the public contract entry point and its generated
types. The package's existing `typecheck` script currently also includes
unrelated API, web, UI and test sources, so it can fail on diagnostics outside
`packages/contracts`. Service-local OpenAPI schemas are validated by the
respective FastAPI tests and documented in each service README.
