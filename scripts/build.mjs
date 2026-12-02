import { createHash } from 'node:crypto';
import { copyFile, cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { catalogDate, counties, formats, kinds, topics } from '../src/catalog.mjs';
import { countyMap, horizonLayers, monthRange, number, triangleFigure } from '../src/charts.mjs';
import {
  adaptListings, byNewest, countyCombinations, countyIds, familyPairs, loadInstitutions, loadPublications, monthKey, profile, similarity,
} from '../src/data.mjs';
import {
  connectionsPage, curatedKindPage, curatedRecord, escape, facetPath, formatDate, home, institutionPage, institutionsIndex, newPage,
  profilePage, prose, publicationRecord, publicationsPage, searchPage, searchUrl, specificInstitutions, workPath, worksPath,
} from '../src/render.mjs';

const started = Date.now();
const project = fileURLToPath(new URL('../', import.meta.url));
const out = join(project, 'dist');
const readJson = async file => JSON.parse(await readFile(join(project, file), 'utf8'));
const log = message => console.log(`${((Date.now() - started) / 1000).toFixed(1).padStart(5)}s  ${message}`);

// Load ------------------------------------------------------------------------

const [manifest, map, seed] = await Promise.all([
  readJson('data/publications-manifest.json'), readJson('src/county-map.json'), readJson('src/records.json'),
]);
const institutions = await loadInstitutions(join(project, 'data/publication-institutions.json'));
const publications = await loadPublications(join(project, 'data/publications.jsonl.gz'), institutions);
if (publications.length !== manifest.records) throw new Error(`Archive has ${publications.length} records; manifest says ${manifest.records}`);
const curated = adaptListings(seed, institutions);
const all = [...publications, ...curated];
log(`Loaded ${number(publications.length)} publications and ${curated.length} curated listings`);

const byId = new Map(publications.map(item => [item.id, item]));
const curatedById = new Map(curated.map(item => [item.id, item]));
const stats = profile(publications, institutions, { limit: 16 });
const allStats = profile(all, institutions);
const familyCounts = new Map(allStats.roots);
const unitCounts = new Map(allStats.units);
const roots = Object.values(institutions).filter(item => !item.parent).map(item => item.id);
const families = roots.filter(id => familyCounts.get(id)).sort((a, b) => familyCounts.get(b) - familyCounts.get(a) || a.localeCompare(b));
const curatedCounts = Object.fromEntries(Object.keys(kinds).map(id => [id, curated.filter(item => item.group === id).length]));
const chartRange = { from: manifest.first_index_coverage_from.slice(0, 7), to: manifest.first_index_coverage_through.slice(0, 7) };
const inRange = new Set(monthRange(chartRange.from, chartRange.to));
const outsideRange = publications.filter(item => !inRange.has(monthKey(item.date))).length;
const published = [...publications].filter(item => item.date && item.date <= catalogDate).sort(byNewest);
const year = catalogDate.slice(0, 4);
const yearTerms = profile(publications.filter(item => item.date?.startsWith(year)), institutions, { limit: 14 }).terms;
const combos = countyCombinations(all);
const countyTotals = Object.fromEntries(allStats.counties);
const triangle = triangleFigure({
  totals: countyTotals,
  combos,
  countyPath: id => facetPath('county', id),
  pairPath: (a, b) => searchUrl({ county: [a, b] }),
  allPath: searchUrl({ county: countyIds }),
});

const ctx = {
  institutions, byId, curatedById, stats, total: all.length, publicationCount: publications.length,
  families, familyCounts, unitCounts, familyCount: families.length,
  unitCount: [...unitCounts.keys()].filter(id => institutions[id].parent).length,
  venueCount: new Set(publications.map(item => item.venue).filter(Boolean)).size,
  curatedCounts, countyTotals, chartRange, chartMonths: inRange.size, outsideRange, latest: published, yearTerms, triangle,
  coverage: { from: manifest.first_index_coverage_from.slice(0, 7), to: manifest.first_index_coverage_through.slice(0, 7) },
};

// Pages -----------------------------------------------------------------------

const html = new Map();
html.set('/', home(ctx, map));
html.set(worksPath, searchPage(ctx, published.slice(0, 25)));
html.set('/discover/new/', newPage(ctx, published.slice(0, 80)));
html.set('/discover/publications/', publicationsPage(ctx, stats));
for (const group of ['project', 'study', 'dataset', 'regional-data']) {
  html.set(kinds[group].path, curatedKindPage(ctx, group, curated.filter(item => item.group === group).sort(byNewest)));
}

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
for (const id of Object.keys(institutions)) {
  html.set(facetPath('institution', id), institutionPage(ctx, id, profile(groups.institution.get(id) ?? [], institutions)));
}
for (const [id, topic] of Object.entries(topics)) {
  html.set(facetPath('topic', id), profilePage(ctx, {
    path: facetPath('topic', id), section: 'topics', crumbs: '<a href="/">Directory</a><span aria-hidden="true">/</span><span>Topics</span>',
    kicker: 'Topic', title: topic.name, intro: escape(topic.blurb), prof: profile(groups.topic.get(id) ?? [], institutions), filter: { topic: id }, showTopics: false,
  }));
}
for (const [id, county] of Object.entries(counties)) {
  const prof = profile(groups.county.get(id) ?? [], institutions);
  const local = families.filter(family => institutions[family].counties.includes(id));
  const rows = countyIds.map(other => ({ id: other, name: counties[other].name, path: facetPath('county', other), count: countyTotals[other] }));
  html.set(facetPath('county', id), profilePage(ctx, {
    path: facetPath('county', id), section: 'county', crumbs: '<a href="/">Directory</a><span aria-hidden="true">/</span><span>Counties</span>',
    kicker: county.place, title: `${county.name} County`,
    intro: `Works with an author affiliation, site, or sponsor in ${county.name} County. ${local.length} institutions on record have a site here.`,
    prof, filter: { county: id }, map: countyMap(map, rows, { highlight: id }),
  }));
}
html.set('/discover/institutions/', institutionsIndex(ctx));

const matrixFamilies = families.slice(0, 9);
const shares = Object.keys(topics).map(id => {
  const list = (groups.topic.get(id) ?? []).filter(item => item.counties.length);
  return { id, share: list.filter(item => item.counties.length > 1).length / (list.length || 1) };
}).sort((a, b) => b.share - a.share);
html.set('/discover/connections/', connectionsPage(ctx, {
  matrix: familyPairs(all, institutions, matrixFamilies), families: matrixFamilies,
  bridging: published.filter(item => item.counties.length === 3).slice(0, 10), topicShares: shares,
}));

const manifestRows = [
  ['Records', number(manifest.records)], ['Distinct works', number(manifest.distinct_works)],
  ['Preprint and published pairs', number(manifest.explicit_version_pairs)],
  ['First indexed', `${formatDate(manifest.first_index_coverage_from)} – ${formatDate(manifest.first_index_coverage_through)}`],
  ['Audit sample per yearly cohort', number(manifest.independent_audit_sample_per_cohort)],
  ['SHA-256 (compressed)', `<code>${manifest.sha256_compressed}</code>`],
];
html.set('/discover/data/', prose(ctx, '/discover/data/', 'Downloads and API', 'Download the Triangle Desk publication archive and catalog data.', `
  <p class="lede">Everything on this site is built from open files. Download them, check them, and reuse them under their licenses.</p>
  <ul class="download-list">
    <li><a href="/api/publications.jsonl.gz">Publication archive</a><span>${number(manifest.records)} records · gzip-compressed JSON Lines · one work per line</span></li>
    <li><a href="/api/publications.schema.json">Record schema</a><span>JSON Schema for each archive line</span></li>
    <li><a href="/api/publication-institutions.json">Institution reference</a><span>${number(Object.keys(institutions).length)} institutions with parents, ROR IDs, and sourced sites</span></li>
    <li><a href="/api/publications-manifest.json">Archive manifest</a><span>Counts per yearly cohort and SHA-256 checksums</span></li>
    <li><a href="/api/catalog.json">Catalog summary</a><span>Counts by topic, format, institution, and county, plus the curated listings</span></li>
    <li><a href="/discover/updates.xml">Atom feed</a><span>The 100 most recently published works</span></li>
  </ul>
  <h2>Archive manifest</h2>
  <dl class="facts">${manifestRows.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
  <h2>Search index</h2>
  <p>The search page loads a compact index from <code>/api/search/</code>, split by publication year so the newest works are searchable first. It is built from the archive with each edition and is not a stable API.</p>
  <h2>Regional data</h2>
  <p>Public datasets covering the three counties are listed under <a href="${kinds['regional-data'].path}">Regional datasets</a>.</p>`, 'data'));

html.set('/discover/methodology/', prose(ctx, '/discover/methodology/', 'About The Triangle Desk', 'Scope, sources, and methods for the Triangle research directory.', `
  <p class="lede">The Triangle Desk indexes health research connected to Raleigh, Durham, Chapel Hill, and Research Triangle Park, covering Orange, Durham, and Wake counties.</p>
  <h2>What is included</h2>
  <ul>
    <li><strong>Publications</strong> first indexed by Europe PMC from ${formatDate(manifest.first_index_coverage_from)} through ${formatDate(manifest.first_index_coverage_through)}, where an author affiliation names a Triangle institution. Each yearly cohort was audited with an independent sample of ${manifest.independent_audit_sample_per_cohort} records.</li>
    <li><strong>Software projects</strong> link to their code and have a Triangle institutional connection.</li>
    <li><strong>Clinical studies</strong> link to ClinicalTrials.gov and have a local sponsor or participating site.</li>
    <li><strong>Datasets</strong> link to the repository that holds them. Regional datasets cover at least one of the three counties.</li>
  </ul>
  <h2 id="labels">Verified and Listed</h2>
  <p><strong>Verified</strong> works have an author affiliation that names an institution with a sourced site in Orange, Durham, or Wake County, so they count toward that county. <strong>Listed</strong> works name a Triangle institution but no county-level site could be confirmed for that affiliation. They appear in search and on institution pages, but not in county counts.</p>
  <h2>Counting</h2>
  <p>A work can belong to several institutions, topics, and counties, so totals across a list add up to more than the number of works. Institution counts include works credited to their schools, centers, and sites. Cross-county works are tied to two or more counties through their authors’ affiliations.</p>
  <h2>Topics and subjects</h2>
  <p>Each publication has one topic assigned in the archive. Subject headings are the Medical Subject Headings and keywords on the Europe PMC record. Profiles leave out general headings such as age groups, sex, and study design.</p>
  <h2>Dates</h2>
  <p>Publication dates keep their original precision: a day, a month, or a year. Monthly charts use works with at least a month. Some journal issues carry dates later than the catalog edition.</p>
  <h2>Sources and credits</h2>
  <p>Bibliographic data comes from <a href="https://europepmc.org/">Europe PMC</a>. County boundaries are from the U.S. Census Bureau’s <a href="${escape(map.source)}">2024 cartographic boundary files</a>. The record schema is adapted from <a href="https://thevalleydesk.org/">The Valley Desk</a> under its MIT license. Type is set in Source Serif 4 and Public Sans under the SIL Open Font License.</p>
  <p>See something wrong? <a href="https://github.com/ajhcs/thetriangledesk/issues/new">Open an issue</a>.</p>`));

html.set('/404.html', prose(ctx, '/404.html', 'Page not found', 'The requested page could not be found.', `
  <p class="lede">The link may be old or mistyped.</p>
  <p><a class="button primary" href="${worksPath}">Search the catalog</a></p>`));

// Redirects for listings and facets that moved when the archive arrived.
const redirects = {
  '/discover/listing/diffractive-acoustic-tomography/': 'doi:10.1038/s41467-025-56435-3',
  '/discover/listing/physical-activity-heart-failure/': 'doi:10.1001/jamacardio.2023.5692',
  '/discover/listing/hip-exoskeleton-weight/': 'doi:10.1016/j.jbiomech.2023.111552',
  '/discover/listing/exercise-treatment-knee-osteoarthritis/': 'doi:10.1016/j.ocarto.2025.100691',
};
const redirectPaths = {
  '/discover/institution/durham-public-health/': facetPath('institution', 'durham-county-public-health'),
  '/discover/institution/orange-health/': facetPath('institution', 'orange-county-health-department'),
  '/discover/topic/cardiovascular/': facetPath('topic', 'disease-research'),
  '/discover/topic/cancer/': facetPath('topic', 'disease-research'),
  '/discover/topic/osteoarthritis/': facetPath('topic', 'disease-research'),
  '/discover/topic/research-methods/': facetPath('topic', 'research-data'),
  '/discover/topic/digital-health/': facetPath('topic', 'clinical-care'),
  '/discover/topic/community-health/': facetPath('topic', 'public-health'),
};
for (const [from, id] of Object.entries(redirects)) redirectPaths[from] = workPath(byId.get(id));
const redirectPage = to => `<!doctype html><meta charset="utf-8"><title>Moved</title><link rel="canonical" href="${to}"><meta http-equiv="refresh" content="0; url=${to}"><p>This page moved to <a href="${to}">${to}</a>.</p>\n`;
for (const [from, to] of Object.entries(redirectPaths)) html.set(from, redirectPage(to));

for (const item of curated) html.set(workPath(item), curatedRecord(item, ctx));
log(`Rendered ${number(html.size)} directory pages`);

// Output ----------------------------------------------------------------------

await rm(out, { recursive: true, force: true });
async function emit(path, content) {
  const target = join(out, path.endsWith('/') ? `${path}index.html` : path);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, target.endsWith('.html') ? content.replace(/\n\s+/g, '\n').replace(/>\n</g, '><') : content);
}
await Promise.all(Array.from(html, ([path, content]) => emit(path, content)));

