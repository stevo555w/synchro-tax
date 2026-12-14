/**
 * Rôle : contrat et empreinte canonique du contenu contrôlé pendant la
 * validation d'un jeu de règles.
 *
 * Le UseCase photographie les métadonnées publiables, les règles et leurs
 * scénarios avant l'appel réseau à tax-engine. Au retour du service, le dépôt
 * recharge le contenu sous verrou et compare cette empreinte avant de changer
 * le statut. Ainsi aucun jeu modifié pendant le contrôle distant n'est publié.
 *
 * Dépend de `node:crypto` uniquement. La sérialisation trie récursivement les
 * clés d'objets afin que l'ordre d'insertion JSON n'influence pas l'empreinte.
 *
 * Ressources DB représentées : `tax_rule_sets`, `tax_rules`,
 * `tax_rule_test_cases`.
 */
import { createHash } from 'node:crypto';

/** Données de jeu fiscal dont l'identité et la source sont vérifiées avant publication. */
export interface RuleSetSnapshotMetadata {
  id: string;
  code: string;
  version: number;
  name: string;
  status: string;
  countryCode: string;
  authorityId: string | null;
  isDemonstration: boolean;
  sourceReference: string | null;
  sourceUrl: string | null;
  publishedOn: string | null;
  validDuring: { from: string; to: string | null } | null;
  createdBy: string;
}

/** Champs d'une règle effectivement transmis au moteur de validation. */
export interface RuleSetSnapshotRule {
  id: string;
  ruleSetId: string;
  obligationTypeId: string;
  applicability: Record<string, unknown>;
  formula: Record<string, unknown>;
  dueDateRule: Record<string, unknown>;
}

/** Champs d'un scénario réellement vérifié par tax-engine. */
export interface RuleSetSnapshotTestCase {
  id: string;
  ruleId: string;
  name: string;
  inputs: Record<string, unknown>;
  expected: Record<string, unknown>;
}

/** Photographie complète des données dont dépend la décision de publication. */
export interface RuleSetPublicationSnapshot {
  ruleSet: RuleSetSnapshotMetadata;
  rules: RuleSetSnapshotRule[];
  testCases: RuleSetSnapshotTestCase[];
}

/**
 * Calcule une empreinte stable SHA-256 d'une photographie de validation.
 *
 * @param snapshot Métadonnées et contenu complet du jeu relus en base.
 * @returns Digest hexadécimal de 64 caractères.
 */
export function fingerprintRuleSetSnapshot(
  snapshot: RuleSetPublicationSnapshot,
): string {
  return createHash('sha256').update(canonicalJson(snapshot)).digest('hex');
}

/** Sérialisation JSON déterministe, récursive et compatible avec JSONB. */
function canonicalJson(value: unknown): string {
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const entries = Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`);
    return `{${entries.join(',')}}`;
  }
  const serialized = JSON.stringify(value);
  return serialized ?? 'null';
}
