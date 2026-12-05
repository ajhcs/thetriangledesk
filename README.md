# The Triangle Desk

A source-linked health research directory for Raleigh, Durham, Chapel Hill, and Research Triangle Park. It covers Orange, Durham, and Wake counties.

## How it runs

The site runs on Cloudflare the same way as The Valley Desk: a Worker renders every page per request from a D1 database, and static files (CSS, scripts, fonts, the archive download) are served from `dist/` through the Worker's assets binding.

- `npm run build` reads `data/` and `src/records.json`, computes profiles and similar research, and writes `dist/` (static assets) and `build/d1/` (ordered SQL load files).
- `migrations/` holds the D1 schema: `works`, institution and subject joins, indexed collection pagination, an FTS5 index, and precomputed summaries.
- `worker/` holds the Worker: page routing (`index.mjs`), search (`search.mjs`), D1 access (`store.mjs`), and the JSON API, feeds, sitemaps, `robots.txt`, and `llms.txt` (`api.mjs`).
- `src/render.mjs` and `src/charts.mjs` are the page templates, shared by the build and the Worker.

Use Node.js 22 or later with the Wrangler version pinned in the lockfile.

## Run locally

```sh
npm install
npm run build
npm run db:migrate:local
npm run db:load:local
npm run dev
```

Open http://127.0.0.1:8787/. Rebuild and reload after changing the data.

## Deploy to Cloudflare

The Worker uses the existing `the-triangle-desk` D1 database. Its Cloudflare account, database ID, and custom domains (`thetriangledesk.org` and `www.thetriangledesk.org`) are configured in `wrangler.jsonc`. The Worker redirects directory page requests from `www` to the apex.

Build the edition and verify the Worker bundle locally:

```sh
npm run build
npx wrangler deploy --dry-run
```

For the first public launch, load the edition before attaching the domains:

```sh
npm run db:migrate:remote
npm run db:load:remote
npx wrangler d1 execute the-triangle-desk --remote --command "SELECT COUNT(*) AS works FROM works"
```

Compare the remote count with `works` in `build/d1/manifest.json`. After they agree, run `npx wrangler deploy` from the same build to publish the Worker and attach both domains. Check the homepage, `/api/directory/summary`, and the `www` redirect over HTTPS. On later editions, the load replaces the directory tables, so pages can be incomplete during the import. HTML responses are cached at the edge for five minutes.

## Pages and endpoints

- **Home** with the county triangle, a monthly publication chart, topics, formats, institutions, recent work, and this year's most-studied subjects.
- **Search** at `/discover/works/`: full-text search with filters for format, topic, county, year, open access, evidence label, institution, journal, and subject heading, plus facet counts and numbered pages. Every search links its Atom feed and its JSON.
- **A page for every work** at `/discover/publication/<slug>/` and `/discover/listing/<id>/`, with Triangle authors highlighted, affiliation evidence, identifiers, subject headings, similar research, and more from the same institution and topic.
- **Profiles** for every institution, topic, and county, each with a scoped feed. An **Institutions** directory and a **Connections** page.
- **Collections** for clinical studies, software, labs and centers, research datasets, and regional datasets. Collections show 40 records per page. Study details report registry and publisher site evidence separately from lead sponsorship.
- **Data Commons** at `/discover/data/commons/` with regional measures, service sites, hospital finances, and a [hospital filings explorer](/discover/data/commons/?view=filings). Filings identify the reporting campus, license, Medicare provider, filer, utility footprint, or debt issue. Search measures across datasets, open stable source pages with coverage and publisher notes, and query bounded JSON or CSV endpoints under `/api/data/v1/`.
- **Record links** connect research publications to software, datasets, registered studies, and their published versions with source evidence.
- **API:** `/api/directory/works` (search as JSON), `/api/directory/works/{id}`, `/api/directory/institutions`, `/api/directory/summary`, described in `/api/openapi.json`.
- **MCP** at `/mcp` and **WebMCP** use the same read-only directory and Data Commons APIs. See `/discover/connect/` for setup and `/mcp/server-card` for the endpoint and protocol versions.
- **Feeds and crawlers:** `/discover/updates.xml` takes any search filter. `/sitemap.xml`, `/robots.txt`, and `/llms.txt`.

### Search discovery

The sitemap at `/sitemap.xml` lists root-level shards for directory pages, Data Commons source profiles, and individual works. Indexable pages declare their canonical URL and structured metadata. Parameterized search results and filtered Commons views remain shareable and carry `noindex, follow`.

While the local preview is running, run `node --test scripts/discovery.test.mjs` to check canonical URLs, public lookup workflows and modern and legacy MCP. Set `TRIANGLE_DESK_TEST_ORIGIN` for another preview origin.

After release, verify the apex homepage, a publication, a county page and a Data Commons source with authenticated search-engine webmaster tools. Submit the sitemap index from the verified property and check the reported selected canonical, fetch status, indexing, and search impressions.

## Publication archive

The [publication archive](data/publications.jsonl.gz) contains bibliographic records for Europe PMC first-index dates from January 2023 through December 4, 2026. The annual cohorts through November 30 were independently audited. The December update used record-level review of source identity, affiliation, privacy, and topic. Publication dates and source links are retained per record.

```sh
gzip -dc data/publications.jsonl.gz > publications.jsonl
```

The [archive manifest](data/publications-manifest.json) includes counts and SHA-256 checksums. The [institution reference](data/publication-institutions.json) resolves institution IDs. The [record schema](data/publications.schema.json) is adapted from The Valley Desk under its [MIT license](data/LICENSE.TVD). The build checks the archive's record count against the manifest.

## Maintain the catalog

- `data/` holds the publication archive and institution reference.
- `src/records.json` preserves the original listings and their URLs. `data/clinical-studies.jsonl.gz` supplies the full registry and publisher snapshot. The software, lab, and dataset listing files in `data/` supply the expanded collections.
- `data/record-links.json` supplies reviewed typed relationships. `data/commons/` supplies redistributable regional projections and references to other source files.
- `src/catalog.mjs` holds the counties, topics, formats, short institution names, and the catalog edition date.
- Record the directory `added` date on new listings and studies so it stays stable across later editions.
- `src/data.mjs` loads and profiles the data and computes similar research at build time.
- `src/assets/` holds the stylesheet, scripts, brand mark, and fonts.

### Stage new publications for review

Run the intake on Builder Bob with the frozen institution query directory from the audited backfill and a private staging directory outside the checkout.

```sh
python3 scripts/stage-publications.py --roster /path/to/frozen/roster --output /path/to/private/review
```

Intake starts with the first day after the published archive's coverage. Each call captures up to seven days through yesterday in Eastern time and saves a receipt per completed day. Receipts include query coverage, source identifiers, and records held for index-date discrepancies. Reruns resume from saved receipts.

The receipts go to the publication review process for affiliation, identifier and version reconciliation, topic assignment, and privacy review. Publishing requires a reviewed archive and a separate release. The publication intake covers Europe PMC. Studies, software, and Data Commons retain their existing snapshot inputs.

## Credits

County geometry is from the U.S. Census Bureau's [2024 Cartographic Boundary Files](https://www.census.gov/geographies/mapping-files/2024/geo/carto-boundary-file.html), using the 1:5,000,000 county layer. Type is set in [Source Serif 4](https://github.com/adobe-fonts/source-serif) and [Public Sans](https://github.com/uswds/public-sans) under the SIL Open Font License; license texts are in `src/assets/fonts/`. The directory model follows [The Valley Desk](https://thevalleydesk.org/).
