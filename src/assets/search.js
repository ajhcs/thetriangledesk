// Client search for The Triangle Desk.
// The index is split by publication year; newer shards load first so results
// appear quickly, and every filter count updates as each shard arrives.

const PAGE = 25;
const form = document.querySelector('#catalog-search');
const input = form.elements.q;
const results = document.querySelector('#results');
const count = document.querySelector('#result-count');
const facetsBox = document.querySelector('#facets');
const active = document.querySelector('#active-filters');
const insight = document.querySelector('#insight');
const empty = document.querySelector('#empty-results');
const more = document.querySelector('#more');
const loading = document.querySelector('#loading');
const sortSelect = document.querySelector('#sort');
const drawer = document.querySelector('.facet-drawer');

const single = ['q', 'group', 'format', 'topic', 'year', 'oa', 'label', 'span', 'term', 'venue', 'sort'];
const multiple = ['institution', 'county'];
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const years = ['2026', '2025', '2024', '2023'];
const generic = new Set(['Humans', 'Female', 'Male', 'Adult', 'Middle Aged', 'Aged', 'Aged, 80 and over', 'Adolescent', 'Young Adult', 'Child',
  'Child, Preschool', 'Infant', 'Infant, Newborn', 'Animals', 'Mice', 'Rats', 'Pregnancy', 'United States', 'Retrospective Studies',
  'Prospective Studies', 'Cross-Sectional Studies', 'Cohort Studies', 'Treatment Outcome', 'Risk Factors', 'Surveys and Questionnaires',
  'Time Factors', 'Prognosis', 'Prevalence', 'Risk Assessment', 'Longitudinal Studies', 'Mice, Inbred C57BL', 'Incidence', 'Follow-Up Studies']);

const fold = value => value.normalize('NFKD').replace(/\p{Mark}/gu, '').toLowerCase();
const clean = value => fold(value).replace(/[^\p{Letter}\p{Number}]+/gu, ' ').trim();
const fmt = new Intl.NumberFormat('en-US');
const n = value => fmt.format(value);

let meta;
let rows = [];
let loaded = 0;
let shown = PAGE;
let matches = [];
let expanded = new Set();
let institutionFilter = '';

function state() {
  const params = new URLSearchParams(location.search);
  const out = {};
  for (const key of single) out[key] = (params.get(key) ?? '').slice(0, 200);
  for (const key of multiple) out[key] = params.getAll(key).slice(0, 4);
  return out;
}

function navigate(changes, { replace = false } = {}) {
  const current = state();
  const next = { ...current, ...changes };
  const params = new URLSearchParams();
  for (const key of single) if (next[key]) params.set(key, next[key]);
  for (const key of multiple) for (const value of next[key] ?? []) params.append(key, value);
  const url = `${location.pathname}${params.size ? `?${params}` : ''}`;
  if (url !== location.pathname + location.search) history[replace ? 'replaceState' : 'pushState'](null, '', url);
  shown = PAGE;
  render();
}

// Index ---------------------------------------------------------------------

function prepare(row) {
  const [slug, title, date, format, topic, venue, institutions, mask, flags, terms, authors, topics] = row;
  const termNames = terms.map(index => meta.terms[index]);
  const institutionText = institutions.map(index => `${meta.institutions[index][1]} ${meta.institutions[index][2]}`).join(' ');
  return {
    slug, title, date, format, topic, venue, institutions, mask, flags, terms, authors,
    topics: Array.isArray(topics) ? topics : [topic],
    year: date.slice(0, 4),
    titleText: ` ${clean(title)} `,
    termText: ` ${clean(termNames.join(' '))} `,
    otherText: ` ${clean([venue >= 0 ? meta.venues[venue] : '', institutionText, authors, meta.formats[format][1]].join(' '))} `,
  };
}

