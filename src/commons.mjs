import { siteUrl } from './site.mjs';
import { escape, page } from './render.mjs';

export const commonsPath = '/discover/data/commons/';
export const dataApiPath = '/api/data/v1';
export const commonsSourcePath = id => `${commonsPath}datasets/${encodeURIComponent(id)}/`;
export const countyNames = { '37063': 'Durham County', '37135': 'Orange County', '37183': 'Wake County' };
export const geographyLevels = { county: 'County', tract: 'Census tract', zcta: 'Census ZIP area (ZCTA)', facility: 'Facility' };
export const viewNames = {
  observations: 'Health measures', measures: 'Find measures', places: 'Service sites', finances: 'Hospital finance', filings: 'Hospital filings', datasets: 'Sources', geographies: 'Geographies',
};

const style = `<style>
.commons .page-head { max-width: 57rem; }
.commons-nav { display: flex; flex-wrap: wrap; gap: .45rem; margin: 1.3rem 0 1.4rem; padding: 0 0 1rem; border-bottom: 1px solid var(--line); }
.commons-nav a { display: inline-block; padding: .5rem .75rem; border-radius: var(--radius); font-size: .9rem; }
.commons-nav a[aria-current] { background: var(--button); color: var(--button-text); font-weight: 650; text-decoration: none; }
.commons-form { display: flex; flex-wrap: wrap; align-items: end; gap: .8rem; margin: .9rem 0; }
.commons-form label { display: grid; gap: .24rem; min-width: min(100%, 7rem); font-size: .83rem; font-weight: 650; }
.commons-form .commons-wide { flex: 1 1 22rem; }
.commons-form button, .commons-form input, .commons-form select { font: inherit; font-size: .88rem; color: var(--ink); background: var(--panel);
  border: 1px solid var(--line); border-radius: var(--radius); padding: .46rem .65rem; min-height: 2.55rem; max-width: 100%; }
.commons-form select, .commons-form input { width: 100%; min-width: 0; }
.commons-form button { color: var(--button-text); background: var(--button); border-color: transparent; font-weight: 650; cursor: pointer; }
.commons-meta { margin: 1rem 0; color: var(--muted); font-size: .88rem; line-height: 1.5; }
.commons-meta p + p { margin-top: .35rem; }
.commons-actions { display: flex; flex-wrap: wrap; gap: .8rem; margin: 1rem 0; font-size: .88rem; }
.commons-entries { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr)); gap: .8rem; list-style: none; padding: 0; }
.commons-card { min-width: 0; padding: .85rem 1rem; background: var(--panel); border: 1px solid var(--line); border-radius: var(--radius); }
.commons-map { margin: 0 0 1.2rem; padding: .65rem .8rem; background: var(--panel); max-width: 37rem;
  border: 1px solid var(--line); border-radius: var(--radius); }
.commons-map svg { display: block; width: 100%; height: auto; }
.commons-map figcaption { color: var(--muted); font-size: .8rem; }
.commons-map path { fill: var(--sunk); stroke: var(--muted); stroke-width: .7px; fill-rule: evenodd; }
.commons-map text { fill: var(--ink); font: 650 16px var(--sans); paint-order: stroke; stroke: var(--panel); stroke-width: 3px; }
.commons-map circle { fill: var(--brand); stroke: var(--panel); stroke-width: 1.2px; }
.commons-card h2, .commons-card h3 { margin: 0 0 .35rem; overflow-wrap: anywhere; }
.commons-card p, .commons-card details { margin: .35rem 0 0; line-height: 1.45; font-size: .88rem; overflow-wrap: anywhere; }
.commons-card details { border-top: 1px solid var(--line); padding-top: .45rem; }
.commons-card details summary { cursor: pointer; font-weight: 650; }
.commons-card dl { margin-top: .5rem; }
.commons-card dl div { display: flex; flex-wrap: wrap; justify-content: space-between; gap: .15rem .5rem; padding: .24rem 0; border-bottom: 1px solid var(--line); }
.commons-card dt { color: var(--muted); }
.commons-card dd { margin-left: auto; }
.commons-table-wrap { overflow-x: auto; max-width: 100%; background: var(--panel); border: 1px solid var(--line); border-radius: var(--radius); }
.commons-table { width: 100%; font-size: .86rem; border-collapse: collapse; text-align: left; }
.commons-table caption { text-align: left; padding: .75rem; font-weight: 650; }
.commons-table th, .commons-table td { vertical-align: top; padding: .55rem .75rem; border-top: 1px solid var(--line); }
.commons-table th { font-weight: 650; }
.commons-table td:first-child { min-width: 8rem; }
.commons-table .commons-num { white-space: nowrap; }
.commons-table td small { display: block; color: var(--muted); }
.commons-pager { display: flex; gap: 1rem; margin: 1rem 0 2rem; }
.commons-empty { padding: 1rem 0; }
.commons .muted { color: var(--muted); }
@media (max-width: 540px) {
  .commons-nav { gap: .12rem .38rem; }
  .commons-nav a { padding: .4rem .45rem; font-size: .82rem; }
  .commons-form label { flex: 1 1 min(42%, 10rem); min-width: 0; }
  .commons-form .commons-wide { flex: 1 1 100%; }
  .commons-table th, .commons-table td { padding: .5rem; }
}
</style>`;

