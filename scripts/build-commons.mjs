import { buildHospitalFilings } from './build-hospital-filings.mjs';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync, gunzipSync } from 'node:zlib';

const root = fileURLToPath(new URL('../', import.meta.url));
const archive = join(root, 'data', 'commons');
const readJson = async path => JSON.parse(await readFile(path, 'utf8'));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

const counties = { '37063': 'Durham', '37135': 'Orange', '37183': 'Wake' };
const countyFips = name => Object.keys(counties).find(fips => counties[fips].toUpperCase() === name?.toUpperCase()) ?? null;
const identifier = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,80}$/;
const today = '2026-12-02';
const censusLink = 'https://www.census.gov/about/policies/open-gov.html';
const cdcLink = 'https://www.cdc.gov/Other/link.html';
const cdcNotice = 'Source: CDC PLACES, 2025 release. Estimates use BRFSS 2022 or 2023 and small-area estimation. Confidence limits are reported by CDC.';
const censusNotice = 'Source: U.S. Census Bureau, American Community Survey 2020–2024 5-year estimates. Margins of error are at the 90% confidence level. This product is not endorsed or certified by the U.S. Census Bureau.';
const cmsNotice = 'Source: Centers for Medicare & Medicaid Services. The fiscal dates and provider identification are those reported by CMS. Missing and suppressed values remain unavailable.';
const irsNotice = 'Source: IRS Tax Exempt Organization Search. Values are reported at the filing organization level. Schedule H hospital locations identify facilities covered by a return.';
const ncTerms = 'https://www.nc.gov/disclaimer-terms-use';

const sources = {
  'cdc-places-county': ['observations', cdcNotice, cdcLink],
  'cdc-places-tract': ['observations', cdcNotice, cdcLink],
  'cdc-places-zcta': ['observations', cdcNotice, cdcLink],
  'acs-b01003': ['observations', censusNotice, censusLink],
  'acs-b08201': ['observations', censusNotice, censusLink],
  'acs-b08301': ['observations', censusNotice, censusLink],
  'acs-b17001': ['observations', censusNotice, censusLink],
  'acs-b18101': ['observations', censusNotice, censusLink],
  'acs-b25070': ['observations', censusNotice, censusLink],
  'acs-b27010': ['observations', censusNotice, censusLink],
  'census-zcta-county': ['geographies', 'Source: U.S. Census Bureau 2020 geographic relationship files. A ZCTA may overlap multiple counties.', censusLink],
  'census-acs2024-county-boundaries': ['geographies', 'Source: U.S. Census Bureau TIGERweb, ACS 2024 vintage. This presentation is not endorsed by the U.S. Census Bureau.', censusLink],
  'cdc-atsdr-svi-2022': ['observations', 'Source: CDC/ATSDR Social Vulnerability Index 2022. Percentile rank is relative to either the state or the nation, on a scale from zero to one.', cdcLink],
  'usda-sram-2025': ['observations', 'Source: USDA Economic Research Service, 2025 SNAP-authorized Retailer Access Map. The three tables measure different geographic or distance characteristics.', 'https://www.ers.usda.gov/about-ers/policies-and-standards/website'],
  'hrsa-health-center-sites': ['places', 'Source: HRSA Bureau of Primary Health Care. Active, publicly addressed permanent and seasonal Health Center Program service sites. Includes both funded centers and look-alikes.', 'https://data.hrsa.gov/data/data-sources'],
  'cms-cost-reports-2022': ['finances', cmsNotice],
  'cms-cost-reports-2023': ['finances', cmsNotice],
  'cms-cost-reports-2024': ['finances', cmsNotice],
  'cms-provider-data-hospital-general-csv': ['places', 'Source: CMS Hospital General Information. Medicare-listed providers and addresses, identified by CMS Certification Number.'],
  'cms-provider-data-hospital-readmissions-csv': ['observations', 'Source: CMS Unplanned Hospital Visits. The reference dates, measure IDs and footnotes are retained for each reporting provider.'],
  'cms-provider-data-hospital-hai-csv': ['observations', 'Source: CMS Healthcare-Associated Infections. Measure components and source footnotes are retained.'],
  'irs-990-schedule-h-verified': ['finances', irsNotice, 'https://www.irs.gov/charities-non-profits/public-disclosure-datasets-and-downloads'],
  'nc-dhsr-state-license-hospitals': ['places', 'Source: NC Division of Health Service Regulation. Facility names, addresses, license identifiers and bed counts are reported by the state.', ncTerms],
  'nc-safety-net-sites': ['places', 'Source: NC DHHS Office of Rural Health, Safety Net Sites. The listing can overlap the HRSA program and county health department listings.', ncTerms],
  'nc-local-health-departments': ['places', 'Source: NC DHHS local health department service layer. Locations represent the state-listed department addresses.', ncTerms],
  'nc-overdose-download': ['observations', 'Source: NC Division of Public Health. County aggregate measures are reported in the source rate units. Preserve the source notes, period granularity and provisional markers.', ncTerms],
  'epa-water-service-areas': ['places', 'Source: U.S. EPA Public Water System Service Areas. These four utility records are name-based examples. Population served and polygons refer to service areas rather than county populations.'],
};
const held = {
  'county-health-rankings-2025': 'Publisher permission is required for commercial republication of the values.',
  'county-health-rankings-2026-supplement': 'Publisher permission is required for commercial republication of the values.',
  'durham-compass': 'The publisher provides a bulk download with field-specific sources and use terms.',
  'wake-food-inspections': 'The publisher provides the facility layer. The local review verified its record count.',
  'nc-onemap-medical-facilities': 'The local review verified its record count. Field and vintage checks are pending.',
  'nc-dhsr-hospital-survey': 'The publisher provides a legacy Access database and separate documentation.',
  'irs-990-index-2024': 'The index documents returns available directly from the IRS.',
  'irs-990-index-2025': 'The index documents returns available directly from the IRS.',
  'irs-990-index-2026': 'The index documents returns available directly from the IRS.',
};

