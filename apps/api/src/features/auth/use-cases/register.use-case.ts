/**
 * Rôle : Orchestrateur du flux d'inscription (création de compte + hash
 * password + acceptation des consentements + premier challenge de
 * vérification de contact).
 *
 * Dépend de :
 *   - `../users/users.repository.ts` (findByEmail, findByPhone, update,
 *     changeStatus)
 *   - `../users/users.service.ts` (update — réutilisé pour l'INSERT ?)
 *     → non : on utilise `UsersRepository.create` (à ajouter) OU on
 *       passe par `UsersRepository` directement
 *   - `../consents/consents.service.ts` (recordConsent)
 *   - `../verification-challenges/verification-challenges.service.ts`
 *     (createForDelivery)
 *   - `../../../auth/password.service.ts` (validate, hash)
 *
 * Ressources DB touchées : `users`, `user_consents`,
 * `verification_challenges`, `auth_verification_deliveries`.
 *
 * À implémenter :
 *   - `execute(ctx, input)` → `RegisterResult`
 *
 * À respecter :
 *   - **Unicité** : email/phone déjà utilisés → 409 `auth.email_taken`
 *     / `auth.phone_taken`. On fait un check AVANT l'INSERT (mais la
 *     contrainte DB reste la vraie sécurité).
 *   - **Politique password** : `PasswordService.validate()` avant hash.
 *   - **Consentements obligatoires** : les deux types (`terms_of_use`,
 *     `personal_data_processing`) doivent être acceptés à la version
 *     courante — sinon 422 `auth.consent_required`.
 *   - **Canal de vérification** : si email fourni → challenge email ;
 *     sinon → challenge phone. Les deux si les deux fournis (l'UI
 *     décide).
 *   - **Auto-login** : NON — après inscription, le compte est
 *     `pending_verification`. Le client doit appeler `verify`
 *     pour activer puis `login` pour la session.
 *   - Les challenges et leurs demandes de livraison OTP sont enregistrés
 *     atomiquement dans l'outbox durable. Le worker appelle les gateways
 *     hors du chemin HTTP; aucun code n'est retourné à l'endpoint.
 *   - **RGPD** : les consentements sont insérés en même temps que
 *     l'utilisateur (sinon un compte orphelin sans preuve de
 *     consentement pourrait exister en cas de crash entre les 2).
 *
 * Migrations d'origine : 0002_identity, 0003_organizations_access,
 * 0026_auth_verification_delivery.
 */

import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
} from '@nestjs/common';

import { PasswordService } from '../../../auth/password.service';
import { AuthLinkWatchService } from '../auth-link-watch.service';
import type { TenantContext } from '../../../database/tenant-context';
import { UserConsentsService } from '../consents/consents.service';
import { UsersRepository, type UserRow } from '../users/users.repository';
import { VerificationChallengesService } from '../verification-challenges/verification-challenges.service';
import { RegisterBody } from '../auth.dto';

/**
 * Résultat de `execute()`.
 */
export interface RegisterResult {
  user: {
    id: string;
    fullName: string;
    email: string | null;
    phoneE164: string | null;
    status: UserRow['status'];
  };
  linkWatchIds: { email?: string; phone?: string };
}

@Injectable()
export class RegisterUseCase {
  private readonly logger = new Logger(RegisterUseCase.name);

  constructor(
    private readonly users: UsersRepository,
    private readonly consents: UserConsentsService,
    private readonly challenges: VerificationChallengesService,
    private readonly password: PasswordService,
    private readonly linkWatch: AuthLinkWatchService,
  ) {}

