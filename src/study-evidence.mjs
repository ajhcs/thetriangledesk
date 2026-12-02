import { counties, topics } from './catalog.mjs';
import { escape } from './charts.mjs';

const countyIdByFips = { '37063': 'durham', '37135': 'orange', '37183': 'wake' };
const dateLabel = new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
const registryLabels = {
  ACTIVE_NOT_RECRUITING: 'Active, not recruiting',
  EARLY_PHASE1: 'Early phase 1',
  PHASE1: 'Phase 1',
  PHASE2: 'Phase 2',
  PHASE3: 'Phase 3',
  PHASE4: 'Phase 4',
  NA: 'Not applicable',
};

export function studyStatusLabel(value) {
  if (!value) return '';
  const plain = value.toLowerCase().replaceAll('_', ' ');
  return registryLabels[value] ?? plain[0].toUpperCase() + plain.slice(1);
}

function link(url, label) {
  return `<a href="${escape(url)}">${escape(label)}</a>`;
}

function countyLink(id) {
  return link(`/discover/county/${id}/`, `${counties[id].name} County`);
}

function dateValue(date) {
  return date ? `<time datetime="${escape(date)}">${escape(dateLabel.format(new Date(date)))}</time>` : '';
}

function fact(label, value) {
  return value ? `<div><dt>${label}</dt><dd>${value}</dd></div>` : '';
}

function siteDetails(site) {
  const address = [site.city, site.state, site.zip].filter(Boolean).join(', ');
  const parts = address ? [escape(address)] : [];
  if (site.county) {
    parts.push(countyLink(site.county));
  } else {
    const candidates = site.candidateCountyFips.map(fips => countyIdByFips[fips]).filter(Boolean);
    if (candidates.length) parts.push(`Possible counties ${candidates.map(countyLink).join(' or ')}`);
  }
  if (site.mode === 'registry-listed-decentralized-provider') parts.push('Registry-listed decentralized provider');
  if (site.status) parts.push(`Site status ${escape(studyStatusLabel(site.status).toLowerCase())}`);
  return parts.join(' · ');
}

function siteLinks(site) {
  const links = [];
  if (site.siteEvidence) links.push(link(site.siteEvidence, 'Study publisher page'));
  if (site.countyEvidence) {
    const label = site.countyBasis.includes('zcta') ? 'Census ZIP-to-county relationship' : 'Facility evidence';
    links.push(link(site.countyEvidence, label));
  }
  if (site.cityEvidence) links.push(link(site.cityEvidence, 'Census ZIP-to-place relationship'));
  if (site.modeEvidence) links.push(link(site.modeEvidence, 'Decentralized study provider'));
  return links.join(' · ');
}

function siteList(label, items) {
  if (!items.length) return '';
  const rows = items.map(site => {
    const details = siteDetails(site);
    const sources = siteLinks(site);
    return `<li><strong>${escape(site.facility)}</strong>${details ? `<br>${details}` : ''}${sources ? `<br>${sources}` : ''}</li>`;
  });
  return `<h3 class="label">${label}</h3><ul class="plain">${rows.join('')}</ul>`;
}

function localSponsor(sponsor, institutions) {
  if (!sponsor) return '';
  const name = sponsor.institution && institutions[sponsor.institution]
    ? link(`/discover/institution/${sponsor.institution}/`, sponsor.name)
    : escape(sponsor.name);
  return [name, sponsor.county && countyLink(sponsor.county), link(sponsor.evidence, 'Sponsor location evidence')].filter(Boolean).join(' · ');
}

export function studyEvidence(item, ctx) {
  const study = item.study;
  if (!study) return '';
  const assignedTopics = item.topics.filter(topic => topic !== 'research-data');
  const facts = [
    fact('Registry identifier', escape(item.identifier)),
    fact('First posted', dateValue(item.date)),
    fact('Study type', escape(studyStatusLabel(study.type))),
    fact('Registry status', escape(studyStatusLabel(study.overallStatus))),
    fact('Registry updated', dateValue(study.lastUpdated)),
    fact('Phase', study.phases.map(studyStatusLabel).map(escape).join(', ')),
    fact('Conditions', study.conditions.map(escape).join(', ')),
    fact('Registry lead sponsor', study.reportedLeadSponsor ? escape(study.reportedLeadSponsor) : ''),
    fact('Triangle lead sponsor', localSponsor(study.leadSponsor, ctx.institutions)),
    fact('Topics', assignedTopics.map(id => link(`/discover/topic/${id}/`, topics[id].name)).join(', ')),
    fact('Official title', study.officialTitle && study.officialTitle !== item.title ? escape(study.officialTitle) : ''),
  ];
  return `<div class="record-grid single"><section class="panel connection" aria-labelledby="study-evidence">
    <h2 class="label" id="study-evidence">Study details and evidence</h2>
    <dl class="facts">${facts.join('')}</dl>
    ${siteList('Registry-listed Triangle sites', study.sites)}
    ${siteList('Triangle sites confirmed by study publishers', study.publisherSites)}
    ${siteList('Registry locations with more than one possible county', study.regionOnlySites)}
  </section></div>`;
}