async function load() {
  const response = await fetch('/api/search/meta.json');
  if (!response.ok) throw new Error('index');
  meta = await response.json();
  meta.institutionIndex = new Map(meta.institutions.map(([id], index) => [id, index]));
  meta.topicIndex = new Map(meta.topics.map(([id], index) => [id, index]));
  meta.formatIndex = new Map(meta.formats.map(([id], index) => [id, index]));
  meta.venueIndex = new Map(meta.venues.map((name, index) => [name, index]));
  meta.termIndex = new Map(meta.terms.map((name, index) => [name, index]));
  meta.countyIndex = new Map(meta.counties.map(([id], index) => [id, index]));
  for (const shard of meta.shards) {
    loading.hidden = false;
    loading.textContent = `Loading ${shard.name === 'other' ? 'earlier and curated' : shard.name} works…`;
    const data = await (await fetch(shard.file)).json();
    for (const row of data) rows.push(prepare(row));
    loaded++;
    render();
  }
  loading.hidden = true;
}

// Query ---------------------------------------------------------------------

function parseQuery(q) {
  const phrases = [];
  const text = fold(q).replace(/"([^"]+)"/g, (_, phrase) => {
    const value = clean(phrase);
    if (value) phrases.push(value);
    return ' ';
  });
  const words = clean(text).split(' ').filter(Boolean);
  return { phrases, words, all: [...phrases, ...words] };
}

function filterFn(s) {
  const institutions = s.institution.map(id => meta.institutionIndex.get(id)).filter(value => value !== undefined);
  const countyMask = s.county.reduce((mask, id) => (meta.countyIndex.has(id) ? mask | (1 << meta.countyIndex.get(id)) : mask), 0);
  const format = meta.formatIndex.get(s.format);
  const topic = meta.topicIndex.get(s.topic);
  const venue = meta.venueIndex.get(s.venue);
  const term = meta.termIndex.get(s.term);
  const groupFormats = s.group ? new Set(meta.formats.map(([, , , group], index) => (group === s.group ? index : -1))) : null;
  return item =>
    (!s.format || item.format === format) &&
    (!groupFormats || groupFormats.has(item.format)) &&
    (!s.topic || item.topics.includes(topic)) &&
    (!s.venue || item.venue === venue) &&
    (!s.term || item.terms.includes(term)) &&
    (!s.year || (s.year === 'earlier' ? !years.includes(item.year) : item.year === s.year)) &&
    (!s.oa || item.flags & 1) &&
    (!s.label || (s.label === 'verified' ? item.flags & 2 : !(item.flags & 2))) &&
    (!s.span || (item.mask & (item.mask - 1)) !== 0) &&
    (!countyMask || (item.mask & countyMask) === countyMask) &&
    institutions.every(index => item.institutions.includes(index));
}

function textScore(item, query) {
  let score = 0;
  for (const phrase of query.phrases) {
    if (item.titleText.includes(` ${phrase} `)) score += 8;
    else if (item.termText.includes(phrase)) score += 4;
    else if (item.otherText.includes(phrase)) score += 2;
    else return -1;
  }
  for (const word of query.words) {
    if (item.titleText.includes(` ${word} `)) score += 4;
    else if (item.titleText.includes(` ${word}`)) score += 3;
    else if (item.termText.includes(` ${word}`)) score += 2;
    else if (item.otherText.includes(` ${word}`)) score += 1;
    else return -1;
  }
  if (query.words.length > 1 && item.titleText.includes(` ${query.words.join(' ')} `)) score += 6;
  return score;
}

function search(s) {
  const keep = filterFn(s);
  const query = parseQuery(s.q);
  const out = [];
  for (const item of rows) {
    if (!keep(item)) continue;
    if (query.all.length) {
      const score = textScore(item, query);
      if (score < 0) continue;
      item.score = score;
    }
    out.push(item);
  }
  const sort = s.sort || (query.all.length ? 'relevance' : 'newest');
  const byDate = (a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title);
  if (sort === 'relevance') out.sort((a, b) => b.score - a.score || byDate(a, b));
  else if (sort === 'oldest') out.sort((a, b) => (a.date || '9').localeCompare(b.date || '9') || a.title.localeCompare(b.title));
  else if (sort === 'title') out.sort((a, b) => a.title.localeCompare(b.title));
  else out.sort(byDate);
  return { list: out, query };
}

