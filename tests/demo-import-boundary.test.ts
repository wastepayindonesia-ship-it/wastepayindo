import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';

it('removes duplicate /demo replacement UI and keeps demo modules free of live DB or provider imports', () => {
  for (const removed of [
    'src/app/demo',
    'src/app/api/demo',
    'src/components/demo',
    'src/lib/demo/simulation.ts',
    'src/lib/demo/fixtures.ts',
  ]) {
    expect(existsSync(removed), `${removed} should be removed`).toBe(false);
  }

  const nextConfigText = readFileSync('next.config.ts', 'utf8');
  expect(nextConfigText).not.toContain('destination: `/demo');

  const files = (p: string): string[] =>
    statSync(p).isDirectory() ? readdirSync(p).flatMap((n) => files(path.join(p, n))) : [p];
  const seen = new Set<string>();

  function visit(file: string) {
    if (seen.has(file)) return;
    seen.add(file);
    const text = ts.createSourceFile(
      file,
      readFileSync(file, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
      file.endsWith('tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
    );
    function walk(node: ts.Node) {
      if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
        const spec = node.moduleSpecifier.text;
        expect(spec).not.toMatch(/^(?:pg|@prisma\/adapter-pg|@supabase\/)/);
        if (spec.startsWith('@/') || spec.startsWith('.')) {
          const resolved = spec.startsWith('@/') ? `src/${spec.slice(2)}` : path.join(path.dirname(file), spec);
          expect(resolved).not.toMatch(/^src\/lib\/(?:pg-pool|db\/clients|wa|duitku|server\/supabase)/);
          const found = [resolved, `${resolved}.ts`, `${resolved}.tsx`, `${resolved}.mjs`].find(
            (p) => existsSync(p) && statSync(p).isFile()
          );
          if (found && found.startsWith('src/lib/demo/')) visit(found);
        }
      }
      ts.forEachChild(node, walk);
    }
    walk(text);
  }

  files('src/lib/demo').forEach(visit);
  expect(seen.has('src/lib/demo/security.ts')).toBe(true);
  expect(seen.has('src/lib/demo/synthetic-prisma.ts')).toBe(true);
});
