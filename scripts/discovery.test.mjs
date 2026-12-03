import assert from 'node:assert/strict';
import { test } from 'node:test';

const preview = process.env.TRIANGLE_DESK_TEST_ORIGIN ?? 'http://127.0.0.1:8787';
const apex = 'https://thetriangledesk.org';
const modern = '2026-07-28';
const prefix = 'io.modelcontextprotocol/';

async function get(path) {
  const result = await fetch(new URL(path, preview));
  assert.equal(result.status, 200, path);
  return result;
}

async function rpc(method, params = {}, version = modern) {
  const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
  if (version === modern) {
    headers['mcp-protocol-version'] = version;
    headers['mcp-method'] = method;
    if (method === 'tools/call') headers['mcp-name'] = params.name;
    params = { ...params, _meta: { [prefix + 'protocolVersion']: version, [prefix + 'clientCapabilities']: {} } };
  }
  const response = await fetch(new URL('/mcp', preview), {
    method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const output = await response.json();
  assert.equal(response.status, 200, JSON.stringify(output));
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.ok(!output.error && !output.result.isError, JSON.stringify(output));
  return output.result;
}

test('sitemap and canonical hrefs agree for discoverable public pages', async () => {
  const index = await (await get('/sitemap.xml')).text();
  assert.match(index, /<loc>https:\/\/thetriangledesk\.org\/sitemap-pages\.xml/);
  const map = await (await get('/sitemap-pages.xml')).text();
  for (const path of ['/', '/discover/works/', '/discover/connect/', '/discover/data/commons/datasets/cdc-places-county/']) {
    const html = await (await get(path)).text();
    assert.ok(map.includes(`<loc>${apex}${path}</loc>`), path);
    assert.ok(html.includes(`<link rel="canonical" href="${apex}${path}">`), path);
    assert.match(html, /type="application\/ld\+json"/, path);
  }
  const search = await (await get('/discover/works/?q=diabetes')).text();
  assert.match(search, /content="noindex, follow"/);
});

test('source, measure, and geography lookups lead to the same public observations', async () => {
  const measures = await (await get('/api/data/v1/measures?q=diabetes&level=county')).json();
  const match = measures.results.find(row => row.dataset === 'cdc-places-county' && row.id === 'DIABETES');
  assert.ok(match?.url);
  const geography = await (await get('/api/data/v1/geographies?q=Durham&level=county')).json();
  assert.equal(geography.results[0].id, '37063');

  const path = '/api/data/v1/observations?dataset=cdc-places-county&measure=DIABETES&county=37063';
  const json = await (await get(path)).json();
  const csv = await get(path + '&format=csv');
  assert.match(csv.headers.get('content-type'), /^text\/csv/);
  assert.ok(json.results.length);
  assert.deepEqual((await rpc('tools/call', {
    name: 'triangle_commons_observations',
    arguments: { dataset: match.dataset, measure: match.id, county: geography.results[0].id },
  })).structuredContent.results, json.results);
});

test('current and legacy MCP clients can discover and retrieve public works', async () => {
  assert.deepEqual((await rpc('server/discover')).supportedVersions, [modern]);
  const legacy = await rpc('initialize', { protocolVersion: '2025-11-25' }, '2025-11-25');
  assert.equal(legacy.protocolVersion, '2025-11-25');
  const { tools } = await rpc('tools/list');
  assert.ok(tools.length && tools.every(tool => tool.annotations.readOnlyHint));
  const access = await (await get('/api/directory/works?q=diabetes&county=durham&date_from=2026-01-01&limit=2')).json();
  const remote = await rpc('tools/call', {
    name: 'triangle_search_works', arguments: { q: 'diabetes', county: ['durham'], date_from: '2026-01-01', limit: 2 },
  });
  assert.ok(access.results.length);
  assert.deepEqual(remote.structuredContent.results, access.results);
  assert.ok(access.results.every(row => row.date >= '2026-01-01'));
  const record = await rpc('tools/call', {
    name: 'triangle_get_work', arguments: { id: access.results[0].id },
  }, '2025-11-25');
  assert.equal(record.structuredContent.url, access.results[0].url);
});
