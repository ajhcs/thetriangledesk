"""Extract field definitions keyed by table and vintage from the state data dictionaries."""
import json
import re
import subprocess
from urllib.parse import urljoin

from lxml import html

from intake import NC, OUTPUT, download, digest


def renewal_labels():
    doc=html.parse(str(download(NC,'renewals.html')))
    for a in doc.xpath('//a[@href]'):
        if 'Database Description' not in a.text_content():continue
        href=a.get('href')
        year=int(href.split('/')[0])
        url=urljoin(NC,href)
        path=download(url,f'{year}/dictionary.pdf')
        text=subprocess.check_output(['pdftotext','-layout',str(path),'-'],text=True,stderr=subprocess.DEVNULL)
        tables={}
        table=None
        last=None
        for line in text.splitlines():
            head=re.search(r'Table\s+\d+\s*:\s*(tbl\w+)',line,re.I)
            if head:
                table=head[1]
                tables.setdefault(table,{})
                last=None
                continue
            match=re.match(r'\s*([a-zA-Z][\w-]+)\s+(?:AutoNumber|Number|Text|Yes/No|Date/Time|Currency|Memo|Double)\s+(.+?)\s*$',line)
            if match and table:
                last=match[1]
                tables[table][last]=' '.join(match[2].split())
            elif last and re.match(r'^\s{8,}\S',line) and not re.search(r'Field Name|Data Type|^\s*\d+\s*$',line):
                tables[table][last]+=' '+' '.join(line.split())
            else:last=None
        filename=OUTPUT/f'fields-{year-1}.json'
        if tables and any(tables.values()):
            filename.write_text(json.dumps(dict(source=url,sha256=digest(path),application_year=year,tables=tables),ensure_ascii=False,separators=(',',':'))+'\n')
    # The 2026 application provides a one-page overview. Label the fallback by its actual vintage.
    previous=OUTPUT/'fields-2024.json'
    if previous.exists() and not (OUTPUT/'fields-2025.json').exists():
        (OUTPUT/'fields-2025.json').write_bytes(previous.read_bytes())
