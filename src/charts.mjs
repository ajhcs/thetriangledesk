import { counties } from './catalog.mjs';

export const escape = value => String(value).replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);
export const number = value => new Intl.NumberFormat('en-US').format(value);
const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function monthRange(from, to) {
  const out = [];
  let [year, month] = from.split('-').map(Number);
  const [lastYear, lastMonth] = to.split('-').map(Number);
  while (year < lastYear || (year === lastYear && month <= lastMonth)) {
    out.push(`${year}-${String(month).padStart(2, '0')}`);
    month++;
    if (month > 12) { month = 1; year++; }
  }
  return out;
}

function niceStep(maximum, ticks = 3) {
  const raw = maximum / ticks;
  const power = 10 ** Math.floor(Math.log10(raw || 1));
  const step = [1, 2, 2.5, 5, 10].map(f => f * power).find(value => value >= raw);
  return step;
}

// Monthly volume as HTML columns, so labels stay legible at any width.
// Year labels link to that year in search.
export function monthlyChart(months, { from, to, label, link, compact = false }) {
  const keys = monthRange(from, to);
  const values = keys.map(key => months.get(key) ?? 0);
  const maximum = Math.max(1, ...values);
  const step = niceStep(maximum, compact ? 2 : 3);
  const top = Math.ceil(maximum / step) * step;
  const grid = [];
  for (let value = step; value <= top; value += step) grid.push(`<span style="--y:${((value / top) * 100).toFixed(2)}%"><em>${number(value)}</em></span>`);
  const bars = keys.map((key, index) => {
    const [year, month] = key.split('-');
    const value = values[index];
    return `<i style="--v:${((value / top) * 100).toFixed(2)}%"><b>${monthNames[Number(month) - 1].slice(0, 3)} ${year} · ${number(value)}</b></i>`;
  }).join('');
  const years = [];
  keys.forEach((key, index) => {
    if (!key.endsWith('-01') && index !== 0) return;
    const year = key.slice(0, 4);
    const span = keys.slice(index).findIndex((other, offset) => offset > 0 && other.endsWith('-01'));
    const width = span === -1 ? keys.length - index : span;
    const text = link ? `<a href="${escape(link(year))}">${year}</a>` : year;
    years.push(`<span style="grid-column:${index + 1} / span ${width}">${width >= 3 ? text : ''}</span>`);
  });
  const total = values.reduce((sum, value) => sum + value, 0);
  const peak = keys[values.indexOf(maximum)];
  const [peakYear, peakMonth] = peak.split('-');
  const summary = `${label}: ${number(total)} works dated ${monthNames[Number(from.slice(5)) - 1]} ${from.slice(0, 4)} to ${monthNames[Number(to.slice(5)) - 1]} ${to.slice(0, 4)}. Busiest month: ${monthNames[Number(peakMonth) - 1]} ${peakYear} with ${number(maximum)}.`;
  return `<div class="month-chart${compact ? ' compact' : ''}" style="--n:${keys.length}">
    <div class="mc-grid" aria-hidden="true">${grid.join('')}</div>
    <div class="mc-bars" role="img" aria-label="${escape(summary)}">${bars}</div>
    <div class="mc-years">${years.join('')}</div>
  </div>`;
}