// Publication pages are rendered and written in batches to bound memory.
const related = similarity(publications);
log('Computed similar research');
const primaryOf = item => specificInstitutions(item.institutions, institutions).sort((a, b) => (unitCounts.get(a) ?? 0) - (unitCounts.get(b) ?? 0))[0];
const lanes = new Map();
publications.forEach((item, index) => {
  const key = `${primaryOf(item)}|${item.topic}`;
  if (!lanes.has(key)) lanes.set(key, []);
  lanes.get(key).push(index);
});
for (const lane of lanes.values()) lane.sort((a, b) => byNewest(publications[a], publications[b]));
let written = 0;
for (let start = 0; start < publications.length; start += 1000) {
  await Promise.all(publications.slice(start, start + 1000).map((item, offset) => {
    const index = start + offset;
    const similar = related[index].map(other => publications[other]);
    const skip = new Set([index, ...related[index]]);
    const more = (lanes.get(`${primaryOf(item)}|${item.topic}`) ?? []).filter(other => !skip.has(other)).slice(0, 4).map(other => publications[other]);
    written++;
    return emit(workPath(item), publicationRecord(item, ctx, similar, more));
  }));
}
log(`Wrote ${number(written)} publication pages`);

// Search index: one dictionary file and one shard per publication year.
const dictionary = list => {
  const index = new Map(list.map((value, position) => [value, position]));
  return { list, index };
};
const termFrequency = new Map();
for (const item of all) for (const term of item.terms) termFrequency.set(term, (termFrequency.get(term) ?? 0) + 1);
const dictionaries = {
  formats: dictionary(Object.keys(formats)),
  topics: dictionary(Object.keys(topics)),
  institutions: dictionary(Object.keys(institutions)),
  venues: dictionary([...new Set(all.map(item => item.venue ?? item.publisher).filter(Boolean))].sort()),
  terms: dictionary([...termFrequency].filter(([, count]) => count >= 2).sort((a, b) => b[1] - a[1]).map(([term]) => term)),
};
const shardOf = item => {
  const yearOf = item.date?.slice(0, 4);
  return !item.curated && yearOf >= '2023' && yearOf <= year ? yearOf : 'other';
};
const shardNames = [...new Set(['2026', '2025', '2024', '2023', 'other'])];
const shards = Object.fromEntries(shardNames.map(name => [name, []]));
for (const item of [...all].sort(byNewest)) {
  const flags = (item.openAccess ? 1 : 0) | (item.verified ? 2 : 0) | (item.retracted ? 4 : 0);
  const mask = item.counties.reduce((sum, id) => sum | (1 << countyIds.indexOf(id)), 0);
  shards[shardOf(item)].push([
    item.curated ? item.slug : item.slug,
    item.title,
    item.date ?? '',
    dictionaries.formats.index.get(item.format),
    dictionaries.topics.index.get(item.topic),
    dictionaries.venues.index.get(item.venue ?? item.publisher) ?? -1,
    item.institutions.map(id => dictionaries.institutions.index.get(id)),
    mask,
    flags,
    item.terms.map(term => dictionaries.terms.index.get(term)).filter(value => value !== undefined),
    (item.authors ?? []).filter(author => author.regional).map(author => author.name).join('; '),
    item.curated ? item.topics.map(id => dictionaries.topics.index.get(id)) : 0,
  ]);
}
const version = createHash('sha256').update(`${catalogDate}:${all.length}:${manifest.sha256_compressed}`).digest('hex').slice(0, 10);
const meta = {
  version, edition: catalogDate, total: all.length,
  shards: shardNames.map(name => ({ name, file: `/api/search/${name}.${version}.json`, count: shards[name].length })),
  counties: countyIds.map(id => [id, counties[id].name]),
  formats: Object.entries(formats).map(([id, item]) => [id, item.name, item.plural, item.group]),
  groups: Object.entries(kinds).map(([id, item]) => [id, item.name]),
  topics: Object.entries(topics).map(([id, item]) => [id, item.name]),
  institutions: Object.keys(institutions).map(id => {
    const item = institutions[id];
    return [id, item.name, item.short, item.root, item.ancestors];
  }),
  venues: dictionaries.venues.list,
  terms: dictionaries.terms.list,
};
await Promise.all([
  emit('/api/search/meta.json', JSON.stringify(meta)),
  ...shardNames.map(name => emit(`/api/search/${name}.${version}.json`, JSON.stringify(shards[name]))),
]);
log('Wrote search index');

