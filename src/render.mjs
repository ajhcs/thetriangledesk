import { catalogDate, counties, formats, institutionKinds, kinds, topics } from './catalog.mjs';
import { countyGlyph, countyMap, escape, monthlyChart, number, triangleFigure } from './charts.mjs';

export { escape };
export const worksPath = '/discover/works/';
export const facetPath = (facet, id) => `/discover/${facet}/${id}/`;
export const workPath = item => (item.curated ? `/discover/listing/${item.id}/` : `/discover/publication/${item.slug}/`);
export const searchUrl = params => {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    for (const entry of [value].flat()) if (entry !== undefined && entry !== null && entry !== '') query.append(key, entry);
  }
  const text = query.toString();
  return text ? `${worksPath}?${text}` : worksPath;
};

const repository = 'https://github.com/ajhcs/thetriangledesk';
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function formatDate(date) {
  if (!date) return '';
  const [year, month, day] = date.split('-');
  if (!month) return year;
  if (!day) return `${months[Number(month) - 1]} ${year}`;
  return `${months[Number(month) - 1]} ${Number(day)}, ${year}`;
}
const editionLabel = formatDate(catalogDate);
const plural = (count, one, many = `${one}s`) => `${number(count)} ${count === 1 ? one : many}`;
const percent = (part, whole) => (whole ? `${Math.round((part / whole) * 100)}%` : '—');
const searchIcon = '<svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5"/><path d="m12.7 12.7 4.3 4.3"/></svg>';
const arrow = '<span class="arrow" aria-hidden="true">→</span>';
const external = '<span class="arrow" aria-hidden="true">↗</span>';

const nav = [
  ['publication', '/discover/publications/', 'Publications'],
  ['project', '/discover/software/', 'Software'],
  ['study', '/discover/studies/', 'Studies'],
  ['dataset', '/discover/datasets/', 'Datasets'],
  ['institutions', '/discover/institutions/', 'Institutions'],
  ['connections', '/discover/connections/', 'Connections'],
  ['about', '/discover/methodology/', 'About'],
];

const brand = `<img class="brand-mark" src="/assets/mark.svg" width="30" height="30" alt=""><span class="brand-name">The Triangle Desk</span>`;

export function page({ title, description, path, body, section, headerSearch = true, searchCount, head = '' }) {
  const navigation = nav.map(([key, url, label]) =>
    `<a href="${url}"${section === key || path === url ? ' aria-current="page"' : ''}>${label}</a>`).join('');
  const quickSearch = headerSearch ? `<form class="quick-search" action="${worksPath}" method="get" role="search">
        <label class="sr-only" for="quick-q">Search the catalog</label>
        ${searchIcon}<input id="quick-q" name="q" type="search" placeholder="Search ${searchCount ? number(searchCount) : ''} works" maxlength="200" autocomplete="off">
      </form>` : '';
  return `<!doctype html>
<html lang="en-US">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${escape(title)}${path === '/' ? '' : ' · The Triangle Desk'}</title>
<meta name="description" content="${escape(description)}">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="alternate" type="application/atom+xml" title="The Triangle Desk" href="/discover/updates.xml">
<link rel="preload" href="/assets/fonts/source-serif-4-latin-opsz-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/assets/fonts/public-sans-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<script src="/assets/theme.js"></script>
<link rel="stylesheet" href="/assets/site.css">${head}
</head>
<body>
<a class="skip-link" href="#main">Skip to content</a>
<header class="masthead">
  <div class="frame masthead-inner">
    <a class="brand" href="/"${path === '/' ? ' aria-current="page"' : ''}>${brand}</a>
    <nav class="site-nav" aria-label="Primary">${navigation}</nav>
    ${quickSearch}
  </div>
</header>
<main id="main" tabindex="-1">${body}</main>
<footer class="footer">
  <div class="horizon" aria-hidden="true">
    <svg class="stars" viewBox="0 0 300 70"><path d="M42 52 150 14 258 52Z"/><circle cx="150" cy="14" r="2.6"/><circle cx="42" cy="52" r="2.2"/><circle cx="258" cy="52" r="2.2"/></svg>
    <span class="layer far"></span><span class="layer mid"></span><span class="layer near"></span>
  </div>
  <div class="footer-body">
    <div class="frame footer-inner">
      <div class="footer-brand">
        <a class="brand" href="/">${brand}</a>
        <p>Health research from Raleigh, Durham, Chapel Hill, and Research Triangle Park. Catalog edition ${editionLabel}.</p>
      </div>
      <nav class="footer-nav" aria-label="Footer">
        <div><h2>Explore</h2><a href="/discover/new/">What’s new</a><a href="${worksPath}">Search</a><a href="/discover/institutions/">Institutions</a><a href="/discover/connections/">Connections</a></div>
        <div><h2>Data</h2><a href="/discover/data/">Downloads and API</a><a href="/discover/updates.xml">Atom feed</a><a href="/discover/methodology/">Methodology</a><a href="${repository}">Source code</a></div>
      </nav>
      <div class="theme-control" role="group" aria-label="Color theme" hidden>
        <button type="button" data-theme-choice="light" aria-pressed="false">Day</button>
        <button type="button" data-theme-choice="dark" aria-pressed="false">Night</button>
        <button type="button" data-theme-choice="system" aria-pressed="true">Auto</button>
      </div>
    </div>
  </div>
</footer>
</body>
</html>\n`;
}