const numeric = new Intl.NumberFormat('en-US', { maximumFractionDigits: 8 });
const count = value => numeric.format(value);
const shown = input => input === null || input === undefined ? 'Unavailable' : escape(typeof input === 'number' ? numeric.format(input) : input);
const escapeUrl = href => {
  try {
    const url = new URL(href);
    return ['https:', 'http:'].includes(url.protocol) ? escape(url.href) : null;
  } catch {
    return null;
  }
};
const sourceLink = (href, label) => escapeUrl(href) ? `<a href="${escapeUrl(href)}">${escape(label)}</a>` : escape(label);
const names = values => values?.map(fips => countyNames[fips] ?? fips).join(', ') || '—';

export function viewUrl(key, params = {}) {
  const query = new URLSearchParams({ view: key, ...Object.fromEntries(Object.entries(params).filter(([, value]) => value)) });
  return commonsPath + '?' + query.toString();
}
function cleanParams(state) {
  const { dataset, measure, level, county, geoid, period, type, scope, q, identifier, page, limit } = state;
  return { dataset, measure, level, county, geoid, period, type, scope, q, identifier, page: page > 1 ? page : null, limit: limit === 25 ? null : limit };
}
function formView(key, dataset) {
  return `<input type="hidden" name="view" value="${escape(key)}">${dataset ? `<input type="hidden" name="dataset" value="${escape(dataset)}">` : ''}`;
}
function select(label, key, actual, items, { any, wide = false } = {}) {
  const options = [...(any ? [['', any]] : []), ...items].map(([value, title]) =>
    `<option value="${escape(value)}"${value === actual ? ' selected' : ''}>${escape(title)}</option>`).join('');
  return `<label${wide ? ' class="commons-wide"' : ''}>${escape(label)}<select name="${escape(key)}" aria-label="${escape(label)}">${options}</select></label>`;
}
function input(label, key, value, placeholder = '') {
  return `<label>${escape(label)}<input name="${escape(key)}" value="${escape(value)}" maxlength="120"${placeholder ? ` placeholder="${escape(placeholder)}"` : ''}></label>`;
}
const countySelect = state => select('County', 'county', state.county, Object.entries(countyNames), { any: 'All counties' });
const levelSelect = (state, levels = Object.keys(geographyLevels)) =>
  select('Geography', 'level', state.level, levels.map(level => [level, geographyLevels[level]]), { any: 'All geographies' });

function sourceSelector(key, state, choices) {
  if (key === 'filings') {
    const families = new Map();
    for (const row of choices) {
      const family = row.id.startsWith('nc-renewals-') ? 'NC license renewals' :
        row.id.startsWith('cms-archive-') ? 'Dated CMS quality archives' :
        row.id.startsWith('cms-') ? 'CMS quality and surveys' :
        row.id.startsWith('medicare-') ? 'Medicare costs, payments and ownership' : 'Finances, utilities and other filings';
      if (!families.has(family)) families.set(family, []);
      families.get(family).push(row);
    }
    const options = [...families].map(([family, items]) => '<optgroup label="' + escape(family) + '">' +
      items.map(row => '<option value="' + escape(row.id) + '"' + (row.id === state.dataset ? ' selected' : '') + '>' +
        escape(row.title) + '</option>').join('') + '</optgroup>').join('');
    return `<form class="commons-form" method="get" action="${commonsPath}">${formView(key)}
      <label class="commons-wide">Dataset<select name="dataset" aria-label="Dataset">${options}</select></label><button>Choose dataset</button></form>`;
  }
  return `<form class="commons-form" method="get" action="${commonsPath}" aria-label="Choose a data source">
    ${formView(key)}
    ${select('Dataset', 'dataset', state.dataset, choices.map(row => [row.id, row.title]), { wide: true })}
    <button>Choose dataset</button>
  </form>`;
}