// Rendering -----------------------------------------------------------------

function el(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.filter(child => child !== null && child !== undefined && child !== false));
  return node;
}

function formatDate(date) {
  if (!date) return '';
  const [year, month, day] = date.split('-');
  if (!month) return year;
  if (!day) return `${months[Number(month) - 1]} ${year}`;
  return `${months[Number(month) - 1]} ${Number(day)}, ${year}`;
}

function highlight(text, query) {
  const needles = query.all.filter(word => word.length > 1);
  if (!needles.length) return [document.createTextNode(text)];
  const folded = fold(text);
  if (folded.length !== text.length) return [document.createTextNode(text)];
  const marks = [];
  for (const needle of needles) {
    const pattern = new RegExp(`(^|[^\\p{Letter}\\p{Number}])(${needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '[^\\p{Letter}\\p{Number}]+')})`, 'gu');
    for (const match of folded.matchAll(pattern)) marks.push([match.index + match[1].length, match.index + match[0].length]);
  }
  marks.sort((a, b) => a[0] - b[0]);
  const nodes = [];
  let cursor = 0;
  for (const [start, end] of marks) {
    if (start < cursor) continue;
    if (start > cursor) nodes.push(document.createTextNode(text.slice(cursor, start)));
    nodes.push(el('mark', { text: text.slice(start, end) }));
    cursor = end;
  }
  if (cursor < text.length) nodes.push(document.createTextNode(text.slice(cursor)));
  return nodes;
}

function glyph(mask) {
  const names = meta.counties.filter((_, index) => mask & (1 << index));
  const letters = { durham: 'd', orange: 'o', wake: 'w' };
  return el('i', {
    class: ['g', ...names.map(([id]) => letters[id])].join(' '),
    role: 'img',
    'aria-label': names.length ? `${names.map(([, name]) => name).join(', ')} ${names.length === 1 ? 'County' : 'counties'}` : 'No county link',
  });
}

function institutionNames(list) {
  const set = new Set(list);
  const specific = list.filter(index => !list.some(other => other !== index && set.has(other) && meta.institutions[other][4].includes(meta.institutions[index][0])));
  const names = specific.slice(0, 3).map(index => meta.institutions[index][2]);
  if (specific.length > 3) names.push(`+${specific.length - 3}`);
  return names.join(', ');
}

function tile(item, query) {
  const format = meta.formats[item.format];
  const href = item.slug.startsWith('~') ? `/discover/listing/${item.slug.slice(1)}/` : `/discover/publication/${item.slug}/`;
  const kicker = el('p', { class: 'kicker' }, el('span', { class: `fmt fmt-${format[3]}`, text: format[1] }));
  if (item.venue >= 0) kicker.append(el('span', { class: 'venue', text: meta.venues[item.venue] }));
  if (item.date) kicker.append(el('time', { datetime: item.date, text: formatDate(item.date) }));
  const meta2 = el('p', { class: 'work-meta' }, glyph(item.mask), el('span', { text: institutionNames(item.institutions) }));
  if (item.flags & 4) meta2.append(el('span', { class: 'flag warn', text: 'Retracted' }));
  if (item.flags & 1) meta2.append(el('span', { class: 'flag open', text: 'Open access' }));
  if (!(item.flags & 2)) meta2.append(el('span', { class: 'flag', text: 'Listed' }));
  return el('li', { class: 'work' }, kicker, el('h2', {}, el('a', { href }, ...highlight(item.title, query))), meta2);
}

function tally(list, pick) {
  const counts = new Map();
  for (const item of list) {
    const value = pick(item);
    if (Array.isArray(value)) for (const entry of value) counts.set(entry, (counts.get(entry) ?? 0) + 1);
    else if (value !== undefined && value !== null) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]);
}

function option({ label, value, count: amount, pressed, onClick, dot }) {
  const button = el('button', { type: 'button', class: 'facet-option', 'aria-pressed': String(pressed), disabled: !amount && !pressed },
    el('span', {}, dot ? el('span', { class: `dot county-${dot}`, 'aria-hidden': 'true' }) : null, label),
    el('span', { class: 'count', text: n(amount) }));
  button.addEventListener('click', onClick);
  button.dataset.value = value;
  return el('li', {}, button);
}