// Shared pieces --------------------------------------------------------------

function searchForm(id, { value = '', placeholder = 'Search titles, subjects, journals, authors, or institutions', autofocus = false } = {}) {
  return `<form class="search" action="${worksPath}" method="get" role="search" id="${id}">
    <label class="sr-only" for="${id}-q">Search the catalog</label>
    <div class="search-box">
      ${searchIcon}
      <input id="${id}-q" name="q" type="search" value="${escape(value)}" placeholder="${escape(placeholder)}" maxlength="200" autocomplete="off"${autofocus ? ' autofocus' : ''}>
      <button class="search-button" type="submit"><span>Search</span>${arrow}</button>
    </div>
  </form>`;
}

// Hide parent institutions when a more specific unit is also listed.
export function specificInstitutions(ids, institutions) {
  const listed = new Set(ids);
  return ids.filter(id => !ids.some(other => other !== id && institutions[other].ancestors.includes(id) && listed.has(other)));
}

function institutionNames(item, institutions, limit = 3) {
  const specific = specificInstitutions(item.institutions, institutions);
  const shown = specific.slice(0, limit).map(id => escape(institutions[id].short));
  if (specific.length > limit) shown.push(`+${specific.length - limit}`);
  return shown.join(', ');
}

export function workItem(item, ctx, { level = 3, compact = false } = {}) {
  const format = formats[item.format];
  if (compact) {
    return `<li class="work compact"><p class="kicker"><span class="fmt fmt-${format.group}">${format.name}</span>${item.venue ? `<span class="venue">${escape(item.venue)}</span>` : ''}${item.date ? `<span>${item.date.slice(0, 4)}</span>` : ''}</p><h${level}><a href="${workPath(item)}">${escape(item.title)}</a></h${level}></li>`;
  }
  const parts = [];
  if (item.venue) parts.push(`<span class="venue">${escape(item.venue)}</span>`);
  else if (item.publisher) parts.push(`<span class="venue">${escape(item.publisher)}</span>`);
  if (item.date) parts.push(`<time datetime="${item.date}">${formatDate(item.date)}</time>`);
  const flags = [];
  if (item.retracted) flags.push('<span class="flag warn">Retracted</span>');
  if (item.openAccess) flags.push('<span class="flag open">Open access</span>');
  if (!item.verified) flags.push('<span class="flag">Listed</span>');
  return `<li class="work">
    <p class="kicker"><span class="fmt fmt-${format.group}">${format.name}</span>${parts.join('')}</p>
    <h${level}><a href="${workPath(item)}">${escape(item.title)}</a></h${level}>
    <p class="work-meta">${countyGlyph(item.counties)}<span>${institutionNames(item, ctx.institutions)}</span>${flags.join('')}</p>
  </li>`;
}
const workList = (items, ctx, options) => `<ol class="works">${items.map(item => workItem(item, ctx, options)).join('')}</ol>`;

function bars(rows, { className = '', note = '' } = {}) {
  const maximum = Math.max(1, ...rows.map(row => row.count));
  return `<ul class="bars ${className}">${rows.map(row => `<li style="--share:${((row.count / maximum) * 100).toFixed(1)}%"${row.county ? ` class="county-${row.county}"` : ''}>
    <a href="${escape(row.path)}">${escape(row.name)}</a><span class="count">${number(row.count)}</span></li>`).join('')}</ul>${note}`;
}

function stat(value, label, detail = '') {
  return `<div class="stat"><dt>${label}</dt><dd><strong>${value}</strong>${detail ? `<span>${detail}</span>` : ''}</dd></div>`;
}

function sectionHead(title, link = '', level = 2) {
  return `<div class="section-head"><h${level}>${title}</h${level}>${link}</div>`;
}

function chips(rows, path) {
  return `<ul class="chips">${rows.map(([name, count]) => `<li><a href="${escape(path(name))}">${escape(name)} <span>${number(count)}</span></a></li>`).join('')}</ul>`;
}

// Home ------------------------------------------------------------------------