function filters(key, state, result) {
  let fields;
  if (key === 'observations') {
    fields = select('Measure', 'measure', state.measure, result.measures.map(row => [row.id, row.title]), { wide: true }) +
      levelSelect(state, result.filters.levels) + countySelect(state) +
      (result.filters.periods.length > 1 ? select('Period', 'period', state.period, result.filters.periods.map(value => [value, value]), { any: 'All periods' }) : '') +
      (result.filters.types.length > 1 ? select('Estimate type', 'type', state.type, result.filters.types.map(value => [value, value]), { any: 'All types' }) : '') +
      input('Geographic identifier', 'geoid', state.geoid, 'FIPS, ZCTA, or facility ID');
  } else if (key === 'measures') {
    fields = input('Find a measure', 'q', state.q, 'Diabetes or sleep') + levelSelect(state);
  } else if (key === 'filings') {
    fields = input('Reporting entity', 'q', state.q, 'Hospital, campus, or system') + countySelect(state) +
      select('Reporting scope', 'scope', state.scope, result.filters.scopes.map(v => [v,v]), { any: 'All scopes' }) +
      select('Record type', 'type', state.type, result.filters.types.map(v => [v,v]), { any: 'All records' }) +
      select('Period', 'period', state.period, result.filters.periods.map(v => [v,v]), { any: 'All periods' }) +
      input('Reporting identifier', 'identifier', state.identifier, 'License, CCN, or filing entity');
  } else if (key === 'geographies') {
    fields = levelSelect(state, ['county', 'tract', 'zcta']) + countySelect(state) + input('Place name', 'q', state.q, 'Durham County') + input('Geographic identifier', 'geoid', state.geoid, '37063');
  } else if (key === 'datasets') {
    fields = input('Find a source', 'q', state.q, 'Publisher or dataset title');
  } else {
    fields = countySelect(state) + input(key === 'finances' ? 'Filer or provider' : 'Site or city', 'q', state.q);
    if (key === 'finances') fields += input('CMS CCN or IRS EIN', 'identifier', state.identifier);
  }
  return `<form class="commons-form" method="get" action="${commonsPath}" aria-label="Filter ${escape(viewNames[key])}">
    ${formView(key, result.source?.id)}${fields}<button>Apply filters</button>
  </form>`;
}

function metadata(result, edition) {
  const { source, measure } = result;
  if (!source) return '';
  return `<div class="commons-meta">
    <p>${sourceLink(source.source, source.publisher)} · <a href="${commonsSourcePath(source.id)}">${escape(source.title)}</a>${measure ? ` · ${escape(measure.unit)}` : ''}</p>
    <p>${escape(source.notice)}${source.terms ? ` ${sourceLink(source.terms, 'Source terms')}` : ''}</p>
    ${source.dictionary ? '<p>' + sourceLink(source.dictionary, 'Publisher field definitions') + '</p>' : ''}
    ${result.labels ? '<p>' + sourceLink(result.labels.source, 'Field labels from the ' + result.labels.application_year + ' NC renewal dictionary') + '</p>' : ''}
    <p>Triangle Desk edition <time datetime="${escape(edition)}">${escape(edition)}</time></p>
  </div>`;
}