// The signature figure: Durham at the top, Chapel Hill to the southwest and
// Raleigh to the southeast, roughly as they sit on a map. Node size follows
// each county's total; edge weight follows works shared between counties.
export function triangleFigure({ totals, combos, countyPath, pairPath, allPath }) {
  const nodes = {
    durham: { x: 280, y: 104 },
    orange: { x: 92, y: 384 },
    wake: { x: 468, y: 384 },
  };
  const largest = Math.max(...Object.values(totals));
  const radius = id => 18 + 34 * Math.sqrt(totals[id] / largest);
  const all = combos.get('orange+durham+wake') ?? 0;
  const pair = (a, b) => (combos.get([a, b].sort((x, y) => ['orange', 'durham', 'wake'].indexOf(x) - ['orange', 'durham', 'wake'].indexOf(y)).join('+')) ?? 0) + all;
  const pairs = [['orange', 'durham'], ['durham', 'wake'], ['orange', 'wake']].map(([a, b]) => ({ a, b, count: pair(a, b) }));
  const most = Math.max(...pairs.map(p => p.count));
  const edges = pairs.map(({ a, b, count }) => {
    const A = nodes[a];
    const B = nodes[b];
    const width = 1.5 + 8.5 * Math.sqrt(count / most);
    const mx = (A.x + B.x) / 2;
    const my = (A.y + B.y) / 2;
    const outward = { 'orange|durham': [-62, -6], 'durham|wake': [62, -6], 'orange|wake': [0, 40] }[`${a}|${b}`];
    const label = `${counties[a].name} and ${counties[b].name}: ${number(count)} shared works`;
    return `<a href="${escape(pairPath(a, b))}" class="tri-edge" aria-label="${escape(label)}">
      <title>${escape(label)}</title>
      <line x1="${A.x}" y1="${A.y}" x2="${B.x}" y2="${B.y}" class="tri-edge-hit"/>
      <line x1="${A.x}" y1="${A.y}" x2="${B.x}" y2="${B.y}" class="tri-edge-line" style="stroke-width:${width.toFixed(1)}"/>
      <text x="${mx + outward[0]}" y="${my + outward[1]}" text-anchor="middle" class="tri-edge-count">${number(count)}</text>
      <text x="${mx + outward[0]}" y="${my + outward[1] + 17}" text-anchor="middle" class="tri-edge-note">shared</text>
    </a>`;
  }).join('');
  const nodeMarks = Object.entries(nodes).map(([id, { x, y }]) => {
    const r = radius(id);
    const county = counties[id];
    const below = id !== 'durham';
    const labelY = below ? y + r + 26 : y - r - 34;
    const label = `${county.name} County, ${county.city}: ${number(totals[id])} works`;
    return `<a href="${escape(countyPath(id))}" class="tri-node county-${id}" aria-label="${escape(label)}">
      <title>${escape(label)}</title>
      <circle cx="${x}" cy="${y}" r="${(r + 7).toFixed(1)}" class="tri-halo"/>
      <circle cx="${x}" cy="${y}" r="${r.toFixed(1)}" class="tri-dot"/>
      <text x="${x}" y="${y + 6}" text-anchor="middle" class="tri-total">${number(totals[id])}</text>
      <text x="${x}" y="${labelY}" text-anchor="middle" class="tri-name">${county.city}</text>
      <text x="${x}" y="${labelY + 18}" text-anchor="middle" class="tri-county">${county.name} County</text>
    </a>`;
  }).join('');
  const cx = (nodes.durham.x + nodes.orange.x + nodes.wake.x) / 3;
  const cy = (nodes.durham.y + nodes.orange.y + nodes.wake.y) / 3 + 18;
  const center = `<a href="${escape(allPath)}" class="tri-center" aria-label="${number(all)} works connected to all three counties">
    <title>${number(all)} works connected to all three counties</title>
    <circle cx="${cx}" cy="${cy}" r="36"/>
    <text x="${cx}" y="${cy + 1}" text-anchor="middle" class="tri-center-count">${number(all)}</text>
    <text x="${cx}" y="${cy + 19}" text-anchor="middle" class="tri-center-note">all three</text>
  </a>`;
  return `<svg class="triangle-figure" viewBox="0 -18 560 518" role="group" aria-label="Works connected to Orange, Durham, and Wake counties and the works they share">
    <path class="tri-ground" d="M${nodes.durham.x} ${nodes.durham.y}L${nodes.wake.x} ${nodes.wake.y}L${nodes.orange.x} ${nodes.orange.y}Z"/>
    ${edges}${center}${nodeMarks}
  </svg>`;
}

// A compact mark showing which counties a work is connected to. It is drawn
// in CSS so tens of thousands of pages stay small.
const glyphLetters = { durham: 'd', orange: 'o', wake: 'w' };
export function countyGlyph(list, size) {
  const label = list.length ? `${list.map(id => counties[id].name).join(', ')} ${list.length === 1 ? 'County' : 'counties'}` : 'No county link';
  return `<i class="g${list.map(id => ` ${glyphLetters[id]}`).join('')}${size ? ' big' : ''}" role="img" aria-label="${label}"></i>`;
}

