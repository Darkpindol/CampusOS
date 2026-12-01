CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    task_type TEXT NOT NULL
        CHECK (task_type IN ('test', 'exam', 'homework', 'submission')),
    subject_webuntis_id INTEGER REFERENCES subjects(webuntis_id) ON DELETE SET NULL,
    due_date TEXT NOT NULL,
    study_content TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'open'
        CHECK (status IN ('open', 'in_progress', 'completed')),
    description TEXT NOT NULL DEFAULT '',
    materials_url TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS tasks_due_date_idx
    ON tasks (due_date, status, id);

CREATE INDEX IF NOT EXISTS tasks_subject_idx
    ON tasks (subject_webuntis_id, due_date);
