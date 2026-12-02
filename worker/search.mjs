// Server-side search over D1: full-text matching with FTS5, filters through
// the join tables, and facet counts for the current result set.

import { counties, formats, kinds, topics } from '../src/catalog.mjs';
import { searchKeys, searchYears } from '../src/render.mjs';
import { summary } from './store.mjs';

export const PER_PAGE = 25;
const countyIds = Object.keys(counties);
const sorts = new Set(['', 'newest', 'oldest', 'title']);

// Reads and validates search parameters. Unknown values are dropped.
export function readState(url, institutions) {
  const params = url.searchParams;
  const text = (key, max = 200) => (params.get(key) ?? '').trim().slice(0, max);
  const oneOf = (key, allowed) => (allowed.has(text(key)) ? text(key) : '');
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
  else if (state.sort === 'title') order = 'w.title COLLATE NOCASE, w.id';
  else order = 'w.date IS NULL, w.date DESC, w.id';
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  return { from, clause, args, order, words };
}

// Runs a search. With `facets`, also counts the result set by every filter.
export async function runSearch(env, state, { limit = PER_PAGE, facets = true } = {}) {
  if (state.q && !ftsQuery(state.q).match) state = { ...state, q: '' };
  const { from, clause, args, order, words } = plan(state);
  const offset = (state.page - 1) * limit;
  const db = env.DB;
  const pageQuery = db.prepare(`SELECT w.card FROM ${from} ${clause} ORDER BY ${order} LIMIT ? OFFSET ?`).bind(...args, limit, offset);
  if (!isFiltered(state)) {
    const [all, page] = await Promise.all([summary(env, 'facets:all'), pageQuery.all()]);
    return finish(all.total, page.results, all, words, limit);
  }
  const base = `WITH m AS (SELECT w.id AS id FROM ${from} ${clause})`;
  const statements = [
    db.prepare(`${base} SELECT count(*) AS total, sum((w.county_mask & 1) > 0) AS orange, sum((w.county_mask & 2) > 0) AS durham,
      sum((w.county_mask & 4) > 0) AS wake, sum(w.county_count > 1) AS multi, sum(w.oa) AS open, sum(w.verified) AS verified
      FROM m JOIN works w ON w.id = m.id`).bind(...args),
    pageQuery,
  ];
  if (facets) {
    statements.push(
      db.prepare(`${base} SELECT w.format AS key, count(*) AS n FROM m JOIN works w ON w.id = m.id GROUP BY 1 ORDER BY 2 DESC`).bind(...args),
      db.prepare(`${base} SELECT t.topic AS key, count(*) AS n FROM m JOIN work_topics t ON t.work_id = m.id GROUP BY 1 ORDER BY 2 DESC`).bind(...args),
      db.prepare(`${base} SELECT CASE WHEN w.year IN (${searchYears.map(year => `'${year}'`).join(',')}) THEN w.year ELSE 'earlier' END AS key, count(*) AS n
        FROM m JOIN works w ON w.id = m.id GROUP BY 1`).bind(...args),
      db.prepare(`${base} SELECT i.institution AS key, count(*) AS n FROM m JOIN work_institutions i ON i.work_id = m.id GROUP BY 1 ORDER BY 2 DESC LIMIT 40`).bind(...args),
      db.prepare(`${base} SELECT w.venue AS key, count(*) AS n FROM m JOIN works w ON w.id = m.id WHERE w.venue IS NOT NULL GROUP BY 1 ORDER BY 2 DESC LIMIT 6`).bind(...args),
      db.prepare(`${base} SELECT t.term AS key, count(*) AS n FROM m JOIN work_terms t ON t.work_id = m.id GROUP BY 1 ORDER BY 2 DESC LIMIT 40`).bind(...args),
    );
  }
  const results = await db.batch(statements);
  const totals = results[0].results[0] ?? {};
  const rows = list => list.results.map(row => [row.key, row.n]);
  const facetData = {
    total: totals.total ?? 0,
    counties: countyIds.map(id => [id, totals[id] ?? 0]),
    multi: totals.multi ?? 0,
    open: totals.open ?? 0,
    verified: totals.verified ?? 0,
    formats: facets ? rows(results[2]) : [],
    topics: facets ? rows(results[3]) : [],
    years: facets ? rows(results[4]) : [],
    institutions: facets ? rows(results[5]) : [],
    venues: facets ? rows(results[6]) : [],
    terms: facets ? rows(results[7]) : [],
  };
  return finish(facetData.total, results[1].results, facetData, words, limit);
}

function finish(total, rows, facets, words, limit) {
  return {
    total,
    items: rows.map(row => JSON.parse(row.card)),
    facets,
    words,
    pages: Math.min(400, Math.max(1, Math.ceil(total / limit))),
  };
}
