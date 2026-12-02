// JSON API, feeds, sitemaps, and crawler guidance.

import { catalogDate, counties, formats, kinds, topics } from '../src/catalog.mjs';
import { escape, facetPath, formatDate, workPath } from '../src/render.mjs';
import { readState, runSearch } from './search.mjs';
import { context, summary, workBy } from './store.mjs';

const json = (data, status = 200) => new Response(JSON.stringify(data, null, 2), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' },
});
const text = (body, type = 'text/plain; charset=utf-8') => new Response(body, { headers: { 'content-type': type } });
const withUrl = (origin, item) => ({ ...item, url: `${origin}${workPath(item)}` });

export async function directoryApi(request, env, url) {
  const ctx = await context(env);
  const origin = url.origin;
  const rest = url.pathname.replace(/^\/api\/directory\/?/, '');
  if (rest === 'works' || rest === 'works/') {
    const state = readState(url, ctx.institutions);
    const limit = Math.min(100, Math.max(1, Number.parseInt(url.searchParams.get('limit') ?? '25', 10) || 25));
    const withFacets = url.searchParams.get('facets') === '1';
    const result = await runSearch(env, state, { limit, facets: withFacets });
    const next = new URL(url);
    next.searchParams.set('page', String(state.page + 1));
    return json({
      total: result.total,
      page: state.page,
      limit,
      next: state.page < result.pages ? next.toString() : null,
      results: result.items.map(item => withUrl(origin, item)),
      ...(withFacets ? { facets: result.facets } : {}),
    });
  }
  if (rest.startsWith('works/')) {
    const key = decodeURIComponent(rest.slice('works/'.length));
    const found = (await workBy(env, 'key', key)) ?? (await workBy(env, 'slug', key));
    if (!found) return json({ error: 'Not found' }, 404);
    return json(withUrl(origin, found.item));
  }
  if (rest === 'institutions') {
    return json(Object.values(ctx.institutions).map(item => ({
      id: item.id, name: item.name, kind: item.kind, parent: item.parent, homepage: item.homepage, ror: item.ror,
      counties: item.counties, works: ctx.unitCounts.get(item.id) ?? 0, url: `${origin}${facetPath('institution', item.id)}`,
    })));
  }
  if (rest === 'summary') {
    return json({
      edition: ctx.edition,
      total: ctx.total,
      publications: ctx.publicationCount,
      counties: ctx.countyTotals,
      countyCombinations: Object.fromEntries(ctx.combos),
      topics: Object.fromEntries(ctx.stats.topics),
      formats: Object.fromEntries(ctx.stats.formats),
      institutions: Object.fromEntries(ctx.familyCounts),
      curated: ctx.curatedCounts,
    });
  }
  return json({ error: 'Not found', endpoints: ['/api/directory/works', '/api/directory/works/{id}', '/api/directory/institutions', '/api/directory/summary'] }, 404);
}

const filterParameters = [
  ['q', 'Words to match in titles, subject headings, journals, authors, and institutions. Quote a phrase to match it exactly.'],
  ['group', `Kind of listing: ${Object.keys(kinds).join(', ')}.`],
  ['format', `Format: ${Object.keys(formats).join(', ')}.`],
  ['topic', `Topic: ${Object.keys(topics).join(', ')}.`],
  ['institution', 'Institution ID. Repeat for works shared by several institutions.'],
  ['county', `County: ${Object.keys(counties).join(', ')}. Repeat for works connected to all of them.`],
  ['year', 'Publication year from 2023 on, or "earlier".'],
  ['oa', 'Set to 1 for open access works.'],
  ['label', '"verified" or "listed".'],
  ['span', 'Set to "multi" for works connected to two or more counties.'],
  ['term', 'Exact subject heading.'],
  ['venue', 'Exact journal or publisher name.'],
  ['sort', 'Empty for best match (or newest without q), "newest", "oldest", or "title".'],
  ['page', 'Page number, starting at 1.'],
];

