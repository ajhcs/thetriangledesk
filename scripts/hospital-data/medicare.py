import csv
import gzip
import json
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor

from openpyxl import load_workbook

from intake import ROOT, COUNTIES, digest, download, filing, save

COST = 'Hospital Provider Cost Report'
PROVIDER = 'Medicare Inpatient Hospitals - by Provider'
SERVICE = PROVIDER + ' and Service'
ENROLL = 'Hospital Enrollments'
OWNERS = 'Hospital All Owners'
CHANGES = 'Hospital Change of Ownership'
PUB = 'Centers for Medicare & Medicaid Services'


def medicare(catalog):
    meta = json.loads(download('https://data.cms.gov/data.json','data-catalog.json').read_bytes())['dataset']
    families = defaultdict(list)
    for item in meta:
        name = item['title'].split(' :')[0]
        if name in (COST, PROVIDER, SERVICE, ENROLL, OWNERS, CHANGES):
            families[name].append(item)
    selected = []
    for name in (COST, PROVIDER, SERVICE, ENROLL, OWNERS, CHANGES):
        versions = sorted(families[name], key=lambda m:m['title'])
        selected.extend((name,m) for m in (versions if name in (COST,PROVIDER,SERVICE) else versions[-1:]))
    def acquire(entry):
        name, item = entry
        url = next(d['downloadURL'] for d in item['distribution'] if d.get('downloadURL'))
        uuid = item['identifier'].split('/')[-2]
        path = download(url, 'national-'+uuid+'.csv')
        return name, item, url, path
    with ThreadPoolExecutor(4) as pool:
        sources = list(pool.map(acquire, selected))
    with gzip.open(ROOT / 'data/commons/source-slices.json.gz','rt') as stream:
        source = json.load(stream)['data']
    current = {r['Facility ID']:(r['Facility Name'],COUNTIES[r['County/Parish'].title()]) for r in source['cms-provider-data-hospital-general-csv']}
    for row in source['nc-dhsr-state-license-hospitals']:
        current.setdefault(row['Provider Number'], (row['DBA Name'],COUNTIES[row['County']]))
    by_year, enrollment = defaultdict(dict), {}
    for name, item, url, path in sources:
        date = item['title'].split(' : ')[1]
        year = date[:4]
        regions = by_year[year]
        records = []
        try:
            with path.open(encoding='utf-8-sig') as test:
                while test.read(1 << 20):
                    pass
            encoding = 'utf-8-sig'
        except UnicodeDecodeError:
            encoding = 'cp1252'
        with path.open(encoding=encoding,newline='') as stream:
            for line, row in enumerate(csv.DictReader(stream),2):
                if name == COST:
                    county = COUNTIES.get(row['County'].strip().title())
                    if row['State Code'].strip() != 'NC' or not county: continue
                    identifier, entity = row['Provider CCN'], row['Hospital Name']
                    regions[identifier] = (entity,county)
                    current[identifier] = (entity,county)
                    period = row['Fiscal Year Begin Date'] + ' – ' + row['Fiscal Year End Date']
                    topic, scope = 'Hospital cost report', 'Medicare reporting provider (CCN)'
                elif name in (PROVIDER,SERVICE):
                    identifier = row['Rndrng_Prvdr_CCN']
                    if identifier not in regions: continue
                    entity, county = row['Rndrng_Prvdr_Org_Name'], regions[identifier][1]
                    period,scope = year, 'Medicare reporting provider (CCN)'
                    topic = 'Discharges and payments by DRG' if name == SERVICE else 'Inpatient discharges and payments'
                elif name == ENROLL:
                    identifier = row['CCN']
                    if identifier not in current: continue
                    entity,county = current[identifier]
                    enrollment[row['ENROLLMENT ID']] = (identifier,entity,county)
                    topic,scope,period = 'Enrollment','Medicare enrollment',date
                elif name == OWNERS:
                    if row['ENROLLMENT ID'] not in enrollment: continue
                    identifier,entity,county = enrollment[row['ENROLLMENT ID']]
                    topic,scope,period = 'Reported ownership or control','Medicare enrollment',date
                    row = {k:v for k,v in row.items() if not ('ADDRESS LINE' in k or k in ('CITY - OWNER','STATE - OWNER','ZIP CODE - OWNER','MIDDLE NAME - OWNER'))}
                else:
                    identifier = next((row[k] for k in ('CCN - BUYER','CCN - SELLER') if row[k] in current),None)
                    if not identifier: continue
                    entity,county = current[identifier]
                    topic,scope,period = 'Change of ownership','Ownership transaction',row['EFFECTIVE DATE'] or date
                records.append(filing(identifier,entity,scope,county,period,topic,f'row-{line}',{k:v or None for k,v in row.items()}))
        if records:
            label = {COST:'cost-reports',PROVIDER:'inpatient-provider',SERVICE:'inpatient-drg',ENROLL:'enrollments',OWNERS:'owners',CHANGES:'ownership-changes'}[name]
            save(catalog,'medicare-'+label+'-'+year,item['title'].split(' :')[0]+' · '+year,PUB,
                 item['landingPage']['accessURL'],
                 ('Original Medicare fee-for-service discharges and payments. Coverage follows the regional CCNs in the corresponding cost report file.' if name in (PROVIDER,SERVICE) else
                  'Reporting entity is identified by the provider or enrollment number. Preserve the exact fiscal or transaction dates. County is the reporting address.'),
                 records, endpoint=url,evidence_sha256=digest(path),updated=item.get('modified'))
    return current


def inspections(catalog, providers):
    url='https://qcor.cms.gov/downloadHospital2567'
    path=download(url,'surveys.xlsx')
    workbook=load_workbook(path,read_only=True,data_only=True)
    sheet=iter(workbook.active.values)
    headers=next(sheet)
    rows=[]
    for i, raw in enumerate(sheet,2):
        r=dict(zip(headers[:14],raw[:14]))
        ccn=str(r['CCN']).strip()
        if ccn not in providers:continue
        period=str(r['Survey Date']).split(' 00:00:00')[0]
        rows.append(filing(ccn,r['Facility Name'],'Medicare reporting provider (CCN)',providers[ccn][1],period,
                           str(r['Survey Type'] or 'Survey'),f'row-{i}',
                           {k:r[k] for k in ('Survey Event ID','Deficiency Tag','Deficiency Description','Deficiency Tag Type','Hospital Subtype')}))
    workbook.close()
    save(catalog,'cms-inspections','Hospital survey findings and deficiency tags',PUB,
         'https://qcor.cms.gov/Hospital_2567_Reports',
         'One source row per survey event and tag entry. This includes informational tags. Patient narratives are available at the publisher.',
         rows, endpoint=url,evidence_sha256=digest(path))
