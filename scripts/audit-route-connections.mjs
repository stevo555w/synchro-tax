import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const webRoot = path.join(repoRoot, 'apps', 'web');
const apiRoot = path.join(repoRoot, 'apps', 'api', 'src');
const appRoot = path.join(webRoot, 'app');
const includeAll = process.argv.includes('--all');
const jsonOutput = process.argv.includes('--json');
const summaryOnly = process.argv.includes('--summary');
const parsedSources = new Map();
const sourceContents = new Map();
const fileFactsCache = new Map();

function walk(directory, predicate, output = []) {
  if (!fs.existsSync(directory)) return output;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.next' || entry.name === 'dist') continue;
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(absolutePath, predicate, output);
    else if (predicate(absolutePath)) output.push(absolutePath);
  }
  return output;
}

function sourceFile(filePath) {
  if (!parsedSources.has(filePath)) {
    const contents = fs.readFileSync(filePath, 'utf8');
    sourceContents.set(filePath, contents);
    parsedSources.set(
      filePath,
      ts.createSourceFile(
        filePath,
        contents,
        ts.ScriptTarget.Latest,
        true,
        filePath.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
      ),
    );
  }
  return parsedSources.get(filePath);
}

function decoratorsOf(node) {
  return ts.canHaveDecorators(node) ? (ts.getDecorators(node) ?? []) : [];
}

function decoratorName(decorator) {
  const expression = decorator.expression;
  const target = ts.isCallExpression(expression) ? expression.expression : expression;
  return ts.isIdentifier(target) ? target.text : undefined;
}

function firstStringArgument(decorator) {
  if (!ts.isCallExpression(decorator.expression)) return '';
  const argument = decorator.expression.arguments[0];
  return argument && (ts.isStringLiteral(argument) || ts.isNoSubstitutionTemplateLiteral(argument))
    ? argument.text
    : '';
}

function joinRoute(base, suffix) {
  return `/${[base, suffix].filter(Boolean).join('/').split('/').filter(Boolean).join('/')}`;
}

function getModuleClassInfo(filePath) {
  const source = sourceFile(filePath);
  const importedFiles = new Map();
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier))
      continue;
    const clause = statement.importClause;
    if (!clause) continue;
    const names = [];
    if (clause.name) names.push(clause.name.text);
    if (clause.namedBindings && ts.isNamedImports(clause.namedBindings)) {
      names.push(...clause.namedBindings.elements.map((element) => element.name.text));
    }
    const target = resolveFile(
      path.resolve(path.dirname(filePath), statement.moduleSpecifier.text),
    );
    if (target) for (const name of names) importedFiles.set(name, target);
  }

  for (const statement of source.statements) {
    if (!ts.isClassDeclaration(statement) || !statement.name) continue;
    const moduleDecorator = decoratorsOf(statement).find(
      (item) => decoratorName(item) === 'Module',
    );
    if (!moduleDecorator || !ts.isCallExpression(moduleDecorator.expression)) continue;
    const config = moduleDecorator.expression.arguments[0];
    if (!config || !ts.isObjectLiteralExpression(config)) continue;
    const readNames = (key) => {
      const property = config.properties.find(
        (item) =>
          ts.isPropertyAssignment(item) &&
          item.name &&
          item.name.getText(source).replaceAll("'", '').replaceAll('"', '') === key,
      );
      if (
        !property ||
        !ts.isPropertyAssignment(property) ||
        !ts.isArrayLiteralExpression(property.initializer)
      )
        return [];
      return property.initializer.elements.filter(ts.isIdentifier).map((item) => item.text);
    };
    return {
      className: statement.name.text,
      imports: readNames('imports'),
      controllers: readNames('controllers'),
      importedFiles,
    };
  }
  return undefined;
}