export function home(ctx, map) {
  const { stats, institutions } = ctx;
  const countyRows = Object.entries(counties).map(([id, county]) => ({
    id, name: county.name, path: facetPath('county', id), count: ctx.countyTotals[id],
  }));
  const formatRows = stats.formats.filter(([, count]) => count > 0).slice(0, 7).map(([id, count]) => ({
    name: formats[id].plural, count, path: searchUrl({ format: id }),
  }));
  const curated = ['project', 'study', 'dataset', 'regional-data'].map(id => ({
    name: kinds[id].name, path: kinds[id].path, count: ctx.curatedCounts[id] ?? 0,
  }));
  const topicRows = stats.topics.map(([id, count]) => ({ name: topics[id].name, count, path: facetPath('topic', id) }));
  const familyRows = ctx.families.slice(0, 12).map(id => ({
    name: institutions[id].name, count: ctx.familyCounts.get(id), path: facetPath('institution', id), county: institutions[id].county,
  }));
  const year = catalogDate.slice(0, 4);
  return page({
    title: 'The Triangle Desk · Health research from the Research Triangle', path: '/', headerSearch: false,
    description: `Search ${number(ctx.total)} health research publications, studies, software, and datasets from Raleigh, Durham, Chapel Hill, and Research Triangle Park.`,
    body: `<div class="home">
      <section class="hero">
        <div class="frame hero-inner">
          <div class="hero-copy">
            <p class="eyebrow">Raleigh · Durham · Chapel Hill · Research Triangle Park</p>
            <h1>Health research from the <em>Research Triangle</em></h1>
            <p class="lede">A source-linked directory of ${number(ctx.total)} publications, studies, software projects, and datasets with an author, site, or sponsor in Orange, Durham, or Wake County.</p>
            ${searchForm('home-search')}
            <p class="examples">Try <a href="${searchUrl({ q: 'opioid use disorder' })}">opioid use disorder</a>, <a href="${searchUrl({ q: 'PFAS' })}">PFAS</a>, <a href="${searchUrl({ q: 'machine learning', topic: 'medical-imaging' })}">imaging AI</a>, or <a href="/discover/new/">what’s new</a>.</p>
          </div>
          <figure class="hero-figure">
            ${ctx.triangle}
            <figcaption>Works connected to each county, and the works that connect them. <a href="/discover/connections/">Explore connections ${arrow}</a></figcaption>
          </figure>
        </div>
      </section>
      <div class="frame">
        <dl class="stat-row">
          ${stat(number(ctx.publicationCount), 'Publications', `${formatDate(ctx.coverage.from)} – ${formatDate(ctx.coverage.to)}`)}
          ${stat(number(ctx.familyCount), 'Institutions', `${number(ctx.unitCount)} schools, centers, and sites`)}
          ${stat(percent(stats.open, stats.count), 'Open access', `${number(stats.open)} free to read`)}
          ${stat(number(ctx.venueCount), 'Journals', `led by ${escape(stats.venues[0][0])}`)}
        </dl>
        <section class="pulse">
          ${sectionHead('Publications by month', `<a href="/discover/publications/">All publications ${arrow}</a>`)}
          ${monthlyChart(stats.months, { from: ctx.chartRange.from, to: ctx.chartRange.to, label: 'Triangle publications by month', link: y => searchUrl({ year: y }) })}
          <p class="chart-note">Each column is a month of publication dates. ${ctx.outsideRange ? `${number(ctx.outsideRange)} works with earlier dates or year-only dates are not shown.` : ''}</p>
        </section>
        <div class="home-grid">
          <section class="home-counties">
            ${sectionHead('Counties')}
            ${countyMap(map, countyRows)}
            <ul class="county-key">${countyRows.map(row => `<li class="county-${row.id}"><a href="${row.path}">${row.name}</a> <span>${number(row.count)}</span></li>`).join('')}</ul>
          </section>
          <section>
            ${sectionHead('Topics')}
            ${bars(topicRows)}
          </section>
          <section>
            ${sectionHead('Formats')}
            ${bars(formatRows)}
            <h3 class="minor-head">Beyond publications</h3>
            ${bars(curated, { className: 'curated' })}
          </section>
        </div>
        <section class="home-institutions">
          ${sectionHead(`Institutions <span class="heading-count">${number(ctx.familyCount)}</span>`, `<a href="/discover/institutions/">All institutions and units ${arrow}</a>`)}
          ${bars(familyRows, { className: 'columns' })}
        </section>
        <div class="home-split">
          <section>
            ${sectionHead('Recently published', `<a href="/discover/new/">What’s new ${arrow}</a>`)}
            ${workList(ctx.latest.slice(0, 6), ctx)}
          </section>
          <section class="home-subjects">
            ${sectionHead(`Most-studied subjects in ${year}`)}
            ${chips(ctx.yearTerms, name => searchUrl({ term: name, year }))}
            <p class="chart-note">Medical Subject Headings on ${year} works, leaving out general headings such as age groups and study designs.</p>
          </section>
        </div>
      </div>
    </div>`,
  });
}

// Search ----------------------------------------------------------------------

export function searchPage(ctx, initial) {
  return page({
    title: 'Search', path: worksPath, headerSearch: false, section: 'search',
    description: `Search ${number(ctx.total)} health research works from the Research Triangle.`,
    head: '\n<link rel="preload" href="/api/search/meta.json" as="fetch" crossorigin>',
    body: `<div class="frame search-page">
      <header class="search-head">
        <h1 class="sr-only">Search the catalog</h1>
        ${searchForm('catalog-search', { autofocus: false })}
      </header>
      <div class="search-layout">
        <aside class="facets" aria-label="Filters">
          <details class="facet-drawer" open>
            <summary>Filters</summary>
            <div id="facets" class="facet-groups"><p class="facet-loading">Loading filters…</p></div>
          </details>
        </aside>
        <section class="search-results" aria-label="Results">
          <div class="results-bar">
            <p id="result-count" role="status" aria-live="polite">Newest ${number(initial.length)} of ${number(ctx.total)} works</p>
            <label class="sort">Sort <select id="sort" name="sort">
              <option value="">Best match</option><option value="newest">Newest</option><option value="oldest">Oldest</option><option value="title">Title A–Z</option>
            </select></label>
          </div>
          <div id="active-filters" class="active-filters" hidden></div>
          <div id="insight" class="insight" hidden></div>
          <ol class="works" id="results">${initial.map(item => workItem(item, ctx, { level: 2 })).join('')}</ol>
          <p class="empty" id="empty-results" hidden>No works match. Try fewer words or remove a filter.</p>
          <div class="more-row"><button type="button" class="more-button" id="more" hidden>Show more</button><p id="loading" class="loading" hidden></p></div>
        </section>
      </div>
      <script type="module" src="/assets/search.js"></script>
    </div>`,
  });
}

