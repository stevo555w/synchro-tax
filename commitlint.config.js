/**
 * Configuration commitlint — Conventional Commits.
 * Référence : https://commitlint.js.org
 *
 * Types autorisés : feat, fix, docs, style, refactor, perf, test, build, ci, chore, revert.
 * Scopes autorisés : voir ci-dessous (adaptés au monorepo GUC).
 */
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'type-enum': [
      2,
      'always',
      [
        'feat',
        'fix',
        'docs',
        'style',
        'refactor',
        'perf',
        'test',
        'build',
        'ci',
        'chore',
        'revert',
        'merge',
      ],
    ],
    'scope-enum': [
      2,
      'always',
      [
        // Applications
        'web',
        'api',
        'services',
        'tax-engine',
        'document-intelligence',
        'reconciliation',
        'pdf-renderer',
        // Packages partagés
        'ui',
        'contracts',
        'config',
        // Infrastructure
        'database',
        'deploy',
        'ci',
        'docs',
        'scripts',
        'deps',
        'root',
      ],
    ],
    // 'subject-case': [2, 'always', 'lower-case'],
    'subject-empty': [2, 'never'],
    'header-max-length': [2, 'always', 100],
  },
};
