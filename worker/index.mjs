// The Triangle Desk Worker. Static assets (CSS, scripts, fonts, downloads)
// are served from dist/ before this runs; everything else renders from D1.

import map from '../src/county-map.json';
import { connectPath, mcpCardPath, mcpPath, siteUrl, triangleCountyFips } from '../src/site.mjs';
import { counties, kinds, topics } from '../src/catalog.mjs';
import { countyMap } from '../src/charts.mjs';
import {
  connectionsPage, curatedKindPage, curatedRecord, dataPage, escape, facetPath, home, institutionPage, institutionsIndex,
  methodologyPage, prose, newPage, notFoundPage, profilePage, publicationRecord, publicationsPage, searchPage, worksPath,
} from '../src/render.mjs';
import { directoryApi, feed, llms, openApi, robots, sitemap, sitemapPath } from './api.mjs';
import { routeCommons } from './commons.mjs';
import { mcp, serverCard } from './mcp.mjs';
import { toolDefinitions } from '../src/assets/directory-tools.js';
import { readState, runSearch } from './search.mjs';
import { cardsByGroup, cardsByKey, cardsByRowId, context, profileFor, summary, workBy } from './store.mjs';

const countyIds = Object.keys(counties);
const browsePageSize = 40;
const curatedGroups = new Map(Object.entries(kinds).filter(([group]) => group !== 'publication')
  .map(([group, kind]) => [kind.path, group]));

// Pages that moved when the archive replaced the seed catalog.
const moved = {
  '/discover/institution/durham-public-health/': '/discover/institution/durham-county-public-health/',
  '/discover/institution/orange-health/': '/discover/institution/orange-county-health-department/',
  '/discover/topic/cardiovascular/': '/discover/topic/disease-research/',
  '/discover/topic/cancer/': '/discover/topic/disease-research/',
  '/discover/topic/osteoarthritis/': '/discover/topic/disease-research/',
  '/discover/topic/research-methods/': '/discover/topic/research-data/',
  '/discover/topic/digital-health/': '/discover/topic/clinical-care/',
  '/discover/topic/community-health/': '/discover/topic/public-health/',
  '/discover/listing/diffractive-acoustic-tomography/': '/discover/publication/10-1038-s41467-025-56435-3/',
  '/discover/listing/physical-activity-heart-failure/': '/discover/publication/10-1001-jamacardio-2023-5692/',
  '/discover/listing/hip-exoskeleton-weight/': '/discover/publication/10-1016-j-jbiomech-2023-111552/',
  '/discover/listing/exercise-treatment-knee-osteoarthritis/': '/discover/publication/10-1016-j-ocarto-2025-100691/',
};

const securityHeaders = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'content-security-policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
};
const html = (body, status = 200) => new Response(body, {
  status,
  headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': status === 200 ? 'public, max-age=300' : 'no-store', ...securityHeaders },
});