// Census county outlines, shaded by each county's color and share.
export function countyMap(map, rows, { highlight, triangle = false } = {}) {
  const largest = Math.max(1, ...rows.map(row => row.count));
  const shapes = rows.map(({ id, name, count, path }) => {
    const label = `${name} County, ${number(count)} works`;
    const tone = Math.round(14 + 24 * Math.sqrt(count / largest));
    const state = highlight ? (highlight === id ? ' is-current' : ' is-muted') : '';
    return `<a href="${path}" class="map-county county-${id}${state}" style="--tone:${tone}%" aria-label="${label}"><title>${label}</title><path d="${map.counties[id]}" fill-rule="evenodd"/></a>`;
  }).join('');
  const labels = rows.map(({ id, name }) => {
    const [x, y] = map.labels[id];
    return `<text x="${x}" y="${y}" class="map-county-name">${name.toUpperCase()}</text>`;
  }).join('');
  const places = map.places.map(([name, x, y, dx, dy, anchor]) =>
    `<circle cx="${x}" cy="${y}" r="${name === 'RTP' ? 2 : 2.7}"/><text x="${x + dx}" y="${y + dy}" text-anchor="${anchor}">${name}</text>`).join('');
  // The Research Triangle itself: a hairline joining the three cities.
  const corners = ['Chapel Hill', 'Durham', 'Raleigh'].map(name => map.places.find(place => place[0] === name)).filter(Boolean);
  const outline = triangle && corners.length === 3
    ? `<path class="map-triangle" aria-hidden="true" d="M${corners.map(([, x, y]) => `${x} ${y}`).join('L')}Z"/>` : '';
  return `<svg class="county-map${triangle ? ' has-triangle' : ''}" viewBox="${map.viewBox}" role="group" aria-label="Map of Orange, Durham, and Wake counties in North Carolina">
    <g class="map-context" aria-hidden="true">${map.context.map(path => `<path d="${path}"/>`).join('')}</g>
    <g class="map-boundaries">${shapes}</g>
    ${outline}
    <g class="map-labels" aria-hidden="true">${labels}${places}</g>
  </svg>`;
}

// Footer landscape: a low ridge and stands of loblolly pine, drawn as
// triangles. Each layer is used as a CSS mask so it follows the theme.
function random(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pine(x, base, height, rand) {
  const width = height * (0.34 + rand() * 0.08);
  const tiers = 3 + Math.floor(rand() * 2);
  let path = `M${(x - width * 0.05).toFixed(1)} ${base}h${(width * 0.1).toFixed(1)}v${(-height * 0.2).toFixed(1)}h${(-width * 0.1).toFixed(1)}Z`;
  for (let tier = 0; tier < tiers; tier++) {
    const bottom = base - height * (0.14 + tier * (0.72 / tiers));
    const tierWidth = width * (1 - tier * 0.2);
    const top = bottom - height * (0.42 - tier * 0.04);
    path += `M${(x - tierWidth / 2).toFixed(1)} ${bottom.toFixed(1)}L${x.toFixed(1)} ${Math.max(top, base - height).toFixed(1)}L${(x + tierWidth / 2).toFixed(1)} ${bottom.toFixed(1)}Z`;
  }
  return path;
}

export function horizonLayers() {
  const width = 1600;
  const height = 240;
  const rand = random(919);
  const layer = d => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMax slice"><path d="${d}"/></svg>\n`;
  // Far ridge: a faceted line of hills.
  let ridge = `M0 ${height}L0 170`;
  for (let x = 0; x <= width; x += 40) ridge += `L${x} ${(150 + Math.sin(x / 210) * 18 + Math.sin(x / 67) * 6 + rand() * 8).toFixed(1)}`;
  ridge += `L${width} ${height}Z`;
  // Middle stand: thinner, shorter pines in a continuous belt.
  let mid = `M0 ${height}V196H${width}V${height}Z`;
  for (let x = -10; x < width + 20; x += 14 + rand() * 16) {
    mid += pine(x, 200, 44 + rand() * 46, rand);
  }
  // Near stand: tall pines gathered at the edges, opening in the middle.
  let near = `M0 ${height}V235H${width}V${height}Z`;
  for (let x = -20; x < width + 30; x += 18 + rand() * 26) {
    const edge = Math.min(x, width - x) / (width / 2);
    if (rand() < edge * 0.9) continue;
    near += pine(x, 236, 60 + rand() * 90 * (1 - edge * 0.7), rand);
  }
  return { far: layer(ridge), mid: layer(mid), near: layer(near) };
}