// Records ---------------------------------------------------------------------

function institutionLinks(ids, institutions) {
  return specificInstitutions(ids, institutions).map(id => {
    const item = institutions[id];
    const chain = item.ancestors.length ? ` <span class="chain">${item.ancestors.map(parent => escape(institutions[parent].short)).join(' · ')}</span>` : '';
    return `<li><a href="${facetPath('institution', id)}">${escape(item.name)}</a>${chain}</li>`;
  }).join('');
}

function countyLinks(list) {
  return list.map(id => `<a class="county-link county-${id}" href="${facetPath('county', id)}">${counties[id].name}</a>`).join(', ');
}

const accessLabel = access => {
  if (!access) return '';
  const status = { open: 'Open access', 'accepted manuscript': 'Accepted manuscript', 'free to read': 'Free to read' }[access.status] ?? access.status;
  return `${status}${access.license ? ` · ${escape(access.license.toUpperCase().replace('CC ', 'CC '))}` : ''}`;
};

function authorList(item) {
  const authors = item.authors;
  const render = author => {
    const name = escape(author.name);
    const label = author.regional ? `<span class="regional">${name}</span>` : name;
    return author.orcid ? `${label}<a class="orcid" href="https://orcid.org/${author.orcid}" aria-label="ORCID for ${name}">iD</a>` : label;
  };
  const head = authors.slice(0, 16).map(render).join(', ');
  const rest = authors.slice(16);
  const missing = item.authorCount - authors.length;
  const more = missing > 0 ? ` <span class="muted">and ${plural(missing, 'more author')}</span>` : '';
  if (!rest.length) return `<p class="byline">${head}${more}</p>`;
  return `<p class="byline">${head}, <details class="more-authors"><summary>${plural(rest.length + Math.max(missing, 0), 'more author')}</summary>${rest.map(render).join(', ')}${more}</details></p>`;
}

function versionLink(id, ctx) {
  const other = ctx.byId.get(id);
  if (other) return `<a href="${workPath(other)}">${escape(other.title)}</a>`;
  const [scheme, value] = [id.slice(0, id.indexOf(':')), id.slice(id.indexOf(':') + 1)];
  const href = scheme === 'doi' ? `https://doi.org/${value}` : scheme === 'pmid' ? `https://pubmed.ncbi.nlm.nih.gov/${value}/` : `https://arxiv.org/abs/${value}`;
  return `<a href="${escape(href)}">${escape(id)}</a>`;
}

