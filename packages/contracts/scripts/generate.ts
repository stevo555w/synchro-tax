// packages/contracts/scripts/generate.ts
//
// Génère packages/contracts/src/resources.ts à partir d'openapi.json.
//
// Usage :
//   tsx generate.ts           → écrit src/resources.ts
//   tsx generate.ts --check   → exit 1 si src/resources.ts diverge
//
// Contenu généré :
//   1. Tous les schémas OpenAPI, ré-exportés à plat et groupés par domaine
//   2. Tous les enums extraits des propriétés de schémas (ex. `status: "a" | "b"`)
//   3. Pour chaque opération : Query / PathParams / Header / Body / Response
//
// Sources de vérité :
//   • components.schemas      → schémas + enums
//   • paths[method].parameters → query/path/header
//   • paths[method].requestBody → body
//   • paths[method].responses   → response

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(process.cwd(), 'packages/contracts');
const OPENAPI_PATH = resolve(ROOT, 'openapi.json');
const OUT_PATH = resolve(ROOT, 'src', 'resources.ts');
const CHECK_MODE = process.argv.includes('--check');

type JsonObject = Record<string, any>;

const spec = JSON.parse(readFileSync(OPENAPI_PATH, 'utf8')) as JsonObject;
const schemas: Record<string, JsonObject> = spec.components?.schemas ?? {};
const paths: Record<string, JsonObject> = spec.paths ?? {};

// ─────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────
function toPascal(s: string): string {
  return s
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join('');
}

