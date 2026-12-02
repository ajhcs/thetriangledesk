-- Private reader submissions: research suggestions, corrections, removal
-- requests, general feedback, and "was this page useful?" answers.
-- Nothing in the Worker reads this table back to the public. The directory
-- load (scripts/load-d1.mjs) never clears it.

CREATE TABLE reader_inbox (
  id INTEGER PRIMARY KEY,
  created TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  kind TEXT NOT NULL CHECK (kind IN ('useful', 'suggestion', 'correction', 'removal', 'feedback')),
  page TEXT,
  helpful INTEGER CHECK (helpful IN (0, 1)),
  category TEXT,
  link TEXT,
  message TEXT,
  contact TEXT,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewed', 'done', 'spam'))
);
CREATE INDEX reader_inbox_status ON reader_inbox (status, id DESC);
CREATE INDEX reader_inbox_page ON reader_inbox (page, kind);
