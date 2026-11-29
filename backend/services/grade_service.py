from datetime import date
from decimal import Decimal
from typing import Any

from backend.database.connection import connect, initialize_schema


def sync_subjects(subjects: list[dict[str, Any]]) -> None:
    with connect() as connection:
        initialize_schema(connection)
        for subject in subjects:
            connection.execute(
                """
                INSERT INTO subjects (webuntis_id, short_name, long_name, synced_at)
                VALUES (?, ?, ?, CURRENT_TIMESTAMP)
                ON CONFLICT (webuntis_id) DO UPDATE
                SET short_name = EXCLUDED.short_name,
                    long_name = EXCLUDED.long_name,
                    synced_at = CURRENT_TIMESTAMP
                """,
                (subject["id"], subject["name"], subject.get("long_name", "")),
            )


def list_grades(subject_id: int | None = None) -> list[dict[str, Any]]:
    with connect() as connection:
        initialize_schema(connection)
        query = """
            SELECT grades.id,
                   grades.subject_webuntis_id AS subject_id,
                   subjects.short_name AS subject_name,
                   grades.grade,
                   grades.assessment,
                   grades.graded_on
            FROM grades
            JOIN subjects ON subjects.webuntis_id = grades.subject_webuntis_id
        """
        parameters: tuple[Any, ...] = ()
        if subject_id is not None:
            query += " WHERE grades.subject_webuntis_id = ?"
            parameters = (subject_id,)
        query += " ORDER BY grades.graded_on DESC, grades.id DESC"
        return [dict(row) for row in connection.execute(query, parameters).fetchall()]


def add_grade(
    subject_id: int,
    grade: Decimal,
    assessment: str,
    graded_on: date,
) -> dict[str, Any] | None:
    with connect() as connection:
        initialize_schema(connection)
        subject = connection.execute(
            "SELECT short_name FROM subjects WHERE webuntis_id = ?",
            (subject_id,),
        ).fetchone()
        if subject is None:
            return None

        cursor = connection.execute(
            """
            INSERT INTO grades (subject_webuntis_id, grade, assessment, graded_on)
            VALUES (?, ?, ?, ?)
            """,
            (subject_id, float(grade), assessment.strip(), graded_on.isoformat()),
        )
        row = connection.execute(
            """
            SELECT grades.id,
                   grades.subject_webuntis_id AS subject_id,
                   subjects.short_name AS subject_name,
                   grades.grade,
                   grades.assessment,
                   grades.graded_on
            FROM grades
            JOIN subjects ON subjects.webuntis_id = grades.subject_webuntis_id
            WHERE grades.id = ?
            """,
            (cursor.lastrowid,),
        ).fetchone()
        return dict(row) if row is not None else None


def remove_grade(grade_id: int) -> bool:
    with connect() as connection:
        initialize_schema(connection)
        result = connection.execute("DELETE FROM grades WHERE id = ?", (grade_id,))
        return result.rowcount > 0