function renderJSDoc(desc: string | undefined): string {
  if (!desc) return '';
  const lines = desc.trim().replace(/\*\//g, '*\\/').split('\n');
  if (!lines.some((line) => line.trim())) return '';
  return ['/**', ...lines.map((line) => (line.trim() ? ` * ${line.trimEnd()}` : ' *')), ' */'].join(
    '\n',
  );
}

function renderSchemaJSDoc(name: string, schema: JsonObject): string {
  const required = new Set<string>(Array.isArray(schema.required) ? schema.required : []);
  const properties = Object.entries(schema.properties ?? {}).map(([propertyName, rawProperty]) => {
    const property = rawProperty as JsonObject;
    const details = [
      property.description,
      property.format && `format: ${property.format}`,
      property.type && `type: ${property.type}`,
      property.nullable && 'nullable',
      Array.isArray(property.enum) && `values: ${property.enum.join(', ')}`,
    ]
      .filter((part): part is string => Boolean(part))
      .join('; ');
    return `- \`${propertyName}\` (${required.has(propertyName) ? 'obligatoire' : 'facultative'})${details ? ` : ${details}` : ''}`;
  });
  const description = [
    schema.description as string | undefined,
    properties.length ? `Propriétés :\n${properties.join('\n')}` : `Schéma OpenAPI ${name}.`,
  ]
    .filter((part): part is string => Boolean(part?.trim()))
    .join('\n\n');
  return renderJSDoc(description);
}

function renderOperationJSDoc(op: OpInfo, resource: string, resourceDescription?: string): string {
  const description = [
    `${resource} de ${op.method.toUpperCase()} ${op.path}.`,
    op.summary,
    op.description,
    resourceDescription,
  ]
    .filter((part): part is string => Boolean(part?.trim()))
    .join('\n\n');
  return renderJSDoc(description);
}

// ─────────────────────────────────────────────────────────────
// 1. Regroupement des schémas par domaine (first-match-wins)
// ─────────────────────────────────────────────────────────────
const GROUPS: Array<{ title: string; match: RegExp }> = [
  {
    title: 'ME — profil, sessions, MFA factors, devices, consents',
    match:
      /^(UserResponse|UpdateUserRequest|SessionResponse|RevokeSession|MfaFactor|EnrollTotp|ConfirmTotp|RevokeMfa|Recovery|RegenerateRecovery|Device|RegisterDevice|UpdateDevice|Heartbeat|RevokeDevice|RevokeAll|Consent|ListConsents|RecordConsent)/,
  },

  {
    title: 'AUTH — inscription, connexion, MFA, OAuth, mots de passe',
    match:
      /^(Login|Logout|Register|Mfa|AcceptedConsent|OrganizationContext|PasswordReset|Verify|OAuth|ListOAuth)/,
  },

  {
    title: 'PLATFORM — USSD, users, organisations, curation marketplace',
    match: /^(Ussd|ChangeUserStatus|AnonymizeUser|ListOrganizations|UpdateFeature|ForceUnpublish)/,
  },

  {
    title: 'ORGANIZATIONS — création, profil, branding, publication',
    match:
      /^(CreateOrganization|OrganizationResponse|FiscalYear(Response)?$|PublicOrganization|ListMarketplace|UpdateOrganization|Theme|PublishMarketplace|MarketplacePublication|UnpublishMarketplace|SoftCloseOrganization)/,
  },

  {
    title: 'ORGANIZATION — identifiants & vérifications',
    match:
      /^(IdentifierResponse|ListIdentifiers|CreateIdentifier|UpdateIdentifier|VerifyIdentifier|Verification|ListVerifications|CreateVerification)/,
  },

  {
    title: 'ORGANIZATION — memberships, grants, invitations',
    match:
      /^(Membership|ListMemberships|UpdateMembership|AccessGrant|ListAccessGrants|CreateAccessGrant|RevokeAccessGrant|Invitation|ListInvitations|CreateInvitation|UpdateInvitation|PreviewInvitation|AcceptInvitation)/,
  },

  {
    title: 'ORGANIZATION — exercices fiscaux & mes organisations',
    match:
      /^(ListFiscalYears|FiscalYearPeriod|CreateFiscalYear|CloseFiscalYear|MyOrganization|ListMyOrganizations)/,
  },

  {
    title: 'REFERENCE — pays, devises, locales',
    match:
      /^(Country|ListCountries|CreateCountry|UpdateCountry|Currency|ListCurrencies|CreateCurrency|UpdateCurrency|Locale|ListLocales|CreateLocale|UpdateLocale)/,
  },

  {
    title: 'REFERENCE — administrations & centres fiscaux',
    match:
      /^(TaxAuthority|ListTaxAuthorities|CreateTaxAuthority|UpdateTaxAuthority|TaxCentre|ListTaxCentres|CreateTaxCentre|UpdateTaxCentre)/,
  },

  {
    title: "REFERENCE — schémas d'identifiant & taux de change",
    match:
      /^(IdentifierScheme|ListIdentifierSchemes|CreateIdentifierScheme|UpdateIdentifierScheme|ExchangeRate|ListExchangeRates|ConvertAmount)/,
  },

  {
    title: 'TAX — référentiels, règles, obligations et calculs',
    match:
      /^(Tax(Regime|Obligation|Rule|Calculation|Declaration)|Organization(RegimeAssignment|Obligation)|ListTax|ListOrganizationTax|CreateTax|UpdateTax|AssignTax|PublishTax|CalculateTax|GenerateTax)/,
  },

  {
    title: 'ACCOUNTING — catégories, écritures, périodes, tiers',
    match:
      /^(Accounting|ListAccounting|CreateAccounting|UpdateAccounting|CorrectAccounting|CancelAccounting|BusinessParty|ListBusinessParties|CreateBusinessParty|UpdateBusinessParty|DocumentSequence)/,
  },

  {
    title: 'TREASURY — comptes, mouvements et imports de relevés',
    match:
      /^(FinancialAccount|FinancialAccounts|AccountTransaction|AccountTransactions|Reconciliation|CreateFinancialAccount|UpdateFinancialAccount|ListFinancialAccounts|CreateAccountTransaction|ListAccountTransactions|MatchAccountTransaction|ImportBatch|ImportBatches|AppliedImport|ImportRow|ImportRows|ListImportBatches|ApplyImport|ListImportRows|ParseStatementImport)/,
  },

  {
    title: 'ACCESS CONTROL — permissions, rôles, rôles plateforme',
    match:
      /^(Permission|ListPermissions|CreatePermission|UpdatePermission|Role|ListRoles|CreateRole|UpdateRole|SetRolePermissions|PlatformRoleAssignment|ListPlatformRole|CreatePlatformRole|RevokePlatformRole|MyPermissions)/,
  },

  {
    title: 'MARKETPLACE — articles du catalogue',
    match:
      /^(ListPublicCatalogItems|CatalogItem|PublicCatalogItem|ListCatalogItems|CreateCatalogItem|UpdateCatalogItem)/,
  },

  {
    title: 'MARKETPLACE — catégories & attributs',
    match:
      /^(Category|ListCategories|CreateCategory|UpdateCategory|Attribute|ListAttribute|CreateAttribute|UpdateAttribute|SetAttribute)/,
  },

  {
    title: 'MARKETPLACE — images, types de produits, suggestions IA',
    match:
      /^(Image|ListImages|CreateImage|Reorder|UpdateImage|ProductType|ListProductTypes|SuggestProductType|Suggestion|AcceptSuggestion|RejectSuggestion|ListSuggestions)/,
  },
];

const MISC = 'MISC — schémas non classés';

const schemaBuckets = new Map<string, string[]>();
GROUPS.forEach((g) => schemaBuckets.set(g.title, []));
schemaBuckets.set(MISC, []);

for (const name of Object.keys(schemas).sort((a, b) => a.localeCompare(b))) {
  const rule = GROUPS.find((g) => g.match.test(name));
  const bucket = schemaBuckets.get(rule ? rule.title : MISC);
  if (!bucket) throw new Error(`Bucket manquant pour ${name}`);
  bucket.push(name);
}

// ─────────────────────────────────────────────────────────────
// 2. Extraction des enums depuis les propriétés de schémas
// ─────────────────────────────────────────────────────────────
type EnumDef = { name: string; values: string[]; description?: string };

function collectEnums(): EnumDef[] {
  const enums: EnumDef[] = [];
  const seen = new Set<string>();

  for (const [schemaName, schema] of Object.entries(schemas)) {
    const props = schema.properties;
    if (!props || typeof props !== 'object') continue;

    for (const [propName, propDef] of Object.entries(props as JsonObject)) {
      if (!propDef || typeof propDef !== 'object') continue;
      const enumValues = (propDef as JsonObject).enum;
      if (!Array.isArray(enumValues) || enumValues.length < 2) continue;
      if (!enumValues.every((v: unknown) => typeof v === 'string')) continue;

      // Nom : {SchemaName}{PropNamePascal}  ex. ConsentStatusItemDtoStatus
      let typeName = `${schemaName}${toPascal(propName)}`;
      // Collision défensive avec un schéma existant
      if (schemas[typeName]) typeName += 'Enum';
      if (seen.has(typeName)) continue;
      seen.add(typeName);

      enums.push({
        name: typeName,
        values: enumValues as string[],
        description: (propDef as JsonObject).description as string | undefined,
      });
    }
  }

  return enums.sort((a, b) => a.name.localeCompare(b.name));
}

// ─────────────────────────────────────────────────────────────
// 3. Extraction des opérations (query / path / header / body / response)
// ─────────────────────────────────────────────────────────────
type OpInfo = {
  operationId: string;
  method: string;
  path: string;
  controller: string;
  summary?: string;
  description?: string;
  requestDescription?: string;
  successDescription?: string;
  hasQuery: boolean;
  hasPath: boolean;
  hasHeader: boolean;
  hasBody: boolean;
  successCode?: string;
};

function pickSuccessCode(responses: JsonObject): string | undefined {
  const preferred = ['200', '201', '202', '203', '204', '205', '206'];
  const codes = Object.keys(responses).filter((c) => c.startsWith('2'));
  codes.sort((a, b) => {
    const ia = preferred.indexOf(a);
    const ib = preferred.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });
  // On ne retient un code que s'il expose un contenu JSON
  return codes.find((c) => responses[c]?.content?.['application/json']);
}

function collectOperations(): OpInfo[] {
  const ops: OpInfo[] = [];
  const methods = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'];

  for (const [pathUrl, pathItem] of Object.entries(paths)) {
    if (!pathItem || typeof pathItem !== 'object') continue;

    for (const method of methods) {
      const op = pathItem[method];
      if (!op || typeof op !== 'object' || !op.operationId) continue;

      const params: JsonObject[] = Array.isArray(op.parameters) ? op.parameters : [];
      const operationId = op.operationId as string;
      const controller = operationId.split('_')[0] ?? 'Other';
      const responses: JsonObject = op.responses ?? {};
      const successCode = pickSuccessCode(responses);

      ops.push({
        operationId,
        method,
        path: pathUrl,
        controller,
        summary: op.summary as string | undefined,
        description: op.description as string | undefined,
        requestDescription: op.requestBody?.description as string | undefined,
        successDescription: successCode
          ? (responses[successCode]?.description as string | undefined)
          : undefined,
        hasQuery: params.some((p) => p.in === 'query'),
        hasPath: params.some((p) => p.in === 'path'),
        hasHeader: params.some((p) => p.in === 'header'),
        hasBody: !!op.requestBody?.content?.['application/json'],
        successCode,
      });
    }
  }

  return ops.sort(
    (a, b) =>
      a.controller.localeCompare(b.controller) || a.operationId.localeCompare(b.operationId),
  );
}

// ─────────────────────────────────────────────────────────────
// 4. Rendu du fichier
// ─────────────────────────────────────────────────────────────
const out: string[] = [];
out.push(
  `// ⚠️  FICHIER AUTO-GÉNÉRÉ — ne pas éditer manuellement.`,
  `// Source     : packages/contracts/openapi.json`,
  `// Générateur : packages/contracts/scripts/generate.ts`,
  `// Régénérer  : pnpm contracts:all`,
  `//`,
  `// Contient :`,
  `//   1. Tous les schémas OpenAPI, ré-exportés à plat et groupés par domaine`,
  `//   2. Tous les enums extraits des propriétés de schémas`,
  `//   3. Pour chaque opération : Query / PathParams / Header / Body / Response`,
  `//`,
  `// Exemples :`,
  `//   import type {`,
  `//     UserResponse,                                  // schéma`,
  `//     ConsentStatusItemDtoStatus,                    // enum extrait`,
  `//     AuthControllerLoginEndpointBody,               // body d'un endpoint`,
  `//     AuthControllerLoginEndpointResponse,           // réponse d'un endpoint`,
  `//     AccountingEntriesControllerListQuery,          // query params`,
  `//     InvitationsPublicControllerAcceptPathParams,   // path params`,
  `//   } from '@guc/contracts';`,
  ``,
  `import type { components, operations, paths } from './api.js';`,
  ``,
  `type S = components['schemas'];`,
  `type O = operations;`,
  ``,
  `export type { components, operations, paths };`,
  ``,
);

// ── 1. SCHEMAS ──
out.push(
  `// ═════════════════════════════════════════════════════════════`,
  `// 1. SCHEMAS`,
  `// ═════════════════════════════════════════════════════════════`,
  ``,
);

let totalSchemas = 0;
for (const [title, names] of schemaBuckets) {
  if (!names.length) continue;
  out.push(
    `// ─────────────────────────────────────────────────────────────`,
    `// ${title}`,
    `// ─────────────────────────────────────────────────────────────`,
  );
  for (const name of names) {
    const schema = schemas[name];
    if (!schema) throw new Error(`Schéma introuvable : ${name}`);
    const jsdoc = renderSchemaJSDoc(name, schema);
    if (jsdoc) out.push(jsdoc);
    out.push(`export type ${name} = S['${name}'];`);
    totalSchemas++;
  }
  out.push('');
}

// ── 2. ENUMS ──
const enums = collectEnums();
out.push(
  `// ═════════════════════════════════════════════════════════════`,
  `// 2. ENUMS (extraits des propriétés de schémas)`,
  `// ═════════════════════════════════════════════════════════════`,
  ``,
);

if (!enums.length) {
  out.push(`// (aucun enum extrait)`, '');
} else {
  for (const en of enums) {
    if (en.description) {
      const jsdoc = renderJSDoc(en.description);
      if (jsdoc) out.push(jsdoc);
    }
    const union = en.values.map((v) => JSON.stringify(v)).join(' | ');
    out.push(`export type ${en.name} = ${union};`);
  }
  out.push('');
}

// ── 3. OPERATIONS ──
const ops = collectOperations();
out.push(
  `// ═════════════════════════════════════════════════════════════`,
  `// 3. OPERATIONS (Query / PathParams / Header / Body / Response)`,
  `// ═════════════════════════════════════════════════════════════`,
  ``,
);

const opsByController = new Map<string, OpInfo[]>();
for (const op of ops) {
  if (!opsByController.has(op.controller)) opsByController.set(op.controller, []);
  opsByController.get(op.controller)!.push(op);
}

let totalOpTypes = 0;
for (const [controller, list] of opsByController) {
  out.push(
    `// ─────────────────────────────────────────────────────────────`,
    `// ${controller}`,
    `// ─────────────────────────────────────────────────────────────`,
  );
  for (const op of list) {
    // Ex : AuthController_loginEndpoint → AuthControllerLoginEndpoint
    const [ctrl, ...rest] = op.operationId.split('_');
    const base = (ctrl ?? '') + rest.map(toPascal).join('');

    out.push(`// ${op.method.toUpperCase()} ${op.path}`);

    if (op.hasQuery) {
      out.push(renderOperationJSDoc(op, 'Paramètres de requête'));
      out.push(
        `export type ${base}Query = NonNullable<O['${op.operationId}']['parameters']['query']>;`,
      );
      totalOpTypes++;
    }
    if (op.hasPath) {
      out.push(renderOperationJSDoc(op, 'Paramètres de chemin'));
      out.push(
        `export type ${base}PathParams = NonNullable<O['${op.operationId}']['parameters']['path']>;`,
      );
      totalOpTypes++;
    }
    if (op.hasHeader) {
      out.push(renderOperationJSDoc(op, 'En-têtes de requête'));
      out.push(
        `export type ${base}Header = NonNullable<O['${op.operationId}']['parameters']['header']>;`,
      );
      totalOpTypes++;
    }
    if (op.hasBody) {
      out.push(renderOperationJSDoc(op, 'Corps JSON de la requête', op.requestDescription));
      out.push(
        `export type ${base}Body = NonNullable<O['${op.operationId}']['requestBody']>['content']['application/json'];`,
      );
      totalOpTypes++;
    }
    if (op.successCode) {
      out.push(
        renderOperationJSDoc(op, `Réponse JSON HTTP ${op.successCode}`, op.successDescription),
      );
      out.push(
        `export type ${base}Response = O['${op.operationId}']['responses']['${op.successCode}']['content']['application/json'];`,
      );
      totalOpTypes++;
    }
    out.push('');
  }
  out.push('');
}

const content = `${out.join('\n').trimEnd()}\n`;

// ─────────────────────────────────────────────────────────────
// 5. Écriture OU vérification
// ─────────────────────────────────────────────────────────────
if (CHECK_MODE) {
  let current = '';
  try {
    current = readFileSync(OUT_PATH, 'utf8');
  } catch {
    /* absent */
  }
  if (current !== content) {
    console.error('❌ src/resources.ts est désynchronisé. Lancez `pnpm contracts:all`.');
    process.exit(1);
  }
  console.log(
    `✅ src/resources.ts est à jour ` +
      `(${totalSchemas} schémas, ${enums.length} enums, ${ops.length} opérations, ${totalOpTypes} types d'opération).`,
  );
} else {
  writeFileSync(OUT_PATH, content);
  console.log(
    `✅ src/resources.ts généré ` +
      `(${totalSchemas} schémas, ${enums.length} enums, ${ops.length} opérations, ${totalOpTypes} types d'opération).`,
  );
}
