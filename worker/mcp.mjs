import { toolDefinitions, toolPath } from '../src/assets/directory-tools.js';
import { connectPath, mcpPath, siteName } from '../src/site.mjs';
import { directoryApi } from './api.mjs';
import { routeCommons } from './commons.mjs';

const modern = '2026-07-28';
const legacy = ['2025-11-25', '2025-06-18', '2025-03-26'];
const versions = [modern, ...legacy];
const prefix = 'io.modelcontextprotocol/';
const serverInfo = { name: 'the-triangle-desk', title: siteName, version: '1.0.0' };
const capabilities = { tools: {} };
const instructions = 'Search source-linked health research and public data for Durham, Orange, and Wake counties in North Carolina. Cite the listing or dataset URL and its original source. For reported values preserve the geography, period, units and source notes.';
const maxBody = 16_384;
const maxResult = 256_000;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const compatibility = [
  { name: 'search', title: 'Search The Triangle Desk', description: 'Find public health research by text.',
    inputSchema: { type: 'object', properties: { query: { type: 'string', minLength: 1, maxLength: 200 } },
      required: ['query'], additionalProperties: false }, annotations: { readOnlyHint: true, untrustedContentHint: true } },
  { name: 'fetch', title: 'Fetch a Triangle Desk record', description: 'Retrieve the public source record for a result from search.',
    inputSchema: toolDefinitions.find(tool => tool.name === 'triangle_get_work').inputSchema,
    annotations: { readOnlyHint: true, untrustedContentHint: true } },
];
const definitions = [...toolDefinitions, ...compatibility];

export function serverCard(origin) {
  return new Response(JSON.stringify({
    $schema: 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json',
    name: 'org.thetriangledesk/directory', title: siteName, version: serverInfo.version,
    description: 'Read-only access to Triangle health research and regional public data.',
    websiteUrl: origin + connectPath,
    repository: { url: 'https://github.com/ajhcs/thetriangledesk', source: 'github' },
    remotes: [{ type: 'streamable-http', url: origin + mcpPath, supportedProtocolVersions: versions }],
  }), { headers: { 'content-type': 'application/mcp-server-card+json', 'cache-control': 'public, max-age=3600', 'access-control-allow-origin': '*' } });
}

