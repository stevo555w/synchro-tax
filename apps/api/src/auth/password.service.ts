/**
 * Rôle : Hachage et vérification des mots de passe (argon2id) +
 * application de la politique de mot de passe GUC. Utilisé par les
 * use-cases `register`, `password-reset`, `login`.
 *
 * Dépend de :
 *   - `@node-rs/argon2` (hash, verify, Algorithm)
 *   - `@nestjs/common` (Injectable, BadRequestException, Logger)
 *
 * Ressources DB touchées : AUCUNE.
 *
 * À implémenter :
 *   - `validate(plain: string): void` — politique, throw si faible
 *   - `hash(plain: string): Promise<string>` — argon2id PHC
 *   - `verify(plain: string, stored: string): Promise<boolean>`
 *   - `needsRehash(stored: string): boolean` — détecte params obsolètes
 *
 * À respecter :
 *   - **`hash()` ne valide PAS la politique** : un utilisateur existant
 *     peut avoir un mot de passe créé sous une ancienne politique.
 *     C'est aux use-cases de création (`register`, `password-reset`) de
 *     l'appeler explicitement via `validate()`.
 *   - Paramètres argon2id **OWASP 2023** : memoryCost=19456 (19 MiB),
 *     timeCost=2, parallelism=1, outputLen=32.
 *   - `verify()` ne lève JAMAIS : retourne `false` pour un hash invalide
 *     ou corrompu. Le filtre transformera `false` en 401 côté use-case.
 *   - `needsRehash()` permet une migration silencieuse : au login réussi,
 *     si le hash utilise d'anciens paramètres, on rehashe le mot de passe
 *     avec les paramètres courants et on met à jour `users.password_hash`.
 *   - Erreur de politique → `BadRequestException` avec
 *     `code: 'auth.password_weak'`, `type: 'https://guc.cm/errors/auth-password-weak'`,
 *     et `errors[]` détaillant chaque violation (longueur, casse, chiffre,
 *     caractère spécial). Le `ProblemDetailsFilter` traduit `title` /
 *     `detail` via `errors.auth-password-weak.*` (voir messages/*.json).
 *
 * Migrations d'origine : 0002_identity
 */

import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { hash as argon2Hash, verify as argon2Verify } from '@node-rs/argon2';

/**
 * Longueur minimale d'un mot de passe, conformément au minimum demandé
 * pour les comptes GUC.
 */
const MIN_LENGTH = 8;

/**
 * Longueur maximale. 128 couvre l'usage courant des gestionnaires de
 * mots de passe tout en bornant la charge CPU (argon2 est O(len)).
 */
const MAX_LENGTH = 128;

/**
 * Paramètres argon2id (RFC 9106 §4 + OWASP 2023 recommandation
 * « Argon2id with m=19 MiB, t=2, p=1 »).
 *
 * Memory cost 19456 KiB ≈ 19 MiB — équilibre sécurité / coût mémoire
 * accepté par la plupart des hébergeurs.
 */
const ARGON2_PARAMS = {
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
  outputLen: 32,
} as const;

/**
 * Format d'une chaîne PHC argon2id telle que produite par `hash()` :
 *   `$argon2id$v=19$m=19456,t=2,p=1$<salt>$<hash>`
 *
 * Sert à `needsRehash()` pour extraire les paramètres actuels sans
 * ré-appeler la lib.
 */
const PHC_ARGON2ID_RE = /^\$argon2id\$v=(\d+)\$m=(\d+),t=(\d+),p=(\d+)\$/;

/**
 * Violation de la politique de mot de passe.
 *
 * Chaque violation est un couple `code` stable (machine-readable) +
 * `message` (français, à traduire côté client si besoin).
 */
interface PolicyViolation {
  readonly code:
    | 'too_short'
    | 'too_long'
    | 'missing_uppercase'
    | 'missing_lowercase'
    | 'missing_digit'
    | 'missing_special';
  readonly message: string;
}

@Injectable()
export class PasswordService {
  private readonly logger = new Logger(PasswordService.name);

