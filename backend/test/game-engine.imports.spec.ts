import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';

it.each(['game-engine', 'replay-analytics'])('keeps infrastructure out of %s', moduleName => {
  const root = 'src/modules/' + moduleName;
  function forbidden(path: string) {
    if (moduleName === 'game-engine') return /^(?:@nestjs\/websockets|socket\.io|pg)(?:\/|$)/.test(path);
    if (!path.startsWith('.')) return true;
    const target = relative('src', resolve(entryDir, path)).split(sep).join('/');
    return !/^(?:modules\/(?:replay-analytics|game-engine)\/|modules\/event-store\/(?:event-store\.port|game-memento)$|shared\/domain$)/.test(target);
  }
  let entryDir: string;
  const violations: string[] = [];
  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = join(entry.parentPath, entry.name);
    entryDir = entry.parentPath;
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest);
    function inspect(node: ts.Node) {
      let specifier: ts.Node | undefined;
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
        specifier = node.moduleSpecifier;
      } else if (ts.isExternalModuleReference(node)) {
        specifier = node.expression;
      } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
        specifier = node.argument.literal;
      } else if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
          (ts.isIdentifier(node.expression) && node.expression.text === 'require'))) {
        specifier = node.arguments[0];
      }
      if (specifier && (!ts.isStringLiteralLike(specifier) ||
          forbidden(specifier.text))) {
        violations.push(file + ' -> ' + specifier.getText(source));
      }
      ts.forEachChild(node, inspect);
    }
    inspect(source);
  }
  expect(violations).toEqual([]);
});
