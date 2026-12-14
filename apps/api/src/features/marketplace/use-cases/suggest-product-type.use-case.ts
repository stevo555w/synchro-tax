/**
 * Rôle : Cas d'usage « demander une suggestion de type de produit à
 * l'IA ». Orchestre :
 *
 *   1. Vérifie le contexte (`userId`, `organizationId` — posés par
 *      `SessionGuard` + `OrganizationGuard`).
 *   2. Vérifie que l'utilisateur est `active` (defense-in-depth, en
 *      plus du `PermissionsGuard` en amont).
 *   3. Charge les types de produits actifs (`product_types`) pour les
 *      passer au LLM (contexte + codes d'attributs associés).
 *   4. Construit le prompt système (règles strictes) + user message
 *      (description + images).
 *   5. Appelle `LlmService.completeStructured()` avec schéma JSON
 *      strict.
 *   6. **Valide la réponse LLM côté serveur** — `suggestedTypeCode`
 *      DOIT être dans la liste des codes actifs, sinon → null.
 *      `confidence` clampée 0..1. `suggestedAttributes` clés filtrées
 *      aux définitions associées au type choisi.
 *   7. `SuggestionsRepository.create()` — INSERT la suggestion
 *      (accepted=NULL → pending).
 *   8. Mappe `SuggestionRow → SuggestionResponse`.
 *
 * ⚠️ **Pas de fallback silencieux** — si le LLM échoue (network,
 *    timeout, JSON invalide), le use-case **fallback vers une suggestion
 *    vide** (`suggestedTypeCode=null, suggestedAttributes={},
 *    confidence=null`) et TRACE la tentative en base. L'utilisateur voit
 *    « l'assistant n'a pas pu classifier, sélectionnez manuellement ».
 *    Le `product_type_suggestions` sert d'audit trail (feedback loop IA).
 *
 * ⚠️ **`MARKETPLACE_AI_ENABLED=false`** → `LlmService` route vers le
 *    provider mock → même comportement (suggestion vide tracée). Aucune
 *    consommation de tokens.
 *
 * ⚠️ **Validation défensive de la réponse LLM** — même si le schéma
 *    JSON est `strict: true` (OpenAI rejette les sorties non conformes
 *    côté provider), on re-valide car :
 *      - le provider peut être un proxy/mock non-strict,
 *      - un code de type peut avoir été désactivé en DB entre l'appel
 *        et le retour,
 *      - `confidence` peut être NaN, Infinity, ou hors [0, 1],
 *      - `suggestedAttributes` peut contenir des clés hallucinées.
 *    **Aucune donnée LLM n'est insérée sans validation.**
 *
 * ⚠️ **Prompt — pas de fuite de PII** — le prompt contient la
 *    description + images fournies par l'utilisateur. Aucune donnée
 *    sensible (email, IBAN) n'est injectée côté serveur. Les logs ne
 *    contiennent PAS le texte (uniquement la longueur / compteurs).
 *
 * ⚠️ **`inputImages` — URLs HTTPS** — passées telles quelles au
 *    provider. Le client DOIT avoir uploadé via Supabase Storage au
 *    préalable (pas de base64 dans le body).
 *
 * ⚠️ **Pas d'audit `audit_events` en V1** — la suggestion elle-même
 *    est un événement tracé (append-only sur l'input). L'audit « qui a
 *    appelé l'IA » est implicite via `created_by`. Un audit
 *    `marketplace.suggestion_requested` avec métadonnées LLM (provider,
 *    tokens) est prévu V2.
 *
 * Dépend de :
 *   - `../../../common/decorators/current-context.decorator.ts`
 *     (`RequestContext`)
 *   - `../../../common/llm/llm.service.ts` (`LlmService`)
 *   - `../../auth/users/users.repository.ts` (`UsersRepository` —
 *     vérif user actif)
 *   - `../product-types/product-types.repository.ts` (`list` — codes
 *     actifs + définitions liées)
 *   - `../suggestions/suggestions.repository.ts` (`create`)
 *   - `../suggestions/suggestions.dto.ts` (`SuggestionResponse`,
 *     `SuggestProductTypeDto`)
 *
 * Ressources DB touchées :
 *   - `users` (SELECT — vérif user actif)
 *   - `product_types` (SELECT via `list`)
 *   - `product_type_suggestions` (INSERT)
 *
 * Migrations d'origine :
 *   - `0018_commerce_payroll` (create + seed)
 *   - `0021_rls_supabase_hardening` (RLS)
 */

