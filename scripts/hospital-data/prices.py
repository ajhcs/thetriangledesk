"""Read the publishers' posted price files and retain the DRG charge rows."""
import csv
from contextlib import ExitStack
from zipfile import ZipFile, is_zipfile
import hashlib
import io
import json
import re
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor

import requests

from intake import COUNTIES, RAW, digest, download, filing, save

PUBLISHERS = {
    'www.ncspecialty.com': ('North Carolina Specialty Hospital', 'North Carolina Specialty Hospital'),
    'hollyhillhospital.com': ('Holly Hill Hospital', 'Holly Hill Hospital'),
    'trianglesprings.com': ('Triangle Springs', 'Triangle Springs|Triangle Springs Changes'),
    'peakrehabhospital.com': ('Peak Rehabilitation Hospital', 'Peak Rehabilitation Hospital'),
    'www.dukehealth.org': ('Duke Health', 'Duke University Hospital|Duke Regional Hospital|Duke Raleigh Hospital a Campus of Duke University Hospital'),
    'www.wakemed.org': ('WakeMed', 'WakeMed Raleigh Campus and North Hospital|WakeMed Cary Hospital|WakeMed Mental Health & Well Being Hospital - Wakebrook'),
    'www.unchealth.org': ('UNC Health', 'UNC Hospitals|UNC Hospitals Hillsborough Campus|UNC Hospitals Youth Behavioral Health|Rex Hospital|Rex Holly Springs Hospital'),
}


def published_files():
    files = defaultdict(list)
    for host, (publisher, names) in PUBLISHERS.items():
        directory = download('https://' + host + '/cms-hpt.txt', host + '-hpt.txt')
        for block in re.split(r'\n\s*\n', directory.read_text()):
            fields = dict(line.split(':', 1) for line in block.splitlines() if ':' in line)
            name = fields.get('location-name', '').strip()
            if name in names.split('|'):
                url = fields['mrf-url'].strip().replace('http://', 'https://', 1)
                files[url].append((publisher, name, fields['source-page-url'].strip()))
    if sum(map(len, files.values())) != sum(len(names.split('|')) for _, names in PUBLISHERS.values()):
        raise ValueError('Review changed price-file location list')
    return files


def get_file(url):
    key = hashlib.sha256(url.encode()).hexdigest()[:16]
    path = RAW / ('prices-' + key + '.csv')
    if not path.exists():
        with requests.get(url, stream=True, timeout=(20,120)) as response:
            response.raise_for_status()
            tmp = path.with_suffix('.part')
            with tmp.open('wb') as out:
                for block in response.iter_content(1 << 20):
                    out.write(block)
            tmp.replace(path)
    return path


def prices(catalog):
    files = published_files()
    with ThreadPoolExecutor(3) as pool:
        paths = dict(zip(files, pool.map(get_file, files)))
    register, charges = [], []
    for url, path in paths.items():
        locations = files[url]
        publisher, _, landing = locations[0]
        names = [r[1] for r in locations]
        name = ' / '.join(names)
        scope = 'Combined price-file locations' if len(names) > 1 or 'and North Hospital' in name else 'Price-file location'
        county = None if 'Youth Behavioral' in name else COUNTIES['Durham' if name in ('Duke University Hospital','Duke Regional Hospital','North Carolina Specialty Hospital') else 'Wake']
        with ExitStack() as stack:
            if is_zipfile(path):
                archive = stack.enter_context(ZipFile(path))
                members = [n for n in archive.namelist() if n.lower().endswith('.csv') and not n.startswith('__MACOSX/')]
                if len(members) != 1: raise ValueError(members)
                stream = stack.enter_context(io.TextIOWrapper(archive.open(members[0]),encoding='utf-8-sig',newline=''))
            else:
                stream = stack.enter_context(path.open(encoding='utf-8-sig',newline=''))
            reader = csv.reader(stream)
            meta = dict(zip(next(reader), next(reader)))
            headers = next(reader)
            fields = [h.strip() for h in headers]
            version = meta.get('version')
            if 'description' not in fields or not version:
                raise ValueError(f'Unrecognized price file {path}')
            # Wide files put payer and plan in column names. Their original rates remain in the linked full file.
            code_types = [i for i,h in enumerate(fields) if re.fullmatch(r'code\s*\|\s*\d+\s*\|\s*type', h)]
            if not code_types:
                raise ValueError(f'Unknown billing code schema: {path}')
            useful = [i for i,h in enumerate(fields) if h.startswith('code') or h in {'description','setting','billing_class','modifiers','standard_charge|gross','standard_charge|discounted_cash','standard_charge|min','standard_charge|max'}]
            records = {}
            total = 0
            for seq,row in enumerate(reader,4):
                if not any(row): continue
                total += 1
                if not any(i < len(row) and 'DRG' in row[i].upper() for i in code_types):
                    continue
                values = {fields[i]:row[i] or None for i in useful if i < len(row)}
                signature = tuple(values.items())
                if signature not in records:
                    records[signature] = (seq, values)
            key = path.stem
            date = meta.get('last_updated_on') or 'Publisher date unavailable'
            for seq, values in records.values():
                charges.append(filing(key,name,scope,county,date,'DRG standard charges',f'{key}/line-{seq}',
                                      values,source_url=url))
            register.append(filing(key,name,scope,county,date,'Machine-readable price file',key,{
                'Publisher':publisher, 'Hospital name in file':meta.get('hospital_name'),
                'Locations in file':meta.get('location_name'), 'Format version':version,
                'Published service rows':total,'Distinct DRG charge rows retained':len(records),
                'Full file':url,'SHA-256':digest(path)},source_url=landing))
    landing = 'https://raleighoaksbh.com/price-transparency/'
    url = 'https://raleighoaksbh.com/873829558_garner-behavioral-hospital-llc_standardcharges.json'
    path = download(url,'raleigh-oaks-prices.json')
    payload = json.loads(path.read_bytes())
    items = payload['standard_charge_information']
    if any('DRG' in code['type'].upper() for item in items for code in item['code_information']):
        raise ValueError('Review new DRG codes in the Raleigh Oaks JSON file')
    register.append(filing('raleigh-oaks','Raleigh Oaks Behavioral Health','Price-file location',COUNTIES['Wake'],
                           payload['last_updated_on'],'Machine-readable price file','raleigh-oaks',
                           {'Hospital name in file':payload['hospital_name'],'Locations in file':', '.join(payload['location_name']),
                            'Format version':payload['version'],'Published service rows':len(items),'Distinct DRG charge rows retained':0,
                            'Full file':url,'SHA-256':digest(path)},source_url=landing))
    catalog.append(dict(id='select-durham-price-file',title='Select Specialty Hospital – Durham standard charges',
                        publisher='Select Specialty Hospitals',source='https://www.selectspecialtyhospitals.com/patients-and-caregivers/admissions/price-transparency/',
                        kind='link',status='source link',rows=0,
                        notice='The publisher lists a Durham machine-readable file. Its download returned HTTP 403 during collection.'))
    home = 'https://www.cms.gov/priorities/key-initiatives/hospital-price-transparency/hospitals'
    save(catalog,'hospital-price-files','Hospital standard charge files','Hospital publishers',home,
         'Each record describes a complete publisher file. Several locations can share the same file.',register)
    if charges:
        save(catalog,'hospital-drg-charges','Hospital gross and cash charges by DRG','Hospital publishers',home,
             'Distinct published DRG rows with gross, cash and range fields when supplied. Prices and billing codes are source strings. Direct file links include the full payer and plan terms.',charges)
