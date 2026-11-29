CREATE TABLE IF NOT EXISTS subjects (
    webuntis_id INTEGER PRIMARY KEY,
    short_name TEXT NOT NULL,
    long_name TEXT NOT NULL DEFAULT '',
    synced_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS grades (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    subject_webuntis_id INTEGER NOT NULL REFERENCES subjects(webuntis_id) ON DELETE CASCADE,
    grade NUMERIC NOT NULL CHECK (grade >= 1 AND grade <= 5),
    assessment TEXT NOT NULL DEFAULT '',
    graded_on TEXT NOT NULL DEFAULT CURRENT_DATE,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS grades_subject_date_idx
    ON grades (subject_webuntis_id, graded_on DESC, id DESC);
