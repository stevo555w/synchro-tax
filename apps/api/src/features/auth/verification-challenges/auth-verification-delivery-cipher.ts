import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto';

import type { AppConfiguration } from '../../../config/configuration';

/**
 * Composants du texte chiffré AES-256-GCM d'un code de vérification.
 *
 * Les valeurs sont encodées en base64url pour être stockées dans des colonnes
 * PostgreSQL `text`. Le code en clair ne doit jamais être persisté ou journalisé.
 */
export interface EncryptedVerificationCode {
  /** Texte chiffré authentifié contenant le code OTP UTF-8. */
  ciphertext: string;
  /** Vecteur d'initialisation GCM aléatoire de 96 bits. */
  iv: string;
  /** Tag GCM utilisé pour vérifier l'intégrité du texte chiffré. */
  authTag: string;
}

/**
 * Chiffre au repos les codes OTP destinés à la livraison avec une clé dérivée
 * du secret HMAC de service configuré.
 *
 * Le préfixe de dérivation spécifique sépare cette clé des usages HMAC du
 * reste du sous-système d'authentification. Le texte chiffré est authentifié ;
 * toute altération fait échouer {@link decrypt}.
 */
@Injectable()
export class AuthVerificationDeliveryCipher {
  /** Clé AES 256 bits dérivée pour cet usage ; ne jamais l'exposer ni la journaliser. */
  private readonly key: Buffer;

  /**
   * Dérive la clé AES à partir du secret de service configuré.
   *
   * @param config Configuration applicative contenant `fastapi.hmacSecret`.
   * @throws Si le secret est absent ou comporte moins de 32 caractères.
   */
  constructor(config: ConfigService<AppConfiguration, true>) {
    const secret = config.get('fastapi.hmacSecret', { infer: true });
    if (!secret || secret.length < 32) {
      throw new Error(
        '[auth-verification-delivery] SERVICE_HMAC_SECRET absent ou < 32 caractères.',
      );
    }

    this.key = createHash('sha256')
      .update('guc-auth-verification-delivery:v1\0')
      .update(secret)
      .digest();
  }

  /**
   * Chiffre un code OTP en clair avec un nouveau vecteur GCM aléatoire.
   *
   * @param code Code de vérification à usage unique en clair.
   * @returns Texte chiffré, vecteur d'initialisation et tag encodés en base64url.
   */
  encrypt(code: string): EncryptedVerificationCode {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const ciphertext = Buffer.concat([
      cipher.update(code, 'utf8'),
      cipher.final(),
    ]);

    return {
      ciphertext: ciphertext.toString('base64url'),
      iv: iv.toString('base64url'),
      authTag: cipher.getAuthTag().toString('base64url'),
    };
  }

  /**
   * Authentifie et déchiffre un code OTP stocké.
   *
   * @param value Texte chiffré et paramètres cryptographiques de l'outbox.
   * @returns Le code de vérification original en clair.
   * @throws Si le contenu est mal formé ou échoue à l'authentification GCM.
   */
  decrypt(value: EncryptedVerificationCode): string {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.key,
      Buffer.from(value.iv, 'base64url'),
    );
    decipher.setAuthTag(Buffer.from(value.authTag, 'base64url'));
    return Buffer.concat([
      decipher.update(Buffer.from(value.ciphertext, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  }
}