function table(caption, headers, rows) {
  return `<div class="commons-table-wrap" tabindex="0" role="region" aria-label="${escape(caption)}">
    <table class="commons-table"><caption>${escape(caption)}</caption>
      <thead><tr>${headers.map(header => `<th scope="col">${escape(header)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody>
    </table>
  </div>`;
}

function observations(rows, measure) {
  return table(measure.title, ['Geography', 'Period and type', 'Value and interval', 'Source notes'], rows.map(row => {
    const bounds = row.lower !== null && row.lower !== undefined && row.upper !== null && row.upper !== undefined
      ? `<small>${shown(row.lower)} to ${shown(row.upper)}${row.interval ? ` · ${escape(row.interval)}` : ''}</small>`
      : row.margin_of_error !== null && row.margin_of_error !== undefined ? `<small>± ${shown(row.margin_of_error)}${row.interval ? ` · ${escape(row.interval)}` : ''}</small>` : '';
    const county = row.level === 'county' ? '' : `<small>${escape(names(row.county_fips_list))}</small>`;
    const details = [row.outside_region && 'Extends outside the region', row.suppressed && 'Suppressed by source',
      row.footnote && `Note ${row.footnote}`, row.projection_status, row.comparison].filter(Boolean);
    return [`<strong>${escape(row.geography_name)}</strong><small>${escape(row.geoid)} · ${escape(geographyLevels[row.level])}</small>${county}`,
      `${escape(row.period)}<small>${escape(row.type)}</small>`,
      `<span class="commons-num">${shown(row.value)}${measure.unit === '%' && row.value !== null ? '%' : ''}</span>${bounds}`,
      details.length ? escape(details.join(' · ')) : '—'];
  }));
}

function measures(rows) {
  return table('Measures from regional sources', ['Measure', 'Dataset and publisher', 'Geographic levels'], rows.map(row => [
    `<a href="${escape(viewUrl('observations', { dataset: row.dataset, measure: row.id }))}">${escape(row.title)}</a>${row.unit ? `<br><small>${escape(row.unit)}</small>` : ''}`,
    `<a href="${commonsSourcePath(row.dataset)}">${escape(row.dataset_title)}</a><br><small>${escape(row.publisher)}</small>`,
    escape(row.levels.map(level => geographyLevels[level] ?? level).join(', ')),
  ]));
}

function geographies(rows) {
  return table('Regional geographies', ['Name', 'Identifier', 'County overlap', 'Vintage'], rows.map(row => [
    `${escape(row.name)}<small>${escape(geographyLevels[row.level])}</small>`, escape(row.id),
    `${escape(names(row.counties))}${row.other_counties?.length ? `<small>Also covers ${row.other_counties.length} counties outside the region</small>` : ''}`,
    escape(row.vintage),
  ]));
}

function cards(rows, show) {
  return `<ul class="commons-entries">${rows.map(row => `<li class="commons-card">${show(row)}</li>`).join('')}</ul>`;
}

function siteMap(plot) {
  if (!plot) return '';
  const { width, height, padding, scaleX, scaleY, minX, maxY, labels, shapes, sites } = plot;
  const marks = sites.map(site => {
    const x = (site.longitude - minX) * scaleX + padding;
    const y = (maxY - site.latitude) * scaleY + padding;
    if (x < 0 || x > width || y < 0 || y > height) return '';
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.8"><title>${escape(site.name)}</title></circle>`;
  }).filter(Boolean);
  if (!marks.length) return '';
  return `<figure class="commons-map">
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="commons-map-title">
      <title id="commons-map-title">County map of ${marks.length} service sites</title>
      ${shapes.map(shape => `<path d="${escape(shape.path)}"/>`).join('')}
      ${labels.map(label => `<text x="${label.coordinates[0]}" y="${label.coordinates[1]}" text-anchor="middle">${escape(label.name)}</text>`).join('')}
      ${marks.join('')}
    </svg>
    <figcaption>${count(marks.length)} source-geocoded sites. A service-site list follows. County boundaries from the U.S. Census Bureau.</figcaption>
  </figure>`;
}

function places(rows) {
  return cards(rows, row => {
    const address = [row.address, row.city, row.state, row.zip].filter(Boolean).join(' ');
    const attributes = [row.setting, row.organization, row.county_fips ? countyNames[row.county_fips] : null].filter(Boolean).join(' · ');
    const site = row.website ? sourceLink(row.website, row.name) : escape(row.name);
    const details = [row.hours_per_week !== null && row.hours_per_week !== undefined && `${count(row.hours_per_week)} hours/week`,
      Object.hasOwn(row, 'rating') && ('CCN ' + row.id + ' · CMS overall stars ' + (row.rating ?? 'unavailable')),
      row.provider_number && `CMS ${row.provider_number}`, row.general_beds !== null && row.general_beds !== undefined && `${count(row.general_beds)} general beds`,
      row.population_served != null && `${count(row.population_served)} people served`].filter(Boolean).join(' · ');
    return `<h2>${site}</h2><p>${escape(row.category)}${attributes ? ` · ${escape(attributes)}` : ''}</p>
      ${address ? `<p>${escape(address)}</p>` : ''}${details ? `<p class="muted">${escape(details)}</p>` : ''}`;
  });
}

