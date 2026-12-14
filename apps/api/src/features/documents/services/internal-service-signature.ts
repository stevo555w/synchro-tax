/**
 * Rôle : primitives communes de signature et de vérification des échanges
 * HTTP entre NestJS et les services FastAPI du GUC.
 *
 * Protocole canonique :
 *   - `X-Service-Timestamp` contient l'époque Unix en secondes;
 *   - `X-Signature` contient `sha256=<hex HMAC-SHA256>`;
 *   - la matière signée est `<timestamp>.<pathname>.<corps HTTP brut>`;
 *   - le vérificateur rejette les timestamps trop anciens ou futurs et
 *     compare les signatures en temps constant.
 *
 * Le corps brut est nécessaire : re-sérialiser le JSON dans deux runtimes
 * différents ne garantit pas les mêmes octets. `main.ts` configure Nest avec
 * `rawBody: true`; les contrôleurs internes doivent refuser un corps brut
 * manquant plutôt que vérifier une représentation reconstruite.
 *
 * Dépend de :
 *   - `node:crypto` pour HMAC-SHA256 et la comparaison en temps constant;
 *   - la configuration `SERVICE_HMAC_SECRET` partagée avec FastAPI.
 *
 * Ressources DB touchées : aucune.
 * Outil : Node.js crypto.
 *
 * @module features/documents/services/internal-service-signature
 */

import { createHmac, timingSafeEqual } from 'node:crypto';

/** Fenêtre anti-rejeu maximale des signatures de service, en secondes. */
export const INTERNAL_SIGNATURE_MAX_AGE_SECONDS = 300;

/**
 * Construit l'en-tête HMAC d'une requête inter-service.
 *
 * @param secret Secret partagé d'au moins 32 caractères.
 * @param timestamp Timestamp Unix exact transmis dans l'en-tête HTTP.
 * @param pathname Chemin HTTP canonique, incluant le préfixe `/v1`.
 * @param rawBody Octets exacts envoyés ou reçus dans le corps HTTP.
 * @returns Signature au format `sha256=<64 caractères hexadécimaux>`.
 */
export function createInternalServiceSignature(
  secret: string,
  timestamp: string,
  pathname: string,
  rawBody: Buffer,
): string {
  const digest = createHmac('sha256', secret)
    .update(timestamp)
    .update('.')
    .update(pathname)
    .update('.')
    .update(rawBody)
    .digest('hex');
  return `sha256=${digest}`;
}

/**
 * Vérifie une signature HMAC entrante et sa fraîcheur anti-rejeu.
 *
 * @param input Données brutes extraites des en-têtes et de la requête.
 * @param nowMs Horloge injectable pour rendre les tests déterministes.
 * @returns `true` uniquement si la signature est valide et fraîche.
 */
export function verifyInternalServiceSignature(input: {
  secret: string;
  timestamp: string | undefined;
  pathname: string;
  rawBody: Buffer | undefined;
  signature: string | undefined;
  nowMs?: number;
}): boolean {
  const { secret, timestamp, pathname, rawBody, signature } = input;
  if (
    !timestamp ||
    !/^\d{10}$/.test(timestamp) ||
    !rawBody ||
    !signature ||
    !/^sha256=[0-9a-f]{64}$/i.test(signature)
  ) {
    return false;
  }

  const timestampSeconds = Number(timestamp);
  const nowSeconds = Math.floor((input.nowMs ?? Date.now()) / 1000);
  if (
    !Number.isSafeInteger(timestampSeconds) ||
    Math.abs(nowSeconds - timestampSeconds) > INTERNAL_SIGNATURE_MAX_AGE_SECONDS
  ) {
    return false;
  }

  const expected = createInternalServiceSignature(
    secret,
    timestamp,
    pathname,
    rawBody,
  );
  const expectedBytes = Buffer.from(expected.slice('sha256='.length), 'hex');
  const providedBytes = Buffer.from(signature.slice('sha256='.length), 'hex');
  return (
    expectedBytes.length === providedBytes.length &&
    timingSafeEqual(expectedBytes, providedBytes)
  );
}
