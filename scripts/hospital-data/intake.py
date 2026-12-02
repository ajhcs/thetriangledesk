"""Stage public Triangle hospital filings. Run with a workspace cache path as argv[1]."""
import csv
import gzip
import hashlib
import io
import json
import re
import subprocess
import sys
from pathlib import Path
from urllib.parse import urljoin
from zipfile import ZipFile

import requests
from lxml import html

ROOT = Path(__file__).resolve().parents[2]
CACHE = Path(sys.argv[1]).resolve()
RAW = CACHE / 'raw'
OUTPUT = ROOT / 'data/commons/hospitals'
COUNTIES = {'Durham': '37063', 'Orange': '37135', 'Wake': '37183'}
NC = 'https://info.ncdhhs.gov/dhsr/mfp/data/hospital.html'
CMS = 'https://data.cms.gov/provider-data/api/1/metastore/schemas/dataset/items'
EDITION = '2026-12-02'


def download(url, path):
    path = RAW / path
    if not path.exists():
        response = requests.get(url, timeout=120)
        response.raise_for_status()
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(path.suffix + '.part')
        tmp.write_bytes(response.content)
        tmp.replace(path)
    return path


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def packed(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode()


def save(catalog, key, title, publisher, url, notice, rows, **extra):
    if not rows:
        raise ValueError(f'No regional records for {key}')
    if len({r['source_record'] for r in rows}) != len(rows):
        raise ValueError(f'Duplicate source record in {key}')
    if not all(r['scope'] and r['name'] and r['period'] and r['values'] for r in rows):
        raise ValueError(f'Incomplete source record in {key}')
    compressed = gzip.compress(packed(rows), compresslevel=7, mtime=0)
    (OUTPUT / (key + '.json.gz')).write_bytes(compressed)
    catalog.append(dict(id=key, title=title, publisher=publisher, source=url, kind='filings',
                        notice=notice, status='available', rows=len(rows),
                        sha256=hashlib.sha256(compressed).hexdigest(), **extra))


def filing(identifier, name, scope, county, period, topic, record, values, **other):
    return dict(identifier=identifier, name=name, scope=scope, county_fips=county, period=period,
                type=topic, source_record=record, values=values, **other)


def export(db, table):
    data = subprocess.check_output(['mdb-export', str(db), table]).decode('utf8')
    return csv.DictReader(io.StringIO(data, newline=''))


# Aggregate service and utilization tables. Publisher field names and dimensions are preserved.
TABLES = {
    'tblHospitals': 'License identity', 'tblFacilities': 'Affiliated facilities', 'tblMentalHealth': 'Psychiatric services',
    'tblOwnership': 'License ownership', 'tblHSys': 'Health system membership', 'tblImagingData': 'Imaging activity',
    'tblAdolescents': 'Child and adolescent mental health activity', 'tblCovidAB': 'Pandemic emergency and inpatient activity',
    'tblCovidCDE': 'Pandemic procedural activity', 'tblCovidFGH': 'Pandemic imaging activity', 'tblCovidI': 'Pandemic treatment activity',
    'tblFacilityData': 'Facility totals', 'tblBedsByService': 'Beds and inpatient days by service',
    'tblSiteData': 'Reporting sites', 'tblServicesFacilities': 'Births, emergency and other services',
    'tblReimbursementSource': 'Payer mix', 'tblPatientOrigins': 'Patient origins',
    'tblCardiacServices': 'Cardiac services', 'tblCTData': 'CT activity', 'tblMRIs': 'MRI activity',
    'tblMRIData': 'MRI activity', 'tblOtherServices': 'Other services', 'tblSurgical': 'Surgical services',
    'tblSurgicalCases': 'Surgical cases', 'tblSurgicalGIRooms': 'GI procedure rooms',
    'tblSurgicalNonSurgCases': 'Nonsurgical cases', 'tblSurgicalOperatingRooms': 'Operating rooms',
    'tblSurgicalAvailability': 'Operating room availability', 'tblHospiceData': 'Hospice activity',
    'tblDaysOfCare': 'Mental health days of care', 'tblTelemed': 'Telemedicine',
    'tblEquipmentProcedures': 'Equipment procedures', 'tblCPTProcedures': 'Procedures by CPT code',
    'tblCPTImaging': 'Imaging procedure counts', 'tblCPTSurgical': 'Surgical procedure counts',
    'tblAuthorization': 'Financial assistance and bad debt',
}
STRINGS = {'strCampusName', 'strName', 'strSiteAddress', 'strSiteCity', 'strSiteState',
           'strSiteZipCode', 'strGiftsGrants', 'strFinAssist', 'strBadDebt1', 'strBadDebt2',
           'strLicenceNumber','strFID','strLegalIdentity','strDBA','strPrimaryName','strAddSiteStreet','strAddSiteCity','strAddSiteST','strAddSiteZip',
           'strFacilityName','strFacilityAddress','strFacilityType','strOwnerName','strHealthSystemName','strPsychiatricCareName',
           'strNPI', 'strOtherNPI', 'strCharityWeb', 'strHospWeb', 'strICUOtherType'}
DIMENSIONS = [
    ('lngHSysMasterID', 'tblHSysMaster', 'lngHSysMasterID', 'strHSysName', 'Health system'),
    ('lngLocationID', 'tblLocations', 'lngLocationID', 'strLocation', 'Patient residence'),
    ('lngCareTypeID', 'tblCareTypes', 'lngCareTypeID', 'strTypesOfCare', 'Care type'),
    ('lngCPTCodeID', 'tblCPTCodes', 'lngCPTCodeID', 'strCPTCode', 'CPT code'),
    ('lngEquipmentSpecificID', 'tblEquipmentSpecific', 'lngEquipmentSpecificID', 'strEquipmentSpecific', 'Equipment type'),
    ('lngMentalHealthCareID', 'tblMentalHealthCare', 'lngMentalHeatlhCareID', 'strTypeOfMentalHealthCare', 'Care setting'),
]


def renewals(catalog):
    doc = html.parse(str(download(NC, 'renewals.html')))
    archive_links = [a for a in doc.xpath('//a[@href]') if a.get('href').lower().endswith('.zip')]
    for a in reversed(archive_links):
        href = a.get('href')
        year = int(href.split('/')[0])
        period = str(year - 1)
        url = urljoin(NC, href)
        archive = download(url, f'{year}/archive.zip')
        db = RAW / str(year) / 'hospital.mdb'
        with ZipFile(archive) as z:
            members = [n for n in z.namelist() if n.lower().endswith(('.mdb', '.accdb'))]
            if len(members) != 1:
                raise ValueError(members)
            db.write_bytes(z.read(members[0]))
        tables = set(subprocess.check_output(['mdb-tables', '-1', str(db)], text=True).splitlines())
        locations = {r['lngLocationID']: r['strLocation'] for r in export(db, 'tblLocations')}
        hospitals = {r['lngHospitalID']: r for r in export(db, 'tblHospitals') if r['strLicenceNumber'].strip()}
        sites = {r['lngSiteDataID']: r for r in export(db, 'tblSiteData')}
        lookups = {}
        for field, table, primary, display, label in DIMENSIONS:
            if table in tables:
                lookups[field] = (label, {r[primary]: r[display] for r in export(db, table) if primary in r and display in r})
        rows = []
        for table, topic in TABLES.items():
            if table not in tables:
                continue
            for seq, r in enumerate(export(db, table), 1):
                site_key = r.get('lngSiteID') or r.get('lngSiteDataID')
                site = sites.get(site_key, {})
                h = hospitals.get(r.get('lngHospitalID') or site.get('lngHospitalID'))
                if not h:
                    continue
                license_id = h['strLicenceNumber'].strip()
                hname = (h['strDBA'] or h['strPrimaryName'] or h['strLegalIdentity']).strip()
                home_county = COUNTIES.get(locations.get(h['lngCounty']))
                site_county = locations.get(site.get('lngCounty') or (r.get('lngCounty') if table == 'tblImagingData' else None))
                code = r.get('lngCampusType') or site.get('lngCampusType')
                site_name = (site.get('strName') or r.get('strCampusName') or (r.get('strName') if table == 'tblImagingData' else '') or '').strip()
                row_code = r.get('lngCampusType')
                site_code = site.get('lngCampusType')
                combined_name = re.search(r'\bcumulative\b|\bcombined totals?\b|\ball (?:sites|campuses)\b|\bacross campuses\b', site_name, re.I)
                scope_conflict = (row_code and site_code and row_code != site_code) or (combined_name and code in ('0','1'))
                county = home_county
                if scope_conflict:
                    if not home_county and site_county not in COUNTIES:
                        continue
                    name, scope, county = hname, 'Unresolved campus scope', None
                elif code == '1' or (site and code not in ('-1','0')):
                    if site_county and site_county not in COUNTIES:
                        continue
                    county = COUNTIES.get(site_county)
                    if not county and not home_county:
                        continue
                    name = site_name or hname
                    scope = 'Named reporting site' if code == '1' and site_name else 'Site with unspecified campus scope'
                elif home_county:
                    name = hname
                    scope = {'-1': 'Combined campuses under one license', '0': 'Single-campus filing'}.get(code, 'Hospital license')
                else:
                    continue
                vals = {}
                for field, val in r.items():
                    if field in lookups:
                        label, lookup = lookups[field]
                        if val and val in lookup:
                            vals[label] = lookup[val]
                    if (field in STRINGS or field.startswith(('lng','int','sng','dbl','ysn','yno','dtm','cur'))) and field not in (
                            'lngHospitalID','lngSiteDataID','lngSiteID','lngCampusType','lngCounty'):
                        if field == next(iter(r)) and field.endswith('ID'):
                            continue
                        vals[field] = val if val != '' else None
                if row_code or site_code:
                    vals['Service table campus code'] = row_code
                    vals['Linked site campus code'] = site_code
                    vals['Published site label'] = site_name or None
                if not vals:
                    continue
                rows.append(filing(license_id, name, scope, county, period, topic,
                                   f'{table}/{next(iter(r.values()))}/{seq}', vals, license_holder=hname,
                                   **({'site_id': site_key} if site_key else {})))
        docs = a.xpath('ancestor::ul[1]//a[@href]/@href')
        save(catalog, 'nc-renewals-' + period, f'NC hospital license renewals · {period} data',
             'NC Division of Health Service Regulation', NC,
             f'{period} data from the {year} renewal application. Site and combined-campus rows can overlap. Conflicting source scope codes or labels are retained as unresolved. License-level county is the reporting address. The state may revise working data.',
             rows, endpoint=url, dictionary=urljoin(NC, docs[0]), evidence_sha256=digest(archive), source_member=members[0],
             terms='https://www.nc.gov/disclaimer-terms-use')


def cms(catalog):
    metadata = json.loads(download(CMS, 'cms.json').read_bytes())
    with gzip.open(ROOT / 'data/commons/source-slices.json.gz', 'rt') as stream:
        existing = json.load(stream)['data']
    providers = {r['Facility ID']: (r['Facility Name'], r['County/Parish'].title()) for r in existing['cms-provider-data-hospital-general-csv']}
    for r in existing['nc-dhsr-state-license-hospitals']:
        providers.setdefault(r['Provider Number'], (r['DBA Name'], r['County']))
    for m in sorted(metadata, key=lambda m: m['title']):
        if 'Hospitals' not in m.get('theme', []) or re.search(
                r' - (National|State)|by State|^Table |Ambulatory Surgical Center Quality|for ambulatory surgical centers|Measure Dates|Footnote Crosswalk|Data Updates', m['title'], re.I):
            continue
        dist = m['distribution'][0]
        url = dist.get('downloadURL', '')
        if '.csv' not in url.lower():
            continue
        key = m['identifier']
        path = download(url, key + '.csv')
        rows = []
        with path.open(encoding='utf-8-sig', newline='') as stream:
            for i,r in enumerate(csv.DictReader(stream),2):
                ccn = r.get('Facility ID')
                if ccn not in providers:
                    continue
                name, county = providers[ccn]
                name = r.get('Facility Name') or name
                values = {k:v or None for k,v in r.items() if k not in {
                    'Facility ID','Facility Name','Address','City/Town','State','ZIP Code','County/Parish','Telephone Number'}}
                topic = (r.get('Measure ID') or r.get('HCAHPS Measure ID') or r.get('OAS CAHPS Measure ID')
                         or r.get('Measure Name') or 'Provider record')
                if r.get('Fiscal Year'):
                    period = 'FY ' + str(r['Fiscal Year'])
                elif any('start date' in k.lower() and k != 'Start Date' for k in r):
                    period = 'Measure-specific periods in filing'
                elif r.get('Start Date') and r.get('End Date'):
                    period = r['Start Date'] + ' – ' + r['End Date']
                else:
                    period = 'CMS release ' + m['released']
                rows.append(filing(ccn, name, 'Medicare reporting provider (CCN)', COUNTIES[county],
                                   period, topic, f'{key}/row-{i}', values))
        if rows:
            save(catalog, 'cms-'+key, m['title'], 'Centers for Medicare & Medicaid Services',
                 m['landingPage'], 'Results cover the reporting CCN. County is its listed address. Duke University Hospital and Duke Raleigh share CCN 340030. Source footnotes and unavailable values are retained.',
                 rows, endpoint=url, dictionary=dist.get('describedBy'), updated=m['released'], evidence_sha256=digest(path))


if __name__ == '__main__':
    from supplemental import supplement
    from renewal_labels import renewal_labels
    OUTPUT.mkdir(parents=True, exist_ok=True)
    RAW.mkdir(parents=True, exist_ok=True)
    catalog = []
    renewals(catalog)
    renewal_labels()
    cms(catalog)
    supplement(catalog)
    for source in catalog:
        if source['id'].startswith('nc-renewals-'):
            path = OUTPUT / ('fields-' + source['id'][-4:] + '.json')
            if path.is_file():
                source.update(field_definitions=path.name, definitions_sha256=digest(path))
    catalog.sort(key=lambda d: (0, -int(d['id'][-4:])) if d['id'].startswith('nc-renewals-') else (1, d['title']))
    (OUTPUT / 'manifest.json').write_text(json.dumps({'edition': EDITION,'sources':catalog}, indent=2) + '\n')
    print('Datasets:', len(catalog), 'Records:', sum(d['rows'] for d in catalog))
