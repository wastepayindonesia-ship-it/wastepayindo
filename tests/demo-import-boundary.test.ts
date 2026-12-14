import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';

it('keeps the transitive demo and shared presentation module graph on an explicit import allowlist', () => {
  const allow = new Set(['react', 'next/server', 'next/navigation', 'next/headers', 'next/font/local', 'clsx', 'tailwind-merge', 'node:crypto']);
  const roots = ['src/app/demo', 'src/app/api/demo', 'src/components/demo', 'src/lib/demo'];
  const files = (p: string): string[] => statSync(p).isDirectory() ? readdirSync(p).flatMap(n => files(path.join(p, n))) : [p];
  const seen = new Set<string>();
  function visit(file: string) {
    if (seen.has(file)) return;
    seen.add(file);
    const text = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    function walk(node: ts.Node) {
      if (ts.isCallExpression(node)) {
        expect(node.expression.kind).not.toBe(ts.SyntaxKind.ImportKeyword);
        expect(!(ts.isIdentifier(node.expression) && node.expression.text === 'require')).toBe(true);
      }
      if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
        const spec = node.moduleSpecifier.text;
        if (spec.startsWith('@/') || spec.startsWith('.')) {
          const resolved = spec.startsWith('@/') ? `src/${spec.slice(2)}` : path.join(path.dirname(file), spec);
          expect(resolved).toMatch(/^src\/(?:app\/(?:api\/)?demo\/|lib\/demo\/|components\/(?:demo\/|ui\/(?:button|card)$)|lib\/utils$)/);
          const found = [resolved, `${resolved}.ts`, `${resolved}.tsx`].find(p => existsSync(p) && statSync(p).isFile());
          expect(found, spec).toBeTruthy(); visit(found!);
        } else expect(allow.has(spec), `${file}: ${spec}`).toBe(true);
      }
      ts.forEachChild(node, walk);
    }
    walk(text);
  }
  roots.flatMap(files).forEach(visit);
  expect(seen.has('src/lib/demo/security.ts')).toBe(true);
  expect(seen.has('src/lib/utils.ts')).toBe(true);
});
