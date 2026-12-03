import { commonsPage, commonsSourcePage, commonsSourcePath, commonsPath, countyNames, dataApiPath, geographyLevels, viewNames, viewUrl } from '../src/commons.mjs';
import { comparisonMeasures, comparisonSource, overviewPage } from '../src/commons-overview.mjs';

const validId = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,80}$/;
const pageSizes = { api: 50, html: 25 };
class InvalidFilter extends Error {}
const apiHeaders = {
  'access-control-allow-origin': '*',
  'access-control-expose-headers': 'Link, X-Total-Count, X-Data-Edition',
  'x-content-type-options': 'nosniff',
};
const htmlHeaders = {
  'content-type': 'text/html; charset=utf-8',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'content-security-policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
};

const read = async (env, asset) => {
  const response = await env.ASSETS.fetch(new Request(`https://assets.local/_commons/${asset}.json`));
  if (!response.ok) throw new Error(`Missing dataset asset ${asset} (${response.status})`);
  return response.json();
};

function requestNumber(params, key, fallback, maximum) {
  if (!params.has(key)) return fallback;
  const raw = params.get(key);
  if (!/^\d{1,5}$/.test(raw) || Number(raw) < 1 || Number(raw) > maximum) {
    throw new InvalidFilter(`${key} must be an integer from 1 to ${maximum}.`);
  }
  return Number(raw);
}

function useParams(params, mode) {
  const get = key => {
    const raw = (params.get(key) ?? '').trim();
    if (raw.length > 120) throw new InvalidFilter(`${key} is too long.`);
    return raw;
  };
  const state = {
    dataset: get('dataset'), measure: get('measure'), level: get('level'), scope: get('scope'), county: get('county'),
    geoid: get('geoid'), period: get('period'), type: get('type'), q: get('q'), identifier: get('identifier'),
    page: requestNumber(params, 'page', 1, 5_000),
    limit: requestNumber(params, 'limit', pageSizes[mode], 100),
  };
  for (const key of ['dataset', 'measure', 'geoid', 'identifier']) {
    if (state[key] && !validId.test(state[key])) throw new InvalidFilter(`Invalid ${key}.`);
  }
  if (state.level && !Object.hasOwn(geographyLevels, state.level)) throw new InvalidFilter('Unknown geography level.');
  if (state.county && !Object.hasOwn(countyNames, state.county)) throw new InvalidFilter('Use county FIPS 37063, 37135, or 37183.');
  return state;
}

function pagination(items, state) {
  const offset = (state.page - 1) * state.limit;
  return { total: items.length, page: state.page, limit: state.limit, results: items.slice(offset, offset + state.limit) };
}

function chooseSource(catalog, kind, state, defaultId) {
  const choices = catalog.sources.filter(source => source.kind === kind && source.status === 'available');
  const source = choices.find(item => item.id === (state.dataset || defaultId)) ?? (!state.dataset ? choices[0] : null);
  if (!source) throw new InvalidFilter(`Choose an available ${kind} dataset from ${dataApiPath}/datasets.`);
  state.dataset = source.id;
  return { source, choices };
}

function matchesCounty(row, county) {
  if (!county) return true;
  if (row.county_fips === county || row.county_fips_list?.includes(county) || row.counties?.includes(county)) return true;
  return Boolean(row.facilities?.some(facility => `${facility.licensed_county} County` === countyNames[county]));
}

function filterRows(items, state) {
  const needle = state.q.toLowerCase();
  return items.filter(row =>
    matchesCounty(row, state.county) && (!state.level || row.level === state.level || row.levels?.includes(state.level)) &&
    (!state.geoid || (row.geoid ?? row.id) === state.geoid) && (!state.period || row.period === state.period) &&
    (!state.type || row.type === state.type) && (!state.identifier || row.identifier === state.identifier) &&
    (!needle || [row.name, row.geography_name, row.title, row.publisher, row.type, row.license_holder, row.address, row.city, row.category, row.id, row.identifier, row.notice, row.dataset_title]
      .some(value => String(value ?? '').toLowerCase().includes(needle))));
}