function group(title, options, extra = []) {
  if (!options.length) return null;
  return el('section', { class: 'facet-group' }, el('h2', { text: title }), el('ul', {}, ...options), ...extra);
}

function choose(key, value, s) {
  return () => navigate({ [key]: s[key] === value ? '' : value });
}

function renderFacets(s, list) {
  const nodes = [];
  // Format, grouped by kind.
  const formatCounts = new Map(tally(list, item => item.format));
  nodes.push(group('Format', meta.formats.map(([id, , plural], index) => ({ id, plural, amount: formatCounts.get(index) ?? 0 }))
    .filter(row => row.amount || s.format === row.id)
    .map(row => option({ label: row.plural, value: row.id, count: row.amount, pressed: s.format === row.id, onClick: choose('format', row.id, s) }))));
  const topicCounts = new Map(tally(list, item => item.topics));
  nodes.push(group('Topic', meta.topics.map(([id, name], index) => ({ id, name, amount: topicCounts.get(index) ?? 0 }))
    .filter(row => row.amount || s.topic === row.id).sort((a, b) => b.amount - a.amount)
    .map(row => option({ label: row.name, value: row.id, count: row.amount, pressed: s.topic === row.id, onClick: choose('topic', row.id, s) }))));
  const countyCounts = meta.counties.map((_, index) => list.reduce((sum, item) => sum + (item.mask & (1 << index) ? 1 : 0), 0));
  const multi = list.reduce((sum, item) => sum + ((item.mask & (item.mask - 1)) !== 0 ? 1 : 0), 0);
  nodes.push(group('County', [
    ...meta.counties.map(([id, name], index) => option({
      label: name, value: id, count: countyCounts[index], pressed: s.county.includes(id), dot: id,
      onClick: () => navigate({ county: s.county.includes(id) ? s.county.filter(value => value !== id) : [...s.county, id] }),
    })),
    option({ label: 'Two or more counties', value: 'multi', count: multi, pressed: Boolean(s.span), onClick: () => navigate({ span: s.span ? '' : 'multi' }) }),
  ]));
  const yearCounts = new Map(tally(list, item => (years.includes(item.year) ? item.year : 'earlier')));
  nodes.push(group('Year', [...years, 'earlier'].filter(year => yearCounts.get(year) || s.year === year).map(year => option({
    label: year === 'earlier' ? 'Earlier or undated' : year, value: year, count: yearCounts.get(year) ?? 0, pressed: s.year === year, onClick: choose('year', year, s),
  }))));
  const open = list.reduce((sum, item) => sum + (item.flags & 1), 0);
  const verified = list.reduce((sum, item) => sum + (item.flags & 2 ? 1 : 0), 0);
  nodes.push(group('Access and evidence', [
    option({ label: 'Open access', value: '1', count: open, pressed: Boolean(s.oa), onClick: () => navigate({ oa: s.oa ? '' : '1' }) }),
    option({ label: 'Verified county link', value: 'verified', count: verified, pressed: s.label === 'verified', onClick: choose('label', 'verified', s) }),
    option({ label: 'Listed only', value: 'listed', count: list.length - verified, pressed: s.label === 'listed', onClick: choose('label', 'listed', s) }),
  ]));
  // Institutions: every unit, with a filter box for the long tail.
  const instCounts = tally(list, item => item.institutions);
  const selected = new Set(s.institution);
  const visible = instCounts.filter(([index]) => !institutionFilter || fold(`${meta.institutions[index][1]} ${meta.institutions[index][2]}`).includes(fold(institutionFilter)));
  const limit = expanded.has('institution') || institutionFilter ? 40 : 8;
  const instOptions = visible.filter(([index]) => !selected.has(meta.institutions[index][0])).slice(0, limit);
  const filterBox = el('input', { class: 'facet-filter', type: 'search', placeholder: 'Filter institutions', 'aria-label': 'Filter institutions', value: institutionFilter });
  filterBox.addEventListener('input', () => {
    institutionFilter = filterBox.value;
    renderFacets(state(), matches);
    const box = facetsBox.querySelector('.facet-filter');
    box.focus();
    box.setSelectionRange(box.value.length, box.value.length);
  });
  const moreButton = visible.length > 8 && !institutionFilter
    ? el('button', { type: 'button', class: 'facet-more', text: expanded.has('institution') ? 'Show fewer' : `Show more (${n(visible.length)})` })
    : null;
  moreButton?.addEventListener('click', () => {
    if (expanded.has('institution')) expanded.delete('institution'); else expanded.add('institution');
    renderFacets(state(), matches);
  });
  const instRows = [
    ...s.institution.map(id => {
      const index = meta.institutionIndex.get(id);
      const amount = instCounts.find(([key]) => key === index)?.[1] ?? 0;
      return option({ label: meta.institutions[index]?.[1] ?? id, value: id, count: amount, pressed: true, onClick: () => navigate({ institution: s.institution.filter(value => value !== id) }) });
    }),
    ...instOptions.map(([index, amount]) => option({
      label: meta.institutions[index][1], value: meta.institutions[index][0], count: amount, pressed: false,
      onClick: () => navigate({ institution: [...s.institution, meta.institutions[index][0]].slice(0, 4) }),
    })),
  ];
  nodes.push(group('Institution', instRows, [filterBox, moreButton]));
  const venues = tally(list, item => (item.venue >= 0 ? item.venue : null)).slice(0, 6);
  if (s.venue && !venues.some(([index]) => meta.venues[index] === s.venue)) venues.unshift([meta.venueIndex.get(s.venue), 0]);
  nodes.push(group('Journal', venues.filter(([index]) => index !== undefined).map(([index, amount]) => option({
    label: meta.venues[index], value: meta.venues[index], count: amount, pressed: s.venue === meta.venues[index], onClick: choose('venue', meta.venues[index], s),
  }))));
  const subjects = tally(list, item => item.terms).filter(([index]) => !generic.has(meta.terms[index])).slice(0, 8);
  if (s.term && !subjects.some(([index]) => meta.terms[index] === s.term)) subjects.unshift([meta.termIndex.get(s.term), 0]);
  nodes.push(group('Subject', subjects.filter(([index]) => index !== undefined).map(([index, amount]) => option({
    label: meta.terms[index], value: meta.terms[index], count: amount, pressed: s.term === meta.terms[index], onClick: choose('term', meta.terms[index], s),
  }))));
  facetsBox.replaceChildren(...nodes.filter(Boolean));
}

