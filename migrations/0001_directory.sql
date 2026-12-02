-- The Triangle Desk directory. Every listing (archived publication or curated
-- listing) is one row in works. Filters use the narrow join tables; pages
-- render from the card (lists) and doc (record page) JSON columns.

CREATE TABLE works (
  id INTEGER PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  path TEXT NOT NULL,
  grp TEXT NOT NULL,
  format TEXT NOT NULL,
  topic TEXT NOT NULL,
  title TEXT NOT NULL,
  date TEXT,
  year TEXT,
  venue TEXT,
  oa INTEGER NOT NULL DEFAULT 0,
  verified INTEGER NOT NULL DEFAULT 1,
  retracted INTEGER NOT NULL DEFAULT 0,
  county_mask INTEGER NOT NULL DEFAULT 0,
  county_count INTEGER NOT NULL DEFAULT 0,
  added TEXT,
  checked TEXT,
  card TEXT NOT NULL,
  doc TEXT NOT NULL,
  related TEXT
);
CREATE INDEX works_date ON works (date DESC);
CREATE INDEX works_grp_date ON works (grp, date DESC);
CREATE INDEX works_format_date ON works (format, date DESC);
CREATE INDEX works_venue_date ON works (venue, date DESC);
CREATE INDEX works_year ON works (year);
CREATE INDEX works_added ON works (added DESC, date DESC);

CREATE TABLE work_institutions (
  institution TEXT NOT NULL,
  work_id INTEGER NOT NULL,
  PRIMARY KEY (institution, work_id)
) WITHOUT ROWID;
CREATE INDEX work_institutions_work ON work_institutions (work_id);

CREATE TABLE work_topics (
  topic TEXT NOT NULL,
  work_id INTEGER NOT NULL,
  PRIMARY KEY (topic, work_id)
) WITHOUT ROWID;
CREATE INDEX work_topics_work ON work_topics (work_id);

CREATE TABLE work_terms (
  term TEXT NOT NULL,
  work_id INTEGER NOT NULL,
  PRIMARY KEY (term, work_id)
) WITHOUT ROWID;
CREATE INDEX work_terms_work ON work_terms (work_id);

-- Full-text index keyed by works.id. Contentless: the text lives in works.
CREATE VIRTUAL TABLE works_fts USING fts5(
  title, terms, venue, people, places,
  content = '',
  tokenize = 'porter unicode61 remove_diacritics 2'
);

-- Precomputed profiles and site-wide figures, as JSON.
CREATE TABLE summaries (
  key TEXT PRIMARY KEY,
  json TEXT NOT NULL
);