async function hospitalFilings(env, catalog, state, mode) {
  const latest = catalog.sources.find(item => item.id.startsWith('nc-renewals-'));
  const { source, choices } = chooseSource(catalog, 'filings', state, latest?.id);
  const { groups, chunks } = await read(env, source.id + '/index');
  const filtered = filterRows(groups, state).filter(group => !state.scope || group.scope === state.scope);
  const total = filtered.reduce((sum, group) => sum + group.count, 0);
  let skip = (state.page - 1) * state.limit;
  const offsets = [];
  for (const group of filtered) {
    const take = Math.min(group.count - skip, state.limit - offsets.length);
    for (let i = 0; i < take; i++) offsets.push(group.first + skip + i);
    skip = Math.max(0, skip - group.count);
    if (offsets.length === state.limit) break;
  }
  const selected = offsets.map(offset => chunks.findLastIndex(start => start <= offset));
  const cache = new Map(await Promise.all([...new Set(selected)].map(async chunk =>
    [chunk, await read(env, source.id + '/' + chunk)])));
  const results = offsets.map((offset, i) => cache.get(selected[i])[offset - chunks[selected[i]]]);
  const labels = mode === 'html' && source.field_definitions ? await read(env, source.id + '/fields') : null;
  const options = field => [...new Set(groups.map(row => row[field]))].filter(Boolean).sort();
  return { source, choices, total, page: state.page, limit: state.limit, results, labels,
    ...(mode === 'html' ? { filters: { types: options('type'), scopes: options('scope'), periods: options('period') } } : {}) };
}

async function collection(env, route, catalog, state, mode) {
  if (route === 'filings') return hospitalFilings(env, catalog, state, mode);
  if (route === 'datasets') return pagination(filterRows(catalog.sources, state), state);
  if (route === 'geographies') return pagination(filterRows(await read(env, 'geographies'), state), state);
  if (route === 'measures' && !state.dataset) return pagination(filterRows(await read(env, 'measures'), state), state);
  if (route === 'measures' || route === 'observations') {
    if (mode === 'api' && !state.dataset) throw new InvalidFilter('Choose a dataset with the dataset parameter.');
    const { source, choices } = chooseSource(catalog, 'observations', state, 'cdc-places-county');
    const measures = await read(env, `${source.id}/measures`);
    if (route === 'measures') return { ...pagination(filterRows(measures.map(row => ({
      ...row, dataset: source.id, dataset_title: source.title, publisher: source.publisher,
    })), state), state), source };
    if (mode === 'api' && !state.measure) throw new InvalidFilter('Choose a measure with the measure parameter.');
    const measure = measures.find(item => item.id === state.measure) ??
      (!state.measure ? (measures.find(item => item.id === 'DIABETES') ?? measures[0]) : null);
    if (!measure) throw new InvalidFilter('Choose a measure published in this dataset.');
    state.measure = measure.id;
    const rows = await read(env, `${source.id}/${measure.id}`);
    const filters = {
      levels: measure.levels,
      periods: [...new Set(rows.map(row => row.period).filter(Boolean))].sort().reverse(),
      types: [...new Set(rows.map(row => row.type).filter(Boolean))].sort(),
    };
    return { ...pagination(filterRows(rows, state), state), source, choices, measures, measure, filters };
  }
  const defaultId = route === 'places' ? 'hrsa-health-center-sites' : 'cms-cost-reports-2024';
  const { source, choices } = chooseSource(catalog, route, state, defaultId);
  const filtered = filterRows(await read(env, source.id), state);
  const map = mode === 'html' && route === 'places' ? filtered
    .filter(row => Number.isFinite(row.latitude) && Number.isFinite(row.longitude)).slice(0, 100) : [];
  const plot = map.length ? { ...await read(env, 'county-plot'), sites: map } : null;
  return { ...pagination(filtered, state), source, choices, plot };
}

const csvFields = {
  datasets: ['id', 'title', 'publisher', 'kind', 'status', 'rows', 'coverage', 'counts', 'source', 'updated', 'notice', 'terms', 'join'],
  geographies: ['id', 'name', 'level', 'counties', 'vintage', 'other_counties', 'land_overlap'],
  measures: ['id', 'title', 'unit', 'rows', 'levels', 'dataset', 'dataset_title', 'publisher'],
  observations: ['geoid', 'geography_name', 'level', 'county_fips', 'county_fips_list', 'outside_region', 'period', 'start', 'end',
    'type', 'value', 'unit', 'lower', 'upper', 'margin_of_error', 'interval', 'suppressed', 'footnote', 'source_value', 'source_field',
    'population', 'population_adult', 'numerator', 'denominator', 'projection_status', 'comparison'],
  places: ['id', 'name', 'category', 'organization', 'setting', 'address', 'city', 'state', 'zip', 'county_fips', 'latitude',
    'longitude', 'hours_per_week', 'website', 'ownership', 'emergency_services', 'rating', 'provider_number', 'general_beds',
    'inpatient_rehabilitation_beds', 'inpatient_hospice_beds', 'licensed_psychiatric_beds', 'source_expiry_date',
    'population_served', 'boundary_source'],
  filings: ['identifier', 'name', 'scope', 'county_fips', 'license_holder', 'site_id', 'period', 'type', 'source_record', 'source_url', 'source_member', 'source_xml_sha256', 'values'],
  finances: ['id', 'identifier', 'name', 'kind', 'county_fips', 'start', 'end', 'source_record', 'source_url', 'source_member',
    'source_xml_sha256', 'irs_index_batch', 'values', 'facilities'],
};

