import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';
import { catalogDate, counties, formats, generalTerms, localInstitutions, shortNames, topicByName, topics } from './catalog.mjs';

export const countyIds = Object.keys(counties);
const countyByName = Object.fromEntries(Object.entries(counties).map(([id, county]) => [county.name, id]));

function assert(ok, message) {
  if (!ok) throw new Error(message);
}

// Institutions ------------------------------------------------------------

export async function loadInstitutions(file) {
  const reference = JSON.parse(await readFile(file, 'utf8'));
  const institutions = {};
  for (const item of reference) {
    const siteCounties = [...new Set(item.sites.map(site => countyByName[site.county]).filter(Boolean))];
    institutions[item.id] = {
      id: item.id,
      name: item.name,
      short: shortNames[item.id] ?? item.name,
      kind: item.kind,
      parent: item.parent,
      homepage: item.homepage,
      ror: item.ror,
      sites: item.sites,
      counties: siteCounties,
      county: siteCounties[0] ?? null,
    };
  }
  for (const [id, item] of Object.entries(localInstitutions)) {
    institutions[id] = { id, name: item.name, short: item.name, kind: item.kind, parent: null, homepage: item.homepage, ror: null, sites: [], counties: [item.county], county: item.county };
  }
  for (const item of Object.values(institutions)) {
    assert(!item.parent || institutions[item.parent], `Unknown parent institution: ${item.parent}`);
    let root = item;
    const chain = [];
    while (root.parent) {
      root = institutions[root.parent];
      chain.push(root.id);
      assert(chain.length < 12, `Institution cycle at ${item.id}`);
    }
    item.root = root.id;
    item.ancestors = chain;
  }
  for (const item of Object.values(institutions)) {
    item.children = Object.values(institutions).filter(other => other.parent === item.id).map(other => other.id);
  }
  return institutions;
}

// Publications ------------------------------------------------------------