export function publicationRecord(item, ctx, similar, more) {
  const { institutions } = ctx;
  const format = formats[item.format];
  const topic = topics[item.topic];
  const anyRegional = item.authors.some(author => author.regional);
  const facts = [
    ['Topic', `<a href="${facetPath('topic', item.topic)}">${topic.name}</a>`],
    ['Journal', item.venue ? `<a href="${escape(searchUrl({ venue: item.venue }))}">${escape(item.venue)}</a>` : ''],
    ['Published', formatDate(item.date)],
    ['DOI', item.doi ? `<a href="https://doi.org/${escape(item.doi)}">${escape(item.doi)}</a>` : ''],
    ['PubMed', item.pmid ? `<a href="https://pubmed.ncbi.nlm.nih.gov/${item.pmid}/">${item.pmid}</a>` : ''],
    ['PubMed Central', item.pmcid ? `<a href="https://pmc.ncbi.nlm.nih.gov/articles/${item.pmcid}/">${item.pmcid}</a>` : ''],
    ['arXiv', item.arxiv ? `<a href="https://arxiv.org/abs/${escape(item.arxiv)}">${escape(item.arxiv)}</a>` : ''],
    ['Access', accessLabel(item.openAccess) || 'Subscription or unknown'],
  ];
  const primary = specificInstitutions(item.institutions, institutions)[0];
  return page({
    title: item.title, path: workPath(item), section: 'publication', searchCount: ctx.total,
    description: `${format.name}${item.venue ? ` in ${item.venue}` : ''}${item.date ? `, ${formatDate(item.date)}` : ''}. ${item.connection}`,
    body: `<article class="frame record">
      <nav class="crumbs" aria-label="Breadcrumb"><a href="/discover/publications/">Publications</a><span aria-hidden="true">/</span><a href="${facetPath('topic', item.topic)}">${topic.name}</a></nav>
      <p class="kicker"><span class="fmt fmt-publication">${format.name}</span>${item.venue ? `<span class="venue">${escape(item.venue)}</span>` : ''}${item.date ? `<time datetime="${item.date}">${formatDate(item.date)}</time>` : ''}</p>
      <h1>${escape(item.title)}</h1>
      ${item.retracted ? '<p class="notice warn"><strong>Retracted.</strong> The publisher has retracted this work. It stays listed so links to it keep working.</p>' : ''}
      ${authorList(item)}
      ${anyRegional ? `<p class="byline-key"><span class="regional">Highlighted</span> authors list a Triangle affiliation on the source record.</p>` : ''}
      <div class="actions">
        <a class="button primary" href="${escape(item.url)}">Read the publication ${external}</a>
        ${item.openAccess?.url ? `<a class="button" href="${escape(item.openAccess.url)}">Free full text ${external}</a>` : ''}
        <a class="button quiet" href="${escape(item.source)}">Europe PMC record ${external}</a>
      </div>
      ${item.preprintOf ? `<p class="notice">This work has a preprint: ${versionLink(item.preprintOf, ctx)}</p>` : ''}
      ${item.publishedAs ? `<p class="notice">This preprint was published as ${versionLink(item.publishedAs, ctx)}</p>` : ''}
      <div class="record-grid">
        <section class="panel connection">
          <h2 class="label">Triangle connection</h2>
          <div class="connection-head">${countyGlyph(item.counties, 46)}<div>
            <span class="badge ${item.verified ? 'verified' : 'listed'}">${item.verified ? 'Verified' : 'Listed'}</span>
            <p>${escape(item.connection)}</p>
          </div></div>
          <dl class="facts">
            <div><dt>Institutions</dt><dd><ul class="plain">${institutionLinks(item.institutions, institutions)}</ul></dd></div>
            <div><dt>${item.counties.length > 1 ? 'Counties' : 'County'}</dt><dd>${item.counties.length ? countyLinks(item.counties) : '<span class="muted">No county-level site on record</span>'}</dd></div>
          </dl>
          <p class="fine"><a href="/discover/methodology/#labels">What Verified and Listed mean</a></p>
        </section>
        <section class="panel">
          <h2 class="label">Publication record</h2>
          <dl class="facts">${facts.filter(([, value]) => value).map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
          <p class="fine">Added ${formatDate(item.added)} · Source checked ${formatDate(item.checked)}</p>
        </section>
      </div>
      ${item.terms.length ? `<section class="subjects"><h2 class="label">Subject headings</h2><ul class="chips">${item.terms.map(term =>
        `<li><a href="${escape(searchUrl({ term }))}">${escape(term)}</a></li>`).join('')}</ul></section>` : ''}
      ${similar.length ? `<section class="related">${sectionHead('Similar research in the Triangle')}<p class="section-note">Works that share subject headings or title words with this one.</p>${workList(similar, ctx, { compact: true })}</section>` : ''}
      ${more.length ? `<section class="related">${sectionHead(`More ${topic.name.toLowerCase()} from ${escape(institutions[primary].name)}`, `<a href="${escape(searchUrl({ institution: primary, topic: item.topic, sort: 'newest' }))}">See all ${arrow}</a>`)}${workList(more, ctx, { compact: true })}</section>` : ''}
      <p class="record-foot"><a href="${repository}/issues/new?title=${encodeURIComponent(`Correction: ${item.id}`)}">Suggest a correction</a></p>
    </article>`,
  });
}

export function curatedRecord(item, ctx) {
  const { institutions } = ctx;
  const kind = kinds[item.group];
  const facts = [
    ['Institutions', `<ul class="plain">${institutionLinks(item.institutions, institutions)}</ul>`],
    [item.coverage ? 'County coverage' : item.counties.length > 1 ? 'Counties' : 'County', countyLinks(item.counties)],
    ['Topics', item.topics.map(id => `<a href="${facetPath('topic', id)}">${topics[id].name}</a>`).join(', ')],
    [kind.date, formatDate(item.date)],
    ['Identifier', item.identifier ? escape(item.identifier) : ''],
  ];
  const related = (item.related ?? []).map(id => ctx.curatedById.get(id)).filter(Boolean);
  return page({
    title: item.title, path: workPath(item), section: item.group, searchCount: ctx.total,
    description: `${kind.singular} in The Triangle Desk research catalog. Source: ${item.publisher}.`,
    body: `<article class="frame record">
      <nav class="crumbs" aria-label="Breadcrumb"><a href="${kind.path}">${kind.name}</a></nav>
      <p class="kicker"><span class="fmt fmt-${item.group}">${formats[item.format].name}</span><span class="venue">${escape(item.publisher)}</span>${item.date ? `<time datetime="${item.date}">${formatDate(item.date)}</time>` : ''}</p>
      <h1>${escape(item.title)}</h1>
      <div class="actions"><a class="button primary" href="${escape(item.source)}">View at ${escape(item.publisher)} ${external}</a>${item.evidence ? `<a class="button quiet" href="${escape(item.evidence)}">Affiliation evidence ${external}</a>` : ''}</div>
      <div class="record-grid single">
        <section class="panel connection">
          <h2 class="label">Triangle connection</h2>
          <div class="connection-head">${countyGlyph(item.counties, 46)}<div><span class="badge verified">Curated</span><p>Selected by the editors from the source record${item.evidence ? ' and its affiliation evidence' : ''}.</p></div></div>
          <dl class="facts">${facts.filter(([, value]) => value).map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
        </section>
      </div>
      ${related.length ? `<section class="related">${sectionHead('Related research')}${workList(related, ctx)}</section>` : ''}
      <p class="record-foot"><a href="${repository}/issues/new?title=${encodeURIComponent(`Correction: ${item.id}`)}">Suggest a correction</a></p>
    </article>`,
  });
}