const financeLabels = {
  CYTotalRevenueAmt: 'Total revenue', CYTotalExpensesAmt: 'Total expenses', CYRevenuesLessExpensesAmt: 'Revenue less expenses',
  NetAssetsOrFundBalancesEOYAmt: 'Net assets at year end', TotalCommunityBenefitExpnsAmt: 'Total expense',
  NetCommunityBenefitExpnsAmt: 'Net expense', DirectOffsettingRevenueAmt: 'Direct offsetting revenue',
  TotalExpensePct: 'Share of total expenses', FinancialAssistanceAtCostTyp: 'Financial assistance at cost',
  UnreimbursedMedicaidGrp: 'Unreimbursed Medicaid', TotalCommunityBenefitsGrp: 'Total community benefits',
  TotalFinancialAssistanceTyp: 'Total financial assistance', ResearchGrp: 'Research',
};
const fieldLabel = input => financeLabels[input] ?? input.replace(/(Amt|Grp|Typ|Txt|Pct)$/, '').replace(/([a-z])([A-Z])/g, '$1 $2');
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const displayFinance = (field, amount) => amount === null ? 'Unavailable'
  : field.endsWith('Pct') ? count(amount * 100) + '%' : usd.format(amount);

function finances(rows) {
  return cards(rows, row => {
    const county = row.county_fips ? countyNames[row.county_fips]
      : [...new Set(row.facilities?.map(site => `${site.licensed_county} County`))].join(', ');
    const values = Object.entries(row.values).map(([field, amount]) => {
      const label = field.split('/').filter(segment => !['IRS990', 'IRS990ScheduleH'].includes(segment)).map(fieldLabel).join(' · ');
      return `<div><dt>${escape(label)}</dt><dd>${escape(displayFinance(field, amount))}</dd></div>`;
    }).join('');
    const sites = row.facilities?.length ? `<details><summary>Schedule H hospital locations</summary>
      <ul>${row.facilities.map(site => `<li>${escape(site.schedule_h_hospital)} · ${escape(site.licensed_county)} County
      · License ${escape(site.state_license)} · CCN ${escape(site.cms_ccn ?? 'unavailable')}</li>`).join('')}</ul></details>` : '';
    return `<h2>${escape(row.name)}</h2><p>${escape(row.kind)} · ${escape(row.identifier)}${county ? ` · ${escape(county)}` : ''}</p>
      <p><time datetime="${escape(row.start)}">${escape(row.start)}</time> to <time datetime="${escape(row.end)}">${escape(row.end)}</time></p>
      ${row.source_url ? `<p>${sourceLink(row.source_url, 'IRS archive')}` + ` · ${escape(row.source_member)}</p>` : ''}
      <details><summary>Reported finances</summary><dl>${values}</dl></details>${sites}`;
  });
}

const renewalLabels = {
  intLicAcCareBedsAdmissions: 'Admissions to licensed acute care beds', intLicAcCareBedsDischarges: 'Discharges from licensed acute care beds',
  sngAverageDailyCensus: 'Average daily census', lngCurrentLicensedBeds: 'Current licensed beds',
  lngObservations: 'Observation patients', lngObsBeds: 'Unlicensed observation beds',
  ysnDesignatedTraumaCenter: 'Designated trauma center', lngTraumaLevel: 'Trauma designation level',
};
function filings(rows, measure, definitions) {
  return cards(rows, row => {
    const values = Object.entries(row.values).map(([key, value]) => {
      const table = row.source_record.split('/')[0];
      const label = renewalLabels[key] ?? definitions?.tables[table]?.[key] ?? key;
      const content = typeof value === 'string' && /^https?:\/\//.test(value)
        ? sourceLink(value, 'Publisher file') : shown(value);
      return `<div><dt>${escape(label)}</dt><dd>${content}</dd></div>`;
    }).join('');
    const quickFields = [
      ['intLicAcCareBedsAdmissions','Acute care admissions'], ['intLicAcCareBedsDischarges','Discharges'], ['sngAverageDailyCensus','Average daily census'],
      ['Hospital overall rating','CMS overall stars'], ['Measure Name','Measure'], ['HCAHPS Question','Survey question'], ['Score','Score'],
      ['Energy cost (USD)','Energy cost (USD)'], ['BTU per square foot','BTU per square foot'], ['Gallons per square foot','Gallons per square foot'],
      ['Series','Series'], ['Par amount (USD)','Par amount (USD)'], ['Principal outstanding (USD)','Principal outstanding (USD)'],
      ['TaxExemptBondsIssuesGrp/IssuePriceAmt','Issue price (USD)'], ['description','Service'], ['standard_charge|gross','Gross charge (USD)'],
      ['standard_charge|discounted_cash','Cash price (USD)'], ['Decision','Decision'], ['Deficiency Description','Survey finding']
    ];
    const summary = quickFields.filter(([key]) => row.values[key] != null).slice(0,3)
      .map(([key,label]) => '<div><dt>' + escape(label) + '</dt><dd>' + shown(row.values[key]) + '</dd></div>').join('');
    return `<h2>${escape(row.name)}</h2><p><strong>${escape(row.scope)}</strong> · ${escape(row.identifier)}</p>
      ${row.license_holder && row.license_holder !== row.name ? '<p>License held by ' + escape(row.license_holder) + '</p>' : ''}
      <p>${escape(row.type)} · ${escape(row.period)}${row.county_fips ? ' · ' + escape(countyNames[row.county_fips]) : ''}</p>
      ${summary ? '<dl>' + summary + '</dl>' : ''}<details><summary>Reported values</summary><dl>${values}</dl><p>${escape(row.source_record)}</p></details>
      ${row.source_url ? '<p>' + sourceLink(row.source_url, 'Original filing') + '</p>' : ''}`;
  });
}

