"""Retain local CCN rows from each dated CMS hospital archive, including partial releases."""
import csv
import gzip
import io
import json
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import PurePosixPath
from urllib.parse import urljoin
from zipfile import ZipFile

from intake import COUNTIES, ROOT, digest, download, filing, save

INDEX = 'https://data.cms.gov/provider-data/api/1/archive/aggregate/theme/hospitals/relative'
PAGE = 'https://data.cms.gov/provider-data/archived-data/hospitals'
ID_KEYS = ('facilityid','providerid','providernumber','providerccn','ccn','cmscertificationnumberccn')


def archive_csv(z, member):
    # CMS has published UTF-8 and Windows-1252 CSVs, sometimes within the same ZIP.
    # Preserve correct UTF-8. Decode only invalid single bytes through the legacy encoding.
    return io.TextIOWrapper(z.open(member),encoding='utf-8-sig',errors='surrogateescape',newline='')


def clean(s):
    if not any('\udc80' <= c <= '\udcff' for c in s):return s
    return ''.join(bytes([ord(c)-0xdc00]).decode('cp1252',errors='replace') if '\udc80'<=c<='\udcff' else c for c in s)


def quality_history(catalog):
    data=json.loads(download(INDEX,'cms-archives.json').read_bytes())['data']
    with gzip.open(ROOT/'data/commons/source-slices.json.gz','rt') as f:
        base=json.load(f)['data']
    reference={r['Facility ID']:(r['Facility Name'],COUNTIES[r['County/Parish'].title()]) for r in base['cms-provider-data-hospital-general-csv']}
    def stage(m):
        url=urljoin(PAGE,m['url'])
        date=m['date']
        path=download(url,'quality-history/'+PurePosixPath(m['url']).name)
        rows=[]
        with ZipFile(path) as archive:
            members=sorted((n for n in archive.namelist() if n.lower().endswith('.csv') and '__MACOSX' not in n),
                           key=lambda n:('hospital_general_information' not in n.lower(),n))
            providers=dict(reference)
            for member in members:
                with archive_csv(archive,member) as stream:
                    reader=csv.reader(stream)
                    header=[clean(v).strip() for v in next(reader,[])]
                    index={re.sub('[^a-z0-9]','',v.lower()):i for i,v in enumerate(header)}
                    key=next((index[s] for s in ID_KEYS if s in index),None)
                    if key is None:continue
                    for seq,r in enumerate(reader,2):
                        if len(r)<=key:continue
                        ccn=r[key].strip()
                        # The hospital bundle also contains freestanding ASCs with 10-character IDs.
                        if not re.fullmatch(r'34[0-9]{3}[0-9A-Z]', ccn):continue
                        def field(*names):
                            i=next((index[n] for n in names if n in index),None)
                            return clean(r[i]).strip() if i is not None and i<len(r) else ''
                        raw_county=field('countyparish','countyname','county').title()
                        county=COUNTIES.get(raw_county)
                        state=field('state')
                        if state and state!='NC':continue
                        if raw_county and not county:continue
                        if ccn not in providers and not county:continue
                        name=field('facilityname','hospitalname','providername') or providers.get(ccn,('',None))[0]
                        county=county or providers[ccn][1]
                        if not name:continue
                        providers[ccn]=(name,county)
                        filename=PurePosixPath(member).stem
                        topic=re.sub(r'^[a-z0-9]{4}-[a-z0-9]{4}_\d{4}-\d\d-\d\d_', '', filename,flags=re.I)
                        topic=topic.replace('_',' ')
                        values={k:clean(v) or None for k,v in zip(header,r) if k and k.lower() not in ('address','telephone number','phone number')}
                        rows.append(filing(ccn,name,'Medicare reporting provider (CCN)',county,
                                           'CMS release '+date,topic,f'{member}/row-{seq}',values,source_member=member))
        if rows:
            out=[]
            save(out,'cms-archive-'+date,'CMS hospital archive · '+date,'Centers for Medicare & Medicaid Services',PAGE,
                 'Dated publisher release. Reference periods and footnotes are in the source fields. Measures can recur across releases. County is the reporting address. CCN 340030 covers Duke University Hospital and Duke Raleigh.',
                 rows,endpoint=url,evidence_sha256=digest(path),updated=date)
            return out[0]
        return dict(id='cms-archive-'+date,title='CMS hospital archive · '+date,publisher='Centers for Medicare & Medicaid Services',
                    source=url,kind='link',status='source link',rows=0,notice='No regional provider rows identified in this release.',evidence_sha256=digest(path))
    releases=[m for m in data if m['type']=='theme']
    if len({m['date'] for m in releases})!=len(releases):raise ValueError('Non-unique CMS release date')
    with ThreadPoolExecutor(3) as pool:catalog.extend(pool.map(stage,releases))
