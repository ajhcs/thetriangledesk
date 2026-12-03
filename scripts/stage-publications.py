"""Stage complete Europe PMC discovery days in a private review directory."""

import argparse
from datetime import date, datetime, timedelta
import fcntl
from hashlib import sha256
import json
import os
from pathlib import Path
from time import sleep
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo


SEARCH_URL = "https://www.ebi.ac.uk/europepmc/webservices/rest/search"
CORPUS = ("MED", "PMC", "PPR")
ROOT = Path(__file__).resolve().parents[1]


def load_queries(roster):
    with (roster / "anchors.json").open() as stream:
        anchors = json.load(stream)
    supplemental = (roster / "additional-clauses.json").read_bytes()
    freeze = json.loads((roster / "freeze.json").read_text())
    if sha256(supplemental).hexdigest() != freeze["query_sha256"]:
        raise ValueError("Supplemental queries disagree with the institution roster freeze.")
    clauses = json.loads(supplemental)
    if not anchors or len(clauses) != freeze["supplemental_clause_groups"]:
        raise ValueError("Incomplete institution roster queries.")
    anchor = " OR ".join(anchors)
    corpus = " OR ".join(f"SRC:{source}" for source in CORPUS)
    additional = [f"({corpus}) AND ({clause}) NOT ({anchor})" for clause in clauses]
    return [f"({corpus}) AND ({anchor})", *additional]


def request_page(query, cursor):
    params = urlencode({
        "query": query, "format": "json", "resultType": "core", "pageSize": 250, "cursorMark": cursor,
    })
    request = Request(f"{SEARCH_URL}?{params}", headers={"User-Agent": "TheTriangleDesk-PublicationIntake/1.0"})
    for attempt in range(2):
        # Match the audited collector's minimum request interval.
        sleep(0.75)
        try:
            with urlopen(request, timeout=35) as response:
                return json.load(response)
        except HTTPError as error:
            if error.code not in (500, 502, 503, 504) or attempt:
                raise
        except (TimeoutError, URLError):
            if attempt:
                raise
        sleep(2)


def capture_query(query):
    cursor = "*"
    cursors = set()
    rows = {}
    expected = None
    while cursor and cursor not in cursors:
        cursors.add(cursor)
        body = request_page(query, cursor)
        reported = body["hitCount"]
        if expected is None:
            expected = reported
        if reported != expected:
            raise ValueError("Europe PMC's reported hit count changed during pagination.")
        for row in body["resultList"]["result"]:
            identifier = row["id"]
            source = row["source"]
            if source not in CORPUS or not identifier:
                raise ValueError("Europe PMC returned a row outside the requested source corpus.")
            key = (source, identifier)
            candidate = {
                "source": source, "id": identifier, "indexed": row.get("firstIndexDate"),
                "doi": row.get("doi"), "pmid": row.get("pmid"), "pmcid": row.get("pmcid"),
            }
            if key in rows and rows[key] != candidate:
                raise ValueError("Europe PMC returned conflicting identifiers for a source record.")
            rows[key] = candidate
        if len(rows) == expected:
            return rows, len(cursors)
        if len(rows) > expected:
            break
        cursor = body.get("nextCursorMark")
    raise ValueError(f"Europe PMC returned {len(rows)} unique records out of {expected} reported.")


def write_receipt(path, data):
    pending = path.with_suffix(".tmp")
    pending.write_text(json.dumps(data, indent=2) + "\n")
    pending.replace(path)


def capture_day(day, clauses, fingerprint, cache):
    iso_day = day.isoformat()
    seen = {}
    coverage = []
    cache.mkdir(mode=0o700, exist_ok=True)
    for index, clause in enumerate(clauses, start=1):
        query = f"({clause}) AND FIRST_IDATE:[{iso_day} TO {iso_day}]"
        path = cache / f"{index}.json"
        if path.exists():
            saved = json.loads(path.read_text())
            if saved["query"] != query or saved["unique_source_records"] != len(saved["rows"]):
                raise ValueError(f"Partial-day receipt disagrees with query {index} for {day}.")
        else:
            print(f"{day}: capturing institution query {index} of {len(clauses)}.", flush=True)
            rows, pages = capture_query(query)
            saved = {"query": query, "pages": pages, "unique_source_records": len(rows), "rows": list(rows.values())}
            write_receipt(path, saved)
        rows = saved.pop("rows")
        coverage.append(saved)
        for row in rows:
            key = (row["source"], row["id"])
            if key in seen and seen[key] != row:
                raise ValueError("Institution queries disagree about the same source record.")
            seen[key] = row
    candidates, holds = [], []
    for key in sorted(seen):
        row = seen[key]
        (candidates if row["indexed"] == iso_day else holds).append(row)
    return {
        "first_index_date": iso_day, "query_sha256": fingerprint, "coverage": coverage,
        "candidates": candidates, "index_date_holds": holds,
    }


def stage(args):
    clauses = load_queries(args.roster)
    fingerprint = sha256(json.dumps(clauses).encode()).hexdigest()
    manifest = json.loads((ROOT / "data/publications-manifest.json").read_text())
    day = date.fromisoformat(manifest["first_index_coverage_through"]) + timedelta(days=1)
    args.output.mkdir(mode=0o700, exist_ok=True)
    if args.output.stat().st_mode & 0o077:
        raise ValueError("The review directory must be private to its owner.")
    with (args.output / ".lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        staged = 0
        while day <= args.through:
            target = args.output / f"{day}.json"
            if target.exists():
                saved = json.loads(target.read_text())
                if saved["first_index_date"] != day.isoformat() or saved["query_sha256"] != fingerprint:
                    raise ValueError(f"Saved discovery coverage disagrees with the active query set for {day}.")
            else:
                if staged == args.max_days:
                    print(f"First day still to capture: {day}.", flush=True)
                    return
                receipt = capture_day(day, clauses, fingerprint, args.output / f"{day}-queries")
                write_receipt(target, receipt)
                staged += 1
                print(f"{day}: staged {len(receipt['candidates'])} candidates and "
                      f"{len(receipt['index_date_holds'])} index-date holds.", flush=True)
            day += timedelta(days=1)
        if staged == 0:
            print(f"Capture is current through {args.through}.", flush=True)


def main():
    yesterday = datetime.now(ZoneInfo("America/New_York")).date() - timedelta(days=1)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--roster", required=True, type=Path, help="Directory containing the frozen institution queries")
    parser.add_argument("--output", required=True, type=Path, help="Private review directory outside the site checkout")
    parser.add_argument("--through", type=date.fromisoformat, default=yesterday)
    parser.add_argument("--max-days", type=int, default=7)
    args = parser.parse_args()
    if args.through > yesterday or not 1 <= args.max_days <= 31:
        parser.error("Choose a completed day and between 1 and 31 days of capture per run.")
    if args.output.resolve().is_relative_to(ROOT):
        parser.error("The private review directory must be outside the site checkout.")
    os.umask(0o077)
    try:
        stage(args)
    except (OSError, ValueError) as error:
        parser.exit(1, f"Publication staging stopped: {error}\n")


if __name__ == "__main__":
    main()
