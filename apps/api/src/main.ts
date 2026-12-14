/**
 * Rôle : Point d'entrée de l'API GUC. Bootstrappe NestJS avec la
 * sécurité HTTP, la configuration typée, le CORS strict, OpenAPI,
 * l'instrumentation `@nestjs/observe`, le dashboard web statique,
 * et les hooks d'arrêt propre.
 *
 * Dépend de :
 *   - `apps/api/src/app.module.ts`
 *   - `apps/api/src/observe.ts` (ObserveInstrument)
 *   - `apps/api/src/config/configuration.ts`
 *   - `apps/api/src/config/env.ts` (chargement dotenv + validation Zod)
 *
 * À respecter :
 *   - `ObserveInstrument` DOIT être passé à `NestFactory.create()` via
 *     l'option `instrument` pour que le SDK s'attache AVANT que le trafic
 *     ne commence.
 *   - Si un adaptateur est passé en 2ᵉ argument (Fastify), `instrument`
 *     doit être dans le **3ᵉ** argument, sinon il est silencieusement
 *     ignoré.
 *   - Aucun `process.env` direct : tout passe par `ConfigService`.
 *   - `trust proxy = 1` (Railway/Vercel) : sans ça, `req.ip` renvoie
 *     l'IP du proxy au lieu du client.
 *   - Les handlers SIGINT/SIGTERM ferment d'abord le tunnel ngrok,
 *     puis appellent `app.close()` pour déclencher les hooks d'arrêt Nest.
 *   - ⚠️ **CORP** : `crossOriginResourcePolicy: { policy: 'cross-origin' }`
 *     est obligatoire pour que le favicon et les assets statiques soient
 *     chargés depuis une origine différente (dashboard, outils externes).
 *     La valeur par défaut de Helmet (`same-origin`) produit
 *     `NS_ERROR_DOM_CORP_FAILED` dans Firefox/Chrome.
 *   - ⚠️ **Static assets** : `app.useStaticAssets()` sert `apps/api/public`
 *     sur `/` AVANT le préfixe global `/v1`. Le `index.html` du dashboard
 *     est donc accessible sur `http://localhost:3001/` (pas `/v1/`).
 *   - ⚠️ NodeNext : imports relatifs avec extension `.js`.
 *
 * @throws `ZodError` si `env.ts` détecte une variable manquante/invalide
 *         (fail-fast — aucune requête HTTP n'est acceptée avant validation).
 */

import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Listener as NgrokListener } from '@ngrok/ngrok';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { join } from 'node:path';

// ⚠️ Import de `env.ts` AVANT `AppModule` — déclenche le chargement `.env`
// et la validation Zod. Si `env` est invalide, le boot échoue ici.
import { loadedEnvFile } from './config/env.js';
import { AppModule } from './app.module.js';
//import { ObserveInstrument } from './observe.js';
import type { AppConfiguration } from './config/configuration.js';

/**
 * Lance l'API GUC.
 *
 * Séquence : NestFactory (+ ObserveInstrument) → sécurité HTTP →
 * static assets → préfixe + CORS → OpenAPI → écoute → tunnel ngrok.
 */
