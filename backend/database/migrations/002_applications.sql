CREATE TABLE IF NOT EXISTS applications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    company TEXT NOT NULL,
    position TEXT NOT NULL,
    application_date TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'applied'
        CHECK (status IN ('draft', 'prepared', 'applied', 'response', 'interview', 'accepted', 'rejected', 'withdrawn')),
    contact TEXT NOT NULL DEFAULT '',
    posting_url TEXT NOT NULL DEFAULT '',
    next_action TEXT NOT NULL DEFAULT '',
    next_action_date TEXT,
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS applications_date_idx
    ON applications (application_date DESC, id DESC);

CREATE INDEX IF NOT EXISTS applications_status_idx
    ON applications (status, application_date DESC);
