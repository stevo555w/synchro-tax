<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project setup

```bash
$ pnpm install
```

## Compile and run the project

```bash
# development
$ pnpm run start

# development: restarts on source changes and unexpected process exits
$ pnpm run start:dev

# production mode
$ pnpm run start:prod
```

If the configured `API_PORT` is already occupied, the development supervisor
reports the conflict and stops retrying until a watched file changes. Stop the
existing listener yourself or choose another `API_PORT`; the supervisor does
not terminate processes it does not own.

## Run tests

```bash
# unit tests
$ pnpm run test

# e2e tests
$ pnpm run test:e2e

# test coverage
$ pnpm run test:cov
```

## Mailgun webhooks en local avec ngrok

L'API reçoit les événements Mailgun sur `POST /v1/webhooks/email/mailgun`.
Le contrôleur exige le corps HTTP brut, vérifie la signature HMAC-SHA256 de
Mailgun avec `webhookSigningKey`, puis enregistre les événements sans doublons.
Le bootstrap active déjà `rawBody: true`; aucun proxy ou route supplémentaire
n'est nécessaire dans NestJS.

### 1. Configurer ngrok et démarrer l'API

Installer le SDK est déjà pris en charge par les dépendances de l'API.
Définir localement `NGROK_AUTHTOKEN` dans `apps/api/.env` avec un authtoken
ngrok valide. Ne jamais le committer. Le domaine réservé par défaut est
`nonegocentric-german-unsocialising.ngrok-free.dev`; il peut être remplacé par
`NGROK_DOMAIN`.

Depuis la racine du dépôt, démarrer l'API :

```bash
pnpm --dir apps/api dev
```

Avec `NODE_ENV=development` et `NGROK_AUTHTOKEN` défini, le bootstrap démarre
le tunnel via le SDK Node.js après que l'API écoute, puis ferme le tunnel à
l'arrêt de Nest. Si ngrok refuse le tunnel (par exemple parce que le domaine
réservé est déjà utilisé par un autre poste), l'API journalise un avertissement
et reste disponible localement; seul l'accès public via ngrok est indisponible.
Les autres commandes de démarrage de développement utilisent le même bootstrap;
`start:prod` ne crée pas de tunnel. Sans token, l'API démarre normalement et
journalise un avertissement. L'API écoute par défaut sur le port `3001`
(`API_PORT` dans `apps/api/.env`).

Vérifier que l'API répond localement :

```bash
curl -i http://localhost:3001/health/live
```

La réponse attendue est HTTP `200`. Vérifier ensuite le routage public :

```bash
curl -i https://nonegocentric-german-unsocialising.ngrok-free.dev/health/live
```

Pour utiliser un autre domaine, définir `NGROK_DOMAIN` dans `apps/api/.env`
et mettre à jour l'URL dans le dashboard Mailgun. Si le SDK ne peut pas ouvrir
le domaine, l'API locale continue de fonctionner, mais les webhooks Mailgun
ne seront pas accessibles publiquement par ce tunnel.

### 3. Enregistrer l'URL dans Mailgun

Dans le dashboard Mailgun, ouvrir le domaine d'envoi concerné et sa section de
configuration des webhooks. Enregistrer l'URL suivante comme destination des
événements :

```text
https://nonegocentric-german-unsocialising.ngrok-free.dev/v1/webhooks/email/mailgun
```

Sélectionner les événements pris en charge par le normaliseur : `accepted`,
`rejected`, `delivered`, `stored`, `failed`, `opened`, `clicked`,
`unsubscribed` et `complained`. Utiliser le format Mailgun V3
(`event-data` avec `signature`), pas le format webhook legacy.

### 4. Configurer la connexion Mailgun dans GUC

La connexion Mailgun confirmée dans `integration_connections` doit référencer
un secret enregistré dans Supabase Vault. Le contenu JSON résolu depuis Vault
doit avoir cette forme :

```json
{
  "apiKey": "MAILGUN_API_KEY",
  "domain": "sandboxxxxxxxxx.mailgun.org",
  "defaultFrom": {
    "email": "postmaster@sandboxxxxxxxxx.mailgun.org",
    "name": "GUC"
  },
  "webhookSigningKey": "MAILGUN_WEBHOOK_SIGNING_KEY"
}
```

`apiKey` sert à envoyer les emails; `webhookSigningKey` est le secret de
signature affiché par Mailgun et sert uniquement à authentifier les callbacks.
Ce ne sont pas la même clé. `defaultFrom` est facultatif. Pour un domaine
européen, la connexion Mailgun doit aussi utiliser la base URL régionale
appropriée. Ne jamais placer ces valeurs en clair dans `secret_reference` :
cette colonne doit contenir la référence opaque `vault://...` du secret Vault.

### 5. Vérifier la réception

Envoyer un email de test via la connexion Mailgun, puis consulter le terminal
de l'API. Une réception valide retourne HTTP `202` et journalise le nombre
d'événements persistés. Les erreurs `401 email.webhook.signature_invalid`
indiquent généralement une mauvaise clé de signature; `503
email.webhook.no_connection` ou `email.webhook.verification_disabled`
indiquent une connexion absente/non confirmée ou une clé de signature absente.

`API_PUBLIC_URL` ne démarre pas le tunnel et n'est pas utilisée pour vérifier
la signature entrante : l'URL enregistrée dans Mailgun est l'adresse ngrok
ci-dessus. Si `API_PUBLIC_URL` est temporairement réglée sur ngrok pour
générer des liens externes, mettre aussi à jour les URI de callback OAuth
locales qui en dépendent, puis rétablir sa valeur après le test.

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ pnpm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Observability

In production applications, observability is essential for understanding how your system behaves, detecting issues early, and maintaining reliable performance.

[NestJS Observe](https://observe.nestjs.com) automatically instruments your NestJS application, giving you deep visibility into your system with minimal setup:

- **Distributed tracing:** Follow requests across services and understand how they flow through your system.
- **Waterfall analysis:** Visualize request execution and identify slow operations, bottlenecks, and unexpected delays.
- **Performance analysis:** Analyze application performance in real time and quickly pinpoint areas that need optimization.
- **Metrics:** Track key application and infrastructure metrics to understand system health and performance trends.
- **Logging:** Centralize and correlate logs with traces and other telemetry to make debugging easier.
- **Error tracking:** Detect errors quickly and investigate their root causes with the surrounding context.
- **SLA monitoring:** Track service-level objectives and identify when your application is approaching or exceeding defined thresholds.
- **Alarms and alerts:** Set up alerts for critical errors, performance degradation, SLA violations, and other anomalies so your team can react quickly.

This project is already instrumented. To connect it, run this and approve the code it prints at [observe.nestjs.com/link](https://observe.nestjs.com/link) - signing up for free if you have no account:

```bash
$ npx @nestjs/observe link
```

It writes the app key and secret into `.env` and makes every `nest start` script (`start`, `start:dev`, `start:debug`) load it. In production, set `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` in the environment instead.

The free plan needs no payment details and covers 300,000 events a month. You can also browse the [live demo](https://www.observe-demo.nestjs.com/dashboard) first - the whole dashboard over a busy service's data, with nothing to install.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Auto-instrument your application with [NestJS Observe](https://observe.nestjs.com). Distributed tracing, metrics, and logging made easy. Error tracking and performance monitoring for your NestJS applications.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).
