// Server-side search over D1: full-text matching with FTS5, filters through
// the join tables, and facet counts for the current result set.

import { counties, formats, kinds, topics } from '../src/catalog.mjs';
import { searchKeys, searchYears } from '../src/render.mjs';
import { directoryDateFilters } from '../src/site.mjs';
import { profileFor, summary } from './store.mjs';

export const PER_PAGE = 25;
const countyIds = Object.keys(counties);
const sorts = new Set(['', 'newest', 'oldest', 'added', 'title']);

// Reads and validates search parameters. Unknown values are dropped.
export function readState(url, institutions) {
  const params = url.searchParams;
  const text = (key, max = 200) => (params.get(key) ?? '').trim().slice(0, max);
  const oneOf = (key, allowed) => (allowed.has(text(key)) ? text(key) : '');
  const iso = key => {
    const value = text(key);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
    const date = new Date(value + 'T00:00:00.000Z');
    return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value ? value : '';
  };
  const state = {
    q: text('q'),
    group: oneOf('group', new Set(Object.keys(kinds))),
    format: oneOf('format', new Set(Object.keys(formats))),
    topic: oneOf('topic', new Set(Object.keys(topics))),
    year: oneOf('year', new Set([...searchYears, 'earlier'])),
    oa: text('oa') === '1' ? '1' : '',
    label: oneOf('label', new Set(['verified', 'listed'])),
    span: text('span') === 'multi' ? 'multi' : '',
    term: text('term'),
    venue: text('venue', 300),
    sort: oneOf('sort', sorts),
    ...Object.fromEntries(Object.keys(directoryDateFilters).map(key => [key, iso(key)])),
    institution: [...new Set(params.getAll('institution'))].filter(id => institutions[id]).slice(0, 4),
    county: countyIds.filter(id => params.getAll('county').includes(id)),
    page: Math.min(400, Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1)),
  };
  return state;
}

export const isFiltered = state => Boolean(state.q) || searchKeys.single.some(key => key !== 'q' && key !== 'sort' && state[key])
  || searchKeys.multiple.some(key => state[key].length);

// Turns reader text into an FTS5 query: quoted phrases stay phrases, other
// words match as prefixes, and every part must match.
export function ftsQuery(q) {
  const phrases = [];
  const rest = q.replace(/"([^"]*)"/g, (_, phrase) => {
    phrases.push(phrase);
    return ' ';
  });
  const words = value => value.normalize('NFKC').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const parts = [
    ...phrases.map(words).filter(list => list.length).map(list => `"${list.join(' ')}"`),
    ...words(rest).slice(0, 12).map(word => (word.length > 1 ? `"${word}"*` : `"${word}"`)),
  ];
  const highlight = [...phrases.flatMap(words), ...words(rest)].filter(word => word.length > 1);
  return { match: parts.join(' AND '), words: highlight };
}

function filters(state) {
  const where = [];
  const args = [];
  if (state.group) { where.push('w.grp = ?'); args.push(state.group); }
  if (state.format) { where.push('w.format = ?'); args.push(state.format); }
  if (state.topic) { where.push('w.id IN (SELECT work_id FROM work_topics WHERE topic = ?)'); args.push(state.topic); }
  if (state.year === 'earlier') where.push(`(w.year IS NULL OR w.year NOT IN (${searchYears.map(year => `'${year}'`).join(',')}))`);
  else if (state.year) { where.push('w.year = ?'); args.push(state.year); }
  for (const [key, column, comparison] of [
    ['date_from', 'date', '>='], ['date_to', 'date', '<='], ['added_from', 'added', '>='], ['added_to', 'added', '<='],
  ]) {
    if (state[key]) {
      where.push(`w.${column} ${comparison} ?`);
      args.push(state[key]);
    }
  }
  if (state.oa) where.push('w.oa = 1');
  if (state.label === 'verified') where.push('w.verified = 1');
  if (state.label === 'listed') where.push('w.verified = 0');
  if (state.span) where.push('w.county_count > 1');
  if (state.term) { where.push('w.id IN (SELECT work_id FROM work_terms WHERE term = ?)'); args.push(state.term); }
  if (state.venue) { where.push('w.venue = ?'); args.push(state.venue); }
  for (const id of state.institution) { where.push('w.id IN (SELECT work_id FROM work_institutions WHERE institution = ?)'); args.push(id); }
  if (state.county.length) {
    const mask = state.county.reduce((sum, id) => sum | (1 << countyIds.indexOf(id)), 0);
    where.push('(w.county_mask & ?) = ?');
    args.push(mask, mask);
  }
  return { where, args };
}

function plan(state) {
  const { where, args } = filters(state);
  let from = 'works w';
  let order;
  let words = [];
  if (state.q) {
    const query = ftsQuery(state.q);
    words = query.words;
    if (query.match) {
      from = 'works_fts JOIN works w ON w.id = works_fts.rowid';
      where.unshift('works_fts MATCH ?');
      args.unshift(query.match);
    }
  }
  const relevance = from !== 'works w' && !state.sort;
  if (relevance) order = 'bm25(works_fts, 10.0, 4.0, 1.5, 1.0, 0.6), w.date DESC';
  else if (state.sort === 'oldest') order = 'w.date IS NULL, w.date ASC, w.id';
  else if (state.sort === 'added') order = 'w.added DESC, w.date DESC, w.id';
  else if (state.sort === 'title') order = 'w.title COLLATE NOCASE, w.id';
  // NULL dates sort last in descending order, and this matches the date index.
  else order = 'w.date DESC, w.id';
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  return { from, clause, args, order, words };
}

