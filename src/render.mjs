import { connectPath, directoryDateFilters, siteName, siteUrl, triangleCounties } from './site.mjs';
import { catalogDate, counties, formats, institutionKinds, kinds, topics } from './catalog.mjs';
import { countyGlyph, countyMap, escape, monthlyChart, number, triangleFigure } from './charts.mjs';
import { studyEvidence, studyStatusLabel } from './study-evidence.mjs';
import { renderRecordLinks } from './record-link-view.mjs';

export { escape };
export const worksPath = '/discover/works/';
export const facetPath = (facet, id) => `/discover/${facet}/${id}/`;
export const workPath = item => (item.curated ? `/discover/listing/${item.id}/` : `/discover/publication/${item.slug}/`);
// Compact listing used in lists, search results, and the JSON API.
export const card = item => ({
  id: item.id,
  slug: item.slug,
  ...(item.curated ? { curated: true } : {}),
  title: item.title,
  format: item.format,
  group: item.group,
  venue: item.venue ?? null,
  ...(item.publisher ? { publisher: item.publisher } : {}),
  date: item.date ?? null,
  counties: item.counties,
  institutions: item.institutions,
  openAccess: item.openAccess ? 1 : 0,
  verified: Boolean(item.verified),
  ...(item.retracted ? { retracted: true } : {}),
  ...(item.study ? { identifier: item.identifier, registryStatus: item.study.overallStatus } : {}),
});
export const packProfile = prof => ({ ...prof, months: [...prof.months], years: [...prof.years], latest: prof.latest.map(card) });
export const unpackProfile = prof => ({ ...prof, months: new Map(prof.months), years: new Map(prof.years) });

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
const glyph = paths => `<svg class="glyph" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">${paths}</svg>`;
const themeIcons = {
  light: glyph('<circle cx="10" cy="10" r="3.2"/><path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4"/>'),
  dark: glyph('<path d="M15.5 12.2A6.4 6.4 0 0 1 7.8 4.5a6.4 6.4 0 1 0 7.7 7.7Z"/>'),
  system: glyph('<circle cx="10" cy="10" r="6.2"/><path d="M10 3.8a6.2 6.2 0 0 1 0 12.4Z" fill="currentColor" stroke="none"/>'),
};

const nav = [
  ['publication', '/discover/publications/', 'Publications'],
  ['project', '/discover/software/', 'Software'],
  ['study', '/discover/studies/', 'Studies'],
  ['dataset', '/discover/datasets/', 'Datasets'],
  ['data', '/discover/data/commons/', 'Commons'],
  ['about', '/discover/methodology/', 'About'],
];

const brand = `<img class="brand-mark" src="/assets/mark.svg" width="30" height="30" alt=""><span class="brand-name">The Triangle Desk</span>`;