import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { LlmService } from '../../../common/llm/llm.service';
import type { TenantContext } from '../../../database/tenant-context';
import { UsersRepository } from '../../auth/users/users.repository';
import { ProductTypesRepository } from '../product-types/product-types.repository';
import type {
  SuggestionResponse,
  SuggestProductTypeDto,
} from '../suggestions/suggestions.dto';
import { SuggestionsRepository } from '../suggestions/suggestions.repository';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ══════════════════════════════════════════════════════════════════════════════

/** Nom logique du schéma JSON envoyé au provider. */
const LLM_SCHEMA_NAME = 'ProductTypeSuggestion';

/**
 * Schéma JSON structuré — enforced par OpenAI Structured Outputs.
 * `strict: true` = OpenAI rejette la génération si elle ne respecte
 * pas le schéma (400 côté OpenAI, traité comme `LlmTerminalError`).
 */
const RESPONSE_SCHEMA = {
  name: LLM_SCHEMA_NAME,
  strict: true,
  schema: {
    type: 'object',
    properties: {
      suggestedTypeCode: { type: ['string', 'null'] },
      suggestedAttributes: {
        type: 'object',
        additionalProperties: true,
      },
      confidence: {
        type: ['number', 'null'],
        minimum: 0,
        maximum: 1,
      },
    },
    required: ['suggestedTypeCode', 'suggestedAttributes', 'confidence'],
    additionalProperties: false,
  },
} as const;

/** Fallback par défaut (IA désactivée, erreur, réponse invalide). */
const EMPTY_SUGGESTION = {
  suggestedTypeCode: null,
  suggestedAttributes: {} as Record<string, unknown>,
  confidence: null as string | null,
} as const;

// ══════════════════════════════════════════════════════════════════════════════
// USE-CASE
// ══════════════════════════════════════════════════════════════════════════════

@Injectable()
export class SuggestProductTypeUseCase {
  private readonly logger = new Logger(SuggestProductTypeUseCase.name);

  /**
   * @param suggestions   Repository des suggestions (INSERT + futur list).
   * @param productTypes  Repository des types de produits (référentiel
   *                      global — utilisé pour charger les attributs associés
   *                      de la sortie LLM).
   * @param llm           Service LLM (dispatch OpenAI / mock).
   * @param users         Repository utilisateurs (vérif `status='active'`).
   */
  constructor(
    private readonly suggestions: SuggestionsRepository,
    private readonly productTypes: ProductTypesRepository,
    private readonly llm: LlmService,
    private readonly users: UsersRepository,
  ) {}

