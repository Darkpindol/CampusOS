from typing import Any

from backend.database.connection import connect, initialize_schema


def list_applications() -> list[dict[str, Any]]:
    with connect() as connection:
        initialize_schema(connection)
        rows = connection.execute(
            """
            SELECT id, company, position, application_date, status, contact,
                   posting_url, next_action, next_action_date, notes,
                   created_at, updated_at
            FROM applications
            ORDER BY application_date DESC, id DESC
            """
        ).fetchall()
        return [dict(row) for row in rows]


def _find_application(connection, application_id: int) -> dict[str, Any] | None:
    row = connection.execute(
        """
        SELECT id, company, position, application_date, status, contact,
               posting_url, next_action, next_action_date, notes,
               created_at, updated_at
        FROM applications
        WHERE id = ?
        """,
        (application_id,),
    ).fetchone()
    return dict(row) if row is not None else None


def create_application(data: dict[str, Any]) -> dict[str, Any]:
    with connect() as connection:
        initialize_schema(connection)
        cursor = connection.execute(
            """
            INSERT INTO applications (
                company, position, application_date, status, contact,
                posting_url, next_action, next_action_date, notes
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                data["company"], data["position"], data["application_date"],
                data["status"], data["contact"], data["posting_url"],
                data["next_action"], data["next_action_date"], data["notes"],
            ),
        )
        return _find_application(connection, cursor.lastrowid)


def update_application(application_id: int, data: dict[str, Any]) -> dict[str, Any] | None:
    with connect() as connection:
        initialize_schema(connection)
        result = connection.execute(
            """
            UPDATE applications
            SET company = ?, position = ?, application_date = ?, status = ?,
                contact = ?, posting_url = ?, next_action = ?,
                next_action_date = ?, notes = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
            """,
            (
                data["company"], data["position"], data["application_date"],
                data["status"], data["contact"], data["posting_url"],
                data["next_action"], data["next_action_date"], data["notes"],
                application_id,
            ),
        )
        if result.rowcount == 0:
            return None
        return _find_application(connection, application_id)


def update_application_status(application_id: int, status: str) -> dict[str, Any] | None:
    with connect() as connection:
        initialize_schema(connection)
        result = connection.execute(
            """
            UPDATE applications
            SET status = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
            """,
            (status, application_id),
        )
        if result.rowcount == 0:
            return None
        return _find_application(connection, application_id)
