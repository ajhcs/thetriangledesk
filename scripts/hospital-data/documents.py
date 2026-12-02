import gzip
import hashlib
import json
import re
import subprocess
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urljoin
from xml.etree import ElementTree

import requests
from lxml import html

from intake import CACHE, COUNTIES, EDITION, RAW, ROOT, digest, download, filing, save


def tax_bonds(catalog):
    with gzip.open(ROOT/'data/commons/source-slices.json.gz','rt') as stream:
        returns=json.load(stream)['data']['irs-990-schedule-h-verified']['returns']
    rows=[]
    for r in returns:
        path=RAW/r['source_member']
        if not path.exists():
            # Some IRS archives use Deflate64. 7z can extract the selected member.
            archive=RAW/r['source_archive'].split('/')[-1]
            if not archive.exists():
                with requests.get(r['source_archive'],stream=True,timeout=120) as response:
                    response.raise_for_status()
                    tmp=archive.with_suffix('.part')
                    with tmp.open('wb') as out:
                        for block in response.iter_content(1<<20):out.write(block)
                    tmp.replace(archive)
            data=subprocess.check_output(['7z','x','-so',str(archive),r['source_member']])
            if hashlib.sha256(data).hexdigest()!=r['source_xml_sha256']:raise ValueError('IRS member checksum mismatch')
            path.write_bytes(data)
        if digest(path)!=r['source_xml_sha256']:raise ValueError('IRS member checksum mismatch')
        schedule=ElementTree.parse(path).find('.//{*}IRS990ScheduleK')
        groups=defaultdict(dict)
        for group in schedule:
            code=group.findtext('{*}BondReferenceCd')
            if not code:continue
            category=group.tag.split('}')[-1]
            for leaf in group.iter():
                if len(leaf)==0 and leaf.text is not None:
                    name=leaf.tag.split('}')[-1]
                    if name!='BondReferenceCd':groups[code][category+'/'+name]=leaf.text
        for code,values in groups.items():
            rows.append(filing(r['ein'],r['filer'],'Tax filer and reported bond issue',None,r['fiscal_start']+' – '+r['fiscal_end'],
                               'Schedule K bond '+code,r['object_id']+'/'+code,values,source_url=r['source_archive'],
                               source_member=r['source_member'],source_xml_sha256=r['source_xml_sha256']))
    save(catalog,'irs-schedule-k','Tax-exempt bonds reported on IRS Schedule K','Internal Revenue Service',
         'https://www.irs.gov/charities-non-profits/form-990-series-downloads',
         'Bond references A, B and C apply within a single return. The filing EIN identifies the tax filer. Issue price and proceeds are distinct from principal outstanding.',rows)


def documents(catalog):
    rows=[]
    pages=[
        ('Duke Health','https://corporate.dukehealth.org/community','community'),
        ('WakeMed','https://www.wakemed.org/about-us/community-benefit','community'),
        ('Duke Health','https://corporate.dukehealth.org/financial-information','statements')]
    candidates=[]
    for system,landing,kind in pages:
        path=download(landing,system.split()[0]+'-'+kind+'.html')
        doc=html.parse(str(path))
        for link in doc.xpath('//a[@href]'):
            url=urljoin(landing,link.get('href'))
            title=' '.join(link.text_content().split())
            if '.pdf' not in url.lower() or not title:continue
            headings=link.xpath('preceding::*[self::h2 or self::h3 or self::h4][1]')
            if kind=='statements':
                headings=link.xpath('preceding::*[self::strong or self::b or self::h2 or self::h3][1]')
            heading=headings[0].text_content().strip() if headings else ''
            if kind=='community':
                if not re.search('plan|assessment|progress|community benefit',title,re.I):continue
                if system=='Duke Health' and heading.startswith('County Health'):continue
                if 'county community health needs assessment' in title.lower():continue
            if kind=='statements' and not re.search('Financial Statements|Form 990',heading,re.I):
                continue
            name=system
            scope='Health system'
            county=None
            if system=='Duke Health' and heading.startswith(('Duke University Hospital','Duke Regional Hospital','Duke Raleigh Hospital')):
                name=heading
                scope='Named hospital report'
                county=COUNTIES['Wake' if 'Raleigh' in name else 'Durham']
            years=re.findall(r'20\d\d', title)
            if not years: years=re.findall(r'20\d\d',heading)
            period=' – '.join(dict.fromkeys(years)) or 'Period in publisher document'
            topic=heading if kind=='statements' else 'Community health plan or benefit report'
            key=hashlib.sha256(url.encode()).hexdigest()[:20]
            candidates.append((key,name,scope,county,period,topic,title,url,landing))
    def fetch_document(entry):
        key,name,scope,county,period,topic,title,url,landing=entry
        try:
            path=download(url,'documents/'+key+'.pdf')
            with path.open('rb') as stream:
                if stream.read(5)!=b'%PDF-':return None
        except requests.RequestException:return None
        return filing(key,name,scope,county,period,topic,key,{'Title':title,'Publisher page':landing,'PDF SHA-256':digest(path)},source_url=url)
    seen=set()
    with ThreadPoolExecutor(4) as pool:
        for r in pool.map(fetch_document,candidates):
            if r and r['identifier'] not in seen:
                rows.append(r)
                seen.add(r['identifier'])
    save(catalog,'hospital-documents','Hospital financial statements and community health plans','Hospital publishers',
         pages[0][1],'Publisher-hosted documents are indexed with the entity named in the publisher listing. The PDF checksum identifies the reviewed edition.',rows)
