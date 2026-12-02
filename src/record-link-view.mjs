import { escape } from './charts.mjs';
import { httpsRecordUrl, recordLinkEvidenceTypes, recordLinkTypes } from './record-links.mjs';

const localRecordPath = /^\/discover\/(?:publication|listing)\/[a-z0-9-]+\/$/;

export function renderRecordLinks(links = []) {
  const groups = new Map();
  for (const link of links) {
    if (!Object.hasOwn(recordLinkTypes, link.type) || link.type === 'published_version') continue;
    const { href, title } = link.record;
    if (!localRecordPath.test(href) && !httpsRecordUrl(href)) continue;
    const label = recordLinkTypes[link.type][link.direction === 'incoming' ? 3 : 2];
    const evidence = link.evidence.filter(source =>
      source.url !== href && Object.hasOwn(recordLinkEvidenceTypes, source.type) && httpsRecordUrl(source.url));
    const sourceLinks = evidence.map(source => `<a href="${escape(source.url)}">${recordLinkEvidenceTypes[source.type]}</a>`).join(' · ');
    const entries = groups.get(label) ?? [];
    entries.push(`<li><a href="${escape(href)}">${escape(title)}</a>${sourceLinks ? `<p class="fine">${sourceLinks}</p>` : ''}</li>`);
    groups.set(label, entries);
  }
  if (!groups.size) return '';
  return `<section class="related" aria-labelledby="record-links"><h2 id="record-links">Linked records</h2>${[...groups].map(([label, entries]) =>
    `<h3 class="label">${label}</h3><ul class="plain">${entries.join('')}</ul>`).join('')}</section>`;
}