async function stage(sourcePath) {
  const catalog = await readJson(join(sourcePath, 'source-catalog.json'));
  const receipts = await readJson(join(sourcePath, 'source-receipts.json'));
  const previous = await readJson(resolve(sourcePath, '../../triangle-desk-discovery-20261201/regional-data/sources.json')).catch(error => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  const sourceData = {};
  const registered = catalog.map(spec => {
    const id = spec.id;
    if (!identifier.test(id) || !spec.endpoint_verified) throw new Error(`Unverified source ${id}`);
    const qualified = sources[id];
    const receipt = receipts[id] ?? {};
    if (!qualified && !held[id]) throw new Error(`Review source before staging: ${id}`);
    if (qualified && (!spec.sample_path || !spec.sample_path.startsWith('samples/'))) throw new Error(`Missing reviewed sample for ${id}`);
    return {
      id, title: spec.title, publisher: spec.issuer, source: spec.publisher_page,
      endpoint: qualified ? spec.endpoint_query : null,
      kind: qualified?.[0] ?? 'link', coverage: spec.geography, join: spec.join_key,
      notice: qualified?.[1] ?? held[id], terms: qualified?.[2] ?? spec.publisher_terms,
      updated: receipt.modified ?? spec.source_last_modified ?? null,
      evidence_sha256: receipt.response_sha256 ?? null,
      status: qualified ? 'available' : 'source link',
    };
  });
  const existing = new Set(registered.map(item => item.source));
  const overlapping = new Set(['cdc-places:swc5-untb', 'cdc-places:cwsq-ngmh', 'atsdr-svi:2022-nc-tract', 'hrsa:hcsd',
    'cms:xubh-q36u', 'nc-dhsr:hospital-listing-by-county', 'nc-dph:overdose-epidemic-data', 'usda-ers:sram-2025']);
  for (const spec of previous) if (spec.status === 'source_supported' && !existing.has(spec.source_url) && !overlapping.has(spec.identifier)) {
    const id = spec.identifier.replace(/[^A-Za-z0-9_.-]/g, '-').toLowerCase();
    registered.push({
      id, title: spec.title, publisher: spec.institution, source: spec.source_url, endpoint: null,
      kind: 'link', coverage: spec.geography, join: spec.geographic_join_keys, notice: spec.limitations || spec.evidence,
      terms: null, updated: spec.date ?? null, evidence_sha256: null, status: 'source link',
    });
  }
  for (const spec of catalog) if (sources[spec.id]) {
    sourceData[spec.id] = await readJson(join(sourcePath, spec.sample_path));
  }
  sourceData['irs-crosswalk'] = await readJson(join(sourcePath, 'samples/irs-schedule-h-license-ccn-crosswalk.json'));
  const labels = await measureLabels(sourcePath);
  const payload = gzipSync(JSON.stringify({ edition: today, sources: registered, data: sourceData, labels }), { level: 9 });
  await mkdir(archive, { recursive: true });
  await writeFile(join(archive, 'source-slices.json.gz'), payload);
  await writeFile(join(archive, 'manifest.json'), JSON.stringify({
    edition: today, sha256: sha256(payload), sources: registered.length,
    retained_source_slices: Object.keys(sourceData).length,
  }, null, 2) + '\n');
}

async function measureLabels(sourcePath) {
  return readJson(join(sourcePath, 'measure-dictionaries.json'));
}

function value(input, sentinel = -Infinity) {
  if (input === null || input === undefined || String(input).trim() === '') return null;
  const num = Number(String(input).replaceAll(',', ''));
  return Number.isFinite(num) && num > sentinel ? num : null;
}
const date = input => {
  const [mm, dd, yyyy] = (input ?? '').split('/');
  return yyyy?.length === 4 ? `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}` : input || null;
};
const text = input => String(input ?? '').trim() || null;
const tractLabel = id => {
  const tract = id.slice(5);
  return `Tract ${Number(tract.slice(0, 4))}${tract.slice(4) === '00' ? '' : '.' + tract.slice(4)}`;
};

function buildGeographies(data) {
  const labels = Object.fromEntries(Object.entries(counties).map(([id, name]) => [`county:${id}`, {
    id, level: 'county', name: `${name} County`, counties: [id], vintage: 'ACS 2024',
  }]));
  for (const row of data['acs-b01003']) {
    const [, id] = row.GEO_ID.split('US');
    if (id.length === 11) {
      labels[`tract:${id}`] = { id, level: 'tract', name: tractLabel(id),
        counties: [id.slice(0, 5)], vintage: 'ACS 2024' };
    }
  }
  for (const row of data['census-zcta-county']) {
    const id = row.GEOID_ZCTA5_20;
    const label = labels[`zcta:${id}`] ??= { id, level: 'zcta', name: `ZCTA ${id}`, counties: [],
      other_counties: [], vintage: '2020', land_overlap: [] };
    const county = row.GEOID_COUNTY_20;
    (Object.hasOwn(counties, county) ? label.counties : label.other_counties).push(county);
    label.land_overlap.push({ county, name: row.NAMELSAD_COUNTY_20, square_metres: value(row.AREALAND_PART) });
  }
  return labels;
}

function addMeasure(groups, dataset, id, name, unit, row) {
  if (!identifier.test(id)) throw new Error(`Unsafe measure identifier: ${dataset}/${id}`);
  const measures = groups[dataset] ??= {};
  const entry = measures[id] ??= { id, title: name, unit, rows: [] };
  entry.rows.push(row);
}

function projectObservations(data, dictionaries) {
  const groups = {};
  for (const [dataset, input] of Object.entries(data)) {
    if (dataset.startsWith('cdc-places-')) {
      const level = dataset.slice('cdc-places-'.length);
      for (const row of input) addMeasure(groups, dataset, row.measureid, row.measure, row.data_value_unit, {
        level, geoid: row.locationid, period: row.year, type: row.data_value_type,
        value: value(row.data_value), lower: value(row.low_confidence_limit), upper: value(row.high_confidence_limit),
        interval: '95% confidence interval', footnote: text(row.datavaluefootnote ?? row.data_value_footnote), population: value(row.totalpopulation),
        population_adult: value(row.totalpop18plus),
      });
    }
    if (dataset.startsWith('acs-')) {
      for (const row of input) {
        const [prefix, geoid] = row.GEO_ID.split('US');
        const level = { '0500000': 'county', '1400000': 'tract', '860Z200': 'zcta' }[prefix];
        for (const [field, raw] of Object.entries(row)) {
          const match = /^(B\d{5})_E(\d{3})$/.exec(field);
          if (!match) continue;
          const [, table, line] = match;
          const id = `${table}_${line}E`;
          const label = dictionaries.acs?.[id];
          if (!label) throw new Error(`Missing publisher label for ${id}`);
          addMeasure(groups, dataset, id, label, ['B08201', 'B25070'].includes(table) ? 'households' : 'people', {
            level, geoid, period: '2020–2024', type: 'Estimate', value: value(raw, -100_000_000),
            margin_of_error: value(row[`${table}_M${line}`], -100_000_000), interval: '90% margin of error',
            source_field: field, ...(value(raw, -100_000_000) === null && raw ? { source_value: raw } : {}),
          });
        }
      }
    }
    if (dataset === 'cdc-atsdr-svi-2022') {
      const metrics = { Overall_SVI_Percentile: 'Overall social vulnerability', Theme1_Percentile: 'Socioeconomic status',
        Theme2_Percentile: 'Household characteristics', Theme3_Percentile: 'Racial and ethnic minority status',
        Theme4_Percentile: 'Housing type and transportation', E_TOTPOP: 'Estimated population' };
      for (const row of input) for (const [id, name] of Object.entries(metrics)) addMeasure(groups, dataset, id, name,
        id === 'E_TOTPOP' ? 'people' : 'percentile rank (0–1)', {
          level: row.GeoLevel, geoid: row.FIPS, period: String(row.ReleaseYear), type: `${row.Comparison === 'state' ? 'North Carolina' : 'National'} ${id === 'E_TOTPOP' ? 'comparison' : 'rank'}`,
          value: value(row[id], -999), ...(id === 'E_TOTPOP' ? { margin_of_error: value(row.M_TOTPOP, -999) } : {}),
        });
    }
    if (dataset === 'usda-sram-2025') {
      const ignored = new Set(['CensusTract20', 'State', 'County20', 'County24', 'normalized_geoid', 'source_member']);
      for (const row of input) for (const [id, raw] of Object.entries(row)) {
        if (ignored.has(id)) continue;
        const label = dictionaries.usda?.[id];
        if (!label) throw new Error(`Missing USDA dictionary entry for ${id}`);
        if (raw !== '' && value(raw) === null) continue;
        addMeasure(groups, dataset, id, label, 'source units', {
          level: 'tract', geoid: row.normalized_geoid, period: '2025 release', type: row.source_member.replace(/^SRAM | Data\.csv$/g, ''),
          value: value(raw), source_field: id,
        });
      }
    }
    if (dataset === 'nc-overdose-download') {
      for (const row of input) addMeasure(groups, dataset, row['Ind Id'], row.ind_selectname, 'publisher rate', {
        level: 'county', geoid: countyFips(row['Ind Place']), period: date(row['Ind Date Anchor']), type: row['Ind Date Span'],
        value: value(row['Ind Rate']), numerator: value(row['Ind Num']), denominator: value(row['Ind Denom']),
        projection_status: text(row['Is projected word']), footnote: text(row['Ind Obs Note']),
      });
    }
    if (/hospital-(readmissions|hai)-csv$/.test(dataset)) {
      for (const row of input) addMeasure(groups, dataset, row['Measure ID'], row['Measure Name'], 'publisher units', {
        level: 'facility', geoid: row['Facility ID'], geography_name: row['Facility Name'], county_fips: countyFips(row['County/Parish']),
        period: `${date(row['Start Date'])} – ${date(row['End Date'])}`, start: date(row['Start Date']), end: date(row['End Date']),
        type: 'CMS measure', value: value(row.Score), lower: value(row['Lower Estimate']), upper: value(row['Higher Estimate']),
        footnote: text(row.Footnote), suppressed: String(row.Footnote).split(/[,;]\s*/).some(code => ['1', '4'].includes(code)),
        comparison: text(row['Compared to National']),
      });
    }
  }
  return groups;
}

function projectPlaces(data) {
  return {
    'hrsa-health-center-sites': data['hrsa-health-center-sites'].map(row => ({
      id: row['BPHC Assigned Number'], name: row['Site Name'], category: row['Health Center Location Type Description'],
      setting: row['Health Center Service Delivery Site Location Setting Description'], organization: row['Health Center Name'],
      address: row['Site Address'], city: row['Site City'], state: row['Site State Abbreviation'], zip: row['Site Postal Code'],
      county_fips: row['State and County Federal Information Processing Standard Code'],
      latitude: value(row['Geocoding Artifact Address Primary Y Coordinate']),
      longitude: value(row['Geocoding Artifact Address Primary X Coordinate']),
      hours_per_week: value(row['Operating Hours per Week']), website: text(row['Site Web Address']),
    })),
    'cms-provider-data-hospital-general-csv': data['cms-provider-data-hospital-general-csv'].map(row => ({
      id: row['Facility ID'], name: row['Facility Name'], category: row['Hospital Type'], address: row.Address,
      city: row['City/Town'], state: row.State, zip: row['ZIP Code'], county_fips: countyFips(row['County/Parish']),
      ownership: row['Hospital Ownership'], emergency_services: row['Emergency Services'], rating: value(row['Hospital overall rating']),
    })),
    'nc-dhsr-state-license-hospitals': data['nc-dhsr-state-license-hospitals'].map(row => ({
      id: row['License #'], name: row['DBA Name'] || row['Name of Licensee Legal Name'], category: 'Hospital license',
      organization: row['Name of Licensee Legal Name'], address: row['Site Address'], city: row['Site City'],
      state: row['Site State'], zip: row['Site Zip'], county_fips: countyFips(row.County),
      provider_number: text(row['Provider Number']), general_beds: value(row['General Beds']),
      inpatient_rehabilitation_beds: value(row['Inpatient Rehabilitation Beds']), inpatient_hospice_beds: value(row['Inpatient Hospice Beds']),
      licensed_psychiatric_beds: value(row['Licensed Psych Total Beds']), source_expiry_date: text(row['Expiry Date']),
    })),
    'nc-safety-net-sites': data['nc-safety-net-sites'].map(row => ({
      id: 'nc-orh-' + sha256(JSON.stringify(row)).slice(0, 14), name: row['Site Name'], category: row['Site Type'],
      address: [row['Street Address'], row['Street Address 2']].filter(Boolean).join(', '), city: row.City,
      state: 'NC', zip: row['Zip Code'], county_fips: countyFips(row.County),
    })),
    'nc-local-health-departments': data['nc-local-health-departments'].map(({ attributes: row, geometry }) => ({
      id: String(row.OBJECTID), name: row.HEALTH_DEP, category: 'Local health department', address: row.ADDRESS,
      city: row.CITY, state: row.STATE, zip: row.ZIPCODE, county_fips: countyFips(row.COUNTY), website: row.Website,
      latitude: geometry.y, longitude: geometry.x,
    })),
    'epa-water-service-areas': data['epa-water-service-areas'].map(row => ({
      id: row.PWSID, name: row.PWS_Name, category: 'Public water system', state: 'NC',
      county_fips: null, population_served: row.Population_Served_Count, boundary_source: text(row.Data_Source),
    })),
  };
}

function projectFinances(data) {
  const output = {};
  const identity = new Set(['rpt_rec_num', 'Provider CCN', 'Hospital Name', 'Street Address', 'City',
    'State Code', 'Zip Code', 'County', 'Fiscal Year Begin Date', 'Fiscal Year End Date']);
  for (const [dataset, rows] of Object.entries(data)) if (dataset.startsWith('cms-cost-reports-')) {
    output[dataset] = rows.map(row => ({
      id: row.rpt_rec_num, identifier: row['Provider CCN'], name: row['Hospital Name'], county_fips: countyFips(row.County),
      kind: 'CMS cost report', start: date(row['Fiscal Year Begin Date']), end: date(row['Fiscal Year End Date']),
      source_record: row.rpt_rec_num, values: Object.fromEntries(Object.entries(row)
        .filter(([key]) => !identity.has(key)).map(([key, raw]) => [key, value(raw)])),
    }));
  }
  const entries = data['irs-990-schedule-h-verified'].returns;
  const facilities = data['irs-crosswalk'];
  output['irs-990-schedule-h-verified'] = entries.map(row => ({
    id: row.object_id, identifier: row.ein, name: row.filer, county_fips: null,
    kind: 'IRS Form 990', start: row.fiscal_start, end: row.fiscal_end, source_record: row.object_id,
    source_url: row.source_archive, source_member: row.source_member, source_xml_sha256: row.source_xml_sha256,
    irs_index_batch: row.irs_index_batch, facilities: facilities.filter(site => site.irs_object_id === row.object_id),
    values: Object.fromEntries([
      ...Object.entries(row.form_990).map(([field, raw]) => [`IRS990/${field}`, value(raw)]),
      ...Object.entries(row.schedule_h_amounts).map(([field, raw]) => [field, value(raw)]),
      ...Object.entries(row.schedule_h_groups).flatMap(([path, group]) =>
        Object.entries(group).map(([field, raw]) => [`${path}/${field}`, value(raw)])),
    ]),
  }));
  return output;
}

function countyPlot(boundaries) {
  const polygons = boundaries.features.flatMap(feature => {
    const groups = feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates;
    return groups.map(rings => ({ id: feature.properties.GEOID, rings }));
  });
  const extent = polygons.reduce((bounds, polygon) => {
    for (const ring of polygon.rings) for (const [x, y] of ring) {
      bounds.minX = Math.min(bounds.minX, x);
      bounds.maxX = Math.max(bounds.maxX, x);
      bounds.minY = Math.min(bounds.minY, y);
      bounds.maxY = Math.max(bounds.maxY, y);
    }
    return bounds;
  }, { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
  const padding = 18;
  const width = 520;
  const scaleX = (width - 2 * padding) / (extent.maxX - extent.minX);
  const scaleY = scaleX / Math.cos(((extent.maxY + extent.minY) / 2) * Math.PI / 180);
  const height = Math.ceil((extent.maxY - extent.minY) * scaleY + 2 * padding);
  const round = value => value.toFixed(1);
  const project = ([lon, lat]) => [
    round((lon - extent.minX) * scaleX + padding), round((extent.maxY - lat) * scaleY + padding),
  ];
  const labelPoints = { '37063': [-78.89, 36.09], '37135': [-79.14, 36.075], '37183': [-78.53, 35.83] };
  const shapes = polygons.map(({ id, rings }) => ({
    id,
    path: rings.map(ring => {
      const points = [];
      for (const coordinate of ring) {
        const xy = project(coordinate);
        const prev = points.at(-1);
        if (!prev || (Number(prev[0]) - Number(xy[0])) ** 2 + (Number(prev[1]) - Number(xy[1])) ** 2 >= 1.2) points.push(xy);
      }
      return points.length >= 3 ? 'M' + points.map(point => point.join(' ')).join('L') + 'Z' : '';
    }).join(''),
  }));
  return {
    width, height, padding, scaleX, scaleY, minX: extent.minX, maxY: extent.maxY, shapes,
    labels: Object.entries(labelPoints).map(([id, coordinates]) => ({ name: counties[id], coordinates: project(coordinates) })),
  };
}

export async function buildCommons(dist) {
  const [manifest, compressed] = await Promise.all([readJson(join(archive, 'manifest.json')), readFile(join(archive, 'source-slices.json.gz'))]);
  if (sha256(compressed) !== manifest.sha256) throw new Error('Regional data source archive checksum mismatch');
  const snapshot = JSON.parse(gunzipSync(compressed));
  if (snapshot.sources.length !== manifest.sources) throw new Error('Regional data source count mismatch');
  const directory = join(dist, '_commons');
  await rm(directory, { recursive: true, force: true });
  await mkdir(directory, { recursive: true });
  const write = async (name, payload) => {
    const json = JSON.stringify(payload);
    if (Buffer.byteLength(json) > 850_000) throw new Error(`Large commons shard ${name}`);
    await writeFile(join(directory, `${name}.json`), json + '\n');
  };
  const geographies = buildGeographies(snapshot.data);
  const observations = projectObservations(snapshot.data, snapshot.labels);
  const places = projectPlaces(snapshot.data);
  const finances = projectFinances(snapshot.data);
  const output = [];
  const measuresAcrossSources = [];
  for (const source of snapshot.sources) {
    const measures = observations[source.id];
    const coverage = {};
    let rows = 0;
    if (measures) {
      await mkdir(join(directory, source.id), { recursive: true });
      const measureIndex = [];
      for (const [id, measure] of Object.entries(measures)) {
        const complete = measure.rows.map(row => {
          const geo = geographies[`${row.level}:${row.geoid}`];
          if (!geo && row.level !== 'facility') throw new Error(`Unknown geography: ${row.level}:${row.geoid}`);
          return { ...row, geography_name: geo?.name ?? row.geography_name, county_fips: row.level === 'zcta' ? null : geo?.counties[0] ?? row.county_fips ?? null,
            county_fips_list: geo?.counties ?? (row.county_fips ? [row.county_fips] : []),
            ...(geo?.other_counties?.length ? { outside_region: true } : {}) };
        });
        const levels = [...new Set(measure.rows.map(row => row.level))];
        measureIndex.push({ id, title: measure.title, unit: measure.unit, rows: measure.rows.length, levels });
        for (const row of measure.rows) coverage[row.level] = (coverage[row.level] ?? 0) + 1;
        await write(`${source.id}/${id}`, complete);
        rows += complete.length;
      }
      measureIndex.sort((a, b) => a.title.localeCompare(b.title, 'en') || a.id.localeCompare(b.id, 'en'));
      await write(`${source.id}/measures`, measureIndex);
      for (const measure of measureIndex) {
        measuresAcrossSources.push({ ...measure, dataset: source.id, dataset_title: source.title, publisher: source.publisher });
      }
    }
    if (source.kind === 'places' || source.kind === 'finances') {
      const items = (places[source.id] ?? finances[source.id] ?? []).toSorted((a, b) => a.name.localeCompare(b.name, 'en') || a.id.localeCompare(b.id, 'en'));
      rows = items.length;
      for (const row of items) {
        const covered = row.facilities ? [...new Set(row.facilities.map(site => countyFips(site.licensed_county)).filter(Boolean))] : [row.county_fips];
        for (const county of covered) if (county) coverage[county] = (coverage[county] ?? 0) + 1;
      }
      await write(source.id, items);
    }
    if (source.id === 'census-zcta-county') rows = snapshot.data[source.id].length;
    if (source.id === 'census-acs2024-county-boundaries') rows = snapshot.data[source.id].features.length;
    if (source.status === 'available' && !rows) throw new Error(`Source ${source.id} produced no rows`);
    const notice = source.id === 'nc-dhsr-hospital-survey'
      ? 'Historical and current license renewal data are available in the Hospital filings view.'
      : source.id.startsWith('cms-provider-data-hospital-') ? source.notice + ' Coverage follows the reporting CCN. Duke Raleigh and Duke University Hospital share CCN 340030.' : source.notice;
    output.push({ ...source, notice, rows, ...((measures || rows) ? { counts: coverage } : {}) });
  }
  const filings = await buildHospitalFilings(archive, directory, write, snapshot.edition);
  output.push(...filings);
  await Promise.all([
    write('catalog', { edition: snapshot.edition, sources: output }),
    write('measures', measuresAcrossSources.sort((a, b) => a.title.localeCompare(b.title, 'en') || a.dataset.localeCompare(b.dataset, 'en'))),
    write('geographies', Object.values(geographies).sort((a, b) => a.level.localeCompare(b.level) || a.id.localeCompare(b.id))),
    write('county-boundaries', snapshot.data['census-acs2024-county-boundaries']),
    write('county-plot', countyPlot(snapshot.data['census-acs2024-county-boundaries'])),
  ]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (process.argv[2] === '--stage' && process.argv[3]) await stage(resolve(process.argv[3]));
  else if (process.argv[2] === '--dist' && process.argv[3]) await buildCommons(resolve(process.argv[3]));
  else throw new Error('Usage: node scripts/build-commons.mjs --stage RESEARCH_DIR or --dist OUTPUT_DIR');
}