  constructor() {
    this.logger.log(
      `PasswordService initialisé (argon2id, m=${ARGON2_PARAMS.memoryCost}, t=${ARGON2_PARAMS.timeCost}, p=${ARGON2_PARAMS.parallelism})`,
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POLITIQUE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Vérifie qu'un mot de passe respecte la politique GUC.
   *
   * Politique (alignée OWASP + NIST SP 800-63B) :
   *   - Longueur : 8 à 128 caractères
   *   - Au moins 1 majuscule, 1 minuscule, 1 chiffre, 1 caractère spécial
   *
   * ⚠️ Les caractères spéciaux acceptés sont tous ceux qui ne sont ni
   * une lettre ASCII ni un chiffre ASCII. Les caractères Unicode
   * (é, ñ, ñ) sont acceptés comme lettres. Les emoji sont acceptés
   * comme « spéciaux » — c'est volontaire, un emoji n'est pas moins
   * sûr qu'un `!`.
   *
   * @param plain Mot de passe en clair (déjà reçu par le serveur)
   * @throws BadRequestException avec `code='auth.password_weak'` et
   *         la liste exhaustive des violations (`errors[]`)
   *
   * @example
   * ```ts
   * this.password.validate('Tr0ub4dor&3');  // ✓
   * this.password.validate('short');         // ✗ 400 auth.password_weak
   * ```
   */
  validate(plain: string): void {
    const violations = this.checkPolicy(plain);
    if (violations.length === 0) return;

    throw new BadRequestException({
      type: 'https://guc.cm/errors/auth-password-weak',
      title: 'Mot de passe trop faible',
      status: 400,
      detail:
        'Le mot de passe ne respecte pas la politique de sécurité ' +
        '(8–128 caractères, minuscule, majuscule, chiffre, caractère spécial).',
      code: 'auth.password_weak',
      errors: violations.map((v) => ({
        path: 'password',
        code: v.code,
        message: v.message,
      })),
    });
  }

  // ══════════════════════════════════════════════════════════════════════════
  // HACHAGE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Hashe un mot de passe avec argon2id.
   *
   * ⚠️ Ne valide PAS la politique — c'est la responsabilité de l'appelant
   * (use-case `register`, `password-reset`). `login` n'appelle que
   * `verify()`.
   *
   * @param plain Mot de passe en clair
   * @returns Chaîne PHC `$argon2id$v=19$m=19456,t=2,p=1$salt$hash`
   *          à stocker dans `users.password_hash`
   * @throws Error (non-HttpException) si la lib argon2 échoue
   *         (mémoire insuffisante, OOM) — le filtre global renverra 500.
   */
  async hash(plain: string): Promise<string> {
    return argon2Hash(plain, ARGON2_PARAMS);
  }

  /**
   * Vérifie qu'un mot de passe en clair correspond à un hash stocké.
   *
   * ⚠️ **Ne lève jamais** : retourne `false` si le hash est corrompu,
   * utilise un autre algorithme, ou ne correspond pas. Le use-case
   * décide comment présenter l'échec (401 générique
   * `auth.invalid_credentials` — ne pas révéler « mot de passe incorrect »
   * vs « email inconnu »).
   *
   * @param plain  Mot de passe en clair fourni par le client
   * @param stored Hash stocké en base (`users.password_hash`)
   * @returns `true` si la correspondance est valide
   */
  async verify(plain: string, stored: string): Promise<boolean> {
    try {
      return await argon2Verify(stored, plain);
    } catch (err) {
      // Hash corrompu, paramètres inconnus, format invalide → false.
      // On ne log PAS le hash (secret), seulement le fait qu'on a refusé.
      this.logger.debug(
        `verify(): hash rejeté (${(err as Error).message.slice(0, 80)})`,
      );
      return false;
    }
  }

  /**
   * Détecte si un hash a été produit avec des paramètres argon2
   * différents des paramètres courants (`ARGON2_PARAMS`).
   *
   * Utilisation typique — dans `LoginUseCase`, après un `verify()` réussi :
   *
   * ```ts
   * if (await this.password.verify(plain, user.passwordHash)) {
   *   if (this.password.needsRehash(user.passwordHash)) {
   *     const newHash = await this.password.hash(plain);
   *     await this.users.updatePasswordHash(ctx, user.id, newHash);
   *   }
   *   // … créer la session
   * }
   * ```
   *
   * @param stored Hash stocké en base
   * @returns `true` si le hash doit être régénéré
   */
  needsRehash(stored: string): boolean {
    const match = PHC_ARGON2ID_RE.exec(stored);
    if (!match) return true; // format inconnu → rehash par précaution
    const [, , memoryStr, timeStr, parallelismStr] = match;
    return (
      Number(memoryStr) !== ARGON2_PARAMS.memoryCost ||
      Number(timeStr) !== ARGON2_PARAMS.timeCost ||
      Number(parallelismStr) !== ARGON2_PARAMS.parallelism
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne la liste des violations de politique (vide = conforme).
   *
   * Séparé de `validate()` pour permettre aux tests unitaires de vérifier
   * chaque règle indépendamment sans catcher d'exception.
   */
  private checkPolicy(plain: string): PolicyViolation[] {
    const violations: PolicyViolation[] = [];

    if (plain.length < MIN_LENGTH) {
      violations.push({
        code: 'too_short',
        message: `Au moins ${MIN_LENGTH} caractères requis.`,
      });
    }
    if (plain.length > MAX_LENGTH) {
      violations.push({
        code: 'too_long',
        message: `Au plus ${MAX_LENGTH} caractères autorisés.`,
      });
    }
    if (!/[A-Z]/.test(plain)) {
      violations.push({
        code: 'missing_uppercase',
        message: 'Au moins une majuscule requise.',
      });
    }
    if (!/[a-z]/.test(plain)) {
      violations.push({
        code: 'missing_lowercase',
        message: 'Au moins une minuscule requise.',
      });
    }
    if (!/[0-9]/.test(plain)) {
      violations.push({
        code: 'missing_digit',
        message: 'Au moins un chiffre requis.',
      });
    }
    if (!/[^A-Za-z0-9]/.test(plain)) {
      violations.push({
        code: 'missing_special',
        message: 'Au moins un caractère spécial requis.',
      });
    }

    return violations;
  }
}