function datasetExplorer(source) {
  if (source.status !== 'available' || !viewNames[source.kind]) return '';
  return viewUrl(source.kind, source.kind === 'geographies' ? {} : { dataset: source.id });
}

function datasets(rows) {
  return cards(rows, row => `<h2><a href="${commonsSourcePath(row.id)}">${escape(row.title)}</a></h2>
    <p>${escape(row.publisher)}${row.rows ? ` · ${count(row.rows)} rows` : ''}</p>
    <p>${escape(row.notice ?? '')}</p>`);
}

export function commonsSourcePage(source, edition) {
  const path = commonsSourcePath(source.id);
  const details = [
    ['Publisher', sourceLink(source.source, source.publisher)],
    ['Geographic coverage', escape(source.coverage)],
    ['Publisher update', escape(source.updated)],
    ['Local snapshot', source.status === 'available' ? `${count(source.rows ?? 0)} rows · ${escape(edition)}` : 'Available from the publisher'],
    ['Identifiers', escape(source.join)],
    ['Terms', source.terms ? sourceLink(source.terms, 'Publisher terms') : ''],
  ];
  const explorer = datasetExplorer(source);
  const boundarySource = source.id === 'census-acs2024-county-boundaries';
  const distributionPath = explorer ? dataApiPath + '/' + source.kind + (source.kind !== 'geographies' ? '?' + new URLSearchParams({ dataset: source.id }) : '') : '';
  const entity = {
    '@type': 'Dataset', name: source.title, identifier: source.id, url: siteUrl(path),
    description: source.notice || `Regional source dataset from ${source.publisher}.`,
    publisher: { '@type': 'Organization', name: source.publisher },
    sameAs: source.source,
    ...(Object.entries(countyNames).some(([id]) => source.counts?.[id] > 0)
      ? { spatialCoverage: Object.entries(countyNames).filter(([id]) => source.counts[id] > 0)
          .map(([, name]) => ({ '@type': 'AdministrativeArea', name: name + ', North Carolina' })) }
      : {}),
    ...(source.endpoint ? { distribution: { '@type': 'DataDownload', contentUrl: source.endpoint } } : {}),
  };
  return page({ path, title: source.title, description: entity.description, section: 'data', entity, head: style,
    body: `<article class="frame prose commons">
      <nav aria-label="Breadcrumb"><a href="${commonsPath}">Data Commons</a> / <a href="${escape(viewUrl('datasets'))}">Sources</a></nav>
      <h1>${escape(source.title)}</h1>
      <p>${escape(entity.description)}</p>
      <dl class="facts">${details.filter(([, value]) => value).map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
      <p class="commons-actions">${explorer ? `<a href="${escape(explorer)}">Explore this dataset</a>` : ''}
        <a href="${dataApiPath}/datasets/${encodeURIComponent(source.id)}">Source metadata (JSON)</a>
        ${source.dictionary ? sourceLink(source.dictionary, 'Publisher field definitions') : ''}</p>
      ${source.status === 'source link' ? `<p>${sourceLink(source.source, 'Open the publisher’s data')}</p>` : ''}
      ${source.kind === 'observations' && explorer ? `<p><a href="${escape(dataApiPath + '/measures?' + new URLSearchParams({dataset: source.id}))}">Measure definitions (JSON)</a></p>` :
        boundarySource ? `<p><a href="${dataApiPath}/county-boundaries">Download county boundaries (GeoJSON)</a></p>` :
        distributionPath ? `<p><a href="${escape(distributionPath)}">Read data (JSON)</a> · <a href="${escape(distributionPath + (distributionPath.includes('?') ? '&' : '?') + 'format=csv')}">Download first page (CSV)</a></p>` : ''}
    </article>`,
  });
}

