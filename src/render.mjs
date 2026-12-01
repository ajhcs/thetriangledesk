import { catalogDate, counties, institutions, kinds, topics } from './catalog.mjs';

export const worksPath = '/discover/works/';
export const recordPath = id => `/discover/listing/${id}/`;
export const facetPath = (facet, id) => `/discover/${facet}/${id}/`;
export const escape = value => String(value).replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);

const region = 'Healthcare research in the Research Triangle';
const searchIcon = '<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.25"/><path d="m12.5 12.5 4 4"/></svg>';
const brand = '<span class="brand-mark" aria-hidden="true"></span><span>The Triangle Desk</span>';
const nav = [
  ...Object.values(kinds).filter(kind => kind.nav).map(kind => [kind.path, kind.nav]),
  ['/discover/data/', 'Data'],
  ['/discover/methodology/', 'About'],
];

export function page({ title, description, path, body }) {
  const navigation = nav.map(([url, label]) =>
    `<a href="${url}"${path === url ? ' aria-current="page"' : ''}>${label}</a>`).join('');
  return `<!doctype html>
<html lang="en-US">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <title>${escape(title)} · The Triangle Desk</title>
  <meta name="description" content="${escape(description)}">
  <link rel="icon" href="/assets/mark.svg" type="image/svg+xml">
  <link rel="alternate" type="application/atom+xml" title="The Triangle Desk updates" href="/discover/updates.xml">
  <script src="/assets/theme.js"></script>
  <link rel="stylesheet" href="/assets/site.css">
</head>
<body>
  <a class="skip-link" href="#main">Skip to content</a>
  <header class="masthead">
    <div class="frame masthead-inner">
      <a class="brand" href="/"${path === '/' ? ' aria-current="page"' : ''}>${brand}</a>
      <nav class="primary" aria-label="Primary">${navigation}</nav>
    </div>
  </header>
  <main id="main" tabindex="-1">${body}</main>
  <footer class="footer">
    <div class="frame footer-inner">
      <div>
        <a class="brand" href="/">${brand}</a>
        <p>Raleigh · Durham · Chapel Hill</p>
      </div>
      <nav aria-label="Footer">
        <a href="/discover/new/">What’s new</a>
        <a href="${worksPath}">Search</a>
        <a href="/discover/updates.xml">Feed</a>
        <a href="/discover/methodology/#data">Data and API</a>
      </nav>
      <div class="theme-control" role="group" aria-label="Color theme" hidden>
        <button type="button" data-theme-choice="light" aria-pressed="false">Day</button>
        <button type="button" data-theme-choice="dark" aria-pressed="false">Night</button>
        <button type="button" data-theme-choice="system" aria-pressed="true">Auto</button>
      </div>
    </div>
  </footer>
</body>
</html>\n`;
}

function searchForm(id, controls = '') {
  return `<form action="${worksPath}" method="get" role="search" id="${id}">
    <div class="search-box">
      ${searchIcon}
      <label class="sr-only" for="${id}-q">Search research listings</label>
      <input id="${id}-q" name="q" type="search" placeholder="Search a subject or institution" maxlength="200">
      <button class="search-button" type="submit">Search</button>
    </div>
    ${controls}
  </form>`;
}

function tally(title, rows, className = '', note = '') {
  const maximum = Math.max(...rows.map(row => row.count), 1);
  return `<section class="tally ${className}">
    <h2>${title}</h2>
    <ul>${rows.map(row => `<li style="--share:${(row.count / maximum * 100).toFixed(1)}%"><a href="${row.path}">${escape(row.name)}</a><span>${row.count}</span></li>`).join('')}</ul>
    ${note}
  </section>`;
}