function resolveFile(basePath) {
  const withoutRuntimeExtension = basePath.replace(/\.(?:js|mjs|cjs)$/, '');
  const candidates = [
    basePath,
    `${withoutRuntimeExtension}.ts`,
    `${withoutRuntimeExtension}.tsx`,
    `${withoutRuntimeExtension}.mts`,
    `${basePath}.ts`,
    `${basePath}.tsx`,
    `${basePath}.js`,
    `${basePath}.mjs`,
    path.join(basePath, 'index.ts'),
    path.join(basePath, 'index.tsx'),
    path.join(basePath, 'index.js'),
  ];
  return candidates.find(
    (candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile(),
  );
}

const moduleFiles = walk(path.join(apiRoot, 'features'), (filePath) =>
  filePath.endsWith('.module.ts'),
);
const moduleInfoByFile = new Map(
  moduleFiles.map((filePath) => [filePath, getModuleClassInfo(filePath)]),
);
const moduleFileByClass = new Map(
  [...moduleInfoByFile.entries()]
    .filter(([, info]) => info)
    .map(([filePath, info]) => [info.className, filePath]),
);
const activeControllers = new Set();
const visitedModules = new Set();

function visitActiveModule(filePath) {
  const resolved = resolveFile(filePath);
  if (!resolved || visitedModules.has(resolved)) return;
  visitedModules.add(resolved);
  const info = moduleInfoByFile.get(resolved) ?? getModuleClassInfo(resolved);
  if (!info) return;
  for (const controller of info.controllers) activeControllers.add(controller);
  for (const importedName of info.imports) {
    const importedFile =
      info.importedFiles.get(importedName) ?? moduleFileByClass.get(importedName);
    if (importedFile) visitActiveModule(importedFile);
  }
}

visitActiveModule(path.join(apiRoot, 'app.module.ts'));

function stringValues(node, source, output = []) {
  if (!node) return output;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) output.push(node.text);
  else if (ts.isArrayLiteralExpression(node))
    for (const element of node.elements) stringValues(element, source, output);
  else if (ts.isObjectLiteralExpression(node))
    for (const property of node.properties) stringValues(property, source, output);
  return output;
}

const backendRoutes = [];
const controllerFiles = walk(apiRoot, (filePath) => filePath.endsWith('.controller.ts'));
for (const filePath of controllerFiles) {
  const source = sourceFile(filePath);
  for (const statement of source.statements) {
    if (!ts.isClassDeclaration(statement) || !statement.name) continue;
    const controllerDecorator = decoratorsOf(statement).find(
      (item) => decoratorName(item) === 'Controller',
    );
    if (!controllerDecorator) continue;
    const base = firstStringArgument(controllerDecorator);
    const classPermissions = decoratorsOf(statement)
      .filter(
        (item) =>
          decoratorName(item) === 'RequirePermission' && ts.isCallExpression(item.expression),
      )
      .flatMap((item) => stringValues(item.expression.arguments[0], source));

    for (const member of statement.members) {
      if (!ts.isMethodDeclaration(member) || !member.name) continue;
      const handler = member.name.getText(source);
      for (const decorator of decoratorsOf(member)) {
        const method = decoratorName(decorator)?.toUpperCase();
        if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) continue;
        const suffix = firstStringArgument(decorator);
        const methodPermissions = decoratorsOf(member)
          .filter(
            (item) =>
              decoratorName(item) === 'RequirePermission' && ts.isCallExpression(item.expression),
          )
          .flatMap((item) => stringValues(item.expression.arguments[0], source));
        backendRoutes.push({
          method,
          route: joinRoute(base, suffix),
          controller: statement.name.text,
          handler,
          active: activeControllers.has(statement.name.text),
          permissions: [...new Set([...classPermissions, ...methodPermissions])],
          source: path.relative(repoRoot, filePath).replaceAll('\\', '/'),
        });
      }
    }
  }
}

function resolveWebImport(fromFile, specifier) {
  if (specifier.startsWith('@/')) return resolveFile(path.join(webRoot, specifier.slice(2)));
  if (specifier.startsWith('.'))
    return resolveFile(path.resolve(path.dirname(fromFile), specifier));
  return undefined;
}

