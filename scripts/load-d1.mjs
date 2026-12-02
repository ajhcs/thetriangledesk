// Load the directory into D1 from the SQL files written by `npm run build`.
//
//   node scripts/load-d1.mjs --local    the local database used by `wrangler dev`
//   node scripts/load-d1.mjs --remote   the Cloudflare database (production)
//
// The first file clears the directory tables, so a load replaces the data.
// Pages may be incomplete while a remote load runs.

import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const project = fileURLToPath(new URL('../', import.meta.url));
const target = process.argv.includes('--remote') ? '--remote' : process.argv.includes('--local') ? '--local' : null;
if (!target) {
  console.error('Choose a target: --local or --remote');
  process.exit(2);
}
const sqlDir = join(project, 'build', 'd1');
const manifest = JSON.parse(await readFile(join(sqlDir, 'manifest.json'), 'utf8'));
const wrangler = join(project, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
console.log(`Loading ${manifest.works.toLocaleString('en-US')} works (edition ${manifest.edition}) into ${target.slice(2)} D1 from ${manifest.files.length} files`);
for (const file of manifest.files) {
  const started = Date.now();
  const result = spawnSync(process.execPath, [wrangler, 'd1', 'execute', 'the-triangle-desk', target, '--yes', '--file', join(sqlDir, file)], {
    cwd: project, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8',
  });
  if (result.status !== 0) {
    console.error(result.stdout);
    console.error(`Failed on ${file}`);
    process.exit(result.status ?? 1);
  }
  console.log(`  ${file}  ${((Date.now() - started) / 1000).toFixed(1)}s`);
}
console.log('Done.');
