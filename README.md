# The Triangle Desk

A source-linked healthcare research directory for Raleigh, Durham, Chapel Hill, and Research Triangle Park. The initial catalog covers Wake, Durham, and Orange counties.

## Run locally

```sh
npm run build
npm run preview
```

Open http://127.0.0.1:4173/. The build uses Node.js and the preview uses Python 3. No application dependencies are required. The generated `dist/` can be served by any static host that serves directory index pages.

## Publication backfill

The [publication archive](data/publications.jsonl.gz) contains 67,118 bibliographic records for 67,037 distinct works. It covers Europe PMC first-index dates from January 2023 through November 30, 2026. Each annual cohort was independently audited. Publication dates and source links are retained per record.

```sh
gzip -dc data/publications.jsonl.gz > publications.jsonl
```

The [archive manifest](data/publications-manifest.json) includes counts and SHA-256 checksums. The [institution reference](data/publication-institutions.json) resolves institution IDs. The [record schema](data/publications.schema.json) is adapted from The Valley Desk under its [MIT license](data/LICENSE.TVD).

The static preview builds from the seed catalog in `src/records.json`. The full backfill is available as the separate publication archive.

## Maintain the catalog

Edit `src/records.json` for listings and `src/catalog.mjs` for institutions, topics, counties, and the catalog edition date. Each listing needs a source URL and Triangle institutional evidence or county coverage. Use the date supplied by the source when available. Link related records only when the relationship is source-supported.

The build generates the directory, listing pages, counts, an Atom feed, and the JSON snapshot from the same inputs. Search filters the snapshot in the browser. Source refreshes are manual.

County geometry is from the U.S. Census Bureau's [2024 Cartographic Boundary Files](https://www.census.gov/geographies/mapping-files/2024/geo/carto-boundary-file.html), using the 1:5,000,000 county layer. The desktop layout follows [The Valley Desk](https://thevalleydesk.org/).