function countyMap(map, rows) {
  const largest = Math.max(1, ...rows.map(row => row.count));
  const shapes = rows.map(({ id, name, count, path }) => {
    const label = `${name} County, ${count} ${count === 1 ? 'listing' : 'listings'}`;
    const tone = Math.round(15 + 37 * Math.sqrt(count / largest));
    return `<a href="${path}" class="map-county" style="--tone:${tone}%" aria-label="${label}" tabindex="0"><title>${label}</title><path d="${map.counties[id]}" fill-rule="evenodd"/></a>`;
  }).join('');
  const labels = rows.map(({ id, name }) => {
    const [x, y] = map.labels[id];
    return `<text x="${x}" y="${y}" class="map-county-name">${name.toUpperCase()}</text>`;
  }).join('');
  const places = map.places.map(([name, x, y, dx, dy, anchor]) =>
    `<circle cx="${x}" cy="${y}" r="${name === 'RTP' ? 2 : 2.7}"/><text x="${x + dx}" y="${y + dy}" text-anchor="${anchor}">${name}</text>`).join('');
  return `<section class="counties">
    <h2>Counties</h2>
    <svg class="county-map" viewBox="${map.viewBox}" aria-label="Map of the Research Triangle in North Carolina">
      <g class="map-context" aria-hidden="true">${map.context.map(path => `<path d="${path}"/>`).join('')}</g>
      <g class="map-boundaries">${shapes}</g>
      <g class="map-labels" aria-hidden="true">${labels}${places}</g>
    </svg>
    <ul class="county-links">${rows.map(({ path, name, count }) =>
      `<li><a href="${path}">${name} <span>${count}</span></a></li>`).join('')}</ul>
  </section>`;
}

export function home(snapshot, map) {
  const urlFor = query => `${worksPath}?q=${encodeURIComponent(query)}`;
  const countyRows = Object.entries(counties).map(([id, county]) => ({
    id, name: county.name, path: facetPath('county', id), count: snapshot.counts.county[id],
  }));
  const typeRows = Object.entries(kinds).map(([id, kind]) => ({
    name: kind.name, path: kind.path, count: snapshot.counts.kind[id],
  }));
  const topicRows = Object.entries(topics).map(([id, name]) => ({
    name, path: facetPath('topic', id), count: snapshot.counts.topic[id],
  })).filter(row => row.count).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const institutionRows = Object.entries(institutions).map(([id, institution]) => ({
    name: institution.name, path: facetPath('institution', id), count: snapshot.counts.institution[id],
  })).filter(row => row.count).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const newest = '<p class="tally-note"><a href="/discover/new/">What’s new in the catalog</a></p>';
  return page({
    title: region, path: '/',
    description: 'Browse publications, software, clinical studies, and datasets from Raleigh, Durham, Chapel Hill, and Research Triangle Park.',
    body: `<div class="frame home">
      <header class="home-head">
        <p class="region">Raleigh · Durham · Chapel Hill · Research Triangle Park</p>
        <h1>${region}</h1>
        ${searchForm('home-search')}
        <p class="examples">Try <a href="${urlFor('medical imaging')}">medical imaging</a>, <a href="${urlFor('Duke')}">Duke</a>, or <a href="${urlFor('osteoarthritis')}">osteoarthritis</a>. <a href="${worksPath}">Browse all ${snapshot.records.length} listings</a>.</p>
      </header>
      <div class="home-ways">
        ${countyMap(map, countyRows)}
        ${tally('Types', typeRows, 'types', newest)}
        ${tally('Topics', topicRows)}
        ${tally(`Institutions <span class="heading-count">${institutionRows.length}</span>`, institutionRows, 'institution-tally')}
      </div>
    </div>`,
  });
}

const options = (entries, label) => entries.map(([id, item]) =>
  `<option value="${id}">${escape(label(item))}</option>`).join('');

function filter(name, label, all, entries) {
  return `<div class="filter">
    <label for="filter-${name}">${label}</label>
    <select name="${name}" id="filter-${name}"><option value="">${all}</option>${entries}</select>
  </div>`;
}

