export const recordLinkTypes = {
  study_code: ['publication', 'project', 'Study code', 'Publication using this study code'],
  example_code: ['publication', 'project', 'Sample code', 'Publication providing this sample code'],
  study_tutorial: ['publication', 'project', 'Study tutorial', 'Publication providing this tutorial'],
  paper_documented_software: ['publication', 'project', 'Software documented by this paper', 'Publication documenting this software'],
  challenge_code_library: ['publication', 'project', 'Challenge code library', 'Publication describing this challenge'],
  uses_software: ['publication', 'project', 'Software used in the study', 'Publication using this software'],
  study_data: ['publication', 'dataset', 'Study dataset', 'Publication linked by this study dataset'],
  describes_dataset: ['publication', 'dataset', 'Dataset described by this paper', 'Publication describing this dataset'],
  uses_dataset: ['publication', 'dataset', 'Dataset reused in the study', 'Publication reusing this dataset'],
  dataset_repository_cites: ['dataset', 'publication', 'Publication cited by the repository', 'Dataset whose repository cites this publication'],
  dataset_deposit: ['publication', 'dataset', 'Dataset deposited by the study', 'Publication reporting this deposit'],
  dataset_availability: ['publication', 'dataset', 'Dataset identified in the publication', 'Publication identifying this dataset'],
  study_results: ['study', 'publication', 'Results publication listed by the registry', 'Study whose registry lists this publication as results'],
  registry_data_package: ['study', 'dataset', 'Data package listed by the registry', 'Study whose registry lists this data package'],
  repository_data_package: ['study', 'dataset', 'Study dataset documented by the repository', 'Study identified by the repository'],
  published_version: ['publication', 'publication', 'Published version', 'Preprint'],
};

export const recordLinkEvidenceTypes = {
  publication: 'Publication evidence',
  repository: 'Repository evidence',
  registry: 'Registry evidence',
  destination: 'Destination record',
};

const stableKey = /^[a-z][a-z0-9-]*:[^\s|]+$/;

export function httpsRecordUrl(value) {
  if (typeof value !== 'string' || !value.startsWith('https://') || /[\s\\]/.test(value)) return false;
  try {
    const url = new URL(value);
    return Boolean(url.hostname && !url.username && !url.password);
  } catch {
    return false;
  }
}

function assert(ok, message) {
  if (!ok) throw new Error(message);
}

