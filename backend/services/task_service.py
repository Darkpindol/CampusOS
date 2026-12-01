from typing import Any

from backend.database.connection import connect, initialize_schema


_TASK_SELECT = """
    SELECT tasks.id,
           tasks.title,
           tasks.task_type,
           tasks.subject_webuntis_id AS subject_id,
           subjects.short_name AS subject_name,
           tasks.due_date,
           tasks.study_content,
           tasks.status,
           tasks.description,
           tasks.materials_url,
           tasks.created_at,
           tasks.updated_at
    FROM tasks
    LEFT JOIN subjects ON subjects.webuntis_id = tasks.subject_webuntis_id
"""


def list_tasks() -> list[dict[str, Any]]:
    with connect() as connection:
        initialize_schema(connection)
        rows = connection.execute(
            _TASK_SELECT + " ORDER BY tasks.due_date ASC, tasks.id ASC"
        ).fetchall()
        return [dict(row) for row in rows]


def list_upcoming_tasks(limit: int = 3) -> list[dict[str, Any]]:
    with connect() as connection:
        initialize_schema(connection)
        rows = connection.execute(
            _TASK_SELECT
            + " WHERE tasks.status != 'completed'"
            + " ORDER BY tasks.due_date ASC, tasks.id ASC LIMIT ?",
            (limit,),
        ).fetchall()
        return [dict(row) for row in rows]


def _find_task(connection, task_id: int) -> dict[str, Any] | None:
    row = connection.execute(_TASK_SELECT + " WHERE tasks.id = ?", (task_id,)).fetchone()
    return dict(row) if row is not None else None


def create_task(data: dict[str, Any]) -> dict[str, Any] | None:
    with connect() as connection:
        initialize_schema(connection)
        subject = connection.execute(
            "SELECT webuntis_id FROM subjects WHERE webuntis_id = ?",
            (data["subject_id"],),
        ).fetchone()
        if subject is None:
            return None
        cursor = connection.execute(
            """
            INSERT INTO tasks (
                title, task_type, subject_webuntis_id, due_date,
                study_content, status, description, materials_url
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                data["title"], data["task_type"], data["subject_id"],
                data["due_date"], data["study_content"], data["status"],
                data["description"], data["materials_url"],
            ),
        )
        return _find_task(connection, cursor.lastrowid)


def update_task(task_id: int, data: dict[str, Any]) -> dict[str, Any] | None:
    with connect() as connection:
        initialize_schema(connection)
        subject = connection.execute(
            "SELECT webuntis_id FROM subjects WHERE webuntis_id = ?",
            (data["subject_id"],),
        ).fetchone()
        if subject is None:
            return None
        result = connection.execute(
            """
            UPDATE tasks
            SET title = ?, task_type = ?, subject_webuntis_id = ?, due_date = ?,
                study_content = ?, status = ?, description = ?, materials_url = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
            """,
            (
                data["title"], data["task_type"], data["subject_id"],
                data["due_date"], data["study_content"], data["status"],
                data["description"], data["materials_url"], task_id,
            ),
        )
        if result.rowcount == 0:
            return None
        return _find_task(connection, task_id)


def update_task_status(task_id: int, status: str) -> dict[str, Any] | None:
    with connect() as connection:
        initialize_schema(connection)
        result = connection.execute(
            """
            UPDATE tasks
            SET status = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
            """,
            (status, task_id),
        )
        if result.rowcount == 0:
            return None
        return _find_task(connection, task_id)


def delete_task(task_id: int) -> bool:
    with connect() as connection:
        initialize_schema(connection)
        result = connection.execute("DELETE FROM tasks WHERE id = ?", (task_id,))
        return result.rowcount > 0
