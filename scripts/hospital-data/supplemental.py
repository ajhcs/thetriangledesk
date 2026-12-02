import re
import subprocess
from urllib.parse import quote, urljoin

from lxml import html

from intake import COUNTIES, EDITION, digest, download, filing, save
from medicare import inspections, medicare
from prices import prices
from documents import tax_bonds, documents
from quality_history import quality_history
from wakemed import wakemed

ENERGY = 'https://www.deq.nc.gov/legislative-reports/comprehensive-program-manage-energy-water-and-other-utility-use-state-agencies-and-state/open'
EMMA = 'https://emma.msrb.org/P21946149-P31131512-P31544401.pdf'
DUKE_AUDIT = 'https://corporate.dukehealth.org/sites/default/files/2025-10/FY25DUHSIssuedConsolidatedFinancialStatementsADA.pdf'
REX = 'https://www.nctreasurer.gov/documents/files/slgfdlgc/lgc-agenda-06-03-25/open'
UNC = 'https://files.nc.gov/nc-auditor/documents/2023-10/FIN-2023-6095_0.pdf'
WAKE = 'https://assets.fitchratings.com/downloadFile?reportType=doddFrank&sfReport=false&slug=us-public-finance%2Ffitch-affirms-wakemed-nc-at-a-outlook-stable-11-12-2025'
DEBT = 'https://www.ncdhhs.gov/about/department-initiatives/nc-medical-debt/amount-medical-debt-relieved'
CON = 'https://info.ncdhhs.gov/dhsr/coneed/decisions/'


def pages(path, first, last):
    return subprocess.check_output(['pdftotext','-f',str(first),'-l',str(last),'-layout',str(path),'-'],
                                   text=True,stderr=subprocess.DEVNULL).split('\f')


def number(text):
    if text == '-': return None
    raw = text.strip().replace('$','').replace(',','').replace('%','')
    return float(raw) if '.' in raw else int(raw)


def energy(catalog):
    path=download(ENERGY,'energy25')
    labels = [
        ('Net energy performance',['Energy cost (USD)','Cost per million BTU (USD)','Cost per gross square foot (USD)','BTU per square foot','Change from FY2002–03 (%)']),
        ('Water and sewer performance',['Water, sewer and nonpotable water cost (USD)','Cost per thousand gallons (USD)','Gallons per square foot','Change from FY2002–03 (%)']),
        ('Energy cost avoidance',['Reported energy cost avoidance (USD)'])]
    rows=[]
    for page,(text,(topic,fields)) in enumerate(zip(pages(path,178,180),labels),178):
        annual=[]
        for line in text.splitlines():
            match=re.match(r'^\s*(\d{4}-\d{4})\s+(.+)',line)
            if not match:continue
            parts=match[2].replace('(Baseline Set)','').split()
            if len(parts)!=len(fields):raise ValueError(line)
            annual.append(filing('unc-hospitals-chapel-hill','UNC Hospitals at Chapel Hill','Reported hospital utility footprint',
                                 COUNTIES['Orange'],match[1],topic,f'p{page}/{match[1]}',
                                 dict(zip(fields,map(number,parts))),source_url=ENERGY+f'#page={page}'))
        if len(annual)!=23:raise ValueError(f'Incomplete UNC utilities table on page {page}')
        rows.extend(annual)
    save(catalog,'unc-energy-water','UNC Hospitals energy use, cost and water','NC State Energy Office',ENERGY+'#page=176',
         'Fiscal years as reported in the Chapel Hill hospital utility plan. The source defines the metered footprint. Values are not allocated to buildings or the statewide health system.',
         rows,evidence_sha256=digest(path))
    rows=[]
    for key,slug,year in [('duke-baseline','report-items/duke-university-health-system-environmental-baseline',2023),
                          ('duke-fy24','annual-report/items/duke-university-health-system-greenhouse-gas-inventory',2024)]:
        url='https://climate.duke.edu/'+slug+'/'
        path=download(url,key)
        body=' '.join(' '.join(p.text_content().split()) for p in html.parse(str(path)).xpath('//main//p'))
        patterns={'Reduction in CO₂ per gross square foot since FY2010 (%)':r'(\d+)% reduction',
                  'Purchased electricity share of reported emissions (%)':r'purchased electricity \(([\d.]+)%',
                  'Natural gas share of reported emissions (%)':r'natural gas usage \(([\d.]+)%',
                  'Employee commuting share of reported emissions (%)':r'employee commuting \(([\d.]+)%'}
        values={name:number(re.search(pattern,body,re.I)[1]) for name,pattern in patterns.items()}
        rows.append(filing('duke-health-system','Duke University Health System','Health system emissions inventory',None,
                           'FY'+str(year),'Selected Scope 1, 2 and 3 emissions',key,values,source_url=url))
    save(catalog,'duke-emissions','Duke Health greenhouse gas inventory','Duke University',rows[-1]['source_url'],
         'Duke-owned inpatient and ambulatory sites across campuses, including Duke Laundry. The percentages describe emissions and cannot be converted to individual campus energy use.',rows)


