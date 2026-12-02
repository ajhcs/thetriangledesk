// The Triangle Desk Worker. Static assets (CSS, scripts, fonts, downloads)
// are served from dist/ before this runs; everything else renders from D1.

import map from '../src/county-map.json';
import { counties, kinds, topics } from '../src/catalog.mjs';
import { countyMap } from '../src/charts.mjs';
import {
  connectionsPage, curatedKindPage, curatedRecord, dataPage, escape, facetPath, home, institutionPage, institutionsIndex,
  methodologyPage, newPage, notFoundPage, profilePage, publicationRecord, publicationsPage, searchPage, suggestPage, worksPath,
} from '../src/render.mjs';
import { directoryApi, feed, llms, openApi, robots, sitemap } from './api.mjs';
import { handleInbox, sentFromQuery, sitePath } from './inbox.mjs';
import { readState, runSearch } from './search.mjs';
import { cardsByGroup, cardsByKey, cardsByRowId, context, profileFor, summary, workBy } from './store.mjs';

const countyIds = Object.keys(counties);
const curatedGroups = Object.fromEntries(['project', 'study', 'dataset', 'regional-data'].map(group => [kinds[group].path, group]));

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

  if (path === '/robots.txt') return robots(url);
  if (path === '/llms.txt') return llms(env, url);
  if (path === '/sitemap.xml' || path.startsWith('/discover/sitemap/')) return sitemap(env, url);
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
  if (path === '/discover/methodology/') return html(methodologyPage(ctx));
  if (path === '/discover/suggest/') return html(suggestPage(ctx, { page: sitePath(url.searchParams.get('page')) }));
  if (path === '/discover/suggest/sent/') return html(sentFromQuery(ctx, url));
  if (path === '/discover/connections/') {
    const data = await summary(env, 'connections');
    return html(connectionsPage(ctx, { ...data, matrix: new Map(data.matrix) }));
  }
  if (curatedGroups[path]) return html(curatedKindPage(ctx, curatedGroups[path], await cardsByGroup(env, curatedGroups[path])));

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
      intro: `Works with an author affiliation, site, or sponsor in ${county.name} County. ${local.length} institutions on record have a site here.`,
      prof: await profileFor(env, `profile:county:${id}`), filter: { county: id }, map: countyMap(map, rows, { highlight: id }),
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
    if (request.method === 'POST' && url.pathname === '/discover/feedback') {
      try {
        return await handleInbox(request, env, url, await context(env));
      } catch (error) {
        console.error('feedback failed', error);
        return new Response('Your message could not be saved. Please try again later.', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } });
      }
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, HEAD' } });
    }
    if (request.method === 'GET' && url.hostname.startsWith('www.')) {
      return Response.redirect(`${url.protocol}//${url.hostname.slice(4)}${url.pathname}${url.search}`, 301);
    }
    const cache = caches.default;
    const cacheable = request.method === 'GET' && !url.pathname.startsWith('/api/directory') && !url.pathname.startsWith('/discover/suggest/sent/') && env.EDGE_CACHE !== 'off';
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