// The most common entry points (a profile's "Search all" link) filter by a
// single institution, topic, county, or kind. Their counts are precomputed.
function precomputedKey(state) {
  if (state.q || state.format || state.year || state.oa || state.label || state.span || state.term || state.venue || Object.keys(directoryDateFilters).some(key => state[key])) return null;
  const chosen = [state.group, state.topic, ...state.institution, ...state.county].filter(Boolean);
  if (chosen.length !== 1) return null;
  if (state.group) return state.group === 'publication' ? 'profile:publications' : null;
  if (state.topic) return `profile:topic:${state.topic}`;
  if (state.institution.length) return `profile:institution:${state.institution[0]}`;
  return `profile:county:${state.county[0]}`;
}

function facetsFromProfile(prof) {
  const years = searchYears.map(year => [year, prof.years.get(year) ?? 0]);
  const dated = years.reduce((sum, [, count]) => sum + count, 0);
  return {
    total: prof.count,
    formats: prof.formats,
    topics: prof.topics,
    counties: prof.counties,
    multi: prof.multiCounty,
    years: [...years, ['earlier', prof.count - dated]],
    open: prof.open,
    verified: prof.verified,
    institutions: prof.units.slice(0, 40),
    venues: prof.venues.slice(0, 6),
    terms: prof.terms,
  };
}

// Subject-heading counts read every heading of every match, so they are
// skipped for very large result sets.
const TERM_FACET_LIMIT = 15000;

// Runs a search. With `facets`, also counts the result set by every filter.
export async function runSearch(env, state, { limit = PER_PAGE, facets = true } = {}) {
  if (state.q && !ftsQuery(state.q).match) state = { ...state, q: '' };
  const { from, clause, args, order, words } = plan(state);
  const offset = (state.page - 1) * limit;
  const db = env.DB;
  const pageQuery = db.prepare(`SELECT w.card, w.added FROM ${from} ${clause} ORDER BY ${order} LIMIT ? OFFSET ?`).bind(...args, limit, offset);
  if (!isFiltered(state)) {
    const [all, page] = await Promise.all([summary(env, 'facets:all'), pageQuery.all()]);
    return finish(all.total, page.results, all, words, limit);
  }
  const key = precomputedKey(state);
  const prof = key ? await profileFor(env, key) : null;
  if (prof) {
    const page = await pageQuery.all();
    return finish(prof.count, page.results, facetsFromProfile(prof), words, limit);
  }
  const and = clause ? `${clause} AND` : 'WHERE';
  const [totalsResult, page] = await db.batch([
    db.prepare(`SELECT count(*) AS total, sum((w.county_mask & 1) > 0) AS orange, sum((w.county_mask & 2) > 0) AS durham,
      sum((w.county_mask & 4) > 0) AS wake, sum(w.county_count > 1) AS multi, sum(w.oa) AS open, sum(w.verified) AS verified
      FROM ${from} ${clause}`).bind(...args),
    pageQuery,
  ]);
  const totals = totalsResult.results[0] ?? {};
  const total = totals.total ?? 0;
  const facetData = {
    total,
    counties: countyIds.map(id => [id, totals[id] ?? 0]),
    multi: totals.multi ?? 0,
    open: totals.open ?? 0,
    verified: totals.verified ?? 0,
    formats: [], topics: [], years: [], institutions: [], venues: [], terms: [],
  };
  if (facets && total) {
    const statements = [
      db.prepare(`SELECT w.format AS key, count(*) AS n FROM ${from} ${clause} GROUP BY 1 ORDER BY 2 DESC`).bind(...args),
      db.prepare(`SELECT t.topic AS key, count(*) AS n FROM ${from} JOIN work_topics t ON t.work_id = w.id ${clause} GROUP BY 1 ORDER BY 2 DESC`).bind(...args),
      db.prepare(`SELECT CASE WHEN w.year IN (${searchYears.map(year => `'${year}'`).join(',')}) THEN w.year ELSE 'earlier' END AS key, count(*) AS n
        FROM ${from} ${clause} GROUP BY 1`).bind(...args),
      db.prepare(`SELECT i.institution AS key, count(*) AS n FROM ${from} JOIN work_institutions i ON i.work_id = w.id ${clause} GROUP BY 1 ORDER BY 2 DESC LIMIT 40`).bind(...args),
      db.prepare(`SELECT w.venue AS key, count(*) AS n FROM ${from} ${and} w.venue IS NOT NULL GROUP BY 1 ORDER BY 2 DESC LIMIT 6`).bind(...args),
    ];
    if (total <= TERM_FACET_LIMIT) {
      statements.push(db.prepare(`SELECT t.term AS key, count(*) AS n FROM ${from} JOIN work_terms t ON t.work_id = w.id ${clause} GROUP BY 1 ORDER BY 2 DESC LIMIT 40`).bind(...args));
    }
    const results = await db.batch(statements);
    const rows = index => results[index]?.results.map(row => [row.key, row.n]) ?? [];
    Object.assign(facetData, { formats: rows(0), topics: rows(1), years: rows(2), institutions: rows(3), venues: rows(4), terms: rows(5) });
  }
  return finish(total, page.results, facetData, words, limit);
}

function finish(total, rows, facets, words, limit) {
  return {
    total,
    items: rows.map(row => ({ ...JSON.parse(row.card), added: row.added })),
    facets,
    words,
    pages: Math.min(400, Math.max(1, Math.ceil(total / limit))),
  };
}