def bonds(catalog):
    rows=[]
    path=download(DUKE_AUDIT,'duke-audit')
    data='\n'.join(pages(path,28,33))
    for series,amount in [('2025A',324450),('2025B',164330)]:
        if not re.search(series+r'\s+[^\n]*'+f'{amount:,}',data):raise ValueError(series)
        rows.append(filing('duke-health-system','Duke University Health System','Bond issue',None,'2025-06-09',
                           'Offering statement',series,{'Series':series,'Issuer':'North Carolina Medical Care Commission',
                           'Borrower':'Duke University Health System, Inc.','Par amount (USD)':amount*1000,
                           'Moody’s at offering':'Aa3','S&P at offering':'AA−','Fitch at offering':'AA−',
                           'Audited financial statements':DUKE_AUDIT},source_url=EMMA+'#page=1'))
    path=download(REX,'rex-agenda')
    detail=pages(path,42,42)[0]
    matches=re.findall(r'(20\d\d[A-Z][\d-]*)\s+\$([\d,]+)',detail)
    if len(matches)!=5:raise ValueError('Rex agenda layout changed')
    for series,amount in matches:
        rows.append(filing('rex-obligated-group','Rex Healthcare, Inc. and Rex Hospital, Inc.','Bond issue',None,
                           '2025-06-03','Principal outstanding in commission agenda','rex-'+series,
                           {'Series':series,'Principal outstanding (USD)':number(amount),'Issuer':'North Carolina Medical Care Commission'},
                           source_url=REX+'#page=42'))
    path=download(UNC,'unc-audit')
    text=pages(path,35,35)[0]
    pattern=r'\b(20\d\d[A-Z]?)\s+[^\n]*?(\d\d/\d\d/\d{4})\s+\$?\s*([\d,]+)\s+(?:\$?\s*([\d,]+)\s+)?\$?\s*([\d,]+)\s*$'
    matches=re.findall(pattern,text,re.M)
    if len(matches)!=9 or sum(number(m[-1]) for m in matches)!=397465000:raise ValueError('UNC bond schedule changed')
    for series,maturity,original,paid,outstanding in matches:
        rows.append(filing('unc-hospitals-debt','University of North Carolina Hospitals at Chapel Hill','Bond issue',None,
                           '2023-06-30','Audited debt schedule','unc-'+series,
                           {'Series':series,'Final maturity':maturity,'Original principal (USD)':number(original),
                            'Principal outstanding (USD)':number(outstanding)},source_url=UNC+'#page=35'))
    # The filing is public. Link to the agency's rating tables at the publisher.
    path=download(WAKE,'wake-rating')
    if '10331854' not in pages(path,1,1)[0]:raise ValueError('Unexpected WakeMed agency disclosure')
    rows.append(filing('wakemed','WakeMed Health & Hospitals','Issuer and related securities',None,'2025-12-11',
                       'Fitch rating action disclosure','fitch-10331854',
                       {'Agency':'Fitch Ratings','Action':'Affirmation','Long-term issuer default rating at action':'A+',
                        'Outlook at action':'Stable','Press release ID':'10331854',
                        'Issuer and security ratings':WAKE},source_url=WAKE))
    save(catalog,'hospital-bonds','Hospital revenue bonds and credit disclosures','Issuers, state agencies and Fitch Ratings',
         EMMA,'Each dated record identifies the borrower or issuer group and series. Offering ratings describe the issue at offering. Outstanding balances are dated separately.',rows)


def public_records(catalog):
    path=download(DEBT,'debt')
    rows=[]
    for tr in html.parse(str(path)).xpath('//tr'):
        cells=[' '.join(td.text_content().split()) for td in tr.xpath('./td')]
        if len(cells)!=5 or cells[2] not in COUNTIES:continue
        name,system,county,people,amount=cells
        key=re.sub(r'\W+','-',name.lower()).strip('-')
        rows.append(filing(key,name,'Hospital named by NC DHHS',COUNTIES[county],'Debt dating back to 2014-01-01',
                           'Medical debt relief',key,{'System as reported':system,'People receiving relief':number(people),
                           'Debt relieved or donated (USD)':number(amount)},source_url=DEBT))
    save(catalog,'nc-medical-debt','Medical debt relief by reporting hospital','NC DHHS',DEBT,
         'Publisher totals for participating hospitals under the NC medical debt relief initiative. No campus allocation is supplied.',rows,evidence_sha256=digest(path))
    path=download(CON,'con')
    rows=[]
    for tr in html.parse(str(path)).xpath('//tr'):
        cells=[' '.join(td.text_content().split()) for td in tr.xpath('./td')]
        if len(cells)!=10 or cells[0] not in COUNTIES or 'HOSP' not in cells[4].upper():continue
        county,key,name,fid,kind,desc,start,decision_date,decision,_=cells
        href=tr.xpath('./td[last()]//a/@href')
        rows.append(filing(fid or key,name,'Proposed project site',COUNTIES[county],decision_date,'Certificate of need decision',
                           key,{'Project ID':key,'Project':desc,'Facility type':kind,'Review date':start,'Decision':decision},
                           source_url=urljoin(CON,quote(href[0],safe='/:')) if href else CON))
    save(catalog,'nc-certificate-of-need','Hospital certificate-of-need decisions','NC Division of Health Service Regulation',
         CON,'Project decisions in the posted decisions table. Approval describes the application and does not establish operating capacity.',rows,evidence_sha256=digest(path))
    catalog.append(dict(id='leapfrog-hospital-safety-grade',title='Leapfrog Hospital Safety Grade',publisher='The Leapfrog Group',
                        source='https://www.leapfroggroup.org/ratings-reports/hospital-safety-grade',kind='link',status='source link',rows=0,
                        notice='Grades can be consulted at the publisher. Republication requires permission.',
                        terms='https://www.hospitalsafetygrade.org/terms-of-use'))


def supplement(catalog):
    energy(catalog)
    bonds(catalog)
    public_records(catalog)
    tax_bonds(catalog)
    documents(catalog)
    wakemed(catalog)
    quality_history(catalog)
    providers=medicare(catalog)
    inspections(catalog,providers)
    prices(catalog)
