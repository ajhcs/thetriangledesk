// The Commons landing page: one county comparison, the source tally, and three
// ways in. It follows the layout of The Valley Desk's regional data commons.
import { escape, page } from './render.mjs';
import { commonsPath, countyNames, viewNames } from './commons.mjs';

// Measures offered on the comparison, in tab order, from CDC PLACES county data.
export const comparisonSource = 'cdc-places-county';
export const comparisonMeasures = {
  DIABETES: 'Diabetes',
  BPHIGH: 'High blood pressure',
  OBESITY: 'Obesity',
  DEPRESSION: 'Depression',
  ACCESS2: 'No health insurance',
};

const numeric = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
const count = value => new Intl.NumberFormat('en-US').format(value);
const arrow = '<span class="arrow" aria-hidden="true">→</span>';
const viewUrl = (view, params = {}) => `${commonsPath}?${new URLSearchParams({ view, ...params })}`;
const shortCounty = fips => (countyNames[fips] ?? fips).replace(' County', '');

// One value per county: the latest period, age-adjusted where the source has it.
export function countyValues(rows) {
  const county = rows.filter(row => row.level === 'county' && Number.isFinite(row.value) && countyNames[row.geoid]);
  const period = county.map(row => row.period).sort().at(-1);
  const latest = county.filter(row => row.period === period);
  const type = latest.some(row => /age-adjusted/i.test(row.type)) ? latest.find(row => /age-adjusted/i.test(row.type)).type : latest[0]?.type;
  return { period, type, values: latest.filter(row => row.type === type).sort((a, b) => b.value - a.value) };
}

function comparison({ source, measure, rows, plot }) {
  const { period, type, values } = countyValues(rows);
  if (!values.length) return '';
  const unit = measure.unit === '%' ? '%' : '';
  const shown = value => `${numeric.format(value)}${unit}`;
  const all = values.map(row => row.value);
  const [low, high] = [Math.min(...all), Math.max(...all)];
  const tone = value => Math.round(16 + 44 * (high === low ? 1 : (value - low) / (high - low)));
  const byCounty = new Map(values.map(row => [row.geoid, row]));
  const explore = viewUrl('observations', { dataset: source.id, measure: measure.id });
  const tabs = Object.entries(comparisonMeasures).map(([id, label]) =>
    `<a href="${commonsPath}?compare=${id}"${id === measure.id ? ' aria-current="true"' : ''}>${escape(label)}</a>`).join('');
  const map = plot ? `<svg class="ov-map" viewBox="0 0 ${plot.width} ${plot.height}" role="img" aria-label="${escape(measure.title)} by county: ${values.map(row => `${shortCounty(row.geoid)} ${shown(row.value)}`).join(', ')}">
      ${plot.shapes.map(shape => `<path d="${escape(shape.path)}" style="--tone:${byCounty.has(shape.id) ? tone(byCounty.get(shape.id).value) : 0}%"/>`).join('')}
      ${plot.labels.map(label => {
        const row = values.find(item => shortCounty(item.geoid) === label.name);
        const [x, y] = label.coordinates.map(Number);
        return `<text x="${x}" y="${y}" text-anchor="middle">${escape(label.name)}</text>${row ? `<text class="ov-map-value" x="${x}" y="${y + 21}" text-anchor="middle">${shown(row.value)}</text>` : ''}`;
      }).join('')}
    </svg>
    <p class="ov-scale" aria-hidden="true"><span>${shown(low)}</span><i></i><span>${shown(high)}</span></p>` : '';
  return `<section class="ov-compare" aria-labelledby="ov-compare-title">
    <nav class="ov-tabs" aria-label="Comparison measure">${tabs}</nav>
    <div class="ov-head">
      <div><h2 id="ov-compare-title">${escape(measure.title)}</h2>
      <p class="muted">${escape(period ?? '')}${type ? ` · ${escape(type)}` : ''} · ${escape(source.publisher)}, ${escape(source.title)}</p></div>
      <a href="${escape(explore)}">Explore this measure ${arrow}</a>
    </div>
    <div class="ov-figure">
      <div class="ov-map-wrap">${map}</div>
      <table class="ov-bars">
        <thead><tr><th scope="col">County</th><th scope="col"><span class="sr-only">Share</span></th><th scope="col">${escape(type ?? 'Value')}</th></tr></thead>
        <tbody>${values.map(row => `<tr><th scope="row">${escape(shortCounty(row.geoid))}</th><td><i style="--share:${((row.value / high) * 100).toFixed(1)}%"></i></td>
          <td><b>${shown(row.value)}</b>${Number.isFinite(row.lower) && Number.isFinite(row.upper) ? `<small>${numeric.format(row.lower)} to ${numeric.format(row.upper)}</small>` : ''}</td></tr>`).join('')}</tbody>
      </table>
    </div>
  </section>`;
}

const kindViews = { observations: 'observations', places: 'places', finances: 'finances', filings: 'filings', geographies: 'geographies' };