export function page({ title, description, path, body, section, headerSearch = true, searchCount, head = '', canonical = path, noindex = false, entity }) {
  const url = canonical ? siteUrl(canonical) : '';
  const fullTitle = path === '/' ? title : `${title} · ${siteName}`;
  const webSite = { '@type': 'WebSite', '@id': siteUrl('/#website'), name: siteName, url: siteUrl('/') };
  const schema = url && !noindex ? JSON.stringify(path === '/' ? { '@context': 'https://schema.org', ...webSite, description, about: triangleCounties.map(name => ({ '@type': 'AdministrativeArea', name })) } : {
    '@context': 'https://schema.org', '@type': 'WebPage', url, name: fullTitle, description,
    isPartOf: webSite, ...(entity ? { mainEntity: entity } : {}),
  }).replaceAll('<', '\\u003c') : '';
  const navigation = nav.map(([key, url, label]) =>
    `<a href="${url}"${section === key || path === url ? ' aria-current="page"' : ''}>${label}</a>`).join('');
  return `<!doctype html>
<html lang="en-US">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${escape(fullTitle)}</title>
<meta name="description" content="${escape(description)}">
${noindex ? '<meta name="robots" content="noindex, follow">' : ''}
${url ? `<link rel="canonical" href="${escape(url)}">
<meta property="og:type" content="${entity?.['@type'] === 'ScholarlyArticle' ? 'article' : 'website'}">
<meta property="og:url" content="${escape(url)}">
<meta property="og:title" content="${escape(fullTitle)}">
<meta property="og:description" content="${escape(description)}">
<meta property="og:site_name" content="${siteName}">` : ''}
${schema ? `<script type="application/ld+json">${schema}</script>` : ''}
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="alternate" type="application/atom+xml" title="The Triangle Desk" href="/discover/updates.xml">
<link rel="preload" href="/assets/fonts/source-serif-4-latin-opsz-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/assets/fonts/public-sans-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<script src="/assets/theme.js"></script>
<link rel="stylesheet" href="/assets/site.css">
<script type="module" src="/assets/webmcp.js"></script>${head}
</head>
<body>
<a class="skip-link" href="#main">Skip to content</a>
<header class="masthead">
  <div class="frame masthead-inner">
    <a class="brand" href="/"${path === '/' ? ' aria-current="page"' : ''}>${brand}</a>
    <nav class="site-nav" aria-label="Primary">${navigation}</nav>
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
      <nav class="footer-links" aria-label="Footer">
        <a href="/discover/new/">What’s new</a><a href="${worksPath}">Search</a><a href="/discover/updates.xml">Atom feed</a><a href="/discover/data/commons/">Data commons</a><a href="/discover/data/">API and downloads</a><a href="${connectPath}">Connect an AI assistant</a><a href="/discover/institutions/">Institutions</a><a href="/discover/labs/">Labs and centers</a><a href="/discover/connections/">Connections</a><a href="${repository}">Source code</a>
      </nav>
      <div class="theme-control" role="group" aria-label="Color theme" hidden>
        <button type="button" data-theme-choice="light" aria-pressed="false">${themeIcons.light}Day</button>
        <button type="button" data-theme-choice="dark" aria-pressed="false">${themeIcons.dark}Night</button>
        <button type="button" data-theme-choice="system" aria-pressed="true" title="Follow this device’s setting">${themeIcons.system}Auto</button>
      </div>
      <p class="footer-copy"><a class="footer-brand" href="/">The Triangle Desk</a> · Health research from Raleigh, Durham, Chapel Hill, and Research Triangle Park · Catalog edition ${editionLabel}</p>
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

export function workItem(item, ctx, { level = 3, compact = false, words } = {}) {
  const format = formats[item.format];
  const kind = `<span class="fmt fmt-${format.group}">${format.name}</span>`;
  if (compact) {
    return `<li class="work compact"><h${level}><a href="${workPath(item)}">${escape(item.title)}</a></h${level}><p class="kicker">${kind}${item.venue ? `<span class="venue">${escape(item.venue)}</span>` : ''}${item.date ? `<span>${item.date.slice(0, 4)}</span>` : ''}</p></li>`;
  }
  const parts = [];
  if (item.venue) parts.push(`<span class="venue">${escape(item.venue)}</span>`);
  else if (item.publisher) parts.push(`<span class="venue">${escape(item.publisher)}</span>`);
  if (item.date) parts.push(`<time datetime="${item.date}">${formatDate(item.date)}</time>`);
  if (item.identifier && item.group === 'study') parts.push(`<span>${escape(item.identifier)}</span>`);
  if (item.registryStatus) parts.push(`<span>${escape(studyStatusLabel(item.registryStatus))}</span>`);
  const names = institutionNames(item, ctx.institutions);
  if (names || item.counties.length) parts.push(`<span class="where">${countyGlyph(item.counties)}${names}</span>`);
  if (item.retracted) parts.push('<span class="flag warn">Retracted</span>');
  if (item.openAccess) parts.push('<span>Open access</span>');
  parts.push(`<span>${item.verified ? 'Verified' : 'Listed'}</span>`);
  return `<li class="work">
    <h${level}><a href="${workPath(item)}">${highlighted(item.title, words)}</a></h${level}>
    <p class="kicker">${kind}${parts.join('')}</p>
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
  const curated = ['project', 'lab', 'study', 'dataset', 'regional-data'].map(id => ({
    name: kinds[id].name, path: kinds[id].path, count: ctx.curatedCounts[id] ?? 0,
  }));
  const topicRows = stats.topics.map(([id, count]) => ({ name: topics[id].name, count, path: facetPath('topic', id) }));
  const familyRows = ctx.families.slice(0, 12).map(id => ({
    name: institutions[id].name, count: ctx.familyCounts.get(id), path: facetPath('institution', id), county: institutions[id].county,
  }));
  const year = catalogDate.slice(0, 4);
  return page({
    title: 'The Triangle Desk · Health research from the Research Triangle', path: '/', headerSearch: false,
    description: `Search ${number(ctx.total)} health research publications, studies, software, labs, and datasets from Raleigh, Durham, Chapel Hill, and Research Triangle Park.`,
    body: `<div class="home">
      <section class="hero">
        <div class="frame hero-inner">
          <div class="hero-copy">
            <h1>The Triangle, <em>in health research.</em></h1>
            <p class="lede">A source-linked directory of ${number(ctx.total)} publications, studies, software projects, labs, and datasets from Orange, Durham, and Wake counties.</p>
            ${searchForm('home-search', { placeholder: 'Search titles, subjects, authors, institutions' })}
            <p class="examples">Try <a href="${searchUrl({ q: 'opioid use disorder' })}">opioid use disorder</a> <a href="${searchUrl({ q: 'PFAS' })}">PFAS</a> <a href="${searchUrl({ q: 'machine learning', topic: 'medical-imaging' })}">imaging AI</a> <a href="/discover/new/">what’s new</a></p>
          </div>
          <section class="hero-figure" aria-labelledby="hero-map-title">
            <h2 id="hero-map-title">Research by county</h2>
            ${countyMap(map, countyRows, { triangle: true })}
            <ul class="county-key">${countyRows.map(row => `<li class="county-${row.id}"><a href="${row.path}">${row.name}</a> <span>${number(row.count)}</span></li>`).join('')}</ul>
            <p class="hero-note"><a href="/discover/connections/">How the counties connect ${arrow}</a></p>
          </section>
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
          <section>
            ${sectionHead('Topics')}
            ${bars(topicRows)}
          </section>
          <section>
            ${sectionHead('Formats')}
            ${bars(formatRows)}
            <h3 class="minor-head">Beyond publications</h3>
            ${bars(curated, { className: 'curated' })}
            <p class="chart-note"><a href="/discover/data/commons/">Explore the regional Data Commons ${arrow}</a></p>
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

export const searchYears = ['2026', '2025', '2024', '2023'];
export const searchKeys = { single: ['q', 'group', 'format', 'topic', 'year', 'oa', 'label', 'span', 'term', 'venue', 'sort', ...Object.keys(directoryDateFilters)], multiple: ['institution', 'county'] };
const sortOptions = [['', 'Best match'], ['newest', 'Newest source date'], ['oldest', 'Oldest source date'], ['added', 'Recently added'], ['title', 'Title A–Z']];

// Builds a search URL from the current state with some values changed.
export function stateUrl(state, changes = {}, base = worksPath) {
  const next = { ...state, ...changes };
  const params = {};
  for (const key of searchKeys.single) if (next[key]) params[key] = next[key];
  for (const key of searchKeys.multiple) if (next[key]?.length) params[key] = next[key];
  if (next.page > 1) params.page = next.page;
  const url = searchUrl(params);
  return base === worksPath ? url : url.replace(worksPath, base);
}

// Wraps query words found at the start of a word in <mark>, escaping the rest.
function highlighted(text, words) {
  if (!words?.length) return escape(text);
  const pattern = new RegExp(`(^|[^\\p{L}\\p{N}])(${words.map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'giu');
  let out = '';
  let cursor = 0;
  for (const match of text.matchAll(pattern)) {
    const start = match.index + match[1].length;
    out += escape(text.slice(cursor, start)) + `<mark>${escape(match[2])}</mark>`;
    cursor = start + match[2].length;
  }
  return out + escape(text.slice(cursor));
}

// Filters sit in one row of selects above the results, as on The Valley Desk.
// Each option carries its count under the current search. The selects belong to
// the search form, so choosing one resubmits the whole search.
function filterSelect(label, name, current, options, any) {
  const items = [['', any], ...options].map(([value, text, count]) =>
    `<option value="${escape(value)}"${value === current && value ? ' selected' : ''}>${escape(text)}${count === undefined ? '' : ` (${number(count)})`}</option>`).join('');
  return `<label${current ? ' class="is-set"' : ''}><span class="sr-only">${label}</span><select form="catalog-search" name="${name}">${items}</select></label>`;
}

function filterRow(ctx, state, facets) {
  const formatCounts = new Map(facets.formats);
  const countyCounts = new Map(facets.counties);
  const yearCounts = new Map(facets.years);
  const institutionsLeft = facets.institutions.filter(([id]) => !state.institution.includes(id) && ctx.institutions[id]);
  const selects = [
    filterSelect('Kind', 'group', state.group, Object.entries(kinds).map(([id, kind]) => [id, kind.name]), 'All listings'),
    filterSelect('Format', 'format', state.format, Object.entries(formats).filter(([id]) => formatCounts.get(id) || state.format === id)
      .map(([id, item]) => [id, item.plural, formatCounts.get(id) ?? 0]), 'All formats'),
    filterSelect('Topic', 'topic', state.topic, facets.topics.filter(([id]) => topics[id]).map(([id, count]) => [id, topics[id].name, count]), 'All topics'),
    // Counties and institutions can hold several values; chosen ones stay as chips and the select adds another.
    filterSelect('County', 'county', '', Object.entries(counties).filter(([id]) => !state.county.includes(id))
      .map(([id, county]) => [id, `${county.name} County`, countyCounts.get(id) ?? 0]), state.county.length ? 'Add a county' : 'All counties'),
    filterSelect('Institution', 'institution', '', institutionsLeft.map(([id, count]) => [id, ctx.institutions[id].name, count]),
      state.institution.length ? 'Add an institution' : 'All institutions'),
    filterSelect('Year', 'year', state.year, [...searchYears, 'earlier'].filter(year => yearCounts.get(year) || state.year === year)
      .map(year => [year, year === 'earlier' ? 'Earlier or undated' : year, yearCounts.get(year) ?? 0]), 'Any year'),
    filterSelect('Access', 'oa', state.oa ? '1' : '', [['1', 'Open access', facets.open]], 'Any access'),
    filterSelect('Evidence', 'label', state.label, [['verified', 'Verified county link', facets.verified], ['listed', 'Listed only', facets.total - facets.verified]], 'Any evidence'),
    filterSelect('County span', 'span', state.span ? 'multi' : '', [['multi', 'Two or more counties', facets.multi]], 'Any county span'),
  ];
  return `<details class="filter-row" open>
    <summary>Filters</summary>
    <div class="filter-controls">${selects.join('')}<button class="button filter-submit" type="submit" form="catalog-search">Apply</button></div>
  </details>`;
}

function activeFilters(ctx, state) {
  const chips = [];
  const remove = changes => stateUrl(state, { ...changes, page: 1 });
  const labels = {
    group: value => kinds[value]?.name ?? value,
    format: value => formats[value]?.plural ?? value,
    topic: value => topics[value]?.name ?? value,
    year: value => (value === 'earlier' ? 'Earlier or undated' : value),
    oa: () => 'Open access',
    label: value => (value === 'verified' ? 'Verified county link' : 'Listed only'),
    span: () => 'Two or more counties',
    term: value => `Subject: ${value}`,
    venue: value => `Journal: ${value}`,
    ...Object.fromEntries(Object.entries(directoryDateFilters).map(([key, label]) => [key, value => `${label}: ${value}`])),
  };
  for (const [key, label] of Object.entries(labels)) if (state[key]) chips.push([label(state[key]), remove({ [key]: '' })]);
  for (const id of state.county) chips.push([`${counties[id]?.name ?? id} County`, remove({ county: state.county.filter(value => value !== id) })]);
  for (const id of state.institution) chips.push([ctx.institutions[id]?.short ?? id, remove({ institution: state.institution.filter(value => value !== id) })]);
  if (!chips.length) return '';
  const cleared = stateUrl({ q: state.q, sort: state.sort, institution: [], county: [] });
  return `<div class="active-filters">${chips.map(([label, href]) => `<a href="${escape(href)}" aria-label="Remove filter: ${escape(label)}">${escape(label)}<span aria-hidden="true">×</span></a>`).join('')}<a class="clear-all" href="${escape(cleared)}">Clear all</a></div>`;
}

function insightRow(ctx, state, facets) {
  const roots = new Map();
  for (const [id, count] of facets.institutions) {
    const root = ctx.institutions[id]?.root;
    if (root === id && !state.institution.includes(id)) roots.set(id, count);
  }
  const top = [...roots].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const years = new Map(facets.years);
  const series = [...searchYears].reverse().map(year => years.get(year) ?? 0);
  const peak = Math.max(1, ...series);
  return `<div class="insight">
    ${top.length ? `<span><strong>Most active:</strong> ${top.map(([id, count]) => `<a href="${facetPath('institution', id)}">${escape(ctx.institutions[id].short)}</a> ${number(count)}`).join(', ')}</span>` : ''}
    <span><strong>2023–26</strong> <span class="mini-bars" role="img" aria-label="By year: ${[...searchYears].reverse().map((year, index) => `${year} ${series[index]}`).join(', ')}">${series.map(value => `<i style="--v:${Math.round((value / peak) * 100)}%"></i>`).join('')}</span></span>
    <span>${percent(facets.open, facets.total)} open access</span>
  </div>`;
}

function pagination(page, pages, urlFor) {
  if (pages <= 1) return '';
  const link = (number, label = number, rel = '') => `<a href="${escape(urlFor(number))}"${number === page ? ' aria-current="page"' : ''}${rel ? ` rel="${rel}"` : ''}>${label}</a>`;
  const shown = [...new Set([1, page - 2, page - 1, page, page + 1, page + 2, pages])].filter(value => value >= 1 && value <= pages).sort((a, b) => a - b);
  const parts = [];
  shown.forEach((value, index) => {
    if (index && value - shown[index - 1] > 1) parts.push('<span aria-hidden="true">…</span>');
    parts.push(link(value));
  });
  return `<nav class="pages" aria-label="Pages">${page > 1 ? link(page - 1, '← Previous', 'prev') : ''}${parts.join('')}${page < pages ? link(page + 1, 'Next →', 'next') : ''}</nav>`;
}

export function searchPage(ctx, { state, total, items, page: current, pages, facets, words, error }) {
  const filtered = Boolean(state.q) || searchKeys.single.some(key => key !== 'q' && key !== 'sort' && state[key]) || searchKeys.multiple.some(key => state[key].length);
  // Journal and subject filters arrive by link; chosen counties and institutions are kept while a select adds another.
  const hidden = [...['term', 'venue'].filter(key => state[key]).map(key => [key, state[key]]),
    ...searchKeys.multiple.flatMap(key => state[key].map(value => [key, value]))];
  const feed = stateUrl({ ...state, sort: '', page: 1 }, {}, '/discover/updates.xml');
  const api = stateUrl({ ...state, page: 1 }, {}, '/api/directory/works');
  const first = (current - 1) * 25 + 1;
  return page({
    title: state.q ? `${state.q} · Search` : 'Search', path: worksPath, headerSearch: false, section: 'search', searchCount: ctx.total,
    description: `Search ${number(ctx.total)} health research works from the Research Triangle.`,
    noindex: current > 1 || !items.length || stateUrl(state) !== worksPath,
    head: `\n<link rel="alternate" type="application/atom+xml" title="Feed for this search" href="${escape(feed)}">`,
    body: `<div class="frame search-page">
      <header class="search-head">
        <h1 class="sr-only">Search the catalog</h1>
        <form class="search" action="${worksPath}" method="get" role="search" id="catalog-search">
          <label class="sr-only" for="catalog-search-q">Search the catalog</label>
          <div class="search-box">${searchIcon}<input id="catalog-search-q" name="q" type="search" value="${escape(state.q)}" placeholder="Search titles, subjects, journals, authors, or institutions" maxlength="200" autocomplete="off"><button class="search-button" type="submit"><span>Search</span>${arrow}</button></div>
          ${hidden.map(([key, value]) => `<input type="hidden" name="${key}" value="${escape(value)}">`).join('')}
        </form>
        ${filterRow(ctx, state, facets)}
        <details class="filter-row date-filters"${Object.keys(directoryDateFilters).some(key => state[key]) ? ' open' : ''}>
          <summary>Date range</summary>
          <div class="filter-controls">${Object.entries(directoryDateFilters).map(([key, label]) =>
            `<label>${label}<input type="date" form="catalog-search" name="${key}" value="${escape(state[key])}"></label>`).join('')}
            <button class="button filter-submit" type="submit" form="catalog-search">Apply dates</button></div>
        </details>
      </header>
      <div class="search-layout">
        <section class="search-results" aria-label="Results">
          <div class="results-bar">
            <p id="result-count" role="status">${error ? escape(error) : `<strong>${number(total)}</strong> ${total === 1 ? 'work' : 'works'}${state.q ? ` for “${escape(state.q)}”` : ''}${pages > 1 ? ` <span class="muted">· ${number(first)}–${number(Math.min(total, first + 24))}</span>` : ''}`}</p>
            <div class="results-tools">
              <label class="sort"><span>Sort</span>
                <select form="catalog-search" name="sort">${sortOptions.map(([value, label]) => `<option value="${value}"${state.sort === value ? ' selected' : ''}>${label}</option>`).join('')}</select>
              </label>
              <a class="feed-link" href="${escape(feed)}" title="Atom feed for this search">Feed</a>
              <a class="feed-link" href="${escape(api)}" title="This search as JSON">JSON</a>
            </div>
          </div>
          ${activeFilters(ctx, state)}
          ${filtered && total > 2 ? insightRow(ctx, state, facets) : ''}
          <ol class="works" id="results">${items.map(item => workItem(item, ctx, { level: 2, words })).join('')}</ol>
          ${!items.length && !error ? '<p class="empty">No works match. Try fewer words or remove a filter.</p>' : ''}
          ${pagination(current, pages, value => stateUrl(state, { page: value }))}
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
    entity: { '@type': 'ScholarlyArticle', headline: item.title, url: siteUrl(workPath(item)), sameAs: item.url,
      ...(item.date ? { datePublished: item.date } : {}), ...(item.doi ? { identifier: item.doi } : {}),
      ...(item.venue ? { isPartOf: { '@type': 'Periodical', name: item.venue } } : {}),
      author: item.authors.filter(author => author.name).map(author => ({ '@type': 'Person', name: author.name, ...(author.orcid ? { sameAs: 'https://orcid.org/' + author.orcid } : {}) })),
      citation: item.source,
    },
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
      ${renderRecordLinks(item.links)}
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
    [item.geographyRole === 'institution_location' ? 'Institution counties' : item.coverage ? 'County coverage' : item.counties.length > 1 ? 'Counties' : 'County', countyLinks(item.counties)],
    ['Topics', item.topics.map(id => `<a href="${facetPath('topic', id)}">${topics[id].name}</a>`).join(', ')],
    [kind.date, formatDate(item.date)],
    ['Identifier', item.identifier ? escape(item.identifier) : ''],
    ['Access', item.access ? escape(item.access) : ''],
    ['License', item.license ? escape(item.license) : ''],
  ];
  const affiliations = item.affiliations?.map(association => {
    const institution = institutions[association.institution];
    const role = escape(association.role.replaceAll('_', ' '));
    const evidence = `<a href="${escape(association.evidence)}">Evidence</a>`;
    return `<li><strong>${escape(institution.name)}</strong> · ${role} · ${evidence}</li>`;
  }) ?? [];
  if (affiliations.length) facts.push(['Affiliation evidence', `<ul class="plain">${affiliations.join('')}</ul>`]);
  if (item.fileEvidence) facts.push(['Repository files', `<a href="${escape(item.fileEvidence)}">File metadata</a>`]);
  const related = (item.related ?? []).map(id => ctx.curatedById.get(id)).filter(Boolean);
  return page({
    title: item.title, path: workPath(item), section: item.group, searchCount: ctx.total,
    entity: { '@type': { dataset: 'Dataset', 'regional-data': 'Dataset', project: 'SoftwareSourceCode', study: 'MedicalStudy' }[item.group] ?? 'CreativeWork',
      name: item.title, url: siteUrl(workPath(item)), sameAs: item.source,
      ...(item.identifier ? { identifier: item.identifier } : {}), ...(item.publisher ? { publisher: { '@type': 'Organization', name: item.publisher } } : {}),
      ...(item.date ? { datePublished: item.date } : {}),
    },
    description: `${kind.singular} in The Triangle Desk research catalog. Source: ${item.publisher}.`,
    body: `<article class="frame record">
      <nav class="crumbs" aria-label="Breadcrumb"><a href="${kind.path}">${kind.name}</a></nav>
      <p class="kicker"><span class="fmt fmt-${item.group}">${formats[item.format].name}</span><span class="venue">${escape(item.publisher)}</span>${item.date ? `<time datetime="${item.date}">${formatDate(item.date)}</time>` : ''}</p>
      <h1>${escape(item.title)}</h1>
      <div class="actions"><a class="button primary" href="${escape(item.source)}">View at ${escape(item.publisher)} ${external}</a>${item.evidence ? `<a class="button quiet" href="${escape(item.evidence)}">${item.study ? 'Registry record' : 'Source evidence'} ${external}</a>` : ''}</div>
      ${item.study ? `<div class="record-grid single">${studyEvidence(item, ctx)}</div>` : `<div class="record-grid single">
        <section class="panel connection">
          <h2 class="label">Triangle connection</h2>
          <div class="connection-head">${countyGlyph(item.counties, 46)}<div><span class="badge verified">Curated</span><p>Selected by the editors from the source record${item.evidence ? ' and its affiliation evidence' : ''}.</p></div></div>
          <dl class="facts">${facts.filter(([, value]) => value).map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
        </section>
      </div>`}
      ${renderRecordLinks(item.links)}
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
  const feedUrl = searchUrl(filter).replace(worksPath, '/discover/updates.xml');
  return page({
    title, path, section, searchCount: ctx.total,
    head: `\n<link rel="alternate" type="application/atom+xml" title="${escape(title)} feed" href="${escape(feedUrl)}">`,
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
        ${sectionHead('Latest work', `<span class="head-links"><a href="${escape(feedUrl)}">Feed</a><a class="button" href="${escape(search({ sort: 'newest' }))}">Search all ${number(prof.count)} ${arrow}</a></span>`)}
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
      <header class="page-head"><nav class="crumbs" aria-label="Breadcrumb"><a href="${worksPath}">Directory</a></nav><h1>Institutions</h1>
      <p class="lede">${number(ctx.familyCount)} organizations and ${number(ctx.unitCount)} of their schools, centers, hospitals, and sites. Counts include records linked to each institution or its units.</p></header>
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
    return `<td style="--level:${(level * 100).toFixed(1)}%"${level > 0.62 ? ' class="hi"' : ''}>${count ? `<a href="${escape(searchUrl({ group: 'publication', institution: [row, column] }))}" aria-label="${number(count)} works by ${escape(institutions[row].short)} and ${escape(institutions[column].short)}">${number(count)}</a>` : '<span aria-label="None">·</span>'}</td>`;
  }).join('')}</tr>`).join('');
  return page({
    title: 'Connections across the Triangle', path: '/discover/connections/', section: 'connections', searchCount: ctx.total,
    description: 'How research in Orange, Durham, and Wake counties connects: shared works between counties and co-authorship between institutions.',
    body: `<div class="frame connections">
      <header class="page-head"><nav class="crumbs" aria-label="Breadcrumb"><a href="${worksPath}">Directory</a></nav><h1>How the Triangle works together</h1>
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

export function curatedKindPage(ctx, group, { items, total, page: current, pages, pageSize }) {
  const kind = kinds[group];
  const intros = {
    project: 'Research software with a Triangle institutional connection, linked to its code or archived deposit.',
    lab: 'Research laboratories and centers at Triangle institutions, linked to their official pages.',
    study: 'ClinicalTrials.gov studies with a Triangle site or lead sponsor. Each record shows site and sponsorship evidence separately.',
    dataset: 'Research data packages with a documented Triangle connection. Access terms vary by repository.',
    'regional-data': 'Public health data from agencies and organizations covering Orange, Durham, and Wake counties.',
  };
  const first = (current - 1) * pageSize + 1;
  const range = items.length ? `Showing ${number(first)}–${number(first + items.length - 1)} of ${number(total)}` : 'No listings yet';
  const pageUrl = value => value === 1 ? kind.path : `${kind.path}?page=${value}`;
  // Research and regional datasets share one Datasets section, as on The Valley Desk.
  const data = group === 'dataset' || group === 'regional-data';
  const heading = data ? 'Datasets' : kind.name;
  const tally = id => `<a href="${kinds[id].path}"${id === group ? ' aria-current="page"' : ''}><b>${number(ctx.curatedCounts[id] ?? 0)}</b> ${kinds[id].name.toLowerCase()}</a>`;
  const ledger = data ? `<p class="ledger">${tally('dataset')} and ${tally('regional-data')}</p>` : '';
  const commons = data ? `<p class="page-note">Explore the <a href="/discover/data/commons/">regional data commons</a> · <a href="/discover/data/commons/?view=observations">Health measures</a> · <a href="/discover/data/commons/?view=places">Service sites</a> · <a href="/discover/data/commons/?view=finances">Hospital finance</a></p>` : '';
  return page({
    title: current === 1 ? kind.name : `${kind.name} · Page ${number(current)}`, path: kind.path, canonical: pageUrl(current), section: data ? 'dataset' : group, searchCount: ctx.total,
    description: intros[group],
    body: `<div class="frame directory listing">
      <header class="page-head"><nav class="crumbs" aria-label="Breadcrumb"><a href="${worksPath}">Directory</a></nav><h1>${heading}</h1><p class="lede">${data ? 'Browse datasets made by Triangle researchers and public datasets about the region.' : intros[group]}</p>${commons}</header>
      <div class="results-bar">${ledger}<p id="result-count">${range} · <a href="${escape(searchUrl({ group }))}">Search ${kind.name.toLowerCase()}</a></p></div>
      ${workList(items, ctx, { level: 2 })}
      ${pagination(current, pages, pageUrl)}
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
      <header class="page-head"><nav class="crumbs" aria-label="Breadcrumb"><a href="${worksPath}">Directory</a></nav><h1>What’s new</h1>
      <p class="lede">The ${number(items.length)} most recent works by publication date. Subscribe with the <a href="/discover/updates.xml">Atom feed</a> or <a href="${escape(searchUrl({ sort: 'newest' }))}">search everything by date</a>.</p></header>
      ${[...groups].map(([key, list]) => `<section class="month-group"><h2 class="month-label">${key === 'undated' ? 'Undated' : formatDate(key)}</h2>${workList(list, ctx)}</section>`).join('')}
    </div>`,
  });
}

export function prose(ctx, path, title, description, content, section = 'about', metadata = {}) {
  return page({
    path, title, description, section, searchCount: ctx?.total, ...metadata,
    body: `<article class="frame prose"><h1>${escape(title)}</h1>${content}</article>`,
  });
}

// Fixed pages -------------------------------------------------------------------

export function dataPage(ctx) {
  const manifest = ctx.manifest;
  const rows = [
    ['Records', number(manifest.records)], ['Distinct works', number(manifest.distinct_works)],
    ['Preprint and published pairs', number(manifest.explicit_version_pairs)],
    ['First indexed', `${formatDate(manifest.first_index_coverage_from)} – ${formatDate(manifest.first_index_coverage_through)}`],
    ['Audit sample per yearly cohort', number(manifest.independent_audit_sample_per_cohort)],
    ['SHA-256 (compressed)', `<code>${manifest.sha256_compressed}</code>`],
  ];
  return prose(ctx, '/discover/data/', 'Downloads and API', 'Download the Triangle Desk publication archive and use the directory API.', `
  <p class="lede">Everything on this site is built from open files. Download them, query them, and reuse them under their licenses.</p>
  <h2>Downloads</h2>
  <ul class="download-list">
    <li><a href="/api/publications.jsonl.gz">Publication archive</a><span>${number(manifest.records)} records · gzip-compressed JSON Lines · one work per line</span></li>
    <li><a href="/api/publications.schema.json">Record schema</a><span>JSON Schema for each archive line</span></li>
    <li><a href="/api/publication-institutions.json">Institution reference</a><span>${number(Object.keys(ctx.institutions).length)} institutions with parents, ROR IDs, and sourced sites</span></li>
    <li><a href="/api/publications-manifest.json">Archive manifest</a><span>Counts per yearly cohort and SHA-256 checksums</span></li>
  </ul>
  <h2 id="api">Directory API</h2>
  <p>JSON endpoints take the same filters as <a href="${worksPath}">search</a>, so any search can be fetched as data. Every search page links its JSON and its feed. Responses allow cross-origin requests.</p>
  <ul class="download-list">
    <li><a href="/api/directory/works?q=pfas"><code>/api/directory/works</code></a><span>Search and filter works. Up to 100 per page with <code>limit</code> and <code>page</code>.</span></li>
    <li><a href="/api/directory/works/doi:10.1001/jama.2024.24543"><code>/api/directory/works/{id}</code></a><span>One work by archive ID, such as <code>doi:…</code> or <code>pmid:…</code></span></li>
    <li><a href="/api/directory/institutions"><code>/api/directory/institutions</code></a><span>Institutions with parents, sites, and counts</span></li>
    <li><a href="/api/directory/summary"><code>/api/directory/summary</code></a><span>Counts by topic, format, county, and institution</span></li>
    <li><a href="/api/openapi.json"><code>/api/openapi.json</code></a><span>OpenAPI description of these endpoints</span></li>
  </ul>
  <p><a href="${connectPath}">Connect an AI assistant</a> to use these records and the Data Commons through MCP.</p>
  <h2>Feeds</h2>
  <p>The <a href="/discover/updates.xml">Atom feed</a> lists the newest works. Add any search filter to follow a subject, institution, or county, for example <a href="/discover/updates.xml?institution=nc-state">NC State</a> or <a href="/discover/updates.xml?q=pfas">PFAS</a>.</p>
  <h2>Archive manifest</h2>
  <dl class="facts">${rows.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
  <h2>Regional data</h2>
  <p>Query measures, service sites, and hospital finances in the <a href="/discover/data/commons/">Data Commons</a>. Browse <a href="/discover/data/commons/?view=filings">hospital filings</a> by campus, license, Medicare provider, or system. See also the <a href="${kinds['regional-data'].path}">regional dataset directory</a>.</p>`, 'data');
}

export function methodologyPage(ctx) {
  const manifest = ctx.manifest;
  return prose(ctx, '/discover/methodology/', 'About The Triangle Desk', 'Scope, sources, and methods for the Triangle research directory.', `
  <p class="lede">The Triangle Desk indexes health research connected to Raleigh, Durham, Chapel Hill, and Research Triangle Park, covering Orange, Durham, and Wake counties.</p>
  <h2>What is included</h2>
  <ul>
    <li><strong>Publications</strong> first indexed by Europe PMC from ${formatDate(manifest.first_index_coverage_from)} through ${formatDate(manifest.first_index_coverage_through)}, where an author affiliation names a Triangle institution. Each yearly cohort was audited with an independent sample of ${manifest.independent_audit_sample_per_cohort} records.</li>
    <li><strong>Software projects</strong> link to their code and have a Triangle institutional connection. <strong>Labs and centers</strong> link to first-party research pages.</li>
    <li><strong>Clinical studies</strong> link to ClinicalTrials.gov and have a local sponsor or participating site.</li>
    <li><strong>Datasets</strong> link to the repository that holds them. Regional datasets cover at least one of the three counties.</li>
  </ul>
  <h2 id="labels">Verified and Listed</h2>
  <p><strong>Verified</strong> publications have an author affiliation that names an institution with a sourced site in one of the three counties. <strong>Listed</strong> publications have a Triangle affiliation with county-level evidence still pending. Directory listings identify their own evidence, including software affiliation, dataset repository attribution, and study sites or sponsorship.</p>
  <h2>Counting</h2>
  <p>A work can belong to several institutions, topics, and counties, so totals across a list add up to more than the number of works. Institution counts include works credited to their schools, centers, and sites. Cross-county works have evidence for at least two counties. Clinical study counts use named sites, and sponsor affiliations are shown separately on the study page.</p>
  <h2>Topics and subjects</h2>
  <p>Each publication has one topic assigned in the archive. Subject headings are the Medical Subject Headings and keywords on the Europe PMC record. Profiles leave out general headings such as age groups, sex, and study design.</p>
  <h2>Search</h2>
  <p>Search matches words in titles, subject headings, journals, author names, and institution names, including the start of longer words. “Best match” ranks title matches above subject, journal, and author matches. Put a phrase in quotes to match it exactly.</p>
  <h2>Dates</h2>
  <p>Publication dates keep their original precision: a day, a month, or a year. Monthly charts use works with at least a month. Some journal issues carry dates later than the catalog edition.</p>
  <h2>Sources and credits</h2>
  <p>Bibliographic data comes from <a href="https://europepmc.org/">Europe PMC</a>. County boundaries are from the U.S. Census Bureau’s <a href="${escape(ctx.mapSource)}">2024 cartographic boundary files</a>. The record schema is adapted from <a href="https://thevalleydesk.org/">The Valley Desk</a> under its MIT license. Type is set in Source Serif 4 and Public Sans under the SIL Open Font License.</p>
  <p>See something wrong? <a href="${repository}/issues/new">Open an issue</a>.</p>`);
}

export function notFoundPage(ctx) {
  return prose(ctx, '/404', 'Page not found', 'The requested page could not be found.', `
  <p class="lede">The link may be old or mistyped.</p>
  <p><a class="button primary" href="${worksPath}">Search the catalog</a></p>`, 'about', { canonical: null, noindex: true });
}