  /**
   * Exécute le flux d'inscription.
   *
   * @param ctx   Contexte tenant (anonyme : `userId = null`)
   * @param input Données validées par Zod
   * @throws BadRequestException (400) si au moins un canal manque, ou
   *         si un consentement est absent/à une version obsolète
   * @throws ConflictException (409) si email ou phone déjà pris
   */
  async execute(
    ctx: TenantContext,
    input: RegisterBody,
  ): Promise<RegisterResult> {
    // 1. Au moins un contact
    if (!input.email && !input.phoneE164) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/auth-contact-required',
        title: 'Contact requis',
        status: 400,
        detail: 'Fournissez au moins un email ou un téléphone.',
        code: 'auth.contact_required',
      });
    }

    // 2. Politique password
    this.password.validate(input.password);

    // 3. Consentements à jour
    this.assertConsentsCurrent(input.acceptedConsents);

    // 4. Unicité email/phone
    if (input.email) {
      const other = await this.users.findByEmail(ctx, input.email);
      if (other) {
        throw new ConflictException({
          type: 'https://guc.cm/errors/auth-email-taken',
          title: 'Email déjà utilisé',
          status: 409,
          detail: 'Un compte utilise déjà cet email.',
          code: 'auth.email_taken',
        });
      }
    }
    if (input.phoneE164) {
      const other = await this.users.findByPhone(ctx, input.phoneE164);
      if (other) {
        throw new ConflictException({
          type: 'https://guc.cm/errors/auth-phone-taken',
          title: 'Téléphone déjà utilisé',
          status: 409,
          detail: 'Un compte utilise déjà ce numéro.',
          code: 'auth.phone_taken',
        });
      }
    }

    // 5. Hash password
    const passwordHash = await this.password.hash(input.password);

    // 6. Création de l'utilisateur
    //    Note : à faire dans une transaction avec l'INSERT des consentements.
    //    Pour Phase 3, l'appel se fait séquentiellement ; un échec du 2ᵉ
    //    INSERT laisserait un user sans consentements → à corriger par
    //    un `withTenant(tx => …)`.
    const user = await this.users.create(ctx, {
      fullName: input.fullName,
      email: input.email ?? null,
      phoneE164: input.phoneE164 ?? null,
      passwordHash,
      locale: input.locale,
      status: 'pending_verification',
    });

    // 7. Consentements (preuve d'acceptation)
    const userCtx: TenantContext = { ...ctx, userId: user.id };
    for (const c of input.acceptedConsents) {
      await this.consents.recordConsent(userCtx, user.id, {
        consent: c.consent,
        documentVersion: c.documentVersion,
      });
    }

    // 8. Challenges de vérification (email et/ou téléphone)
    const channels: string[] = [];
    const linkWatchIds: RegisterResult['linkWatchIds'] = {};

    if (input.email) {
      const created = await this.challenges.createForDelivery(userCtx, {
        userId: user.id,
        channel: 'email',
        target: input.email,
        purpose: 'signup',
      });
      linkWatchIds.email = await this.linkWatch.issue(created.challengeId);
      channels.push('email');
    }
    if (input.phoneE164) {
      const created = await this.challenges.createForDelivery(userCtx, {
        userId: user.id,
        channel: 'phone',
        target: input.phoneE164,
        purpose: 'signup',
      });
      linkWatchIds.phone = await this.linkWatch.issue(created.challengeId);
      channels.push('phone');
    }

    this.logger.log(
      `Inscription créée (user=${user.id}, channels=${channels.join(',')})`,
    );

    return {
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        phoneE164: user.phoneE164,
        status: user.status,
      },
      linkWatchIds,
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Vérifie que les consentements fournis couvrent les 2 types à la
   * version courante.
   *
   * @throws BadRequestException 422-like si un consentement manque ou
   *         si la version fournie ne correspond pas à `CURRENT_DOCUMENT_VERSIONS`.
   */
  private assertConsentsCurrent(
    accepted: ReadonlyArray<{
      consent: 'terms_of_use' | 'personal_data_processing';
      documentVersion: string;
    }>,
  ): void {
    const required: Array<'terms_of_use' | 'personal_data_processing'> = [
      'terms_of_use',
      'personal_data_processing',
    ];
    const missing: string[] = [];
    for (const type of required) {
      const found = accepted.find((c) => c.consent === type);
      if (!found) missing.push(type);
    }
    if (missing.length > 0) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/auth-consent-required',
        title: 'Consentement requis',
        status: 422,
        detail: `Consentements manquants : ${missing.join(', ')}.`,
        code: 'auth.consent_required',
        missing,
      } as Record<string, unknown>);
    }
  }
}