const slugs = new Set();
function slugFor(id) {
  let slug = id.toLowerCase().replace(/^doi:/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (slug.length > 80) slug = slug.slice(0, 72).replace(/-+$/, '');
  if (slugs.has(slug)) slug = `${slug}-${createHash('sha256').update(id).digest('hex').slice(0, 6)}`;
  slugs.add(slug);
  return slug;
}

// PubMed titles end in a period that reads oddly in headings.
const cleanTitle = title => title.replace(/(?<![.\s][A-Za-z]|\.\.)\.$/, '').trim();

export async function loadPublications(file, institutions) {
  const records = [];
  const lines = createInterface({ input: createReadStream(file).pipe(createGunzip()), crlfDelay: Infinity });
  for await (const line of lines) {
    if (!line.trim()) continue;
    const raw = JSON.parse(line);
    assert(raw.url.startsWith('https://') && raw.source.startsWith('https://'), `Invalid link: ${raw.id}`);
    assert(Object.hasOwn(formats, raw.type), `Unknown type ${raw.type}: ${raw.id}`);
    assert(Object.hasOwn(topicByName, raw.topic), `Unknown topic ${raw.topic}: ${raw.id}`);
    for (const id of raw.institutions) assert(institutions[id], `Unknown institution ${id}: ${raw.id}`);
    records.push({
      id: raw.id,
      slug: slugFor(raw.id),
      group: 'publication',
      format: raw.type,
      title: cleanTitle(raw.title),
      date: raw.published,
      venue: raw.venue,
      doi: raw.doi,
      pmid: raw.pmid,
      pmcid: raw.pmcid,
      arxiv: raw.arxiv,
      url: raw.url,
      authors: raw.authors,
      authorCount: raw.author_count,
      institutions: raw.institutions,
      counties: countyIds.filter(id => raw.counties.includes(counties[id].name)),
      topic: topicByName[raw.topic],
      terms: raw.terms,
      verified: raw.label === 'Verified',
      connection: raw.connection,
      source: raw.source,
      openAccess: raw.open_access,
      preprintOf: raw.preprint_of,
      publishedAs: raw.published_as,
      retracted: raw.retracted,
      added: raw.added,
      checked: raw.checked,
    });
  }
  return records;
}

// Curated listings use the original seed shape and keep their URLs.
export function adaptListings(items, institutions) {
  const ids = new Set(items.map(item => item.id));
  assert(ids.size === items.length, 'Record IDs must be unique');
  return items.map(item => {
    assert(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.id), `Invalid record ID: ${item.id}`);
    assert(Object.hasOwn(formats, item.kind) || item.kind === 'publication', `Unknown kind: ${item.id}`);
    assert(item.title && item.publisher, `Missing record metadata: ${item.id}`);
    assert(new URL(item.source).protocol === 'https:', `Invalid source: ${item.id}`);
    assert(!item.evidence || new URL(item.evidence).protocol === 'https:', `Invalid evidence: ${item.id}`);
    assert(!item.fileEvidence || new URL(item.fileEvidence).protocol === 'https:', `Invalid file evidence: ${item.id}`);
    assert(item.affiliations?.every(association => item.institutions.includes(association.institution) &&
      typeof association.role === 'string' && association.role && new URL(association.evidence).protocol === 'https:') ?? true, `Invalid affiliation: ${item.id}`);
    assert(!item.date || (/^\d{4}(?:-\d{2}-\d{2})?$/.test(item.date) && !Number.isNaN(Date.parse(item.date))), `Invalid date: ${item.id}`);
    assert(item.related?.every(id => ids.has(id) && id !== item.id) ?? true, `Invalid related record: ${item.id}`);
    assert(item.institutions?.length && item.institutions.every(id => institutions[id]), `Missing institution: ${item.id}`);
    assert(item.topics?.length && item.topics.every(id => Object.hasOwn(topics, id)), `Missing topic: ${item.id}`);
    const local = item.coverage ?? item.institutions.map(id => institutions[id].county).filter(Boolean);
    const documentedWithoutCounty = item.kind === 'dataset' && item.coverage?.length === 0 && item.evidence;
    assert((local.length || documentedWithoutCounty) && local.every(id => Object.hasOwn(counties, id)), `Missing county: ${item.id}`);
    const format = item.kind === 'publication' ? 'article' : item.kind;
    return {
      ...item,
      slug: `~${item.id}`,
      curated: true,
      group: formats[format].group,
      format,
      topic: item.topics[0],
      counties: countyIds.filter(id => local.includes(id)),
      verified: true,
      terms: [],
      venue: null,
    };
  });
}

// Profiles ----------------------------------------------------------------

export const monthKey = date => (date && date.length >= 7 ? date.slice(0, 7) : null);
export const byNewest = (a, b) => (b.date ?? '').localeCompare(a.date ?? '') || a.title.localeCompare(b.title);

function top(counter, limit) {
  return [...counter].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))).slice(0, limit);
}
function bump(counter, key, amount = 1) {
  counter.set(key, (counter.get(key) ?? 0) + amount);
}

export function profile(records, institutions, { limit = 12 } = {}) {
  const months = new Map();
  const formatsSeen = new Map();
  const topicCounts = new Map();
  const countyCounts = new Map();
  const roots = new Map();
  const units = new Map();
  const terms = new Map();
  const venues = new Map();
  const years = new Map();
  let open = 0;
  let verified = 0;
  let multiCounty = 0;
  for (const item of records) {
    const month = monthKey(item.date);
    if (month) bump(months, month);
    if (item.date) bump(years, item.date.slice(0, 4));
    bump(formatsSeen, item.format);
    bump(topicCounts, item.topic);
    for (const county of item.counties) bump(countyCounts, county);
    if (item.counties.length > 1) multiCounty++;
    const seenRoots = new Set(item.institutions.map(id => institutions[id].root));
    for (const root of seenRoots) bump(roots, root);
    for (const id of item.institutions) bump(units, id);
    for (const term of item.terms) if (!generalTerms.has(term)) bump(terms, term);
    if (item.venue) bump(venues, item.venue);
    if (item.openAccess) open++;
    if (item.verified) verified++;
  }
  return {
    count: records.length,
    months,
    years,
    open,
    verified,
    multiCounty,
    formats: top(formatsSeen, 20),
    topics: top(topicCounts, 20),
    counties: countyIds.map(id => [id, countyCounts.get(id) ?? 0]),
    roots: top(roots, 200),
    units: top(units, 400),
    terms: top(terms, limit * 2),
    venues: top(venues, limit),
    latest: records.filter(item => !item.date || item.date <= catalogDate).sort(byNewest).slice(0, 8),
  };
}

