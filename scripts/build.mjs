import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { catalogDate, counties, institutions, kinds, topics } from '../src/catalog.mjs';
import { escape, facetPath, home, listing, prose, record, recordPath, worksPath } from '../src/render.mjs';

const project = fileURLToPath(new URL('../', import.meta.url));
const out = join(project, 'dist');
const readSource = async file => JSON.parse(await readFile(join(project, 'src', file), 'utf8'));

const [sourceRecords, map] = await Promise.all([readSource('records.json'), readSource('county-map.json')]);
const counts = {
  kind: Object.fromEntries(Object.keys(kinds).map(id => [id, 0])),
  institution: Object.fromEntries(Object.keys(institutions).map(id => [id, 0])),
  topic: Object.fromEntries(Object.keys(topics).map(id => [id, 0])),
  county: Object.fromEntries(Object.keys(counties).map(id => [id, 0])),
};

function assert(ok, message) {
  if (!ok) throw new Error(message);
}

const ids = new Set(sourceRecords.map(item => item.id));
assert(ids.size === sourceRecords.length, 'Record IDs must be unique');
const records = sourceRecords.map(item => {
  assert(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.id), `Invalid record ID: ${item.id}`);
  assert(Object.hasOwn(kinds, item.kind) && item.title && item.publisher, `Missing record metadata: ${item.id}`);
  assert(new URL(item.source).protocol === 'https:', `Invalid source: ${item.id}`);
  assert(!item.evidence || new URL(item.evidence).protocol === 'https:', `Invalid evidence: ${item.id}`);
  assert(!item.date || (/^\d{4}(?:-\d{2}-\d{2})?$/.test(item.date) && !Number.isNaN(Date.parse(item.date))), `Invalid date: ${item.id}`);
  assert(item.related?.every(id => ids.has(id) && id !== item.id) ?? true, `Invalid related record: ${item.id}`);
  assert(item.institutions?.length && item.institutions.every(id => Object.hasOwn(institutions, id)), `Missing institution: ${item.id}`);
  assert(item.topics?.length && item.topics.every(id => Object.hasOwn(topics, id)), `Missing topic: ${item.id}`);
  const localCounties = item.coverage ?? item.institutions.map(id => institutions[id].county).filter(Boolean);
  assert(localCounties.length && localCounties.every(id => Object.hasOwn(counties, id)), `Missing county: ${item.id}`);
  const uniqueCounties = [...new Set(localCounties)];
  const fields = { kind: [item.kind], institution: item.institutions, topic: item.topics, county: uniqueCounties };
  for (const [field, values] of Object.entries(fields)) {
    for (const value of new Set(values)) counts[field][value]++;
  }
  return { ...item, counties: uniqueCounties };
});

const snapshot = { updated: catalogDate, counts, counties, institutions, kinds, topics, records };
const byId = new Map(records.map(item => [item.id, item]));
const sequence = [...records].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || a.title.localeCompare(b.title));
const editionLabel = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(catalogDate));
const html = new Map([['/', home(snapshot, map)]]);
html.set(worksPath, listing({ path: worksPath, title: 'Search research', records, searchable: true }));
html.set('/discover/new/', listing({
  path: '/discover/new/',
  title: 'What’s new',
  intro: `Catalog edition published ${editionLabel}. Listings are ordered by the date on their source record, when available.`,
  records: sequence,
}));

for (const [id, kind] of Object.entries(kinds)) {
  html.set(kind.path, listing({ path: kind.path, title: kind.name, facet: { kind: id }, records: sequence.filter(item => item.kind === id) }));
}
for (const [id, county] of Object.entries(counties)) {
  const path = facetPath('county', id);
  html.set(path, listing({ path, title: `${county.name} County`, intro: county.place, facet: { county: id }, records: sequence.filter(item => item.counties.includes(id)) }));
}
for (const [id, institution] of Object.entries(institutions)) {
  const path = facetPath('institution', id);
  html.set(path, listing({ path, title: institution.name, website: institution.url, facet: { institution: id }, records: sequence.filter(item => item.institutions.includes(id)) }));
}
for (const [id, name] of Object.entries(topics)) {
  const path = facetPath('topic', id);
  const matching = sequence.filter(item => item.topics.includes(id));
  if (matching.length) html.set(path, listing({ path, title: name, facet: { topic: id }, records: matching }));
}
for (const item of records) html.set(recordPath(item.id), record(item, byId));

