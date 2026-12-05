// Build The Triangle Desk for Cloudflare.
//
// Produces two things:
//   dist/       static assets served by the Worker's ASSETS binding
//   build/d1/   ordered SQL files that load the directory into D1
//
// Pages are rendered per request by worker/index.mjs from the D1 data.

import { cp, copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { catalogDate, counties, firstCatalogDate, kinds, topics } from '../src/catalog.mjs';
import { horizonLayers, monthRange, number } from '../src/charts.mjs';
import {
  adaptListings, byNewest, countyCombinations, countyIds, familyPairs, loadInstitutions, loadPublications, monthKey, profile, similarity,
} from '../src/data.mjs';
import { card, packProfile, specificInstitutions, workPath } from '../src/render.mjs';
import { loadStudies } from '../src/studies.mjs';
import { attachRecordLinks } from '../src/record-links.mjs';
import { buildCommons } from './build-commons.mjs';

const started = Date.now();
const project = fileURLToPath(new URL('../', import.meta.url));
const dist = join(project, 'dist');
const sqlDir = join(project, 'build', 'd1');
const readJson = async file => JSON.parse(await readFile(join(project, file), 'utf8'));
const log = message => console.log(`${((Date.now() - started) / 1000).toFixed(1).padStart(5)}s  ${message}`);

// Static assets ------------------------------------------------------------------------

await rm(dist, { recursive: true, force: true });
await mkdir(join(dist, 'api'), { recursive: true });
await cp(join(project, 'src', 'assets'), join(dist, 'assets'), { recursive: true });
await Promise.all([
  ...Object.entries(horizonLayers()).map(([name, svg]) => writeFile(join(dist, 'assets', `horizon-${name}.svg`), svg)),
  ...['publications.jsonl.gz', 'publications.schema.json', 'publication-institutions.json', 'publications-manifest.json'].map(file =>
    copyFile(join(project, 'data', file), join(dist, 'api', file))),
]);
await buildCommons(dist);
log('Wrote static assets and commons projections to dist/');

// Load ------------------------------------------------------------------------

const [manifest, map, seed, software, labs, datasets, recordLinks] = await Promise.all([
  readJson('data/publications-manifest.json'), readJson('src/county-map.json'), readJson('src/records.json'),
  readJson('data/software-listings.json'), readJson('data/lab-listings.json'), readJson('data/dataset-listings.json'),
  readJson('data/record-links.json'),
]);
const institutions = await loadInstitutions(join(project, 'data/publication-institutions.json'));
const publications = await loadPublications(join(project, 'data/publications.jsonl.gz'), institutions);
if (publications.length !== manifest.records) throw new Error(`Archive has ${publications.length} records; manifest says ${manifest.records}`);
const studies = await loadStudies(join(project, 'data/clinical-studies.jsonl.gz'), institutions, seed);
const curated = adaptListings([...seed, ...software, ...labs, ...datasets], institutions).filter(item => item.group !== 'study');
const listings = [...curated, ...studies];
const all = [...publications, ...listings];
if (new Set(all.map(item => item.id)).size !== all.length) throw new Error('Duplicate directory record ID');
const links = attachRecordLinks(all, recordLinks);
log(`Linked ${number(links.internal)} local pairs and ${number(links.external)} source records`);
log(`Loaded ${number(publications.length)} publications, ${number(studies.length)} studies and ${number(curated.length)} curated listings`);

// Site-wide figures -------------------------------------------------------------

const stats = profile(publications, institutions, { limit: 16 });
const allStats = profile(all, institutions);
const familyCounts = new Map(allStats.roots);
const unitCounts = new Map(allStats.units);
const roots = Object.values(institutions).filter(item => !item.parent).map(item => item.id);
const families = roots.filter(id => familyCounts.get(id)).sort((a, b) => familyCounts.get(b) - familyCounts.get(a) || a.localeCompare(b));
const curatedCounts = Object.fromEntries(Object.keys(kinds).filter(id => id !== 'publication')
  .map(id => [id, listings.filter(item => item.group === id).length]));
const chartRange = { from: manifest.first_index_coverage_from.slice(0, 7), to: manifest.first_index_coverage_through.slice(0, 7) };
const inRange = new Set(monthRange(chartRange.from, chartRange.to));
const published = all.filter(item => item.date && item.date <= catalogDate).sort(byNewest);
const year = catalogDate.slice(0, 4);
const combos = countyCombinations(all);
const countyTotals = Object.fromEntries(allStats.counties);

const groups = { institution: new Map(), topic: new Map(), county: new Map() };
const add = (facet, key, item) => {
  if (!groups[facet].has(key)) groups[facet].set(key, []);
  groups[facet].get(key).push(item);
};
for (const item of all) {
  for (const id of item.institutions) add('institution', id, item);
  for (const id of item.topics ?? [item.topic]) add('topic', id, item);
  for (const id of item.counties) add('county', id, item);
}
const matrixFamilies = stats.roots.slice(0, 9).map(([id]) => id);
const topicShares = Object.keys(topics).map(id => {
  const list = (groups.topic.get(id) ?? []).filter(item => item.counties.length);
  return { id, share: list.filter(item => item.counties.length > 1).length / (list.length || 1) };
}).sort((a, b) => b.share - a.share);

const site = {
  edition: catalogDate,
  total: all.length,
  publicationCount: publications.length,
  stats: packProfile(stats),
  families,
  familyCounts: [...familyCounts],
  unitCounts: [...unitCounts],
  familyCount: families.length,
  unitCount: [...unitCounts.keys()].filter(id => institutions[id].parent).length,
  venueCount: new Set(publications.map(item => item.venue).filter(Boolean)).size,
  curatedCounts,
  countyTotals,
  combos: [...combos],
  chartRange,
  chartMonths: inRange.size,
  outsideRange: publications.filter(item => !inRange.has(monthKey(item.date))).length,
  coverage: chartRange,
  latest: published.slice(0, 80).map(card),
  yearTerms: profile(publications.filter(item => item.date?.startsWith(year)), institutions, { limit: 14 }).terms,
  manifest,
  mapSource: map.source,
};
const connections = {
  families: matrixFamilies,
  matrix: [...familyPairs(publications, institutions, matrixFamilies)],
  topicShares,
  bridging: published.filter(item => item.counties.length === 3).slice(0, 10).map(card),
};

// Facet counts for the unfiltered search page, which would otherwise scan
// every row on each visit.
function tally(list, pick, limit) {
  const counts = new Map();
  for (const item of list) for (const value of [pick(item)].flat()) if (value !== null && value !== undefined) counts.set(value, (counts.get(value) ?? 0) + 1);
  const rows = [...counts].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
  return limit ? rows.slice(0, limit) : rows;
}
const facetYears = ['2026', '2025', '2024', '2023'];
const facetsAll = {
  total: all.length,
  formats: tally(all, item => item.format),
  topics: tally(all, item => item.topics ?? [item.topic]),
  counties: countyIds.map(id => [id, all.filter(item => item.counties.includes(id)).length]),
  multi: all.filter(item => item.counties.length > 1).length,
  years: tally(all, item => (facetYears.includes(item.date?.slice(0, 4)) ? item.date.slice(0, 4) : 'earlier')),
  open: all.filter(item => item.openAccess).length,
  verified: all.filter(item => item.verified).length,
  institutions: tally(all, item => item.institutions, 40),
  venues: tally(all, item => item.venue ?? item.publisher ?? null, 6),
  terms: tally(all, item => item.terms, 40),
};

const summaries = new Map([
  ['site', site],
  ['institutions', institutions],
  ['connections', connections],
  ['facets:all', facetsAll],
  ['profile:publications', packProfile(stats)],
]);
for (const id of Object.keys(institutions)) summaries.set(`profile:institution:${id}`, packProfile(profile(groups.institution.get(id) ?? [], institutions)));
for (const id of Object.keys(topics)) summaries.set(`profile:topic:${id}`, packProfile(profile(groups.topic.get(id) ?? [], institutions)));
for (const id of Object.keys(counties)) summaries.set(`profile:county:${id}`, packProfile(profile(groups.county.get(id) ?? [], institutions)));
log(`Computed ${summaries.size} summaries`);

// Related research ----------------------------------------------------------------

const related = similarity(publications);
const primaryOf = item => specificInstitutions(item.institutions, institutions).sort((a, b) => (unitCounts.get(a) ?? 0) - (unitCounts.get(b) ?? 0))[0];
const lanes = new Map();
publications.forEach((item, index) => {
  const key = `${primaryOf(item)}|${item.topic}`;
  if (!lanes.has(key)) lanes.set(key, []);
  lanes.get(key).push(index);
});
for (const lane of lanes.values()) lane.sort((a, b) => byNewest(publications[a], publications[b]));
log('Computed similar research');

// SQL -------------------------------------------------------------------------------

const sql = value => {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'boolean') return value ? '1' : '0';
  return `'${String(value).replace(/'/g, "''")}'`;
};
const files = [];
let buffer = [];
let bufferSize = 0;
let fileIndex = 0;
async function flushFile() {
  if (!buffer.length) return;
  const name = `${String(fileIndex++).padStart(3, '0')}.sql`;
  await writeFile(join(sqlDir, name), buffer.join('\n') + '\n');
  files.push(name);
  buffer = [];
  bufferSize = 0;
}
async function statement(text) {
  buffer.push(text);
  bufferSize += text.length;
  if (bufferSize > 30_000_000) await flushFile();
}
// D1 caps a single statement at 100 KB, so rows are inserted in small batches.
async function insertRows(table, columns, rows) {
  const head = `INSERT INTO ${table} (${columns.join(', ')}) VALUES `;
  const headSize = Buffer.byteLength(head);
  let batch = [];
  let size = headSize;
  for (const row of rows) {
    const tuple = `(${row.map(sql).join(',')})`;
    const tupleSize = Buffer.byteLength(tuple);
    if (tupleSize + headSize > 99_000) throw new Error(`Row too large for one D1 statement in ${table}`);
    if (batch.length && size + tupleSize > 90_000) {
      await statement(`${head}${batch.join(',')};`);
      batch = [];
      size = headSize;
    }
    batch.push(tuple);
    size += tupleSize + 1;
  }
  if (batch.length) await statement(`${head}${batch.join(',')};`);
}

