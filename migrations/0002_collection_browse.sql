-- Stable browse order for paginated collection routes.
CREATE INDEX works_group_browse ON works (grp, date DESC, title, key);