async function route(request, env, url) {
  const path = url.pathname;
  const commons = await routeCommons(request, env, url);
  if (commons) return commons;

  if (path === '/robots.txt') return robots();
  if (path === '/llms.txt') return llms(env);
  if (sitemapPath.test(path)) return sitemap(env, url);
  const oldSitemap = /^\/discover\/sitemap\/(pages|works-[1-9]\d*)\.xml$/.exec(path);
  if (oldSitemap) return Response.redirect(new URL(`/sitemap-${oldSitemap[1]}.xml`, url), 301);
  if (path === '/api/openapi.json') return openApi(url);
  if (path.startsWith('/api/directory')) return directoryApi(request, env, url);
  if (path === '/discover/updates.xml') return feed(env, url);
  if (path === '/api/catalog.json') return Response.redirect(`${url.origin}/api/directory/summary`, 301);

  // Directory pages use trailing slashes.
  if (!path.endsWith('/') && !path.includes('.')) return Response.redirect(`${url.origin}${path}/${url.search}`, 301);
  if (moved[path]) return Response.redirect(`${url.origin}${moved[path]}`, 301);

  const ctx = await context(env);
  if (path === '/') return html(home(ctx, map));
  if (path === worksPath) {
    const state = readState(url, ctx.institutions);
    try {
      const result = await runSearch(env, state);
      return html(searchPage(ctx, { state, ...result, page: state.page }));
    } catch (error) {
      console.error('search failed', error);
      return html(searchPage(ctx, { state, total: 0, items: [], page: 1, pages: 1, facets: await summary(env, 'facets:all'), words: [], error: 'Search could not read that query. Try removing punctuation.' }), 200);
    }
  }
  if (path === '/discover/new/') return html(newPage(ctx, ctx.latest));
  if (path === '/discover/publications/') return html(publicationsPage(ctx, await profileFor(env, 'profile:publications')));
  if (path === '/discover/institutions/') return html(institutionsIndex(ctx));
  if (path === '/discover/data/') return html(dataPage(ctx));
  if (path === connectPath) {
    const endpoint = siteUrl(mcpPath);
    return html(prose(ctx, connectPath, 'Connect an AI assistant', 'Query Triangle health research and regional public data through the read-only MCP server or JSON APIs.', `
      <p class="lede">Search the research directory and query public data about Durham, Orange, and Wake counties from an assistant or editor that supports MCP.</p>
      <h2>Connect via Streamable HTTP</h2>
      <p>Paste <code>${escape(endpoint)}</code> into your client’s custom MCP server settings. The public server requires no account or API key. Clients can read the <a href="${mcpCardPath}">server card</a> for protocol versions.</p>
      <h2>Claude Code</h2>
      <pre class="connect-config"><code>claude mcp add --transport http triangle-desk ${escape(endpoint)}</code></pre>
      <h2>VS Code</h2>
      <p>Add this entry to <code>.vscode/mcp.json</code>.</p>
      <pre class="connect-config"><code>${escape(JSON.stringify({ servers: { 'triangle-desk': { type: 'http', url: endpoint } } }, null, 2))}</code></pre>
      <p>Browsers that support WebMCP can use the same directory and data tools on any page.</p>
      <h2>Directory and Data Commons tools</h2>
      <dl class="facts">${toolDefinitions.map(tool => `<div><dt>${escape(tool.title)}</dt><dd>${escape(tool.description)}</dd></div>`).join('')}</dl>
      <p>Use the <a href="/discover/data/">directory API and downloads</a> or the <a href="/api/data/v1">Data Commons API</a> to query the same evidence directly.</p>`));
  }
  if (path === '/discover/methodology/') return html(methodologyPage(ctx));
  if (path === '/discover/connections/') {
    const data = await summary(env, 'connections');
    return html(connectionsPage(ctx, { ...data, matrix: new Map(data.matrix) }));
  }
  const browseGroup = curatedGroups.get(path);
  if (browseGroup) {
    const total = ctx.curatedCounts[browseGroup] ?? 0;
    const pages = Math.max(1, Math.ceil(total / browsePageSize));
    const requested = Number(url.searchParams.get('page') ?? 1);
    const page = Number.isSafeInteger(requested) && requested > 0 ? requested : 1;
    if (page > pages) return null;
    const items = await cardsByGroup(env, browseGroup, page, browsePageSize);
    return html(curatedKindPage(ctx, browseGroup, { items, total, pages, page, pageSize: browsePageSize }));
  }

  const [, section, id] = /^\/discover\/([a-z-]+)\/([^/]+)\/$/.exec(path) ?? [];
  if (section === 'institution' && ctx.institutions[id]) {
    return html(institutionPage(ctx, id, await profileFor(env, `profile:institution:${id}`)));
  }
  if (section === 'topic' && topics[id]) {
    return html(profilePage(ctx, {
      path, section: 'topics', crumbs: '<a href="/">Directory</a><span aria-hidden="true">/</span><span>Topics</span>',
      kicker: 'Topic', title: topics[id].name, intro: escape(topics[id].blurb),
      prof: await profileFor(env, `profile:topic:${id}`), filter: { topic: id }, showTopics: false,
    }));
  }
  if (section === 'county' && counties[id]) {
    const county = counties[id];
    const local = ctx.families.filter(family => ctx.institutions[family].counties.includes(id));
    const rows = countyIds.map(other => ({ id: other, name: counties[other].name, path: facetPath('county', other), count: ctx.countyTotals[other] }));
    return html(profilePage(ctx, {
      path, section: 'county', crumbs: '<a href="/">Directory</a><span aria-hidden="true">/</span><span>Counties</span>',
      kicker: county.place, title: `${county.name} County`,
      intro: `Works with a sourced connection to ${county.name} County. Clinical study counts use local study sites. ${local.length} institutions on record have a site here.`,
      prof: await profileFor(env, `profile:county:${id}`), filter: { county: id }, map: countyMap(map, rows, { highlight: id }),
      extra: `<section><h2>Public data for ${counties[id].name} County</h2>
        <p><a href="/discover/data/commons/?view=observations&amp;county=${triangleCountyFips[id]}">Health measures</a> · <a href="/discover/data/commons/?view=places&amp;county=${triangleCountyFips[id]}">Service sites</a> · <a href="/discover/data/commons/?view=geographies&amp;county=${triangleCountyFips[id]}">County and Census geography</a></p></section>`,
    }));
  }
  if (section === 'publication') {
    const found = await workBy(env, 'slug', decodeURIComponent(id));
    if (found && !found.item.curated) {
      const { item, related } = found;
      const versions = [item.preprintOf, item.publishedAs].filter(Boolean);
      const [similar, more, versionCards] = await Promise.all([
        cardsByRowId(env, related?.similar), cardsByRowId(env, related?.more), cardsByKey(env, versions),
      ]);
      return html(publicationRecord(item, { ...ctx, byId: new Map(versionCards.map(card => [card.id, card])) }, similar, more));
    }
  }
  if (section === 'listing') {
    const found = await workBy(env, 'slug', `~${decodeURIComponent(id)}`);
    if (found) {
      const related = await cardsByKey(env, found.related?.curated);
      return html(curatedRecord(found.item, { ...ctx, curatedById: new Map(related.map(card => [card.id, card])) }));
    }
  }
  return null;
}

export default {
  async fetch(request, env, executionContext) {
    const url = new URL(request.url);
    if (url.hostname.startsWith('www.')) {
      return Response.redirect(`${url.protocol}//${url.hostname.slice(4)}${url.pathname}${url.search}`, request.method === 'GET' || request.method === 'HEAD' ? 301 : 308);
    }
    if (url.pathname === mcpPath || url.pathname === mcpPath + '/') return mcp(request, env, url);
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, HEAD' } });
    }
    if (url.pathname === mcpCardPath) return serverCard(url.origin);
    const cache = caches.default;
    const cacheable = request.method === 'GET' && !url.pathname.startsWith('/api/directory') && env.EDGE_CACHE !== 'off';
    if (cacheable) {
      const hit = await cache.match(request);
      if (hit) return hit;
    }
    let response;
    try {
      response = await route(request, env, url);
      if (!response) {
        const ctx = await context(env);
        response = html(notFoundPage(ctx), 404);
      }
    } catch (error) {
      console.error('request failed', url.pathname, error);
      return new Response('The Triangle Desk is temporarily unavailable.', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8', 'retry-after': '60' } });
    }
    if (cacheable && response.status === 200) executionContext.waitUntil(cache.put(request, response.clone()));
    return response;
  },
};