await rm(sqlDir, { recursive: true, force: true });
await mkdir(sqlDir, { recursive: true });
await statement([
  "INSERT INTO works_fts(works_fts) VALUES('delete-all');",
  'DELETE FROM work_terms;', 'DELETE FROM work_topics;', 'DELETE FROM work_institutions;', 'DELETE FROM works;', 'DELETE FROM summaries;',
].join('\n'));

const rowId = new Map(all.map((item, index) => [item, index + 1]));
const indexOf = new Map(publications.map((item, index) => [item, index]));
function* workRows() {
  for (const item of all) {
    let relatedJson = null;
    if (!item.curated) {
      const index = indexOf.get(item);
      const similar = related[index];
      const skip = new Set([index, ...similar]);
      const more = (lanes.get(`${primaryOf(item)}|${item.topic}`) ?? []).filter(other => !skip.has(other)).slice(0, 4);
      relatedJson = JSON.stringify({ similar: similar.map(other => other + 1), more: more.map(other => other + 1) });
    } else if (item.related?.length) {
      relatedJson = JSON.stringify({ curated: item.related });
    }
    yield [
      rowId.get(item), item.id, item.slug, workPath(item), item.group, item.format, item.topic, item.title, item.date ?? null, item.date?.slice(0, 4) ?? null,
      item.venue ?? item.publisher ?? null, item.openAccess ? 1 : 0, item.verified ? 1 : 0, item.retracted ? 1 : 0,
      item.counties.reduce((mask, county) => mask | (1 << countyIds.indexOf(county)), 0), item.counties.length,
      item.added ?? firstCatalogDate, item.checked ?? item.added ?? firstCatalogDate,
      JSON.stringify(card(item)), JSON.stringify(item), relatedJson,
    ];
  }
}
await insertRows('works', ['id', 'key', 'slug', 'path', 'grp', 'format', 'topic', 'title', 'date', 'year', 'venue', 'oa', 'verified', 'retracted',
  'county_mask', 'county_count', 'added', 'checked', 'card', 'doc', 'related'], workRows());