// Feed, catalog summary, downloads, and assets.
function entryId(id) {
  const uuid = createHash('sha256').update(`the-triangle-desk:${id}`).digest('hex').slice(0, 32);
  return `urn:uuid:${uuid.slice(0, 8)}-${uuid.slice(8, 12)}-8${uuid.slice(13, 16)}-8${uuid.slice(17, 20)}-${uuid.slice(20)}`;
}
const updated = `${catalogDate}T00:00:00Z`;
const feedItems = published.slice(0, 100);
const feed = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>The Triangle Desk</title>
  <subtitle>Health research from Raleigh, Durham, Chapel Hill, and Research Triangle Park</subtitle>
  <id>${entryId('feed')}</id>
  <updated>${updated}</updated>
  <author><name>The Triangle Desk</name></author>
  <link href="/discover/updates.xml" rel="self"/>
  <link href="/"/>
  ${feedItems.map(item => `<entry><title>${escape(item.title)}</title><id>${entryId(item.id)}</id><updated>${updated}</updated>${item.date?.length === 10 ? `<published>${item.date}T00:00:00Z</published>` : ''}<link href="${workPath(item)}"/><category term="${item.format}"/><summary>${escape([formats[item.format].name, item.venue, formatDate(item.date)].filter(Boolean).join(' · '))}</summary></entry>`).join('\n  ')}
