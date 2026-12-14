/**
 * Rôle : contrats TypeScript et validation runtime du service externe
 * `reconciliation`.
 *
 * Les suggestions de ce service sont consultatives et ne créent jamais de
 * rapprochement. L'API doit confirmer séparément un candidat via le dépôt
 * Treasury, qui revérifie les contraintes dans la transaction SQL.
 *
 * Les contrats de transport sont définis ici plutôt que dans
 * `ReconciliationClient`, afin de garder la frontière réseau distincte de
 * l'implémentation HTTP. Le schéma de réponse est la source de vérité runtime
 * et le type TypeScript correspondant en est inféré.
 *
 * Ressources DB touchées : aucune.
 *
 * @module features/treasury/reconciliation.types
 */

import { z } from 'zod';

/**
 * Natures comptables que le moteur peut retourner pour une écriture candidate.
 */
export const RECONCILIATION_ENTRY_KINDS = ['income', 'expense'] as const;

/** Union fermée des natures d'écriture admises par le contrat de rapprochement. */
export type ReconciliationEntryKind =
  (typeof RECONCILIATION_ENTRY_KINDS)[number];

/**
 * Valide la répartition entière du score de classement.
 *
 * Les plafonds cumulés sont 40 points pour le montant, 25 pour la date,
 * 25 pour le libellé et 10 pour le sens, soit un maximum de 100.
 */
export const ReconciliationScoreBreakdownSchema = z
  .object({
    /** Points de concordance du montant, maximum 40. */
    amount: z.number().int().min(0).max(40),
    /** Points de proximité des dates, maximum 25. */
    date: z.number().int().min(0).max(25),
    /** Points de similarité des libellés, maximum 25. */
    label: z.number().int().min(0).max(25),
    /** Points de concordance du sens, maximum 10. */
    direction: z.number().int().min(0).max(10),
  })
  .describe('Répartition entière du score par critère.');

/** Type inféré de la répartition de score validée à la frontière réseau. */
export type ReconciliationScoreBreakdown = z.infer<
  typeof ReconciliationScoreBreakdownSchema
>;

/**
 * Valide un candidat classé retourné par le moteur de rapprochement.
 *
 * Ce schéma décrit une suggestion seulement; `eligible` n'autorise pas à lui
 * seul la création d'un lien comptable.
 */
export const ReconciliationMatchCandidateSchema = z
  .object({
    /** UUID de l'écriture comptable candidate. */
    id: z.uuid().describe('UUID de l’écriture comptable candidate.'),
    /** Numéro séquentiel affiché dans Accounting. */
    entryNumber: z
      .string()
      .describe('Numéro séquentiel de l’écriture comptable.'),
    /** Date comptable au format ISO-8601 `YYYY-MM-DD`. */
    entryDate: z.iso.date().describe('Date comptable de l’écriture candidate.'),
    /** Montant décimal exact fourni par Accounting. */
    amount: z.string().describe('Montant exact de l’écriture.'),
    /** Devise ISO 4217 en majuscules. */
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .describe('Code devise ISO 4217.'),
    /** Nature comptable qui doit concorder avec le sens du mouvement. */
    kind: z
      .enum(RECONCILIATION_ENTRY_KINDS)
      .describe('Nature comptable de l’écriture.'),
    /** Score pondéré total attribué à cette écriture, de 0 à 100. */
    score: z
      .number()
      .int()
      .min(0)
      .max(100)
      .describe('Score pondéré du candidat.'),
    /** Seuil individuel appliqué au candidat, de 0 à 100. */
    threshold: z
      .number()
      .int()
      .min(0)
      .max(100)
      .describe('Seuil individuel de décision du candidat.'),
    /** Indique si le candidat franchit le seuil de décision. */
    eligible: z.boolean().describe('Indique si le candidat peut être proposé.'),
    /** Contribution des critères au score pondéré. */
    scoreBreakdown: ReconciliationScoreBreakdownSchema,
    /** Raisons lisibles fournies par le moteur de classement. */
    reasons: z
      .array(z.string())
      .describe('Explications du score et de l’éligibilité.'),
  })
  .describe('Écriture candidate et détail de son classement.');

/** Candidat de rapprochement retourné et validé par le schéma runtime. */
export type ReconciliationMatchCandidate = z.infer<
  typeof ReconciliationMatchCandidateSchema
>;

/**
 * Valide la réponse JSON du moteur de classement avant qu'elle ne soit
 * retournée au contrôleur HTTP.
 */
export const ReconciliationMatchResponseSchema = z
  .object({
    /** UUID du mouvement Treasury soumis au classement. */
    transactionId: z.uuid().describe('UUID du mouvement classé.'),
    /** Seuil global minimal appliqué par le moteur, de 0 à 100. */
    threshold: z
      .number()
      .int()
      .min(0)
      .max(100)
      .describe('Score minimal global requis pour l’éligibilité.'),
    /** Candidats comptables ordonnés par pertinence. */
    candidates: z
      .array(ReconciliationMatchCandidateSchema)
      .describe('Écritures proposées par ordre de pertinence.'),
  })
  .describe('Réponse validée du service externe de rapprochement.');

/** Réponse validée du classement d'écritures candidates. */
export type ReconciliationMatchResponse = z.infer<
  typeof ReconciliationMatchResponseSchema
>;

/**
 * Mouvement Treasury fourni au moteur de classement externe.
 *
 * L'entrée est construite après le contrôle du repository qui exige le statut
 * `unmatched`.
 */
export interface ReconciliationTransactionInput {
  /** UUID primaire du mouvement de trésorerie. */
  id: string;
  /** UUID du compte financier auquel appartient le mouvement. */
  financialAccountId: string;
  /** Date effective au format ISO `YYYY-MM-DD`. */
  occurredOn: string;
  /** Montant signé exact; le signe exprime le sens du mouvement. */
  amount: string;
  /** Devise ISO 4217 du compte et du mouvement. */
  currency: string;
  /** Libellé métier fourni au moteur de similarité. */
  description: string;
  /** Le moteur ne classe que les mouvements qui attendent un rapprochement. */
  matchStatus: 'unmatched';
}

/**
 * Écriture comptable validée candidate à un rapprochement.
 *
 * Le repository sélectionne et filtre les écritures avant de les inclure dans
 * la demande inter-service.
 */
export interface ReconciliationCandidateInput {
  /** UUID de l'écriture comptable. */
  id: string;
  /** Numéro séquentiel de l'écriture. */
  entryNumber: string;
  /** Date comptable au format ISO `YYYY-MM-DD`. */
  entryDate: string;
  /** Montant comptable exact non signé. */
  amount: string;
  /** Devise ISO 4217 de l'écriture. */
  currency: string;
  /** Nature de l'écriture pour comparer le sens du mouvement. */
  kind: ReconciliationEntryKind;
  /** Libellé descriptif utilisé pour le classement. */
  description: string;
  /** UUID du tiers comptable, ou null en l'absence de tiers. */
  partyId: string | null;
  /** Le repository ne transmet que des écritures validées. */
  status: 'validated';
}

/** Corps envoyé au moteur externe pour classer des rapprochements possibles. */
export interface ReconciliationMatchInput {
  /** Mouvement Treasury dont on demande le classement. */
  transaction: ReconciliationTransactionInput;
  /** Écritures validées candidates, déjà bornées par le dépôt tenant-aware. */
  candidates: ReconciliationCandidateInput[];
  /** Nombre maximal de propositions que le moteur peut retourner. */
  maxResults: number;
}