function csvCell(value) {
  if (value === null || value === undefined) return '';
  let string = typeof value === 'object' ? JSON.stringify(value) : String(value);
  if (typeof value === 'string' && /^(?:[\t\r\n]|\s*[=+@\-])/.test(string)) string = "'" + string;
  return '"' + string.replaceAll('"', '""') + '"';
}

function csv(route, result) {
  const sourceFields = ['dataset', 'publisher', 'publisher_source', 'source_terms', 'source_notice'];
  const fields = result.source ? [...csvFields[route], ...sourceFields] : csvFields[route];
  const rows = result.results.map(item => result.source ? {
    ...item, unit: item.unit ?? result.measure?.unit, dataset: result.source.id, publisher: result.source.publisher,
    publisher_source: result.source.source, source_terms: result.source.terms, source_notice: result.source.notice,
  } : item);
  return [fields.join(','), ...rows.map(row => fields.map(field => csvCell(row[field])).join(','))].join('\r\n') + '\r\n';
}

function hrefPage(url, page) {
  const href = new URL(url);
  if (page === 1) href.searchParams.delete('page');
  else href.searchParams.set('page', String(page));
  return href;
}

function apiResponse(request, body, status = 200, fields = {}) {
  return new Response(request.method === 'HEAD' ? null : body, {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': status === 200 ? 'public, max-age=300' : 'no-store',
      ...apiHeaders, ...fields },
  });
}

function htmlResponse(request, body, status = 200) {
  return new Response(request.method === 'HEAD' ? null : body, {
    status, headers: { ...htmlHeaders, 'cache-control': status === 200 ? 'public, max-age=300' : 'no-store' },
  });
}

export const commonsEndpoints = {
  datasets: 'Source catalogue and coverage',
  'datasets/{id}': 'Source metadata and local dataset links',
  geographies: 'Counties, census tracts and overlapping Census ZIP Code Tabulation Areas',
  measures: 'Search measure identifiers, titles and units across datasets or within one dataset',
  observations: 'Values for one measure from one dataset',
  places: 'Services and sites for a selected source',
  filings: 'Hospital license renewals, quality, energy, bonds and other public filings by reporting entity',
  finances: 'Hospital cost reports and nonprofit filings for a selected source',
  'county-boundaries': 'County boundaries as Census ACS 2024 GeoJSON',
};

// The landing page: one county comparison from CDC PLACES plus the source tally.
async function overview(env, catalog, params, ctx) {
  const source = catalog.sources.find(item => item.id === comparisonSource && item.status === 'available');
  let compare = null;
  if (source) {
    const measures = await read(env, `${source.id}/measures`);
    const offered = Object.keys(comparisonMeasures).filter(id => measures.some(item => item.id === id));
    const id = offered.includes(params.get('compare')) ? params.get('compare') : offered[0];
    if (id) compare = { source, measure: measures.find(item => item.id === id), rows: await read(env, `${source.id}/${id}`), plot: await read(env, 'county-plot') };
  }
  return overviewPage({ ctx, catalog, compare });
}

export async function listCommonsSources(env) {
  return (await read(env, 'catalog')).sources;
}

