# The Triangle Desk

A source-linked health research directory for Raleigh, Durham, Chapel Hill, and Research Triangle Park. It covers Orange, Durham, and Wake counties.

## How it runs

The site runs on Cloudflare the same way as The Valley Desk: a Worker renders every page per request from a D1 database, and static files (CSS, scripts, fonts, the archive download) are served from `dist/` through the Worker's assets binding.

- `npm run build` reads `data/` and `src/records.json`, computes profiles and similar research, and writes `dist/` (static assets) and `build/d1/` (ordered SQL load files). It takes about 15 seconds.
- `migrations/` holds the D1 schema: one `works` table, join tables for institutions, topics, and subject headings, an FTS5 full-text index, and precomputed summaries.
- `worker/` holds the Worker: page routing (`index.mjs`), search (`search.mjs`), D1 access (`store.mjs`), and the JSON API, feeds, sitemaps, `robots.txt`, and `llms.txt` (`api.mjs`).
- `src/render.mjs` and `src/charts.mjs` are the page templates, shared by the build and the Worker.

Wrangler needs Node.js 20 or later.

## Run locally

```sh
npm install
npm run build
npm run db:migrate:local
npm run db:load:local
npm run dev
```

Open http://127.0.0.1:8787/. Loading the local database takes about 15 seconds. Rebuild and reload after changing the data.

## Deploy to Cloudflare

One-time setup: run `npx wrangler d1 create the-triangle-desk` and put the returned ID in `wrangler.jsonc` as `database_id`. Add a custom domain under `routes` when one is chosen.

Each edition:

```sh
npm run build
npm run db:migrate:remote
npm run db:load:remote
npm run deploy
```

A load replaces the directory tables, so pages can be incomplete while it runs. HTML responses are cached at the edge for five minutes.

## Pages and endpoints

- **Home** with the county triangle, a monthly publication chart, topics, formats, institutions, recent work, and this year's most-studied subjects.
- **Search** at `/discover/works/`: full-text search with filters for format, topic, county, year, open access, evidence label, institution, journal, and subject heading, plus facet counts and numbered pages. Every search links its Atom feed and its JSON.
- **A page for every work** at `/discover/publication/<slug>/` and `/discover/listing/<id>/`, with Triangle authors highlighted, affiliation evidence, identifiers, subject headings, similar research, and more from the same institution and topic.
- **Profiles** for every institution, topic, and county, each with a scoped feed. An **Institutions** directory and a **Connections** page.
- **Curated listings** for software, clinical studies, research datasets, and regional datasets.
- **API:** `/api/directory/works` (search as JSON), `/api/directory/works/{id}`, `/api/directory/institutions`, `/api/directory/summary`, described in `/api/openapi.json`.
- **Feeds and crawlers:** `/discover/updates.xml` takes any search filter. `/sitemap.xml`, `/robots.txt`, and `/llms.txt`.
- **Reader feedback:** `/discover/suggest/` has forms to suggest research, report a correction, request a removal, or send feedback. Record and profile pages ask "Was this page useful?" and link to the correction and removal forms.

## Reader inbox

Form submissions are stored in the private `reader_inbox` table in D1. Nothing on the site reads them back. Each form has a hidden honeypot field, rejects cross-site posts, and is limited to six submissions a minute per visitor by the `READER_RATE_LIMITER` binding. Visitor IP addresses are used only by the rate limiter and are not stored.

List new messages:

```sh
npm run inbox
```

Mark one handled, and clear the contact address once you've replied:

```sh
npx wrangler d1 execute the-triangle-desk --remote --command "UPDATE reader_inbox SET status = 'done', contact = NULL WHERE id = 12"
```

Statuses are `new`, `reviewed`, `done`, and `spam`. The directory load never clears this table.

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
- `src/data.mjs` loads and profiles the data and computes similar research at build time.
- `src/assets/` holds the stylesheet, scripts, brand mark, and fonts.

## Credits

County geometry is from the U.S. Census Bureau's [2024 Cartographic Boundary Files](https://www.census.gov/geographies/mapping-files/2024/geo/carto-boundary-file.html), using the 1:5,000,000 county layer. Type is set in [Source Serif 4](https://github.com/adobe-fonts/source-serif) and [Public Sans](https://github.com/uswds/public-sans) under the SIL Open Font License; license texts are in `src/assets/fonts/`. The directory model follows [The Valley Desk](https://thevalleydesk.org/).
