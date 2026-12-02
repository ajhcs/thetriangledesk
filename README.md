# The Triangle Desk

A source-linked health research directory for Raleigh, Durham, Chapel Hill, and Research Triangle Park. It covers Orange, Durham, and Wake counties.

## Run locally

```sh
npm run build
npm run preview
```

Open http://127.0.0.1:4173/. The build uses Node.js 18 or later and takes about 15 seconds. The preview uses Python 3. No application dependencies are required.

The build writes about 67,300 pages to `dist/`, roughly 800 MB before compression. Any static host that serves directory index pages can serve it. Hosts with per-site file limits below 70,000 files will not fit the full build.

## What the build produces

- **Home** with the county triangle (works per county and works shared between counties), a monthly publication chart, topics, formats, institutions, recent work, and this year's most-studied subjects.
- **Search** at `/discover/works/`. The browser loads a compact index split by publication year, newest first. Filters cover format, topic, county, year, open access, evidence label, institution, journal, and subject heading. All filters are kept in the URL.
- **A page for every publication** at `/discover/publication/<slug>/`, with Triangle authors highlighted, the affiliation evidence, identifiers, subject headings, similar research, and more from the same institution and topic.
- **Profiles** for every institution, topic, and county, with monthly volume, topics, collaborators, journals, and subject headings.
- **Institutions** directory grouped by organization, and **Connections**, which shows cross-county work and co-authorship between institutions.
- **Curated listings** for software, clinical studies, research datasets, and regional datasets from `src/records.json`.
- An Atom feed of the 100 newest works, a catalog summary at `/api/catalog.json`, and copies of the archive files under `/api/`.

## Publication archive

The [publication archive](data/publications.jsonl.gz) contains 67,118 bibliographic records for 67,037 distinct works. It covers Europe PMC first-index dates from January 2023 through November 30, 2026. Each annual cohort was independently audited. Publication dates and source links are retained per record.

```sh
gzip -dc data/publications.jsonl.gz > publications.jsonl
```

The [archive manifest](data/publications-manifest.json) includes counts and SHA-256 checksums. The [institution reference](data/publication-institutions.json) resolves institution IDs. The [record schema](data/publications.schema.json) is adapted from The Valley Desk under its [MIT license](data/LICENSE.TVD). The build checks the archive's record count against the manifest.

## Maintain the catalog

- `data/` holds the publication archive and institution reference.
- `src/records.json` holds the curated listings. Each needs a source URL and Triangle institutional evidence or county coverage.
- `src/catalog.mjs` holds the counties, topics, formats, short institution names, and the catalog edition date.
- `src/data.mjs` loads and profiles the data and computes similar research.
- `src/render.mjs` and `src/charts.mjs` hold the page templates and figures.
- `src/assets/` holds the stylesheet, search and theme scripts, brand mark, and fonts.

## Credits

County geometry is from the U.S. Census Bureau's [2024 Cartographic Boundary Files](https://www.census.gov/geographies/mapping-files/2024/geo/carto-boundary-file.html), using the 1:5,000,000 county layer. Type is set in [Source Serif 4](https://github.com/adobe-fonts/source-serif) and [Public Sans](https://github.com/uswds/public-sans) under the SIL Open Font License; license texts are in `src/assets/fonts/`. The directory model follows [The Valley Desk](https://thevalleydesk.org/).