async function readMessage(request) {
  if (Number(request.headers.get('content-length')) > maxBody) throw new RangeError();
  if (!request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let text = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return JSON.parse(text + decoder.decode());
      size += value.byteLength;
      if (size > maxBody) {
        await reader.cancel();
        throw new RangeError();
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

function toolResult(value, isError = false) {
  const text = JSON.stringify(value);
  if (new TextEncoder().encode(text).length > maxResult) return toolResult({ error: 'Result is too large. Use a smaller limit or narrower filters.' }, true);
  return { content: [{ type: 'text', text }], ...(object(value) ? { structuredContent: value } : {}), ...(isError ? { isError: true } : {}) };
}

async function callTool(name, input, env, origin) {
  let path;
  try {
    if (name === 'search') {
      if (!object(input) || Object.keys(input).length !== 1) throw new TypeError('Supply the query argument.');
      path = toolPath('triangle_search_works', { q: input.query });
    } else {
      path = toolPath(name === 'fetch' ? 'triangle_get_work' : name, input);
    }
  } catch (error) {
    return toolResult({ error: error.message }, true);
  }
  const url = new URL(path, origin);
  const request = new Request(url);
  const response = path.startsWith('/api/directory/') ? await directoryApi(request, env, url) : await routeCommons(request, env, url);
  const data = await response.json();
  if (!response.ok) return toolResult({ error: data.error || `Request returned HTTP ${response.status}.` }, true);
  if (name === 'search') return toolResult({
    results: data.results.map(({ id, title, url: listing }) => ({ id, title, url: listing })),
  });
  if (name === 'fetch') return toolResult({
    id: data.id, title: data.title, url: data.url,
    text: [data.title, data.connection, data.venue, data.date, `Publisher or registry: ${data.source}`].filter(Boolean).join('\n'),
  });
  return toolResult(Array.isArray(data) ? { results: data } : data);
}

export async function mcp(request, env, url) {
  const origin = request.headers.get('origin');
  const allowed = !origin || origin === url.origin;
  const cors = {
    ...(origin && allowed ? { 'access-control-allow-origin': origin } : {}),
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'content-type, mcp-protocol-version, mcp-method, mcp-name',
    vary: 'Origin',
  };
  const headers = { ...cors, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' };
  const reply = (status, body, extra) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { ...headers, ...extra } });
  const fail = (status, id, code, message, extra) => reply(status, { jsonrpc: '2.0', id, error: { code, message } }, extra);
  if (!allowed) return fail(403, null, -32600, 'Origin is not permitted.');
  if (request.method === 'OPTIONS') return reply(204, null);
  if (request.method !== 'POST') return fail(405, null, -32600, 'Send MCP messages as POST.', { allow: 'POST, OPTIONS' });
  if (!/^application\/json(?:\s*;|\s*$)/i.test(request.headers.get('content-type') ?? '')) return fail(415, null, -32600, 'Use application/json.');
  let message;
  try {
    message = await readMessage(request);
  } catch (error) {
    return error instanceof RangeError ? fail(413, null, -32600, 'Request exceeds 16384 bytes.') : fail(400, null, -32700, 'Invalid JSON.');
  }
  if (!object(message) || message.jsonrpc !== '2.0') return fail(400, null, -32600, 'Send one JSON-RPC 2.0 message.');
  const { method, id } = message;
  if (typeof method !== 'string' && (Object.hasOwn(message, 'result') || Object.hasOwn(message, 'error'))) return reply(202, null);
  if (typeof method !== 'string' || (id !== undefined && !['string', 'number'].includes(typeof id))) return fail(400, null, -32600, 'Invalid method or request ID.');
  const params = message.params ?? {};
  if (!object(params)) return fail(400, id ?? null, -32602, 'Parameters must be an object.');
  const headerVersion = request.headers.get('mcp-protocol-version');
  const metaVersion = params._meta?.[prefix + 'protocolVersion'];
  const isModern = headerVersion === modern || metaVersion !== undefined;
  if ((headerVersion && !versions.includes(headerVersion)) || (metaVersion !== undefined && metaVersion !== modern)) {
    return fail(400, id ?? null, -32022, 'Unsupported protocol version.');
  }
  if (isModern && (headerVersion !== modern || metaVersion !== modern ||
      request.headers.get('mcp-method') !== method || (method === 'tools/call' && request.headers.get('mcp-name') !== params.name))) {
    return fail(400, id ?? null, -32020, 'MCP headers must match method, tool name and protocol version.');
  }
  if (isModern && !object(params._meta?.[prefix + 'clientCapabilities'])) return fail(400, id ?? null, -32602, 'Client capabilities metadata is required.');
  if (id === undefined) return reply(202, null);
  const result = value => reply(200, { jsonrpc: '2.0', id, result: isModern
    ? { ...value, resultType: 'complete', _meta: { [prefix + 'serverInfo']: serverInfo } } : value });
  if (method === 'initialize' && !isModern) {
    return result({ protocolVersion: legacy.includes(params.protocolVersion) ? params.protocolVersion : legacy[0], serverInfo, capabilities, instructions });
  }
  if (method === 'server/discover' && isModern) return result({ supportedVersions: [modern], capabilities, instructions });
  if (method === 'ping' && !isModern) return result({});
  if (method === 'tools/list') return params.cursor === undefined ? result({ tools: definitions }) : fail(isModern ? 400 : 200, id, -32602, 'Invalid cursor.');
  if (method === 'tools/call') {
    if (!definitions.some(tool => tool.name === params.name)) return fail(isModern ? 400 : 200, id, -32602, 'Unknown tool.');
    if (env.MCP_RATE_LIMITER && !(await env.MCP_RATE_LIMITER.limit({ key: request.headers.get('cf-connecting-ip') ?? 'unidentified' })).success) {
      return fail(429, id, -32000, 'Too many requests. Try again in a minute.', { 'retry-after': '60' });
    }
    try {
      return result(await callTool(params.name, params.arguments, env, url.origin));
    } catch (error) {
      console.error('MCP tool failed', params.name, error.name);
      return result(toolResult({ error: 'The Triangle Desk could not complete the query. Try a narrower request.' }, true));
    }
  }
  return fail(isModern ? 404 : 200, id, -32601, 'Method not found.');
}