// Profiles: institutions, topics, counties ----------------------------------

export function profilePage(ctx, { path, section, crumbs, kicker, title, intro, prof, filter, aside = '', extra = '', showTopics = true, showInstitutions = true, map, county }) {
  const { institutions } = ctx;
  const search = params => searchUrl({ ...filter, ...params });
  const monthly = [...prof.months].filter(([key]) => key >= ctx.chartRange.from && key <= ctx.chartRange.to).reduce((sum, [, value]) => sum + value, 0);
  const perMonth = monthly / ctx.chartMonths;
  const topicRows = prof.topics.map(([id, count]) => ({ name: topics[id].name, count, path: search({ topic: id }) }));
  const familyRows = prof.roots.filter(([id]) => id !== filter.institution).slice(0, 8).map(([id, count]) => ({
    name: institutions[id].name, count, path: search({ institution: id }), county: institutions[id].county,
  }));
  const formatRows = prof.formats.map(([id, count]) => ({ name: formats[id].plural, count, path: search({ format: id }) }));
  const venueRows = prof.venues.slice(0, 8).map(([name, count]) => ({ name, count, path: search({ venue: name }) }));
  const shared = prof.count ? prof.multiCounty : 0;
  return page({
    title, path, section, searchCount: ctx.total,
    description: `${number(prof.count)} health research works. ${intro.replace(/<[^>]+>/g, '')}`.slice(0, 300),
    body: `<div class="frame profile">
      <nav class="crumbs" aria-label="Breadcrumb">${crumbs}</nav>
      <header class="profile-head">
        <div>
          ${kicker ? `<p class="eyebrow">${kicker}</p>` : ''}
          <h1>${escape(title)}</h1>
          ${intro ? `<p class="lede">${intro}</p>` : ''}
          ${searchForm('profile-search', { placeholder: `Search within ${number(prof.count)} works` }).replace('</form>', `${Object.entries(filter).map(([key, value]) => `<input type="hidden" name="${key}" value="${escape(value)}">`).join('')}</form>`)}
        </div>
        ${map ? `<div class="profile-map">${map}</div>` : ''}
      </header>
      <dl class="stat-row">
        ${stat(number(prof.count), 'Works', prof.count ? `about ${perMonth >= 10 ? number(Math.round(perMonth)) : perMonth.toFixed(1)} a month since 2023` : 'None catalogued yet')}
        ${stat(percent(prof.open, prof.count), 'Open access', `${number(prof.open)} free to read`)}
        ${stat(percent(shared, prof.count), 'Cross-county', `${number(shared)} span two or more counties`)}
        ${stat(percent(prof.verified, prof.count), 'Verified', `${number(prof.count - prof.verified)} listed only`)}
      </dl>
      ${prof.count >= 24 ? `<section class="pulse">${sectionHead('Publications by month')}${monthlyChart(prof.months, { from: ctx.chartRange.from, to: ctx.chartRange.to, label: title, compact: true, link: year => search({ year }) })}</section>` : ''}
      <div class="profile-grid">
        ${showTopics && topicRows.length ? `<section>${sectionHead('Topics')}${bars(topicRows)}</section>` : ''}
        ${showInstitutions && familyRows.length ? `<section>${sectionHead(filter.institution ? 'Works with' : 'Institutions')}${bars(familyRows)}</section>` : ''}
        ${aside}
        ${venueRows.length ? `<section>${sectionHead('Journals')}${bars(venueRows)}</section>` : ''}
        ${formatRows.length > 1 ? `<section>${sectionHead('Formats')}${bars(formatRows)}</section>` : ''}
        ${prof.terms.length ? `<section class="span-2">${sectionHead('Subject headings')}${chips(prof.terms.slice(0, 22), name => search({ term: name }))}</section>` : ''}
      </div>
      ${extra}
      <section class="related">
        ${sectionHead('Latest work', `<a class="button" href="${escape(search({ sort: 'newest' }))}">Search all ${number(prof.count)} ${arrow}</a>`)}
        ${workList(prof.latest, ctx)}
      </section>
    </div>`,
  });
}