html.set('/discover/data/', prose('/discover/data/', 'Data', 'Research datasets and public data for the Triangle.', `
  <p>Find datasets from Triangle research groups and public health data covering Wake, Durham, and Orange counties.</p>
  <ul class="data-links">
    <li><a href="${kinds.dataset.path}">Research datasets</a> <span>${counts.kind.dataset} ${counts.kind.dataset === 1 ? 'listing' : 'listings'}</span></li>
    <li><a href="${kinds['regional-data'].path}">Regional datasets</a> <span>${counts.kind['regional-data']} listings</span></li>
  </ul>
  <p><a href="/api/catalog.json">Download the catalog as JSON</a></p>`));

const mapSource = escape(map.source);
html.set('/discover/methodology/', prose('/discover/methodology/', 'About The Triangle Desk', 'Scope and sources for the Triangle research directory.', `
  <p>The Triangle Desk indexes health research connected to Raleigh, Durham, Chapel Hill, and Research Triangle Park. This first catalog covers Wake, Durham, and Orange counties.</p>
  <h2>How listings enter the catalog</h2>
  <ul>
    <li>Publications have a Triangle author affiliation in the publisher or PubMed record.</li>
    <li>Software projects link to their code and have a Triangle institutional connection.</li>
    <li>Clinical studies link to ClinicalTrials.gov and have a local sponsor or participating site.</li>
    <li>Research datasets link to the repository. Regional datasets link to the public agency or organization responsible for the data and cover at least one of the three counties.</li>
  </ul>
  <p>Counts describe this curated catalog. A listing may appear under several institutions, topics, or counties. County pages group research by local institutional connections and regional datasets by coverage. The county map uses <a href="${mapSource}">U.S. Census Bureau boundaries</a>.</p>
  <h2 id="data">Data and API</h2>
  <p><a href="/api/catalog.json">Catalog JSON</a> contains records, source URLs, and counts by type, topic, institution, and county. The <a href="/discover/updates.xml">Atom feed</a> lists the current catalog entries. The catalog is updated when a new edition is built.</p>`));
html.set('/404.html', prose('/404.html', 'Page not found', 'The requested page could not be found.', `
  <p><a href="/">Return to The Triangle Desk</a> or <a href="${worksPath}">search the catalog</a>.</p>`));

async function emit(path, content) {
  const target = join(out, path.endsWith('/') ? `${path}index.html` : path);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, content);
}

function entryId(id) {
  const uuid = createHash('sha256').update(`the-triangle-desk:${id}`).digest('hex').slice(0, 32);
  return `urn:uuid:${uuid.slice(0, 8)}-${uuid.slice(8, 12)}-8${uuid.slice(13, 16)}-8${uuid.slice(17, 20)}-${uuid.slice(20)}`;
}
const updated = `${catalogDate}T00:00:00Z`;
const feed = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>The Triangle Desk</title>
  <id>${entryId('feed')}</id>
  <updated>${updated}</updated>
  <author><name>The Triangle Desk</name></author>
  <link href="/discover/updates.xml" rel="self"/>
  <link href="/"/>
  ${sequence.map(item => `<entry><title>${escape(item.title)}</title><id>${entryId(item.id)}</id><updated>${updated}</updated><link href="${recordPath(item.id)}"/><category term="${item.kind}"/></entry>`).join('\n  ')}
</feed>\n`;

await Promise.all([
  ...Array.from(html, ([path, content]) => emit(path, content)),
  emit('/api/catalog.json', JSON.stringify(snapshot, null, 2) + '\n'),
  emit('/discover/updates.xml', feed),
  cp(join(project, 'src', 'assets'), join(out, 'assets'), { recursive: true }),
]);
console.log(`Built ${html.size} pages with ${records.length} source-linked listings.`);