export async function routeCommons(request, env, url, ctx) {
  const isApi = url.pathname === dataApiPath || url.pathname.startsWith(dataApiPath + '/');
  const sourceMatch = /^datasets\/([a-z0-9-]{1,120})\/?$/.exec(url.pathname.startsWith(commonsPath) ? url.pathname.slice(commonsPath.length) : '');
  const isPage = Boolean(sourceMatch) || url.pathname === commonsPath || url.pathname + '/' === commonsPath;
  if (!isApi && !isPage) return null;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return apiResponse(request, JSON.stringify({ error: 'Method not allowed' }), 405, { allow: 'GET, HEAD' });
  }
  const canonicalPath = sourceMatch ? commonsSourcePath(sourceMatch[1]) : commonsPath;
  if (isPage && url.pathname !== canonicalPath) return Response.redirect(new URL(canonicalPath + url.search, url.origin), 301);

  const mode = isApi ? 'api' : 'html';
  const key = isApi ? url.pathname.slice(dataApiPath.length).replace(/^\/|\/$/g, '') : (url.searchParams.get('view') ?? 'observations');
  try {
    const catalog = await read(env, 'catalog');
    const sourceId = sourceMatch?.[1] ?? (isApi ? /^datasets\/([a-z0-9-]{1,120})$/.exec(key)?.[1] : null);
    if (sourceId) {
      const source = catalog.sources.find(row => row.id === sourceId);
      if (!source) {
        const error = 'Dataset not found.';
        return isApi ? apiResponse(request, JSON.stringify({ error }), 404)
          : htmlResponse(request, commonsPage({ ctx, key: 'datasets', error, url }), 404);
      }
      if (isApi) return apiResponse(request, JSON.stringify({
        edition: catalog.edition, source, url: new URL(commonsSourcePath(source.id), url.origin).href,
      }));
      return htmlResponse(request, commonsSourcePage(source, catalog.edition));
    }
    if (isApi && !key) return apiResponse(request, JSON.stringify({
      edition: catalog.edition,
      explorer: commonsPath,
      endpoints: Object.entries(commonsEndpoints).map(([name, description]) => ({ path: `${dataApiPath}/${name}`, description })),
      filters: ['dataset', 'measure', 'level', 'county', 'geoid', 'period', 'type', 'identifier', 'q', 'page', 'limit', 'format', 'scope'],
      limits: { default: 50, maximum: 100, max_page: 5_000 },
      format: 'Set format=csv to download the current page. Observations require dataset and measure. Link headers identify additional pages.',
    }));
    if (isApi && (!Object.hasOwn(commonsEndpoints, key) || key === 'datasets/{id}')) return apiResponse(request, JSON.stringify({ error: 'Unknown data endpoint.' }), 404);
    if (isApi && key === 'county-boundaries') {
      return apiResponse(request, JSON.stringify(await read(env, 'county-boundaries')), 200, { 'content-type': 'application/geo+json; charset=utf-8' });
    }
    if (isPage && !url.searchParams.has('view')) return htmlResponse(request, await overview(env, catalog, url.searchParams, ctx));
    if (isPage && !Object.hasOwn(viewNames, key)) throw new InvalidFilter('Unknown explorer view.');
    const state = useParams(url.searchParams, mode);
    const result = await collection(env, key, catalog, state, mode);
    if (isPage) return htmlResponse(request, commonsPage({ ctx, key, state, catalog, result, url }));

    const { format = 'json' } = Object.fromEntries(url.searchParams);
    if (format !== 'json' && format !== 'csv') throw new InvalidFilter('Choose format=json or format=csv.');
    const next = result.page * result.limit < result.total ? hrefPage(url, result.page + 1).toString() : null;
    const links = [result.page > 1 && `<${hrefPage(url, result.page - 1)}>; rel="prev"`, next && `<${next}>; rel="next"`].filter(Boolean);
    const headers = { 'x-total-count': String(result.total), 'x-data-edition': catalog.edition, ...(links.length ? { link: links.join(', ') } : {}) };
    if (format === 'csv') return apiResponse(request, csv(key, result), 200, {
      ...headers, 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="triangle-desk-${key}.csv"`,
    });
    const { total, page, limit, source, measure } = result;
    const results = key === 'datasets' ? result.results.map(row => ({
      ...row, url: new URL(commonsSourcePath(row.id), url.origin).href,
    })) : key === 'measures' ? result.results.map(row => ({
      ...row, url: new URL(viewUrl('observations', { dataset: row.dataset, measure: row.id }), url.origin).href,
    })) : result.results;
    return apiResponse(request, JSON.stringify({ edition: catalog.edition, total, page, limit, next, ...(source ? { source: { ...source, url: new URL(commonsSourcePath(source.id), url.origin).href } } : {}),
      ...(measure ? { measure } : {}), results }), 200, headers);
  } catch (error) {
    const invalid = error instanceof InvalidFilter;
    if (!invalid) console.error('Regional data request failed', error);
    const message = invalid ? error.message : 'Regional data is temporarily unavailable.';
    const status = invalid ? 400 : 503;
    return isApi ? apiResponse(request, JSON.stringify({ error: message }), status)
      : htmlResponse(request, commonsPage({ ctx, key, error: message, url }), status);
  }
}