// The three-county figure counts each work once by the exact set of
// counties connected to it. Works without a county connection are left out.
export function countyCombinations(records) {
  const combos = new Map();
  for (const item of records) {
    if (!item.counties.length) continue;
    bump(combos, item.counties.join('+'));
  }
  return combos;
}

// Co-authorship between institution families (top-level institutions).
export function familyPairs(records, institutions, families) {
  const pairs = new Map();
  const index = new Set(families);
  for (const item of records) {
    const seen = [...new Set(item.institutions.map(id => institutions[id].root))].filter(id => index.has(id)).sort();
    for (let i = 0; i < seen.length; i++) for (let j = i + 1; j < seen.length; j++) bump(pairs, `${seen[i]}|${seen[j]}`);
  }
  return pairs;
}

// Similar research ---------------------------------------------------------

const stopwords = new Set(('a an and are as at be between by for from in into is its of on or than that the their these this '
  + 'those to under use used using via was were what when which while with within without among across after before during '
  + 'over study studies analysis associated association among patients patient effect effects based new among case report '
  + 'review systematic trial randomized clinical outcomes outcome role impact evaluation versus vs north carolina '
  + 'measuring measure measures measurement clinically important development validation item items instrument novel '
  + 'approach approaches insights implications findings results evidence perspective perspectives update current').split(' '));

function titleTokens(title) {
  return [...new Set(title.toLowerCase().normalize('NFKD').replace(/\p{Mark}/gu, '').split(/[^a-z0-9]+/)
    .filter(word => word.length > 3 && !stopwords.has(word) && !/^\d+$/.test(word)))];
}

export function similarity(records, { perRecord = 5, maxDf = 900 } = {}) {
  const featureIds = new Map();
  const features = records.map(item => {
    const list = [];
    for (const term of item.terms) if (!generalTerms.has(term)) list.push([`t:${term}`, 1]);
    for (const word of titleTokens(item.title)) list.push([`w:${word}`, 0.7]);
    return list.map(([key, weight]) => {
      let id = featureIds.get(key);
      if (id === undefined) { id = featureIds.size; featureIds.set(key, id); }
      return [id, weight];
    });
  });
  const df = new Uint32Array(featureIds.size);
  for (const list of features) for (const [id] of list) df[id]++;
  const postings = Array.from({ length: featureIds.size }, () => []);
  features.forEach((list, index) => { for (const [id] of list) if (df[id] > 1 && df[id] <= maxDf) postings[id].push(index); });
  const n = records.length;
  const idf = Float64Array.from(df, count => Math.log(n / (count || 1)));
  const scores = new Float64Array(n);
  const touched = new Int32Array(n);
  const related = new Array(n);
  for (let index = 0; index < n; index++) {
    let size = 0;
    for (const [id, weight] of features[index]) {
      const list = postings[id];
      if (!list.length) continue;
      const amount = idf[id] * weight;
      for (const other of list) {
        if (other === index) continue;
        if (scores[other] === 0) touched[size++] = other;
        scores[other] += amount;
      }
    }
    const topic = records[index].topic;
    const best = [];
    for (let k = 0; k < size; k++) {
      const other = touched[k];
      const score = scores[other] + (records[other].topic === topic ? 0.5 : 0);
      scores[other] = 0;
      if (score < 6) continue;
      if (best.length < perRecord || score > best[best.length - 1][1]) {
        best.push([other, score]);
        best.sort((a, b) => b[1] - a[1] || (records[b[0]].date ?? '').localeCompare(records[a[0]].date ?? ''));
        if (best.length > perRecord) best.pop();
      }
    }
    related[index] = best.map(([other]) => other);
  }
  return related;
}
