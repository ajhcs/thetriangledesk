// D1 access for The Triangle Desk Worker.

import { counties } from '../src/catalog.mjs';
import { triangleFigure } from '../src/charts.mjs';
import { facetPath, searchUrl, unpackProfile } from '../src/render.mjs';

const countyIds = Object.keys(counties);
const memo = new Map();
const MEMO_MS = 5 * 60 * 1000;

// Summaries are stored as ordered parts (`key#000`, `key#001`, …).
export async function summary(env, key) {
  const hit = memo.get(key);
  if (hit && hit.until > Date.now()) return hit.value;
  const { results } = await env.DB.prepare('SELECT json FROM summaries WHERE key >= ?1 AND key < ?2 ORDER BY key')
    .bind(`${key}#`, `${key}#~`).all();
  const value = results.length ? JSON.parse(results.map(row => row.json).join('')) : null;
  // Only remember found values, so a reload is picked up without waiting.
  if (value) memo.set(key, { value, until: Date.now() + MEMO_MS });
  return value;
}

export const profileFor = async (env, key) => {
  const value = await summary(env, key);
  return value ? unpackProfile(value) : null;
};

// Site-wide context shared by every page.
export async function context(env) {
  const hit = memo.get('context');
  if (hit && hit.until > Date.now()) return hit.value;
  const [site, institutions] = await Promise.all([summary(env, 'site'), summary(env, 'institutions')]);
  if (!site || !institutions) throw new Error('The directory has not been loaded into D1.');
  const combos = new Map(site.combos);
  const value = {
    ...site,
    institutions,
    stats: unpackProfile(site.stats),
    familyCounts: new Map(site.familyCounts),
    unitCounts: new Map(site.unitCounts),
    total: site.total,
    triangle: triangleFigure({
      totals: site.countyTotals,
      combos,
      countyPath: id => facetPath('county', id),
      pairPath: (a, b) => searchUrl({ county: [a, b] }),
      allPath: searchUrl({ county: countyIds }),
    }),
    byId: new Map(),
    curatedById: new Map(),
  };
  memo.set('context', { value, until: Date.now() + MEMO_MS });
  return value;
}

export async function cardsByRowId(env, ids) {
  if (!ids?.length) return [];
  const { results } = await env.DB.prepare(`SELECT id, card FROM works WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all();
  const byId = new Map(results.map(row => [row.id, JSON.parse(row.card)]));
  return ids.map(id => byId.get(id)).filter(Boolean);
}

export async function cardsByKey(env, keys) {
  if (!keys?.length) return [];
  const { results } = await env.DB.prepare(`SELECT key, card FROM works WHERE key IN (${keys.map(() => '?').join(',')})`).bind(...keys).all();
  const byKey = new Map(results.map(row => [row.key, JSON.parse(row.card)]));
  return keys.map(key => byKey.get(key)).filter(Boolean);
}

export async function workBy(env, column, value) {
  const row = await env.DB.prepare(`SELECT id, doc, related FROM works WHERE ${column === 'key' ? 'key' : 'slug'} = ?`).bind(value).first();
  if (!row) return null;
  return { rowId: row.id, item: JSON.parse(row.doc), related: row.related ? JSON.parse(row.related) : null };
}

export async function cardsByGroup(env, group, page, pageSize) {
  const { results } = await env.DB.prepare(`SELECT card FROM works WHERE grp = ?
    ORDER BY date DESC, title, key LIMIT ? OFFSET ?`).bind(group, pageSize, (page - 1) * pageSize).all();
  return results.map(row => JSON.parse(row.card));
}