function renderActive(s) {
  const chips = [];
  const label = {
    group: value => meta.groups.find(([id]) => id === value)?.[1] ?? value,
    format: value => meta.formats.find(([id]) => id === value)?.[2] ?? value,
    topic: value => meta.topics.find(([id]) => id === value)?.[1] ?? value,
    year: value => (value === 'earlier' ? 'Earlier or undated' : value),
    oa: () => 'Open access',
    label: value => (value === 'verified' ? 'Verified county link' : 'Listed only'),
    span: () => 'Two or more counties',
    term: value => `Subject: ${value}`,
    venue: value => `Journal: ${value}`,
  };
  for (const [key, text] of Object.entries(label)) {
    if (!s[key]) continue;
    chips.push([text(s[key]), () => navigate({ [key]: '' })]);
  }
  for (const id of s.county) chips.push([`${meta.counties.find(([key]) => key === id)?.[1] ?? id} County`, () => navigate({ county: s.county.filter(value => value !== id) })]);
  for (const id of s.institution) chips.push([meta.institutions[meta.institutionIndex.get(id)]?.[2] ?? id, () => navigate({ institution: s.institution.filter(value => value !== id) })]);
  if (!chips.length) {
    active.hidden = true;
    return;
  }
  const buttons = chips.map(([text, action]) => {
    const button = el('button', { type: 'button', 'aria-label': `Remove filter: ${text}` }, text, el('span', { 'aria-hidden': 'true', text: '×' }));
    button.addEventListener('click', action);
    return button;
  });
  const clear = el('button', { type: 'button', class: 'clear-all', text: 'Clear all' });
  clear.addEventListener('click', () => navigate(Object.fromEntries([...single.filter(key => key !== 'q' && key !== 'sort').map(key => [key, '']), ...multiple.map(key => [key, []])])));
  active.replaceChildren(...buttons, clear);
  active.hidden = false;
}