function sourceTally(sources) {
  const groups = new Map();
  for (const source of sources) {
    const key = kindViews[source.kind] ?? 'links';
    const group = groups.get(key) ?? { sources: 0, records: 0 };
    group.sources += 1;
    group.records += Number(source.rows) || 0;
    groups.set(key, group);
  }
  const rows = [...groups].map(([key, group]) => ({
    name: viewNames[key] ?? 'Linked sources', href: key === 'links' ? viewUrl('datasets') : viewUrl(key), ...group,
  })).sort((a, b) => b.records - a.records);
  const records = rows.reduce((sum, row) => sum + row.records, 0);
  return `<section class="ov-section" aria-labelledby="ov-sources-title">
    <div class="ov-head">
      <div class="ov-title"><h2 id="ov-sources-title">Browse source records</h2><p class="muted">${count(records)} records · ${count(sources.length)} sources</p></div>
      <a href="${escape(viewUrl('datasets'))}">All sources ${arrow}</a>
    </div>
    <ul class="ov-tally">${rows.map(row => `<li><a href="${escape(row.href)}">${escape(row.name)}</a><span class="muted">${count(row.sources)} ${row.sources === 1 ? 'source' : 'sources'}</span>${row.records ? `<b>${count(row.records)}</b>` : ''}</li>`).join('')}</ul>
  </section>`;
}

function door(title, view, text, label, sources, more) {
  const largest = Math.max(1, ...sources.map(source => Number(source.rows) || 0));
  return `<section class="ov-door">
    <h2><a href="${escape(viewUrl(view))}">${escape(title)}</a></h2>
    <p class="muted">${escape(text)}</p>
    <h3>${escape(label)}</h3>
    <ul>${sources.map(source => `<li><a href="${escape(viewUrl(view, { dataset: source.id }))}">${escape(source.title)}</a>
      <i style="--share:${(((Number(source.rows) || 0) / largest) * 100).toFixed(1)}%"></i><b>${count(Number(source.rows) || 0)}</b></li>`).join('')}</ul>
    <p class="ov-more"><a href="${escape(more.href)}">${escape(more.label)} ${arrow}</a></p>
  </section>`;
}

export function overviewPage({ ctx, catalog, compare }) {
  const available = catalog.sources.filter(source => source.status === 'available');
  const of = kind => available.filter(source => source.kind === kind);
  const top = (kind, limit) => of(kind).sort((a, b) => (Number(b.rows) || 0) - (Number(a.rows) || 0)).slice(0, limit);
  const filings = of('filings');
  const priceSources = ['hospital-drg-charges', 'hospital-price-files']
    .map(id => filings.find(source => source.id === id)).filter(Boolean);
  const navigation = [`<a href="${commonsPath}" aria-current="page">Overview</a>`,
    ...Object.entries(viewNames).map(([view, name]) => `<a href="${escape(viewUrl(view))}">${escape(name)}</a>`)].join('');
  const body = `<div class="frame directory commons overview">
    <header class="page-head">
      <h1>Regional data commons</h1>
      <p class="lede">Health, hospital and population figures for Durham, Orange, and Wake counties, as each publisher reported them, with its citation and notice.</p>
    </header>
    <nav class="commons-nav" aria-label="Regional data views">${navigation}</nav>
    <form class="commons-form" method="get" action="${commonsPath}" role="search" aria-label="Data Commons measures">
      <input type="hidden" name="view" value="measures">
      <label class="commons-wide">Find a measure<input type="search" name="q" maxlength="120" placeholder="Diabetes, sleep, or health insurance"></label>
      <button>Find measures</button>
    </form>
    ${compare ? comparison(compare) : ''}
    ${sourceTally(catalog.sources)}
    <section class="ov-section" aria-labelledby="ov-explore-title">
      <div class="ov-head"><div class="ov-title"><h2 id="ov-explore-title">Explore the commons</h2>
        <p class="muted">${count(of('observations').length)} measure datasets · ${count(of('places').length)} site lists · ${count(of('finances').length + filings.length)} hospital files</p></div></div>
      <div class="ov-doors">
        ${door('Explore measures', 'observations', 'Health, population and access measures for counties, census tracts and ZIP code areas.', 'Values by dataset', top('observations', 6),
          { href: viewUrl('observations'), label: `All ${count(of('observations').length)} measure datasets` })}
        ${door('Find service sites', 'places', 'Health centers, hospitals, health departments and safety net sites, each list counted by site.', 'Sites by source list', top('places', 6),
          { href: viewUrl('places'), label: `All ${count(of('places').length)} site lists` })}
        ${door('Hospital finances', 'finances', 'What each hospital facility reports to Medicare, and what nonprofit hospital organizations report to the IRS.', 'Reports by file', top('finances', 6),
          { href: viewUrl('filings'), label: `${count(filings.reduce((sum, source) => sum + (Number(source.rows) || 0), 0))} state filings in ${count(filings.length)} files` })}
      </div>
      ${priceSources.length ? `<p class="ov-foot"><strong>Hospital prices</strong> · ${priceSources.map(source =>
        `<a href="${escape(viewUrl('filings', { dataset: source.id }))}">${escape(source.title)}</a>`).join(' · ')}</p>` : ''}
      <p class="ov-foot muted">Research software, papers and datasets are in the directory: <a href="/discover/software/">software</a> · <a href="/discover/publications/">publications</a> · <a href="/discover/datasets/">datasets</a>. Edition ${escape(catalog.edition)} · <a href="/api/data/v1">Data API</a></p>
    </section>
  </div>`;
  return page({ title: 'Regional data commons', description: 'Compare Durham, Orange, and Wake counties and explore public health measures, service sites and hospital financial reports.',
    path: commonsPath, section: 'data', searchCount: ctx?.total, body });
}