</feed>\n`;
const summary = {
  updated: catalogDate,
  total: all.length,
  counts: {
    format: Object.fromEntries(allStats.formats),
    topic: Object.fromEntries(allStats.topics),
    county: countyTotals,
    institution: Object.fromEntries(allStats.units),
    countyCombination: Object.fromEntries(combos),
  },
  downloads: { publications: '/api/publications.jsonl.gz', schema: '/api/publications.schema.json', institutions: '/api/publication-institutions.json', manifest: '/api/publications-manifest.json' },
  counties, topics, kinds, formats,
  records: seed,
};
const horizon = horizonLayers();
await Promise.all([
  emit('/discover/updates.xml', feed),
  emit('/api/catalog.json', JSON.stringify(summary, null, 2) + '\n'),
  ...['publications.jsonl.gz', 'publications.schema.json', 'publication-institutions.json', 'publications-manifest.json'].map(async file => {
    await mkdir(join(out, 'api'), { recursive: true });
    await copyFile(join(project, 'data', file), join(out, 'api', file));
  }),
  cp(join(project, 'src', 'assets'), join(out, 'assets'), { recursive: true }),
]);
await Promise.all(Object.entries(horizon).map(([name, svg]) => emit(`/assets/horizon-${name}.svg`, svg)));
log(`Built ${number(html.size + written)} pages from ${number(all.length)} works`);