export function institutionPage(ctx, id, prof) {
  const { institutions } = ctx;
  const item = institutions[id];
  const crumbs = [`<a href="/discover/institutions/">Institutions</a>`, ...[...item.ancestors].reverse().map(parent =>
    `<a href="${facetPath('institution', parent)}">${escape(institutions[parent].short)}</a>`)].join('<span aria-hidden="true">/</span>');
  const places = [...new Set(item.sites.map(site => site.place))];
  const kicker = [institutionKinds[item.kind] ?? item.kind, places.slice(0, 3).join(', ')].filter(Boolean).join(' · ');
  const links = [item.homepage ? `<a href="${escape(item.homepage)}">Website ${external}</a>` : '', item.ror ? `<a href="${escape(item.ror)}">ROR record ${external}</a>` : ''].filter(Boolean).join(' · ');
  const children = item.children.map(child => [child, ctx.unitCounts.get(child) ?? 0]).sort((a, b) => b[1] - a[1]);
  const aside = children.length ? `<section>${sectionHead('Schools, centers, and sites')}${bars(children.map(([child, count]) => ({
    name: institutions[child].name, count, path: facetPath('institution', child),
  })))}</section>` : '';
  const sites = item.sites.length ? `<section class="sites">${sectionHead('Locations on record')}<ul class="site-list">${item.sites.map(site =>
    `<li><span>${escape(site.name)}</span><span class="muted">${escape(site.place)} · ${escape(site.county)} County</span><a href="${escape(site.source)}" aria-label="Source for ${escape(site.name)}">source</a></li>`).join('')}</ul></section>` : '';
  const parent = item.parent ? `Part of <a href="${facetPath('institution', item.parent)}">${escape(institutions[item.parent].name)}</a>. ` : '';
  return profilePage(ctx, {
    path: facetPath('institution', id), section: 'institutions', crumbs, kicker, title: item.name,
    intro: `${parent}${links}`, prof, filter: { institution: id }, aside, extra: sites,
  });
}

export function institutionsIndex(ctx) {
  const { institutions } = ctx;
  const tree = (id, depth) => {
    const item = institutions[id];
    const count = ctx.unitCounts.get(id) ?? 0;
    const children = item.children.map(child => [child, ctx.unitCounts.get(child) ?? 0]).sort((a, b) => b[1] - a[1]);
    return `<li class="depth-${depth}"><a href="${facetPath('institution', id)}">${escape(item.name)}</a><span class="count">${count ? number(count) : '—'}</span>${children.length ? `<ul>${children.map(([child]) => tree(child, depth + 1)).join('')}</ul>` : ''}</li>`;
  };
  const families = ctx.families.map(id => {
    const item = institutions[id];
    const count = ctx.familyCounts.get(id) ?? 0;
    return `<section class="family county-${item.county ?? 'none'}" style="--share:${((count / ctx.familyCounts.get(ctx.families[0])) * 100).toFixed(2)}%">
      <header><h2><a href="${facetPath('institution', id)}">${escape(item.name)}</a></h2><p><span>${institutionKinds[item.kind] ?? item.kind}</span>${item.counties.map(c => `<span class="county-tag county-${c}">${counties[c].name}</span>`).join('')}</p><strong>${number(count)}</strong></header>
      ${item.children.length ? `<details${count > 2000 ? ' open' : ''}><summary>${plural(countDescendants(id, institutions), 'unit')}</summary><ul class="tree">${item.children.map(child => [child, ctx.unitCounts.get(child) ?? 0]).sort((a, b) => b[1] - a[1]).map(([child]) => tree(child, 1)).join('')}</ul></details>` : ''}
    </section>`;
  }).join('');
  return page({
    title: 'Institutions', path: '/discover/institutions/', section: 'institutions', searchCount: ctx.total,
    description: `${ctx.familyCount} Triangle institutions and their schools, centers, and sites, with counts of catalogued research.`,
    body: `<div class="frame directory">
      <header class="page-head"><p class="eyebrow">Directory</p><h1>Institutions</h1>
      <p class="lede">${number(ctx.familyCount)} organizations and ${number(ctx.unitCount)} of their schools, centers, hospitals, and sites. Counts are works with at least one author affiliation naming the institution or one of its units.</p></header>
      <div class="families">${families}</div>
    </div>`,
  });
}

function countDescendants(id, institutions) {
  return institutions[id].children.reduce((sum, child) => sum + 1 + countDescendants(child, institutions), 0);
}

// Connections -----------------------------------------------------------------