function importedFiles(source, fromFile) {
  const found = [];
  function checkModuleSpecifier(node) {
    if (!node || !ts.isStringLiteral(node)) return;
    const resolved = resolveWebImport(fromFile, node.text);
    if (resolved) found.push(resolved);
  }
  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement))
      checkModuleSpecifier(statement.moduleSpecifier);
  }
  function visit(node) {
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword)
      checkModuleSpecifier(node.arguments[0]);
    ts.forEachChild(node, visit);
  }
  visit(source);
  return found;
}

function bffRouteFiles(source) {
  const found = [];
  function visit(node) {
    if (ts.isCallExpression(node)) {
      let candidate;
      if (ts.isIdentifier(node.expression) && node.expression.text === 'fetch')
        candidate = templateValue(node.arguments[0]);
      else if (
        ts.isPropertyAccessExpression(node.expression) &&
        ['get', 'post', 'put', 'patch', 'delete'].includes(node.expression.name.text.toLowerCase())
      )
        candidate = templateValue(node.arguments[0]);
      if (candidate?.startsWith('/api/') && !candidate.startsWith('/api/health/')) {
        const pathname = candidate.split('?')[0].split('#')[0];
        const routeFile = path.join(appRoot, pathname.slice('/api/'.length), 'route.ts');
        if (fs.existsSync(routeFile)) found.push(routeFile);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return found;
}

function reachableWebFiles(pageFile) {
  const pending = [pageFile];
  const visited = new Set();
  while (pending.length) {
    const filePath = pending.pop();
    if (!filePath || visited.has(filePath)) continue;
    visited.add(filePath);
    pending.push(...factsForFile(filePath).dependencies);
  }
  return visited;
}

function reachableLayoutFiles(pageFile) {
  const layouts = [];
  let directory = path.dirname(pageFile);
  while (directory.startsWith(appRoot)) {
    for (const name of ['layout.tsx', 'layout.ts']) {
      const candidate = path.join(directory, name);
      if (fs.existsSync(candidate)) layouts.push(candidate);
    }
    if (directory === appRoot) break;
    directory = path.dirname(directory);
  }
  return new Set(layouts);
}

function templateValue(node) {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (!ts.isTemplateExpression(node)) return undefined;
  let value = node.head.text;
  for (const span of node.templateSpans)
    value += `:${span.expression.getText()}${span.literal.text}`;
  return value;
}

function objectKeys(node, source) {
  if (!node || !ts.isObjectLiteralExpression(node)) return [];
  return node.properties
    .filter(
      (property) => ts.isPropertyAssignment(property) || ts.isShorthandPropertyAssignment(property),
    )
    .map(
      (property) =>
        property.name?.getText(source).replaceAll("'", '').replaceAll('"', '') ??
        property.name?.getText(source),
    )
    .filter(Boolean);
}

function collectApiCalls(files) {
  const calls = [];
  for (const filePath of files) {
    const source = sourceFile(filePath);
    function visit(node) {
      if (ts.isCallExpression(node)) {
        let method;
        let routeNode;
        let optionsNode;
        if (
          ts.isPropertyAccessExpression(node.expression) &&
          ['get', 'post', 'put', 'patch', 'delete'].includes(
            node.expression.name.text.toLowerCase(),
          )
        ) {
          method = node.expression.name.text.toUpperCase();
          routeNode = node.arguments[0];
          optionsNode = node.arguments[1];
        } else if (
          ts.isIdentifier(node.expression) &&
          ['serverRequest', 'serverFetchRaw', 'httpRequest', 'httpFetchRaw'].includes(
            node.expression.text,
          )
        ) {
          routeNode = node.arguments[0];
          optionsNode = node.arguments[1];
          method = 'GET';
          if (optionsNode && ts.isObjectLiteralExpression(optionsNode)) {
            const methodProperty = optionsNode.properties.find(
              (property) =>
                ts.isPropertyAssignment(property) &&
                property.name?.getText(source).replaceAll("'", '').replaceAll('"', '') === 'method',
            );
            if (
              methodProperty &&
              ts.isPropertyAssignment(methodProperty) &&
              (ts.isStringLiteral(methodProperty.initializer) ||
                ts.isNoSubstitutionTemplateLiteral(methodProperty.initializer))
            ) {
              method = methodProperty.initializer.text.toUpperCase();
            }
          }
        } else if (ts.isIdentifier(node.expression) && node.expression.text === 'fetch') {
          method = 'GET';
          routeNode = node.arguments[0];
          optionsNode = node.arguments[1];
        }
        const route = routeNode && templateValue(routeNode);
        if (method && route?.startsWith('/')) {
          const queryProperty =
            optionsNode && ts.isObjectLiteralExpression(optionsNode)
              ? optionsNode.properties.find(
                  (property) =>
                    ts.isPropertyAssignment(property) &&
                    property.name?.getText(source).replaceAll("'", '').replaceAll('"', '') ===
                      'query',
                )
              : undefined;
          const queryKeys =
            queryProperty && ts.isPropertyAssignment(queryProperty)
              ? objectKeys(queryProperty.initializer, source)
              : [];
          // The global backend availability probe is useful to the shell, but it
          // does not mean this business page is connected to its feature API.
          if (route.startsWith('/api/health/')) {
            ts.forEachChild(node, visit);
            return;
          }
          calls.push({
            method,
            route,
            queryKeys,
            bodyKeys: method === 'GET' ? [] : objectKeys(optionsNode, source),
            source: path.relative(repoRoot, filePath).replaceAll('\\', '/'),
          });
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  return calls;
}

function factsForFile(filePath) {
  if (fileFactsCache.has(filePath)) return fileFactsCache.get(filePath);
  const source = sourceFile(filePath);
  const text = sourceContents.get(filePath) ?? fs.readFileSync(filePath, 'utf8');
  const facts = {
    dependencies: [...importedFiles(source, filePath), ...bffRouteFiles(source)],
    apiCalls: collectApiCalls(new Set([filePath])),
    hasMock:
      /(?:from\s*['"][^'"]*(?:demo-data|demo-)|\bDemo[A-Z]\w*|\bMOCK_ORGANIZATION_ID\b)/.test(text),
    hasPermissionGate:
      /PermissionGate|useHasPermission|hasPermission|requirePermission|PERMISSION\./.test(text),
    hasStub: /Not implemented: api|function notImplemented\(\): never/.test(text),
  };
  fileFactsCache.set(filePath, facts);
  return facts;
}

function normalizeRoute(route) {
  return route
    .split('?')[0]
    .replace(/^\/?v1(?=\/|$)/, '')
    .replace(/^\/?api(?=\/|$)/, '')
    .split('/')
    .filter(Boolean)
    .map((segment) => (segment.startsWith(':') ? '*' : segment.replace(/\[[^\]]+\]/g, '*')));
}

function routesMatch(frontendRoute, backendRoute) {
  const frontend = normalizeRoute(frontendRoute);
  const backend = normalizeRoute(backendRoute);
  return (
    frontend.length === backend.length &&
    frontend.every(
      (segment, index) => segment === '*' || backend[index] === '*' || segment === backend[index],
    )
  );
}

function routeCallsForPage(pageFile) {
  const files = reachableWebFiles(pageFile);
  const permissionFiles = new Set([...files, ...reachableLayoutFiles(pageFile)]);
  const apiCalls = [...files].flatMap((filePath) => factsForFile(filePath).apiCalls);
  const checkedRoutes = apiCalls.map((call) => {
    const matches = backendRoutes.filter(
      (route) => route.method === call.method && routesMatch(call.route, route.route),
    );
    return { ...call, matches };
  });
  const matchedActive = checkedRoutes.filter((call) =>
    call.matches.some((route) => route.active),
  ).length;
  const unmatched = checkedRoutes.filter(
    (call) => !call.matches.length || !call.matches.some((route) => route.active),
  ).length;
  const hasMock = [...files].some((filePath) => factsForFile(filePath).hasMock);
  const hasPermissionGate = [...permissionFiles].some((filePath) =>
    /OrganizationPermissionLayout|PlatformPermissionLayout|<PermissionGate|requirePermission/.test(
      sourceContents.get(filePath) ?? fs.readFileSync(filePath, 'utf8'),
    ),
  );
  const hasStub = [...files].some((filePath) => factsForFile(filePath).hasStub);
  const status =
    apiCalls.length === 0
      ? 'NO_API_CALL'
      : unmatched === 0
        ? 'CONNECTED'
        : matchedActive > 0
          ? 'PARTIAL'
          : 'NO_ACTIVE_BACKEND_ROUTE';
  return {
    page:
      path
        .relative(appRoot, pageFile)
        .replaceAll('\\', '/')
        .replace(/\/page\.tsx$/, '') || '/',
    status,
    hasMock,
    hasPermissionGate,
    hasStub,
    calls: checkedRoutes.map((call) => ({
      method: call.method,
      route: call.route,
      pathParamCount: (call.route.split('?')[0].match(/:[^/]+/g) ?? []).length,
      queryKeys: call.queryKeys,
      bodyKeys: call.bodyKeys,
      apiSource: call.source,
      backend: call.matches.map((route) => ({
        route: route.route,
        active: route.active,
        permissions: route.permissions,
        controller: route.controller,
        pathParamCountMatches:
          (route.route.match(/:[^/]+/g) ?? []).length ===
          (call.route.split('?')[0].match(/:[^/]+/g) ?? []).length,
      })),
    })),
  };
}

const pageFiles = walk(appRoot, (filePath) => filePath.endsWith(`${path.sep}page.tsx`));
const pages = pageFiles.map(routeCallsForPage);
const frontendApiStubFiles = walk(path.join(webRoot, 'features'), (filePath) =>
  filePath.endsWith('.ts'),
).filter((filePath) =>
  fs.readFileSync(filePath, 'utf8').includes("throw new Error('Not implemented: api')"),
);
const summary = {
  apiRoutes: backendRoutes.length,
  activeApiRoutes: backendRoutes.filter((route) => route.active).length,
  inactiveApiRoutes: backendRoutes.filter((route) => !route.active).length,
  activeControllers: activeControllers.size,
  pages: pages.length,
  connected: pages.filter((page) => page.status === 'CONNECTED').length,
  partial: pages.filter((page) => page.status === 'PARTIAL').length,
  noActiveBackendRoute: pages.filter((page) => page.status === 'NO_ACTIVE_BACKEND_ROUTE').length,
  noApiCall: pages.filter((page) => page.status === 'NO_API_CALL').length,
  pagesWithMockReferences: pages.filter((page) => page.hasMock).length,
  pagesWithPermissionGate: pages.filter((page) => page.hasPermissionGate).length,
  pagesWithApiStubs: pages.filter((page) => page.hasStub).length,
  frontendApiStubFiles: frontendApiStubFiles.length,
};

if (jsonOutput) {
  console.log(JSON.stringify({ summary, pages }, null, 2));
} else {
  console.log('Inventaire statique des routes frontend ↔ backend');
  console.log(JSON.stringify(summary, null, 2));
  const rows = summaryOnly
    ? []
    : includeAll
      ? pages
      : pages.filter((page) => page.status !== 'CONNECTED' || page.hasMock || page.hasStub);
  for (const page of rows.sort((left, right) => left.page.localeCompare(right.page))) {
    const details = page.calls
      .map((call) => {
        const target = call.backend.length
          ? call.backend
              .map(
                (route) =>
                  `${route.active ? 'active' : 'inactive'} ${route.method} ${route.route}${route.permissions.length ? ` [${route.permissions.join(', ')}]` : ''}`,
              )
              .join(' | ')
          : 'aucune route backend correspondante';
        const params = [...call.queryKeys, ...call.bodyKeys];
        return `${call.method} ${call.route}${params.length ? ` {${params.join(', ')}}` : ''} → ${target}`;
      })
      .join(' ; ');
    console.log(
      `${page.status}${page.hasMock ? ' MOCK' : ''}${page.hasStub ? ' STUB' : ''}${page.hasPermissionGate ? ' UI_PERMISSION' : ''} ${page.page}${details ? ` :: ${details}` : ''}`,
    );
  }
}