  /**
   * Demande une suggestion à l'IA et persiste le résultat.
   *
   * @param ctx   Contexte requête (`userId` + `organizationId` requis —
   *              posés par `SessionGuard` + `OrganizationGuard`).
   * @param input Champs validés par `SuggestProductTypeSchema`.
   * @returns La suggestion persistée (toujours non-null, même en cas
   *          d'échec LLM — fallback vers suggestion vide tracée).
   *
   * @throws InternalServerErrorException (500) si `ctx.userId` ou
   *         `ctx.organizationId` manquant (bug câblage guards).
   * @throws NotFoundException (404) si l'utilisateur est introuvable.
   * @throws BadRequestException (400) si l'utilisateur n'est pas `active`.
   */
  async execute(
    ctx: RequestContext,
    input: SuggestProductTypeDto,
  ): Promise<SuggestionResponse> {
    // ── 1. Garde-fous contexte ──────────────────────────────────────
    if (!ctx.userId) {
      throw new InternalServerErrorException(
        'SuggestProductTypeUseCase : userId manquant (SessionGuard ?)',
      );
    }
    if (!ctx.organizationId) {
      throw new InternalServerErrorException(
        'SuggestProductTypeUseCase : organizationId manquant ' +
          '(OrganizationGuard ?)',
      );
    }
    const organizationId = ctx.organizationId;

    // Contexte tenant « propre » pour les repositories (RLS).
    const tenantCtx: TenantContext = {
      userId: ctx.userId,
      organizationIds: ctx.organizationIds,
    };

    // ── 2. Vérif utilisateur actif (defense-in-depth) ───────────────
    const user = await this.users.findById(tenantCtx, ctx.userId);
    if (!user) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Utilisateur introuvable',
        status: 404,
        detail: `Aucun utilisateur avec l’identifiant ${ctx.userId}.`,
        code: 'users.not_found',
      });
    }
    if (user.status !== 'active') {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'Utilisateur non actif',
        status: 400,
        detail:
          `L’utilisateur ${ctx.userId} est dans le statut « ` +
          `${user.status} ». Seuls les comptes « active » peuvent ` +
          `utiliser l’assistant IA.`,
        code: 'users.not_active',
      });
    }

    // ── 3. Charge les types actifs pour le contexte LLM ─────────────
    const types = await this.loadActiveTypes(tenantCtx);
    if (types.length === 0) {
      this.logger.warn(
        'Aucun product_type actif — impossible de classifier. ' +
          'Vérifier le seed migration 0018.',
      );
    }

    // ── 4. Appelle le LLM (fallback si échec) ───────────────────────
    const llmOutput = await this.callLlm(input, types);

    // ── 5. Valide la réponse LLM (défense en profondeur) ────────────
    const validated = this.validateLlmOutput(llmOutput, types);

    // ── 6. Persiste (accepted=NULL → pending) ───────────────────────
    const row = await this.suggestions.create(
      tenantCtx,
      organizationId,
      ctx.userId,
      input,
      validated,
    );

    this.logger.log(
      `Suggestion créée (id=${row.id}, ` +
        `type=${validated.suggestedTypeCode ?? 'null'}, ` +
        `confidence=${validated.confidence ?? 'null'}, ` +
        `provider=${this.llm.getProviderCode()}, ` +
        `org=${organizationId})`,
    );

    return toSuggestionResponse(row);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — chargement des types
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Charge les types actifs depuis `product_types` (28 rows stables).
   * Utilise `list({ isActive: true, limit: 100 })` — couvre tous les
   * seeds (28 < 100).
   *
   * ⚠️ **Projection minimale** — seuls `code`, `label`, `scope`,
   *    `attributeDefinitionCodes` sont extraits (le prompt n'a pas besoin de
   *    `iconName`, `sortOrder`, `createdAt`).
   */
  private async loadActiveTypes(ctx: TenantContext): Promise<
    Array<{
      code: string;
      label: string;
      scope: string;
      attributeDefinitionCodes: string[];
    }>
  > {
    const { items } = await this.productTypes.list(ctx, {
      limit: 100,
      offset: 0,
      isActive: true,
    });
    return items.map((t) => ({
      code: t.code,
      label: t.label,
      scope: t.scope,
      attributeDefinitionCodes: t.attributeDefinitionCodes,
    }));
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — appel LLM
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Appelle le LLM et gère les erreurs en fallback vers suggestion vide.
   *
   * ⚠️ **Toujours non-throwant** — le use-case doit retourner une
   *    suggestion (même vide) pour que l'utilisateur voie la tentative
   *    tracée. Les erreurs LLM sont loggées (`error` niveau), pas
   *    propagées.
   *
   * ⚠️ **Pas de `ctx` en paramètre** — l'appel LLM n'a pas besoin du
   *    contexte tenant (pas de RLS, pas de DB). Simplifie la signature.
   */
  private async callLlm(
    input: SuggestProductTypeDto,
    types: ReadonlyArray<{
      code: string;
      label: string;
      scope: string;
      attributeDefinitionCodes: string[];
    }>,
  ): Promise<{
    suggestedTypeCode: string | null;
    suggestedAttributes: Record<string, unknown>;
    confidence: string | null;
  }> {
    // Cas 1 : aucun type chargé → fallback immédiat (pas d'appel LLM)
    if (types.length === 0) {
      this.logger.warn('LLM skip : aucun product_type actif');
      return { ...EMPTY_SUGGESTION };
    }

    // Cas 2 : IA désactivée → le provider mock retourne déjà un stub
    if (!this.llm.isAvailable()) {
      this.logger.debug(
        'IA désactivée (MARKETPLACE_AI_ENABLED=false) — suggestion vide tracée',
      );
    }

    const systemPrompt = buildSystemPrompt(types);
    const userMessage = buildUserMessage(input);

    try {
      const result = await this.llm.completeStructured<{
        suggestedTypeCode: unknown;
        suggestedAttributes: unknown;
        confidence: unknown;
      }>({
        systemPrompt,
        userMessage,
        images: input.inputImages,
        responseSchema: RESPONSE_SCHEMA,
      });

      const parsed = result.parsed;
      return {
        suggestedTypeCode:
          typeof parsed.suggestedTypeCode === 'string'
            ? parsed.suggestedTypeCode
            : null,
        suggestedAttributes:
          typeof parsed.suggestedAttributes === 'object' &&
          parsed.suggestedAttributes !== null &&
          !Array.isArray(parsed.suggestedAttributes)
            ? (parsed.suggestedAttributes as Record<string, unknown>)
            : {},
        confidence:
          typeof parsed.confidence === 'number'
            ? parsed.confidence.toFixed(2)
            : null,
      };
    } catch (err) {
      this.logger.error(
        `LLM échoué (provider=${this.llm.getProviderCode()}) — ` +
          `fallback suggestion vide. Cause : ${(err as Error).message}`,
        (err as Error).stack,
      );
      return { ...EMPTY_SUGGESTION };
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — validation de la réponse LLM
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Re-valide la sortie LLM **côté serveur** avant INSERT.
   *
   * ⚠️ Le schéma `strict: true` d'OpenAI rejette les sorties non
   *    conformes CÔTÉ OPENAI (400 → fallback). Mais on re-valide car :
   *      - le provider peut être un proxy/mock non-strict,
   *      - un code de type peut avoir été désactivé en DB entre l'appel
   *        et le retour,
   *      - `confidence` peut être NaN, Infinity, ou hors [0, 1],
   *      - `suggestedAttributes` peut contenir des clés hallucinées.
   *
   * Règles :
   *      - `suggestedTypeCode` ∉ codes actifs → null (WARN loggé).
   *      - `suggestedAttributes` clés non associées au type → filtrées.
   *      - `confidence` ∉ [0, 1] → null (WARN loggé).
   */
  private validateLlmOutput(
    output: {
      suggestedTypeCode: string | null;
      suggestedAttributes: Record<string, unknown>;
      confidence: string | null;
    },
    types: ReadonlyArray<{
      code: string;
      label: string;
      scope: string;
      attributeDefinitionCodes: string[];
    }>,
  ): {
    suggestedTypeCode: string | null;
    suggestedAttributes: Record<string, unknown>;
    confidence: string | null;
  } {
    // Validation code type
    let typeCode = output.suggestedTypeCode;
    if (typeCode !== null) {
      const found = types.find((t) => t.code === typeCode);
      if (!found) {
        this.logger.warn(
          `LLM a suggéré un code inconnu "${typeCode}" — annulé (null)`,
        );
        typeCode = null;
      }
    }

    // Filtrage attributs (si type connu)
    let attributes = output.suggestedAttributes;
    if (typeCode !== null) {
      const typeDef = types.find((t) => t.code === typeCode)!;
      const allowedKeys = new Set(typeDef.attributeDefinitionCodes);
      const filtered: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(attributes)) {
        if (allowedKeys.has(k)) {
          filtered[k] = v;
        } else {
          this.logger.debug(
            `Attribut LLM inconnu "${k}" (non associé à "${typeCode}") — filtré`,
          );
        }
      }
      attributes = filtered;
    } else {
      // Pas de type → pas d'attributs
      attributes = {};
    }

    // Validation confidence
    let confidence = output.confidence;
    if (confidence !== null) {
      const num = parseFloat(confidence);
      if (!Number.isFinite(num) || num < 0 || num > 1) {
        this.logger.warn(
          `LLM a suggéré confidence=${confidence} (hors [0,1]) — annulé (null)`,
        );
        confidence = null;
      }
    }

    return {
      suggestedTypeCode: typeCode,
      suggestedAttributes: attributes,
      confidence,
    };
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS (fonctions pures, testables)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Construit le prompt système — contexte produit + règles strictes.
 *
 * ⚠️ **Pas de PII** — uniquement les codes/labels/scopes des types.
 *
 * ⚠️ **Compact** — ~28 lignes pour 28 types, ~500-1500 tokens.
 *    Au-delà de 50 types, il faudra pré-filtrer (par scope, par
 *    recherche full-text) avant de construire le prompt.
 */
export function buildSystemPrompt(
  types: ReadonlyArray<{
    code: string;
    label: string;
    scope: string;
    attributeDefinitionCodes: string[];
  }>,
): string {
  const typesList = types
    .map((t) => {
      const attributes = t.attributeDefinitionCodes.join(', ');
      return `- ${t.code} (${t.label}, ${t.scope})${attributes ? ` — attributs associés: ${attributes}` : ''}`;
    })
    .join('\n');

  return `Tu es un assistant de classification de produits pour une marketplace d'Afrique centrale (CEMAC).

Ta tâche : classifier un produit décrit par l'utilisateur dans un des types disponibles et suggérer ses attributs.

TYPES DE PRODUITS DISPONIBLES :
${typesList}

RÈGLES STRICTES :
1. suggestedTypeCode DOIT être l'un des codes ci-dessus, ou null si le produit ne correspond à aucun ou si le texte est trop ambigu.
2. suggestedAttributes DOIT être un objet JSON. Les clés DOIVENT être parmi les attributs associés au type choisi. Les valeurs doivent être plausibles (ex. color = "#RRGGBB", size = "M", weight = "1.5").
3. confidence est un nombre entre 0 et 1.
4. Si le produit est ambigu (ex. "article", "truc"), retourne suggestedTypeCode=null, suggestedAttributes={}, confidence < 0.5.
5. Ne JAMAIS inventer un code de type hors de la liste fournie.
6. Ne JAMAIS inventer une clé d'attribut hors des attributs associés au type choisi.
7. Le texte peut être en français ou en anglais.

Retourne UNIQUEMENT du JSON valide conforme au schéma.`;
}

/**
 * Construit le message utilisateur — description + rappel des images.
 *
 * ⚠️ **Pas de PII injection** — le texte est passé tel quel. Si
 *    l'utilisateur a mis un email dans la description, c'est de sa
 *    responsabilité (le prompt système ne demande pas de classifier
 *    les PII).
 */
export function buildUserMessage(input: SuggestProductTypeDto): string {
  const parts: string[] = [`Description du produit : "${input.inputText}"`];
  if (input.inputImages.length > 0) {
    parts.push(
      `Nombre d'images fournies : ${input.inputImages.length} (voir blocs image_url).`,
    );
  } else {
    parts.push('Aucune image fournie.');
  }
  return parts.join('\n');
}

/**
 * Mappe `SuggestionRow → SuggestionResponse` (DTO OpenAPI).
 *
 * ⚠️ Duplication volontaire du mapping porté par
 *    `SuggestionsService.toResponse` (privé, à venir Vague 4). Le
 *    use-case reste autonome (ne dépend pas du service).
 */
function toSuggestionResponse(row: {
  id: string;
  organizationId: string;
  inputText: string;
  inputImages: string[];
  suggestedTypeCode: string | null;
  suggestedAttributes: Record<string, unknown>;
  confidence: string | null;
  accepted: boolean | null;
  acceptedAt: Date | null;
  createdBy: string;
  createdAt: Date;
}): SuggestionResponse {
  return {
    id: row.id,
    organizationId: row.organizationId,
    inputText: row.inputText,
    inputImages: row.inputImages,
    suggestedTypeCode: row.suggestedTypeCode,
    suggestedAttributes: row.suggestedAttributes,
    confidence: row.confidence,
    accepted: row.accepted,
    acceptedAt: row.acceptedAt?.toISOString() ?? null,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  };
}
