/**
 * Rôle : Module **transverse** d'authentification. Fournit les 3 services
 * d'infrastructure sans état utilisés par les use-cases de la feature
 * `features/auth/` et, plus largement, par toute feature qui a besoin
 * de :
 *
 *   - hacher un mot de passe (`PasswordService`)
 *   - signer/vérifier un jeton de session (`SessionTokenService`)
 *   - enrôler/vérifier un facteur TOTP (`MfaTotpService`)
 *
 * ⚠️ **Ne pas confondre avec `features/auth/auth.module.ts`** — la
 * feature auth déclare les tables et les flux (controllers, repositories,
 * use-cases) ; ce module-ci n'est que du calcul crypto.
 * Rôle : Module **transverse** d'authentification. Fournit les 3 services
 * d'infrastructure sans état utilisés par les use-cases de la feature
 * `features/auth/` et, plus largement, par toute feature qui a besoin
 * de :
 *
 *   - hacher un mot de passe (`PasswordService`)
 *   - signer/vérifier un jeton de session (`SessionTokenService`)
 *   - enrôler/vérifier un facteur TOTP (`MfaTotpService`)
 *
 * ⚠️ **Ne pas confondre avec `features/auth/auth.module.ts`** — la
 * feature auth déclare les tables et les flux (controllers, repositories,
 * use-cases) ; ce module-ci n'est que du calcul crypto.
 *
 * Dépend de :
 *   - `@nestjs/config` (ConfigService — `SESSION_SECRET` lu par
 *     `SessionTokenService`)
 *
 * Ressources DB touchées : AUCUNE.
 *
 * À respecter :
 *   - **`@Global()`** : les 3 services sont injectables partout sans
 *     réimport. Comme `CommonModule` et `DatabaseModule`, ce module est
 *     enregistré UNE SEULE FOIS par `AppModule`.
 *   - Aucun état mutable dans les 3 services : ce sont des wrappers
 *     purs autour de `@node-rs/argon2` et `node:crypto`.
 *   - `SessionTokenService` échoue au démarrage si `SESSION_SECRET` est
 *     absent ou < 32 caractères (fail-fast — pas de démarrage dégradé).
 *   - **Doit être importé avant `features/auth/`** dans `AppModule`
 *     (les use-cases ont besoin des services d'infrastructure).
 *
 * Ordre attendu dans `AppModule` :
 *   ```
 *   ConfigModule → ObserveModule → DatabaseModule → CommonModule →
 *   SupabaseModule → AuthModule (ce module) → AuthFeatureModule →
 *   autres features
 *   ```
 *
 * Migrations d'origine : 0002_identity, 0019_channels_security
 */

import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { RedisModule } from '../common/redis/redis.module';

import { PasswordService } from './password.service';
import { SessionTokenService } from './session-token.service';
import { MfaTotpService } from './mfa-totp.service';
import { MfaChallengeTokenService } from './mfa-challenge-token.service';
import { MfaChallengeRateLimiter } from './mfa-challenge-rate-limiter.service';
import { PasswordResetTokenService } from './password-reset-token.service';
import { ContactChangeTokenService } from './contact-change-token.service';

/**
 * Module global des services d'authentification transverse.
 *
 * Expose :
 *   - `PasswordService`      : hachage / vérification argon2id +
 *                              politique de mot de passe
 *   - `SessionTokenService`  : jetons de session opaques HMAC-SHA256
 *   - `MfaTotpService`       : TOTP RFC 6238 (SHA1, 6 chiffres, 30 s)
 *
 * Aucun contrôleur, aucune route HTTP.
 */
@Global()
/**
 * Module global des services d'authentification transverse.
 *
 * Expose :
 *   - `PasswordService`      : hachage / vérification argon2id +
 *                              politique de mot de passe
 *   - `SessionTokenService`  : jetons de session opaques HMAC-SHA256
 *   - `MfaTotpService`       : TOTP RFC 6238 (SHA1, 6 chiffres, 30 s)
 *
 * Aucun contrôleur, aucune route HTTP.
 */
@Global()
@Module({
  imports: [
    // `ConfigModule` est en réalité global (défini par `AppModule` via
    // `ConfigModule.forRoot({ isGlobal: true })`), mais on l'importe
    // explicitement pour documenter la dépendance de `SessionTokenService`
    // envers `ConfigService`.
    ConfigModule,

    RedisModule,
  ],
  providers: [
    PasswordService,
    SessionTokenService,
    MfaTotpService,
    MfaChallengeTokenService,
    PasswordResetTokenService,
    ContactChangeTokenService,
    MfaChallengeRateLimiter,
  ],
  exports: [
    PasswordService,
    SessionTokenService,
    MfaTotpService,
    MfaChallengeTokenService,
    PasswordResetTokenService,
    ContactChangeTokenService,
    MfaChallengeRateLimiter,
  ],
})
export class AuthModule {}