function pageLinks(key, result, state) {
  const end = Math.ceil(result.total / result.limit);
  if (end <= 1 && state.page <= 1) return '';
  const query = cleanParams(state);
  const prev = state.page > 1 ? `<a rel="prev" href="${escape(viewUrl(key, { ...query, page: state.page - 1 }))}">Previous</a>` : '';
  const next = state.page < end ? `<a rel="next" href="${escape(viewUrl(key, { ...query, page: state.page + 1 }))}">Next</a>` : '';
  return `<nav class="commons-pager" aria-label="Results pages">${prev}${next}</nav>`;
}

const summaries = {
  measures: 'Search measure names and find the dataset, publisher, observation table, and geographic levels for each match.',
  observations: 'Compare reported values for counties, census tracts, and Census ZIP Code Tabulation Areas.',
  places: 'Find services by publisher, county, site name, or city.',
  filings: 'Explore hospital filings by reporting entity. Each record identifies the campus, license, provider, system, or debt issue it covers.',
  finances: 'Browse CMS reports by provider and IRS returns by filing organization.',
  datasets: 'Find the original publishers, source notices, and datasets available through this explorer.',
  geographies: 'Look up county and census identifiers and see which counties each Census ZIP area overlaps.',
};
const renderRows = { observations, measures, places, finances, filings, datasets, geographies };

export function commonsPage({ ctx, key, state, catalog, result, error, url }) {
  const view = Object.hasOwn(viewNames, key) ? viewNames[key] : 'Regional data commons';
  const canonical = error ? null : viewUrl(key);
  const noindex = Boolean(error) || Array.from(url.searchParams.keys()).some(name => name !== 'view');
  const navigation = `<a href="${commonsPath}">Overview</a>` + Object.entries(viewNames).map(([view, name]) =>
    `<a href="${escape(viewUrl(view))}"${view === key ? ' aria-current="page"' : ''}>${escape(name)}</a>`).join('');
  const linkRow = result ? (() => {
    const query = new URLSearchParams(Object.entries({ ...cleanParams(state), limit: state.limit }).filter(([, value]) => value));
    const api = `${dataApiPath}/${key}?${query}`;
    return `<p class="commons-actions"><span>${count(result.total)} results${result.total > result.limit ? ` · Page ${count(result.page)}` : ''}</span>
      <a href="${escape(api + '&format=csv')}">Download page (CSV)</a><a href="${escape(api)}">View JSON</a><a href="${dataApiPath}">Data API</a></p>`;
  })() : '';
  const body = `<div class="frame directory commons">
    <header class="page-head">
      <h1>${escape(view)}</h1>
      <p class="lede">Public data for Durham, Orange, and Wake counties.</p>
    </header>
    <nav class="commons-nav" aria-label="Regional data views">${navigation}</nav>
    ${error ? `<p class="commons-empty">${escape(error)} <a href="${commonsPath}">Return to the explorer</a>.</p>` : `
      <p>${escape(summaries[key])}</p>
      ${result.choices ? sourceSelector(key, state, result.choices) : ''}
      ${filters(key, state, result)}
      ${metadata(result, catalog.edition)}
      ${linkRow}
      ${key === 'places' ? siteMap(result.plot) : ''}
      ${result.results.length ? renderRows[key](result.results, result.measure, result.labels) : '<p class="commons-empty">No results match these filters.</p>'}
      ${pageLinks(key, result, state)}
    `}
  </div>`;
  return page({ title: view, description: `${summaries[key] ?? 'Explore public data.'} Coverage includes Durham, Orange, and Wake counties, North Carolina.`,
    path: commonsPath, canonical, noindex, section: 'data', searchCount: ctx?.total, head: style, body });
}
