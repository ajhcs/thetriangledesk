const form = document.querySelector('#catalog-search');
const results = document.querySelector('#results');
const count = document.querySelector('#result-count');
const clear = document.querySelector('#clear-filters');
const empty = document.querySelector('#empty-results');
const fields = ['q', 'kind', 'county', 'institution', 'topic', 'sort'];
const format = value => value.normalize('NFKD').replace(/\p{Mark}/gu, '').toLowerCase().replace(/[^\p{Letter}\p{Number}]+/gu, ' ').trim();

function paramsFromLocation() {
  const params = new URLSearchParams(location.search);
  for (const name of fields) {
    const control = form.elements[name];
    const value = (params.get(name) ?? '').slice(0, 200);
    control.value = value;
    if (control.value !== value) control.value = '';
  }
  return Object.fromEntries(fields.map(name => [name, form.elements[name].value]));
}

function searchIndex(catalog) {
  return catalog.records.map(record => {
    const names = record.institutions.flatMap(id => {
      const institution = catalog.institutions[id];
      return [institution.name, institution.short];
    });
    const geography = record.counties.flatMap(id => [catalog.counties[id].name, catalog.counties[id].place]);
    const topicNames = record.topics.map(id => catalog.topics[id]);
    const kind = catalog.kinds[record.kind];
    const title = format(record.title);
    const text = format([record.title, record.identifier, record.publisher, record.source, kind.name, ...names, ...geography, ...topicNames].join(' '));
    return { record, title, text };
  });
}

function tile(record, catalog) {
  const li = document.createElement('li');
  li.className = 'result';

  const kind = document.createElement('p');
  kind.className = 'result-type';
  kind.textContent = catalog.kinds[record.kind].singular;

  const heading = document.createElement('h2');
  const link = document.createElement('a');
  link.href = `/discover/listing/${record.id}/`;
  link.textContent = record.title;
  heading.append(link);

  const meta = document.createElement('p');
  meta.className = 'metadata';
  const names = record.institutions.map(id => catalog.institutions[id].name);
  if (record.date) names.push(record.date.slice(0, 4));
  meta.textContent = names.join(' · ');

  li.append(kind, heading, meta);
  return li;
}

async function initialize() {
  paramsFromLocation();
  const response = await fetch('/api/catalog.json');
  if (!response.ok) throw new Error('Could not load the catalog');
  const catalog = await response.json();
  const index = searchIndex(catalog);

  function render() {
    const { q, kind, county, institution, topic, sort } = paramsFromLocation();
    const query = format(q);
    const terms = query ? query.split(' ') : [];
    const matches = index.filter(({ record, text }) =>
      (!kind || record.kind === kind) &&
      (!county || record.counties.includes(county)) &&
      (!institution || record.institutions.includes(institution)) &&
      (!topic || record.topics.includes(topic)) &&
      terms.every(term => text.includes(term)),
    );

    if (sort === 'recent') {
      matches.sort((a, b) => (b.record.date ?? '').localeCompare(a.record.date ?? '') || a.record.title.localeCompare(b.record.title));
    } else if (sort === 'title') {
      matches.sort((a, b) => a.record.title.localeCompare(b.record.title));
    } else if (query) {
      const score = item => (item.title.includes(query) ? 5 : 0) + terms.filter(term => item.title.includes(term)).length;
      matches.sort((a, b) => score(b) - score(a));
    }

    results.replaceChildren(...matches.map(({ record }) => tile(record, catalog)));
    count.textContent = `${matches.length} ${matches.length === 1 ? 'listing' : 'listings'}`;
    empty.hidden = matches.length !== 0;
    clear.hidden = ![q, kind, county, institution, topic, sort].some(Boolean);
  }

  function applyFilters() {
    const params = new URLSearchParams();
    for (const name of fields) {
      const value = form.elements[name].value.trim();
      if (value) params.set(name, value);
    }
    const query = params.toString();
    const url = `${location.pathname}${query ? `?${query}` : ''}`;
    if (url !== location.pathname + location.search) history.pushState(null, '', url);
    render();
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    applyFilters();
  });
  form.addEventListener('change', event => {
    if (event.target instanceof HTMLSelectElement) applyFilters();
  });
  clear.addEventListener('click', event => {
    event.preventDefault();
    history.pushState(null, '', clear.href);
    render();
    form.elements.q.focus();
  });
  window.addEventListener('popstate', render);
  render();
}

initialize().catch(() => {
  count.textContent = 'Search is currently unavailable. The catalog is shown below.';
});