export function openApi(url) {
  const parameters = filterParameters.map(([name, description]) => ({
    name, in: 'query', required: false, description,
    schema: ['institution', 'county'].includes(name) ? { type: 'array', items: { type: 'string' } } : { type: name === 'page' ? 'integer' : 'string' },
    ...(['institution', 'county'].includes(name) ? { style: 'form', explode: true } : {}),
  }));
  return json({
    openapi: '3.1.0',
    info: {
      title: 'The Triangle Desk directory API',
      version: catalogDate,
      description: 'Health research connected to Raleigh, Durham, Chapel Hill, and Research Triangle Park. Read-only, no key required.',
    },
    servers: [{ url: url.origin }],
    paths: {
      '/api/data/v1/filings': {
        get: {
          summary: 'Hospital filings with source fields and reporting scope',
          parameters: ['dataset', 'scope', 'identifier', 'county', 'type', 'period', 'q', 'page', 'limit', 'format'].map(name =>
            ({name, in: 'query', schema: {type: ['page','limit'].includes(name) ? 'integer' : 'string'}})),
          responses: {200: {description: 'A page of filing rows in JSON or CSV.'}, 400: {description: 'Invalid filter or dataset.'}},
        },
      },
      '/api/directory/works': {
        get: {
          summary: 'Search and filter works',
          parameters: [...parameters,
            { name: 'limit', in: 'query', description: 'Results per page, 1 to 100.', schema: { type: 'integer', default: 25 } },
            { name: 'facets', in: 'query', description: 'Set to 1 to include counts by filter.', schema: { type: 'string' } }],
          responses: { 200: { description: 'Matching works, newest or best match first.' } },
        },
      },
      '/api/directory/works/{id}': {
        get: {
          summary: 'One work by archive ID (doi:…, pmid:…, arxiv:…) or URL slug',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { 200: { description: 'The full record.' }, 404: { description: 'No such work.' } },
        },
      },
      '/api/directory/institutions': { get: { summary: 'Institutions with parents, sites, and work counts', responses: { 200: { description: 'All institutions.' } } } },
      '/api/directory/summary': { get: { summary: 'Counts by county, topic, format, and institution', responses: { 200: { description: 'Catalog summary.' } } } },
      '/discover/updates.xml': { get: { summary: 'Atom feed of the newest matching works', parameters, responses: { 200: { description: 'Atom feed.' } } } },
    },
  });
}

