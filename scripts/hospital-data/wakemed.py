import re
import subprocess
from urllib.parse import urljoin

from lxml import html

from intake import COUNTIES, digest, download, filing, save

SOURCE = 'https://www.wakemed.org/about-us/wakemed-by-the-numbers'


def wakemed(catalog):
    path = download(SOURCE, 'wakemed-statistical-highlights.html')
    page = html.parse(str(path))
    lines = [' '.join(line.split()) for line in page.xpath('//main//text()') if line.strip()]
    first = lines.index('Operating Statistics FY 2025')
    benefits = lines.index('ESTIMATED TOTAL DIRECT COMMUNITY BENEFIT', first)
    rows = []
    topic = None
    financial = False

    def add(name, scope, measure, value, county=None, unit='count'):
        key = re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-')
        record = key + '/' + re.sub(r'[^a-z0-9]+', '-', measure.lower()).strip('-')
        rows.append(filing(key, name, scope, county, 'FY2025', measure, record,
                           {'Reported amount': value, 'Unit': unit}, source_url=SOURCE))

    for label in lines[first+1:benefits+2]:
        if label.startswith(('Financial Statistics FY', 'Personnel Statistics FY')):
            financial = label.startswith('Financial')
            continue
        if label.startswith(('Physicians may have privileges', 'Direct Community Benefit:')):
            continue
        match = re.fullmatch(r'(?:(.+?)\s+)?(\$?[\d,]+)', label)
        if not match:
            topic = label
            continue
        entity, amount = match.groups()
        unit = 'USD' if amount.startswith('$') else 'count'
        value = int(amount.replace(',', '').replace('$',''))
        if financial and entity not in ('Total Operating Revenue', 'Total Operating Expenses',
                                         'Labor Expenses', 'Capital Expenditures'):
            # Two online financial labels merge separate PDF line items.
            continue
        if not entity:
            add('WakeMed', 'Health system', topic, value, unit=unit)
        elif financial or entity in ('Licensed Beds', 'Total RNs', 'Adjusted Discharges'):
            add('WakeMed', 'Health system', entity, value, unit=unit)
        elif topic == 'WakeMed Physician Practices':
            add(topic, 'Physician practice group', entity, value)
        elif entity.casefold() == 'all other':
            add('WakeMed — all other locations', 'Other locations grouped by publisher', topic, value)
        elif '(includes North and WakeBrook hospitals)' in entity:
            add('WakeMed ' + entity, 'Combined named campuses', topic, value)
        else:
            add('WakeMed ' + entity, 'Named reporting site', topic, value, COUNTIES['Wake'])

    documents = []
    for link in page.xpath('//main//a[contains(normalize-space(.),"Statistical Highlights")][@href]'):
        year = re.search(r'20\d\d', link.text_content())[0]
        url = urljoin(SOURCE, link.get('href'))
        pdf = download(url, 'wakemed-statistics/' + year + '.pdf')
        with pdf.open('rb') as stream:
            if stream.read(5) != b'%PDF-':
                raise ValueError('Expected WakeMed statistical report PDF for ' + year)
        documents.append(filing('wakemed', 'WakeMed', 'Health system', None, 'FY' + year,
                                'Annual statistical highlights', year,
                                {'Title': link.text_content().strip(), 'PDF SHA-256': digest(pdf)}, source_url=url))
        if year == '2025':
            text = subprocess.check_output(['pdftotext', '-layout', '-f', '1', '-l', '1', str(pdf), '-'], text=True)
            financial_column = subprocess.check_output(['pdftotext', '-layout', '-x', '207', '-W', '203',
                '-y', '0', '-H', '792', '-f', '1', '-l', '1', str(pdf), '-'], text=True)
            for measure, pattern in (
                ('Supplies, purchased services and all other', r'Services and All Other\s+\$([\d,]+)'),
                ('Cash flow from operations', r'^\s*from Operations\s+\$([\d,]+)'),
                ('Depreciation, interest and amortization', r'Amortization\s+\$([\d,]+)'),
                ('Income from operations', r'Income from Operations\s+\$([\d,]+)'),
                ('Investment income and other non-operating revenue', r'Non-operating Revenue\s+\$([\d,]+)'),
                ('Total revenue over expenses', r'^\s*Expenses\s+\$([\d,]+)'),
                ('Bad debt expense', r'Bad Debt Expense\s+\$([\d,]+)'),
            ):
                matches = re.findall(pattern, text if measure == 'Bad debt expense' else financial_column, re.M)
                if len(matches) != 1:
                    raise ValueError('Cannot identify WakeMed PDF value for ' + measure)
                add('WakeMed', 'Health system', measure, int(matches[0].replace(',', '')), unit='USD')
                rows[-1]['source_url'] = url + '#page=1'
            surgery = next(r for r in rows if r['name'] == 'WakeMed' and r['type'] == 'Outpatient Surgeries')
            surgery['values']['Annual PDF system total'] = int(re.search(r'Outpatient Surgeries\s+([\d,]+)', text)[1].replace(',', ''))
            surgery['values']['Annual PDF source'] = url + '#page=1'
            surgery['values']['Source note'] = 'The publisher gives different system totals on the website and in the annual PDF.'
            nurses = next(r for r in rows if r['type'] == 'Total RNs')
            nurses['values']['Annual PDF label'] = 'Total RNs & LPNs'
            nurses['values']['Annual PDF source'] = url + '#page=1'
            volunteers = next(r for r in rows if r['type'] == 'Volunteers')
            volunteers.update(identifier='wakemed-raleigh-and-cary', name='WakeMed Raleigh Campus and Cary Hospital',
                              scope='Combined named campuses', source_url=url + '#page=1')
    save(catalog, 'wakemed-statistics', 'WakeMed operating, financial and personnel statistics',
         'WakeMed', SOURCE, 'FY2025 as reported. Medical staff can have privileges at several locations. '
         'The Raleigh medical staff count includes North and WakeBrook. Check the source notes on outpatient surgeries and nurses.',
         rows, evidence_sha256=digest(path))
    save(catalog, 'wakemed-statistical-reports', 'WakeMed annual statistical reports', 'WakeMed',
         SOURCE, 'The reports include both system totals and selected site statistics.', documents)