function key(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function githubSlug(value) {
  if (!httpsRecordUrl(value)) return '';
  const { hostname, pathname } = new URL(value);
  const match = /^\/([\w.-]+)\/([\w.-]+)\/?$/.exec(pathname);
  return hostname === 'github.com' && match ? `${match[1]}/${match[2].replace(/\.git$/i, '')}`.toLowerCase() : '';
}

function scopedKey(group, value) {
  return `${group}|${key(value)}`;
}

function datasetKey(value) {
  const id = key(value).replace(/^https:\/\/doi\.org\//, '');
  if (/^10\.\d{4,9}\//.test(id)) return `doi:${id}`;
  if (/^gse\d+$/.test(id)) return `geo:${id}`;
  if (/^prj(?:na|eb|db)\d+$/.test(id)) return `bioproject:${id}`;
  if (/^phs\d+$/.test(id)) return `dbgap:${id}`;
  if (/^pxd\d+$/.test(id)) return `pride:${id}`;
  if (/^hlb\d{8}[a-z]$/.test(id)) return `biolincc:${id}`;
  return id;
}

function buildIndex(records) {
  const primary = new Map();
  const aliases = new Map();
  function add(index, item, value) {
    if (!key(value)) return;
    const lookup = scopedKey(item.group, value);
    if (!index.has(lookup)) index.set(lookup, item);
    else if (index.get(lookup) !== item) index.set(lookup, null);
  }
  for (const item of records) {
    add(primary, item, item.id);
    if (item.group === 'publication') {
      if (item.doi) add(primary, item, `doi:${item.doi}`);
      if (item.pmid) add(primary, item, `pmid:${item.pmid}`);
      if (item.identifier) add(aliases, item, datasetKey(item.identifier));
    } else if (item.group === 'dataset') {
      add(primary, item, datasetKey(item.canonicalKey || item.identifier));
      if (item.canonicalKey && item.identifier) add(aliases, item, datasetKey(item.identifier));
      for (const alias of item.aliases ?? []) add(aliases, item, datasetKey(alias));
    } else if (item.group === 'project') {
      if (item.githubId) add(primary, item, `github:${item.githubId}`);
      const slug = githubSlug(item.source);
      if (slug) add(primary, item, `github-slug:${slug}`);
    } else if (item.group === 'study' && /^nct\d{8}$/i.test(item.identifier ?? '')) {
      add(primary, item, `nct:${item.identifier}`);
    }
  }
  return function find(group, value, destination) {
    const lookup = scopedKey(group, value);
    if (primary.has(lookup)) return primary.get(lookup);
    if (aliases.has(lookup)) return aliases.get(lookup);
    if (group === 'project') {
      const slug = githubSlug(destination?.url);
      if (slug) return primary.get(scopedKey(group, `github-slug:${slug}`));
    }
    return undefined;
  };
}

function ref(group, key, item, destination) {
  if (item) {
    const route = item.curated ? `listing/${item.id}` : `publication/${item.slug}`;
    return { id: item.id, key, group, title: item.title, href: `/discover/${route}/` };
  }
  assert(destination?.title && httpsRecordUrl(destination.url), `Missing external record: ${key}`);
  return { key, group, title: destination.title, href: destination.url };
}

function registerVersion(edge, from, to, versions) {
  assert(from?.format === 'preprint' && !from.retracted && to && !to.retracted && to.format !== 'preprint',
    `Invalid publication versions: ${edge.from} -> ${edge.to}`);
  assert(!from.publishedAs || from.publishedAs === to.id, `Preprint has a different publication: ${edge.from}`);
  assert(!to.preprintOf || to.preprintOf === from.id, `Publication has a different preprint: ${edge.to}`);
  assert(!versions.has(from) && !versions.has(to), `Conflicting publication version edge: ${edge.from} -> ${edge.to}`);
  versions.set(from, { publishedAs: to.id });
  versions.set(to, { preprintOf: from.id });
}

export function attachRecordLinks(records, { checked, destinations, relationships }) {
  assert(/^\d{4}-\d{2}-\d{2}$/.test(checked) && !Number.isNaN(Date.parse(checked))
    && new Date(checked).toISOString().slice(0, 10) === checked && destinations && Array.isArray(relationships), 'Invalid record link data');
  const find = buildIndex(records);
  const seen = new Set();
  const linksByRecord = new Map();
  const versions = new Map();
  let internal = 0;
  let external = 0;
  function add(item, edge, direction, other) {
    if (!item) return;
    const links = linksByRecord.get(item) ?? [];
    links.push({ type: edge.type, direction, record: other, checked, evidence: edge.evidence });
    linksByRecord.set(item, links);
  }
  for (const edge of relationships) {
    const edgeKey = `${edge.type}|${edge.from}|${edge.to}`;
    assert(Object.hasOwn(recordLinkTypes, edge.type) && edge.from === key(edge.from) && edge.to === key(edge.to)
      && stableKey.test(edge.from) && stableKey.test(edge.to) && edge.from !== edge.to && !seen.has(edgeKey),
    `Invalid or duplicate record link: ${edgeKey}`);
    assert(Array.isArray(edge.evidence) && edge.evidence.length > 0 && edge.evidence.every(evidence =>
      Object.hasOwn(recordLinkEvidenceTypes, evidence.type) && httpsRecordUrl(evidence.url)), `Invalid evidence for ${edgeKey}`);
    seen.add(edgeKey);
    const [fromGroup, toGroup] = recordLinkTypes[edge.type];
    const fromDestination = destinations[edge.from];
    const toDestination = destinations[edge.to];
    const from = find(fromGroup, edge.from, fromDestination);
    const to = find(toGroup, edge.to, toDestination);
    assert(from || to, `No local record for ${edgeKey}`);
    assert(fromGroup !== 'publication' || from, `Missing publication: ${edge.from}`);
    assert(toGroup !== 'publication' || to, `Missing publication: ${edge.to}`);
    if (edge.type === 'published_version') registerVersion(edge, from, to, versions);
    if (from && to) internal += 1;
    else external += 1;
    add(from, edge, 'outgoing', ref(toGroup, edge.to, to, toDestination));
    add(to, edge, 'incoming', ref(fromGroup, edge.from, from, fromDestination));
  }
  for (const [item, links] of linksByRecord) item.links = links;
  for (const [item, fields] of versions) Object.assign(item, fields);
  return { relationships: relationships.length, internal, external, records: linksByRecord.size, versions: versions.size / 2 };
}