export function connectionsPage(ctx, { matrix, families, bridging, topicShares }) {
  const { institutions } = ctx;
  const maximum = Math.max(1, ...matrix.values());
  const header = families.map(id => `<th scope="col"><a href="${facetPath('institution', id)}">${escape(institutions[id].short)}</a></th>`).join('');
  const rows = families.map(row => `<tr><th scope="row"><a href="${facetPath('institution', row)}">${escape(institutions[row].short)}</a></th>${families.map(column => {
    if (row === column) return '<td class="self" aria-label="Same institution"></td>';
    const count = matrix.get([row, column].sort().join('|')) ?? 0;
    const level = count ? Math.max(0.06, Math.log(count + 1) / Math.log(maximum + 1)) : 0;
    return `<td style="--level:${(level * 100).toFixed(1)}%"${level > 0.62 ? ' class="hi"' : ''}>${count ? `<a href="${escape(searchUrl({ institution: [row, column] }))}" aria-label="${number(count)} works by ${escape(institutions[row].short)} and ${escape(institutions[column].short)}">${number(count)}</a>` : '<span aria-label="None">·</span>'}</td>`;
  }).join('')}</tr>`).join('');
  return page({
    title: 'Connections across the Triangle', path: '/discover/connections/', section: 'connections', searchCount: ctx.total,
    description: 'How research in Orange, Durham, and Wake counties connects: shared works between counties and co-authorship between institutions.',
    body: `<div class="frame connections">
      <header class="page-head"><p class="eyebrow">Connections</p><h1>How the Triangle works together</h1>
      <p class="lede">Most research here is tied to a single county. These are the works that bridge them, and the institutions that write together most often.</p></header>
      <div class="connections-top">
        <figure class="connections-figure">${ctx.triangle}<figcaption>Circle size follows each county’s total. Line weight follows works shared between two counties; the center counts works tied to all three. Select any part to see those works.</figcaption></figure>
        <section>
          ${sectionHead('Topics that cross county lines')}
          <p class="section-note">Share of each topic’s works connected to two or more counties.</p>
          <ul class="bars share">${topicShares.map(row => `<li style="--share:${(row.share * 100 / topicShares[0].share).toFixed(1)}%"><a href="${escape(searchUrl({ topic: row.id, span: 'multi' }))}">${escape(topics[row.id].name)}</a><span class="count">${(row.share * 100).toFixed(1)}%</span></li>`).join('')}</ul>
        </section>
      </div>
      <section class="matrix-section">
        ${sectionHead('Institutions that publish together')}
        <p class="section-note">Works with authors from both institutions or their units. Darker cells mean more shared work. Select a number to see the works.</p>
        <div class="matrix-scroll" tabindex="0" role="region" aria-label="Co-authorship table"><table class="matrix"><thead><tr><td></td>${header}</tr></thead><tbody>${rows}</tbody></table></div>
      </section>
      <section class="related">
        ${sectionHead('Recent work across all three counties', `<a href="${escape(searchUrl({ county: ['orange', 'durham', 'wake'], sort: 'newest' }))}">See all ${arrow}</a>`)}
        ${workList(bridging, ctx)}
      </section>
    </div>`,
  });
}

// Kind pages ------------------------------------------------------------------

export function publicationsPage(ctx, prof) {
  return profilePage(ctx, {
    path: '/discover/publications/', section: 'publication',
    crumbs: '<a href="/">Directory</a>', kicker: 'Publication archive',
    title: 'Publications',
    intro: `Articles, reviews, trial reports, and other publications first indexed by Europe PMC from January 2023 through November 2026 with a Triangle author affiliation. <a href="/discover/methodology/">How works are included</a>.`,
    prof, filter: { group: 'publication' },
  });
}

export function curatedKindPage(ctx, group, items) {
  const kind = kinds[group];
  const intros = {
    project: 'Open-source research software with a Triangle institutional connection. Each project links to its code.',
    study: 'Clinical studies registered on ClinicalTrials.gov with a local sponsor or participating site.',
    dataset: 'Research datasets from Triangle groups, linked to the repository that holds them.',
    'regional-data': 'Public health data from agencies and organizations covering Orange, Durham, and Wake counties.',
  };
  return page({
    title: kind.name, path: kind.path, section: group, searchCount: ctx.total,
    description: intros[group],
    body: `<div class="frame directory">
      <header class="page-head"><p class="eyebrow">Curated listings</p><h1>${kind.name}</h1><p class="lede">${intros[group]}</p>
      <p class="page-note">${plural(items.length, 'listing')} · This collection is hand-curated and growing. <a href="${repository}/issues/new?title=${encodeURIComponent(`Suggest a ${kind.singular.toLowerCase()}`)}">Suggest one</a>.</p></header>
      ${workList(items, ctx, { level: 2 })}
    </div>`,
  });
}

export function newPage(ctx, items) {
  const groups = new Map();
  for (const item of items) {
    const key = item.date ? item.date.slice(0, 7) : 'undated';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return page({
    title: 'What’s new', path: '/discover/new/', section: 'new', searchCount: ctx.total,
    description: 'The most recently published research in The Triangle Desk catalog.',
    body: `<div class="frame directory">
      <header class="page-head"><p class="eyebrow">Catalog edition ${editionLabel}</p><h1>What’s new</h1>
      <p class="lede">The ${number(items.length)} most recent works by publication date. Subscribe with the <a href="/discover/updates.xml">Atom feed</a> or <a href="${escape(searchUrl({ sort: 'newest' }))}">search everything by date</a>.</p></header>
      ${[...groups].map(([key, list]) => `<section class="month-group"><h2 class="month-label">${key === 'undated' ? 'Undated' : formatDate(key)}</h2>${workList(list, ctx)}</section>`).join('')}
    </div>`,
  });
}

export function prose(ctx, path, title, description, content, section = 'about') {
  return page({
    path, title, description, section, searchCount: ctx.total,
    body: `<article class="frame prose"><h1>${escape(title)}</h1>${content}</article>`,
  });
}