export async function feed(env, url) {
  const ctx = await context(env);
  const state = { ...readState(url, ctx.institutions), sort: 'newest', page: 1 };
  const { items } = await runSearch(env, state, { limit: 50, facets: false });
  const recent = items.filter(item => !item.date || item.date <= catalogDate);
  const query = url.search;
  const title = query ? 'The Triangle Desk · filtered updates' : 'The Triangle Desk';
  const updated = `${ctx.edition}T00:00:00Z`;
  const self = `${url.origin}/discover/updates.xml${query}`;
  const entries = recent.map(item => {
    const link = `${url.origin}${workPath(item)}`;
    const summaryText = [formats[item.format]?.name, item.venue ?? item.publisher, formatDate(item.date)].filter(Boolean).join(' · ');
    return `<entry><title>${escape(item.title)}</title><id>${escape(link)}</id><updated>${updated}</updated>${item.date?.length === 10 ? `<published>${item.date}T00:00:00Z</published>` : ''}<link href="${escape(link)}"/><category term="${item.format}"/><summary>${escape(summaryText)}</summary></entry>`;
  });
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>${escape(title)}</title>
  <subtitle>Health research from Raleigh, Durham, Chapel Hill, and Research Triangle Park</subtitle>
  <id>${escape(self)}</id>
  <updated>${updated}</updated>
  <author><name>The Triangle Desk</name></author>
  <link href="${escape(self)}" rel="self"/>
  <link href="${escape(`${url.origin}/discover/works/${query}`)}"/>
  ${entries.join('\n  ')}
</feed>\n`, { headers: { 'content-type': 'application/atom+xml; charset=utf-8', 'access-control-allow-origin': '*' } });
}

const SITEMAP_CHUNK = 25000;
export async function sitemap(env, url) {
  const origin = url.origin;
  const xml = body => text(`<?xml version="1.0" encoding="UTF-8"?>\n${body}\n`, 'application/xml; charset=utf-8');
  if (url.pathname === '/sitemap.xml') {
    const { n } = await env.DB.prepare('SELECT max(id) AS n FROM works').first();
    const chunks = Math.ceil((n ?? 0) / SITEMAP_CHUNK);
    const maps = ['pages', ...Array.from({ length: chunks }, (_, index) => `works-${index + 1}`)];
    return xml(`<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${maps.map(name => `<sitemap><loc>${origin}/discover/sitemap/${name}.xml</loc></sitemap>`).join('')}</sitemapindex>`);
  }
  const name = url.pathname.split('/').pop().replace(/\.xml$/, '');
  if (name === 'pages') {
    const ctx = await context(env);
    const paths = ['/', '/discover/works/', '/discover/new/', '/discover/publications/', '/discover/institutions/', '/discover/connections/',
      '/discover/data/', '/discover/data/commons/', '/discover/methodology/', ...Object.values(kinds).map(kind => kind.path),
      ...Object.keys(topics).map(id => facetPath('topic', id)), ...Object.keys(counties).map(id => facetPath('county', id)),
      ...Object.keys(ctx.institutions).map(id => facetPath('institution', id))];
    return xml(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${[...new Set(paths)].map(path => `<url><loc>${origin}${path}</loc><lastmod>${ctx.edition}</lastmod></url>`).join('')}</urlset>`);
  }
  const match = /^works-(\d+)$/.exec(name);
  if (!match) return null;
  const start = (Number(match[1]) - 1) * SITEMAP_CHUNK + 1;
  const { results } = await env.DB.prepare('SELECT path, checked FROM works WHERE id BETWEEN ? AND ? ORDER BY id').bind(start, start + SITEMAP_CHUNK - 1).all();
  if (!results.length) return null;
  return xml(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${results.map(row => `<url><loc>${origin}${escape(row.path)}</loc><lastmod>${row.checked}</lastmod></url>`).join('')}</urlset>`);
}

export function robots(url) {
  return text(`# The Triangle Desk welcomes search engines and AI assistants.
# Public pages may be crawled, indexed, quoted, and cited. Please link the page you cite.
# Guide for language-model tools: ${url.origin}/llms.txt

User-agent: *
Allow: /

Sitemap: ${url.origin}/sitemap.xml
`);
}

export async function llms(env, url) {
  const site = await summary(env, 'site');
  const origin = url.origin;
  return text(`# The Triangle Desk

> A source-linked directory of ${site ? site.total.toLocaleString('en-US') : 'many'} health research works connected to Raleigh, Durham, Chapel Hill, and Research Triangle Park (Orange, Durham, and Wake counties, North Carolina). Catalog edition ${catalogDate}.

Each publication page names the Triangle institutions on the source record and links to the publisher, DOI, PubMed, and Europe PMC. Cite the publication itself for findings; cite The Triangle Desk for its Triangle connection.

## Search and data

- [Search](${origin}/discover/works/?q=pfas): add \`q\` and filters such as \`institution\`, \`county\`, \`topic\`, \`year\`, \`format\`.
- [Directory API](${origin}/api/directory/works?q=pfas): the same search as JSON. See the [OpenAPI description](${origin}/api/openapi.json).
- [One work](${origin}/api/directory/works/doi:10.1001/jama.2024.24543) by archive ID.
- [Feeds](${origin}/discover/updates.xml): Atom, with the same filters as search.
- [Publication archive](${origin}/api/publications.jsonl.gz): every record as gzip-compressed JSON Lines.

## Browse

- [Institutions](${origin}/discover/institutions/)
- [Connections across the three counties](${origin}/discover/connections/)
- [Regional Data Commons](${origin}/discover/data/commons/): measures, service sites and hospital finances.
- [Topics](${origin}/discover/topic/clinical-care/), [counties](${origin}/discover/county/durham/)
- [Methodology](${origin}/discover/methodology/): what is included, and what Verified and Listed mean.
`);
}
