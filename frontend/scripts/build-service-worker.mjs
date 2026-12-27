/** Run after "expo export --platform web": node scripts/build-service-worker.mjs [folder] */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const folder = process.argv[2] ?? 'dist';
const template = readFileSync(new URL('./service-worker.js', import.meta.url), 'utf8');
const files = readdirSync(folder, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && !['sw.js', 'metadata.json'].includes(entry.name) && !entry.name.startsWith('.'))
  .map((entry) => join(entry.parentPath, entry.name).slice(join(folder).length).replaceAll('\\', '/'))
  .sort();
if (!files.includes('/index.html')) throw new Error(`${folder} is not a web build.`);

const hash = createHash('sha256').update(template);
for (const file of files) hash.update(file).update(readFileSync(join(folder, file)));
const version = hash.digest('hex').slice(0, 12);
writeFileSync(join(folder, 'sw.js'), template.replace('__VERSION__', version).replace('__FILES__', JSON.stringify(files)));
console.log(`Service worker ${version} keeps ${files.length} files for offline use.`);