await insertRows('work_institutions', ['institution', 'work_id'], all.flatMap(item => item.institutions.map(id => [id, rowId.get(item)])));
await insertRows('work_topics', ['topic', 'work_id'], all.flatMap(item => (item.topics ?? [item.topic]).map(id => [id, rowId.get(item)])));
await insertRows('work_terms', ['term', 'work_id'], all.flatMap(item => [...new Set(item.terms)].map(term => [term, rowId.get(item)])));
await insertRows('works_fts', ['rowid', 'title', 'terms', 'venue', 'people', 'places'], all.map(item => [
  rowId.get(item),
  item.title,
  [item.identifier, ...item.terms, ...(item.study?.conditions ?? [])].filter(Boolean).join(' · '),
  item.venue ?? item.publisher ?? '',
  [...(item.authors ?? []).map(author => author.name), item.study?.reportedLeadSponsor].filter(Boolean).join(' · '),
  [...item.institutions.flatMap(id => [institutions[id].name, institutions[id].short]), ...item.counties.flatMap(id => [`${counties[id].name} County`, counties[id].city])].join(' · '),
]));
// Summaries can exceed one statement, so each is stored in ordered parts.
await insertRows('summaries', ['key', 'json'], [...summaries].flatMap(([key, value]) => {
  const text = JSON.stringify(value);
  const parts = [];
  for (let start = 0, part = 0; start < text.length; start += 60_000, part++) parts.push([`${key}#${String(part).padStart(3, '0')}`, text.slice(start, start + 60_000)]);
  return parts;
}));
await flushFile();
await writeFile(join(sqlDir, 'manifest.json'), JSON.stringify({ edition: catalogDate, works: all.length, files }, null, 2) + '\n');
log(`Wrote ${files.length} D1 load files to build/d1/`);
