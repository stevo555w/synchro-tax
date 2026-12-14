/**
 * Rôle : Types partagés du module `LlmService` (common/llm). Couvre le
 * contrat **structuré** passé aux providers (system prompt, user
 * message, images, JSON Schema de la réponse attendue) et le contrat de
 * sortie (`LlmStructuredResult<T>`).
 *
 * ⚠️ **Pas de dépendance à un provider précis** — ce fichier décrit
 *    l'API publique du module, pas l'implémentation OpenAI. Un futur
 *    provider (Anthropic, Ollama, Mistral) devra respecter ces mêmes
 *    types.
 *
 * ⚠️ **`responseSchema`** — objet JSON Schema compatible OpenAI
 *    Structured Outputs (`{ name, strict, schema }`). Utilisé tel quel
 *    par `OpenAiCompatibleProvider`, ignoré par `MockLlmProvider`
 *    (qui retourne un résultat déterministe).
 *
 * ⚠️ **Images — URLs HTTPS uniquement** — le provider les passe
 *    directement à l'API (vision) sans les télécharger. Le client
 *    DOIT avoir uploadé via Supabase Storage au préalable.
 */

/**
 * Un schéma JSON structuré compatible OpenAI Structured Outputs.
 * Voir https://platform.openai.com/docs/guides/structured-outputs
 */
export interface LlmJsonSchema {
  /** Nom logique du schéma (OpenAI `json_schema.name`). */
  name: string;

  /** `true` = strict mode (OpenAI rejette les sorties non conformes). */
  strict: boolean;

  /** Définition JSON Schema (objet racine, `additionalProperties: false`). */
  schema: Record<string, unknown>;
}

/**
 * Requête structurée à envoyer au provider LLM.
 *
 * ⚠️ **Un seul message utilisateur** — pas de conversation multi-turn.
 *    Le system prompt porte tout le contexte (types disponibles,
 *    règles), le user message porte l'input du client (description
 *    + images).
 */
export interface LlmStructuredRequest {
  /** Instructions système (rôle, règles, contexte). */
  systemPrompt: string;

  /** Message utilisateur (description du produit). */
  userMessage: string;

  /** URLs HTTPS des images (0 à N). Passées telles quelles. */
  images?: readonly string[];

  /** Schéma JSON structuré de la réponse attendue. */
  responseSchema: LlmJsonSchema;

  /** Tokens maximum de la réponse. Défaut : `LLM_MAX_TOKENS`. */
  maxTokens?: number;

  /** Température (0 = déterministe, 2 = créatif). Défaut : `LLM_TEMPERATURE`. */
  temperature?: number;

  /** Timeout HTTP en ms. Défaut : `LLM_TIMEOUT_MS`. */
  timeoutMs?: number;
}

/**
 * Résultat structuré renvoyé par un provider.
 *
 * ⚠️ **`parsed` typé génériquement** — l'appelant fournit le type `T`
 *    attendu (typiquement une interface alignée sur le JSON Schema
 *    passé dans la requête).
 *
 * ⚠️ **`usage` nullable** — certains providers (mock) ne retournent pas
 *    de token count. Utile pour l'observabilité coût ($ par suggestion).
 */
export interface LlmStructuredResult<T> {
  /** Résultat parsé et validé contre le schéma. */
  parsed: T;

  /** Modèle effectivement utilisé (ex. `'gpt-4o-mini'`, `'mock'`). */
  model: string;

  /** Code du provider (ex. `'openai'`, `'mock'`). */
  provider: string;

  /** Consommation en tokens (null si non fourni). */
  usage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  } | null;
}
