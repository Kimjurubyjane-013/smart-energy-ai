import { readFile, cp } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'app', 'static');
const output = path.join(root, 'dist');
for (const module of ['app.js', 'charts.js', 'product.js']) {
  execFileSync(process.execPath, ['--check', path.join(source, module)]);
}
const html = await readFile(path.join(source, 'index.html'), 'utf8');
for (const asset of ['styles.css', 'app.js', 'brand.svg']) {
  if (!html.includes('"/dashboard/' + asset + '"')) throw new Error('Missing asset reference: ' + asset);
}
await cp(source, output, { recursive: true });
console.log('Dashboard assets validated and built to dist/');
