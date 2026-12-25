// Fails the build when a language misses a string, leaves one empty, or loses a {placeholder}.
import { readdirSync, readFileSync } from 'node:fs';
import ts from 'typescript';

const dir = new URL('../src/i18n/lang/', import.meta.url);
/** A language is its file in lang/ together with the one of the same name in colony/ and its stories. */
const load = (f) => {
  const out = new Map();
  for (const path of [f, '../colony/' + f, '../colony/story.' + f]) read(path, out);
  return out;
};
const read = (f, out) => {
  const src = ts.createSourceFile(f, readFileSync(new URL(f, dir), 'utf8'), ts.ScriptTarget.Latest, true);
  const visit = (n) => {
    if (ts.isPropertyAssignment(n) && (ts.isStringLiteral(n.name) || ts.isIdentifier(n.name)) && ts.isStringLiteralLike(n.initializer)) {
      if (out.has(n.name.text)) problems.push(`${f}: duplicate key ${n.name.text}`);
      out.set(n.name.text, n.initializer.text);
    }
    ts.forEachChild(n, visit);
  };
  visit(src);
};
const problems = [];
const files = readdirSync(dir).filter((f) => f.endsWith('.ts')), base = load('en.ts');
const holes = (s) => (s.match(/\{\w+\}/g) ?? []).sort().join();
for (const f of files) {
  const d = load(f);
  for (const [k, v] of base) {
    if (!d.get(k)?.trim()) problems.push(`${f}: missing ${k}`);
    else if (holes(d.get(k)) !== holes(v)) problems.push(`${f}: placeholders differ in ${k}`);
  }
  for (const k of d.keys()) if (!base.has(k)) problems.push(`${f}: unknown key ${k}`);
}
// Names in the catalog must have translations too.
const real = readFileSync(new URL('../src/universe/real.ts', import.meta.url), 'utf8');
for (const [, k] of real.matchAll(/key: '(\w+)'/g)) if (!base.has('obj.' + k)) problems.push(`en.ts: missing obj.${k}`);
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`i18n: ${files.length} languages, ${base.size} strings`);