function renderInsight(s, list) {
  const filtered = s.q || single.some(key => key !== 'q' && key !== 'sort' && s[key]) || multiple.some(key => s[key].length);
  if (!filtered || list.length < 3) {
    insight.hidden = true;
    return;
  }
  const roots = tally(list, item => [...new Set(item.institutions.map(index => meta.institutions[index][3]))])
    .filter(([id]) => !s.institution.includes(id)).slice(0, 4);
  const yearCounts = years.slice().reverse().map(year => list.filter(item => item.year === year).length);
  const peak = Math.max(1, ...yearCounts);
  const parts = [el('strong', { text: 'Most active:' })];
  roots.forEach(([id, amount], position) => {
    parts.push(' ', el('span', {}, el('a', { href: `/discover/institution/${id}/`, text: meta.institutions[meta.institutionIndex.get(id)][2] }), ` ${n(amount)}${position < roots.length - 1 ? ', ' : ''}`));
  });
  const bars = el('span', { class: 'mini-bars', role: 'img', 'aria-label': `By year: ${years.slice().reverse().map((year, index) => `${year} ${yearCounts[index]}`).join(', ')}` },
    ...yearCounts.map(value => el('i', { style: `--v:${((value / peak) * 100).toFixed(0)}%` })));
  const open = list.reduce((sum, item) => sum + (item.flags & 1), 0);
  insight.replaceChildren(el('span', {}, ...parts), el('span', {}, el('strong', { text: '2023–26 ' }), bars), el('span', { text: `${Math.round((open / list.length) * 100)}% open access` }));
  insight.hidden = false;
}

function render() {
  if (!meta) return;
  const s = state();
  if (document.activeElement !== input) input.value = s.q;
  sortSelect.value = s.sort;
  const { list, query } = search(s);
  matches = list;
  const page = list.slice(0, shown);
  results.replaceChildren(...page.map(item => tile(item, query)));
  const partial = loaded < meta.shards.length;
  const qText = s.q ? ` for “${s.q}”` : '';
  count.replaceChildren(el('strong', { text: n(list.length) }), ` ${list.length === 1 ? 'work' : 'works'}${qText}${partial ? ' so far' : ''}`);
  empty.hidden = list.length !== 0 || partial;
  more.hidden = list.length <= shown;
  more.textContent = `Show ${n(Math.min(PAGE, list.length - shown))} more of ${n(list.length - shown)}`;
  renderFacets(s, list);
  renderActive(s);
  renderInsight(s, list);
  document.title = `${s.q ? `${s.q} · ` : ''}Search · The Triangle Desk`;
}

let typing;
form.addEventListener('submit', event => {
  event.preventDefault();
  clearTimeout(typing);
  navigate({ q: input.value.trim() });
  if (window.matchMedia('(max-width: 60rem)').matches) results.scrollIntoView({ block: 'start' });
});
input.addEventListener('input', () => {
  clearTimeout(typing);
  typing = setTimeout(() => navigate({ q: input.value.trim() }, { replace: true }), 260);
});
sortSelect.addEventListener('change', () => navigate({ sort: sortSelect.value }));
more.addEventListener('click', () => {
  const first = shown;
  shown += PAGE;
  render();
  results.children[first]?.querySelector('a')?.focus();
});
window.addEventListener('popstate', () => {
  shown = PAGE;
  render();
});
if (window.matchMedia('(max-width: 60rem)').matches) drawer.open = false;
input.value = state().q;

load().catch(() => {
  loading.hidden = true;
  count.textContent = 'Search is unavailable right now. The newest works are shown below.';
  facetsBox.replaceChildren(el('p', { class: 'facet-loading', text: 'Filters need the search index, which could not be loaded.' }));
});