export function resultList(records) {
  return records.map(item => `<li class="result">
    <p class="result-type">${kinds[item.kind].singular}</p>
    <h2><a href="${recordPath(item.id)}">${escape(item.title)}</a></h2>
    <p class="metadata">${escape(item.institutions.map(id => institutions[id].name).join(' · '))}${item.date ? ` · ${escape(item.date.slice(0, 4))}` : ''}</p>
  </li>`).join('');
}

function countText(count) {
  return `${count} ${count === 1 ? 'listing' : 'listings'}`;
}

export function listing({ title, intro, path, records, searchable = false, facet = {}, website }) {
  const controls = `<div class="filters">
    ${filter('kind', 'Type', 'All types', options(Object.entries(kinds), item => item.name))}
    ${filter('county', 'County', 'All counties', options(Object.entries(counties), item => item.name))}
    ${filter('institution', 'Institution', 'All institutions', options(Object.entries(institutions), item => item.name))}
    ${filter('topic', 'Topic', 'All topics', options(Object.entries(topics), item => item))}
    ${filter('sort', 'Sort', 'Relevance', '<option value="recent">Newest source date</option><option value="title">Title A–Z</option>')}
  </div>`;
  const params = new URLSearchParams(facet);
  const searchPath = params.size ? `${worksPath}?${params}` : worksPath;
  const searchLink = `<a class="back" href="${searchPath}">${params.size ? 'Search within these listings' : 'Search all research'}</a>`;
  return page({
    title, description: intro || 'Search the Triangle Desk research catalog.', path,
    body: `<section class="frame directory">
      <header class="directory-head"><h1>${escape(title)}</h1>${intro ? `<p>${escape(intro)}</p>` : ''}${website ? `<p><a href="${escape(website)}">Institution website</a></p>` : ''}</header>
      ${searchable ? searchForm('catalog-search', controls) : searchLink}
      <div class="results-head">
        <p id="result-count" role="status">${countText(records.length)}</p>
        ${searchable ? `<a href="${worksPath}" id="clear-filters" hidden>Clear filters</a>` : ''}
      </div>
      <ol class="results" id="results">${resultList(records)}</ol>
      ${searchable ? '<p class="empty" id="empty-results" hidden>Try another subject or clear a filter.</p><script type="module" src="/assets/search.js"></script>' : ''}
    </section>`,
  });
}

const linkList = (values, dictionary, facet, name) => values.map(id =>
  `<a href="${facetPath(facet, id)}">${escape(name(dictionary[id]))}</a>`).join(' · ');

export function record(item, byId) {
  const kind = kinds[item.kind];
  const facts = [
    ['Institution', linkList(item.institutions, institutions, 'institution', institution => institution.name)],
    [item.coverage ? 'County coverage' : 'County', linkList(item.counties, counties, 'county', county => county.name)],
    ['Topic', linkList(item.topics, topics, 'topic', topic => topic)],
    [kind.date, item.date ? escape(item.date) : ''],
    ['Identifier', item.identifier ? escape(item.identifier) : ''],
    ['Catalog edition', catalogDate],
  ];
  return page({
    title: item.title, description: `${kind.singular} in the Triangle Desk research catalog. Source: ${item.publisher}.`, path: recordPath(item.id),
    body: `<article class="frame record">
      <a class="back" href="${kind.path}">${kind.name}</a>
      <p class="result-type">${kind.singular}</p>
      <h1>${escape(item.title)}</h1>
      <a class="source-button" href="${escape(item.source)}">View at ${escape(item.publisher)}</a>
      <dl class="facts">${facts.filter(([, value]) => value).map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
      ${item.evidence ? `<p><a href="${escape(item.evidence)}">Affiliation evidence</a></p>` : ''}
      ${item.related ? `<section class="related"><h2>Related research</h2><ul>${item.related.map(id =>
        `<li><a href="${recordPath(id)}">${escape(byId.get(id).title)}</a></li>`).join('')}</ul></section>` : ''}
    </article>`,
  });
}

export function prose(path, title, description, content) {
  return page({
    path, title, description,
    body: `<article class="frame prose"><h1>${escape(title)}</h1>${content}</article>`,
  });
}