async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  let ngrokListener: NgrokListener | undefined;
  let ngrokClosePromise: Promise<void> | undefined;
  let shutdownPromise: Promise<void> | undefined;
  let isShuttingDown = false;

  const closeNgrokListener = (): Promise<void> => {
    if (ngrokClosePromise) return ngrokClosePromise;
    if (!ngrokListener) return Promise.resolve();

    const listener = ngrokListener;
    ngrokClosePromise = listener
      .close()
      .then(() => {
        if (ngrokListener === listener) ngrokListener = undefined;
        logger.log('Tunnel ngrok fermé.');
      })
      .finally(() => {
        ngrokClosePromise = undefined;
      });

    return ngrokClosePromise;
  };

  logger.log(
    loadedEnvFile
      ? `Configuration chargée depuis ${loadedEnvFile}`
      : 'Configuration chargée depuis process.env (aucun .env local)',
  );

  // ══════════════════════════════════════════════════════════════════════════
  // 1. CRÉATION DE L'APP NEST + INSTRUMENTATION OBSERVE
  // ══════════════════════════════════════════════════════════════════════════
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
    rawBody: true,
    // instrument: ObserveInstrument,
  });

  const shutdown = (signal: NodeJS.Signals): Promise<void> => {
    if (shutdownPromise) return shutdownPromise;
    isShuttingDown = true;

    shutdownPromise = (async () => {
      const shutdownErrors: unknown[] = [];

      try {
        await closeNgrokListener();
      } catch (error) {
        shutdownErrors.push(error);
        logger.error('Impossible de fermer proprement le tunnel ngrok.', error);
      }

      try {
        await app.close();
      } catch (error) {
        shutdownErrors.push(error);
        logger.error("Impossible d'arrêter proprement l'API.", error);
      }

      if (shutdownErrors.length > 0) {
        process.exitCode = 1;
        throw new AggregateError(
          shutdownErrors,
          `Échec de l'arrêt après ${signal}.`,
        );
      }

      logger.log(`Arrêt propre terminé après ${signal}.`);
    })();

    return shutdownPromise;
  };

  const handleShutdownSignal = (signal: NodeJS.Signals) => {
    process.once(signal, () => {
      void shutdown(signal).catch((error: unknown) => {
        logger.error(`Échec de l'arrêt après ${signal}.`, error);
        process.exitCode = 1;
      });
    });
  };

  handleShutdownSignal('SIGINT');
  handleShutdownSignal('SIGTERM');

  // ══════════════════════════════════════════════════════════════════════════
  // 2. CONFIGURATION TYPÉE
  // ══════════════════════════════════════════════════════════════════════════
  const config = app.get<ConfigService<AppConfiguration, true>>(ConfigService);

  const nodeEnv = config.get('observability.nodeEnv', { infer: true });
  const port = config.get('http.port', { infer: true });
  const publicUrl = config.get('http.publicUrl', { infer: true });
  const corsOrigins = config.get('cors.origins', { infer: true });
  const ngrokAuthtoken = config.get('ngrok.authtoken', { infer: true });
  const ngrokDomain = config.get('ngrok.domain', { infer: true });

  // ══════════════════════════════════════════════════════════════════════════
  // 3. SÉCURITÉ HTTP
  // ══════════════════════════════════════════════════════════════════════════
  /**
   * Helmet — en-têtes de sécurité HTTP.
   *
   * ⚠️ `crossOriginResourcePolicy: { policy: 'cross-origin' }` : sans ça,
   * Helmet pose `same-origin` par défaut, et Firefox/Chrome bloquent le
   * favicon et les assets statiques quand la page qui les référence est
   * servie depuis une autre origine (dashboard, outils, tests). C'est le
   * fameux `NS_ERROR_DOM_CORP_FAILED`.
   */
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      hsts:
        nodeEnv === 'production'
          ? { maxAge: 31_536_000, includeSubDomains: true, preload: true }
          : false,
    }),
  );

  app.use(cookieParser());

  app.set('trust proxy', 1);

  // ══════════════════════════════════════════════════════════════════════════
  // 4. STATIC ASSETS (dashboard + favicon)
  // ══════════════════════════════════════════════════════════════════════════
  /**
   * Sert `apps/api/public` sur la racine `/`.
   *
   * Contenu attendu :
   *   - `public/index.html`  → dashboard API (servi sur `/`)
   *   - `public/favicon.ico` → icône du navigateur (servi sur `/favicon.ico`)
   *
   * ⚠️ **AVANT** `setGlobalPrefix('v1')` : les assets ne doivent PAS être
   * préfixés par `/v1`, sinon `/` renverrait 404 et le favicon serait
   * introuvable.
   *
   * `__dirname` dans `dist/main.js` = `apps/api/dist` → `..` = `apps/api`
   * → `public` = `apps/api/public`. En dev (`nest start`), `__dirname`
   * pointe aussi vers `apps/api/src` → `..` → `apps/api` → `public`.
   */
  app.useStaticAssets(join(__dirname, '..', 'public'), {
    index: 'index.html',
    // Cache 1h pour les assets immuables (favicon, icônes) ; le HTML
    // est revalidé à chaque requête grâce à `Cache-Control: no-cache`.
    maxAge: nodeEnv === 'production' ? '1h' : 0,
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('.html')) {
        res.setHeader('Cache-Control', 'no-cache');
      }
    },
  });

  // ══════════════════════════════════════════════════════════════════════════
  // 5. PRÉFIXE GLOBAL + CORS
  // ══════════════════════════════════════════════════════════════════════════
  // `/health/live` et `/health/ready` restent HORS préfixe `/v1` pour que
  // le load balancer puisse les appeler à des URLs stables.
  app.setGlobalPrefix('v1', { exclude: ['health/live', 'health/ready'] });

  app.enableCors({
    origin: corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'Idempotency-Key',
      'X-Correlation-Id',
      'X-Requested-With',
    ],
    exposedHeaders: ['X-Correlation-Id', 'Retry-After'],
    maxAge: 86_400,
  });

  // ══════════════════════════════════════════════════════════════════════════
  // 6. VALIDATION PIPE GLOBALE (fallback class-validator)
  // ══════════════════════════════════════════════════════════════════════════
  app.useGlobalPipes(
    new ValidationPipe({
      transform: false,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );

  // ══════════════════════════════════════════════════════════════════════════
  // 7. OPENAPI SUR /docs (hors production)
  // ══════════════════════════════════════════════════════════════════════════
  if (nodeEnv !== 'production') {
    const { buildOpenApiDocument } =
      await import('./common/openapi/openapi.js');
    const { SwaggerModule } = await import('@nestjs/swagger');

    const document = buildOpenApiDocument(app);
    SwaggerModule.setup('docs', app, document, {
      swaggerOptions: {
        persistAuthorization: true,
        displayRequestDuration: true,
        filter: true,
        tagsSorter: 'alpha',
      },
      customSiteTitle: 'GUC API — Documentation',
    });

    logger.log(`📖 OpenAPI disponible sur ${publicUrl}/docs`);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 8. DÉMARRAGE + ARRÊT SÉQUENCÉ
  // ══════════════════════════════════════════════════════════════════════════
  if (isShuttingDown) {
    if (shutdownPromise) await shutdownPromise;
    return;
  }

  await app.listen(port);
  app.getHttpServer().once('close', () => {
    void closeNgrokListener().catch((error: unknown) => {
      logger.error('Impossible de fermer proprement le tunnel ngrok.', error);
      process.exitCode = 1;
    });
  });

  if (isShuttingDown) {
    if (shutdownPromise) await shutdownPromise;
    return;
  }

  logger.log(`🚀 API GUC démarrée sur ${publicUrl} (NODE_ENV=${nodeEnv})`);
  if (nodeEnv === 'development' && ngrokAuthtoken) {
    try {
      if (isShuttingDown) return;

      const { forward: forwardNgrok } = await import('@ngrok/ngrok');

      // Ferme tout tunnel déjà détenu par ce processus avant d'exposer
      // de nouveau l'API. `app.listen()` a déjà confirmé que l'origine répond.
      await closeNgrokListener();
      const listener = await forwardNgrok({
        addr: port,
        authtoken: ngrokAuthtoken,
        domain: ngrokDomain,
        authtoken_from_env: true,
      });
      ngrokListener = listener;

      if (isShuttingDown) {
        await closeNgrokListener();
        return;
      }

      const tunnelUrl = listener.url();
      if (!tunnelUrl) {
        await closeNgrokListener();
        throw new Error('ngrok a créé un tunnel sans URL publique.');
      }

      logger.log(`Tunnel ngrok disponible sur ${tunnelUrl}`);
    } catch (error) {
      if (isShuttingDown) {
        logger.error(
          "L'ouverture du tunnel ngrok a échoué pendant l'arrêt.",
          error,
        );
        return;
      }

      try {
        await closeNgrokListener();
      } catch (closeError) {
        logger.error(
          'Impossible de fermer le tunnel ngrok après son échec.',
          closeError,
        );
      }

      const reason = error instanceof Error ? error.message : String(error);
      logger.warn(
        `Impossible de démarrer le tunnel ngrok (${reason}). ` +
          `L'API reste disponible sur ${publicUrl}; seul l'accès public via ngrok est indisponible.`,
      );
    }
  } else if (nodeEnv === 'development') {
    logger.warn(
      'Tunnel ngrok non démarré : NGROK_AUTHTOKEN est absent de la configuration.',
    );
  }

  logger.log(`   Dashboard : ${publicUrl}/`);
  logger.log(`   CORS autorisé pour : ${corsOrigins.join(', ')}`);
  logger.log(
    `   Health : ${publicUrl}/health/live | ${publicUrl}/health/ready`,
  );
}

bootstrap().catch((err: unknown) => {
  // eslint-disable-next-line no-console
  console.error('[guc:main] Échec du démarrage :', err);
  process.exit(1);
});
