import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';
import { counties, topics } from './catalog.mjs';

const countyIds = Object.keys(counties);
const countyByName = Object.fromEntries(countyIds.map(id => [counties[id].name, id]));
const nctId = /^NCT[0-9]{8}$/;
const safeId = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const studyTypes = new Set(['INTERVENTIONAL', 'OBSERVATIONAL', 'EXPANDED_ACCESS']);
const siteBases = new Set(['official-facility', 'single-county-zcta', 'triangle-multi-county-zcta', 'publisher-facility', 'publisher-corroborated-registry-facility']);

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function date(value, field, id) {
  if (value == null) return null;
  assert(/^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) &&
    new Date(value).toISOString().startsWith(value), `Invalid study ${field}: ${id}`);
  return value;
}

function sourceUrl(value, id) {
  if (value == null) return null;
  assert(typeof value === 'string' && new URL(value).protocol === 'https:', `Invalid study evidence URL: ${id}`);
  return value;
}

function knownInstitution(id, institutions) {
  return id && Object.hasOwn(institutions, id) ? id : null;
}

function site(raw, id, institutions) {
  const county = countyByName[raw.county] ?? null;
  assert(typeof raw.facility === 'string' && raw.facility && siteBases.has(raw.county_basis), `Invalid study site: ${id}`);
  assert(raw.county == null || county, `Unknown study site county: ${id}`);
  assert((raw.county_basis === 'triangle-multi-county-zcta') === (county === null), `Inconsistent study site county: ${id}`);
  return {
    facility: raw.facility,
    city: raw.city ?? null,
    state: raw.state ?? null,
    zip: raw.zip ?? null,
    county,
    status: raw.status ?? null,
    institution: knownInstitution(raw.institution, institutions),
    countyBasis: raw.county_basis,
    countyEvidence: sourceUrl(raw.county_evidence_url, id),
    cityEvidence: sourceUrl(raw.city_evidence_url, id),
    siteEvidence: sourceUrl(raw.site_evidence_url, id),
    candidateCountyFips: raw.candidate_county_fips ?? [],
    mode: raw.site_mode ?? null,
    modeEvidence: sourceUrl(raw.site_mode_evidence_url, id),
  };
}

function leadSponsor(raw, id, institutions) {
  if (!raw) return null;
  const county = countyByName[raw.county] ?? null;
  assert(raw.county == null || county, `Unknown study sponsor county: ${id}`);
  assert(typeof raw.registry_name === 'string' && raw.registry_name && raw.source, `Invalid study sponsor: ${id}`);
  return {
    name: raw.registry_name,
    institution: knownInstitution(raw.institution, institutions),
    county,
    evidence: sourceUrl(raw.source, id),
  };
}

function adaptStudy(raw, seed, institutions) {
  const identifier = raw.id;
  const source = `https://clinicaltrials.gov/study/${identifier}`;
  const evidence = `https://clinicaltrials.gov/api/v2/studies/${identifier}`;
  assert(nctId.test(identifier) && raw.source === source && raw.evidence_url === evidence, `Invalid study identity: ${identifier}`);
  assert(typeof raw.title === 'string' && raw.title.trim(), `Missing study title: ${identifier}`);
  assert(raw.study_type == null || studyTypes.has(raw.study_type), `Unknown study type: ${identifier}`);

  const id = seed?.id ?? identifier.toLowerCase();
  const studyTopics = seed?.topics ?? ['research-data'];
  assert(safeId.test(id), `Invalid study listing ID: ${id}`);
  assert(studyTopics.length && studyTopics.every(topic => Object.hasOwn(topics, topic)), `Invalid study topics: ${id}`);

  const sites = raw.sites.map(rawSite => site(rawSite, identifier, institutions));
  const publisherSites = (raw.publisher_sites ?? []).map(rawSite => site(rawSite, identifier, institutions));
  const regionOnlySites = raw.region_only_sites.map(rawSite => site(rawSite, identifier, institutions));
  const sponsor = leadSponsor(raw.triangle_lead_sponsor, identifier, institutions);
  const namedSites = [...sites, ...publisherSites];
  const siteCounties = new Set(namedSites.map(location => location.county));
  assert(sites.every(location => location.county) && publisherSites.every(location => location.county && location.siteEvidence) &&
    regionOnlySites.every(location => !location.county), `Invalid study site grouping: ${identifier}`);
  assert(raw.counties.length === siteCounties.size && raw.counties.every(name => siteCounties.has(countyByName[name])),
    `Inconsistent study counties: ${identifier}`);
  assert(siteCounties.size || regionOnlySites.length || sponsor, `Missing Triangle study evidence: ${identifier}`);

  return {
    id,
    slug: seed?.slug ?? `~${id}`,
    kind: 'study',
    group: 'study',
    format: 'study',
    curated: true,
    title: raw.title,
    source,
    evidence,
    publisher: 'ClinicalTrials.gov',
    date: date(raw.first_posted, 'first posted date', identifier),
    ...(raw.added && { added: date(raw.added, 'directory added date', identifier) }),
    ...(raw.checked && { checked: date(raw.checked, 'directory checked date', identifier) }),
    identifier,
    institutions: [...new Set([...namedSites.map(location => location.institution), sponsor?.institution].filter(Boolean))].sort(),
    counties: countyIds.filter(county => siteCounties.has(county)),
    topics: studyTopics,
    topic: studyTopics[0],
    verified: true,
    terms: [],
    venue: null,
    ...(seed?.related && { related: seed.related }),
    study: {
      officialTitle: raw.official_title ?? null,
      type: raw.study_type ?? null,
      overallStatus: raw.overall_status ?? null,
      lastUpdated: date(raw.last_updated, 'last updated date', identifier),
      phases: raw.phases,
      conditions: raw.conditions,
      reportedLeadSponsor: raw.lead_sponsor ?? null,
      leadSponsor: sponsor,
      sites,
      publisherSites,
      regionOnlySites,
      references: raw.references,
    },
  };
}

export async function loadStudies(file, institutions, seed = []) {
  const studySeeds = seed.filter(item => item.kind === 'study');
  const byIdentifier = new Map(studySeeds.map(item => [item.identifier, item]));
  assert(byIdentifier.size === studySeeds.length, 'Duplicate seed study identifier');

  const input = createReadStream(file);
  const unzipped = createGunzip();
  input.on('error', error => unzipped.destroy(error));
  const lines = createInterface({ input: input.pipe(unzipped), crlfDelay: Infinity });
  const records = [];
  const identifiers = new Set();
  const ids = new Set();
  try {
    for await (const line of lines) {
      if (!line.trim()) continue;
      const raw = JSON.parse(line);
      const record = adaptStudy(raw, byIdentifier.get(raw.id), institutions);
      assert(!identifiers.has(record.identifier) && !ids.has(record.id), `Duplicate study: ${record.identifier}`);
      identifiers.add(record.identifier);
      ids.add(record.id);
      records.push(record);
    }
  } finally {
    lines.close();
    input.destroy();
    unzipped.destroy();
  }
  assert(records.length, 'Clinical study archive is empty');
  for (const item of studySeeds) assert(identifiers.has(item.identifier), `Missing seeded study: ${item.identifier}`);
  return records;
}
