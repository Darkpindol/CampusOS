import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator


class DatabaseNotConfigured(Exception):
    pass


class DatabaseUnavailable(Exception):
    pass


@contextmanager
def connect() -> Iterator[sqlite3.Connection]:
    configured_path = os.getenv("DATABASE_URL", "").strip()
    if not configured_path:
        raise DatabaseNotConfigured(
            "Der SQLite-Datenbankpfad fehlt. Bitte DATABASE_URL in der lokalen .env setzen."
        )

    database_path = Path(configured_path).expanduser()
    if not database_path.is_absolute():
        project_root = Path(__file__).resolve().parents[2]
        database_path = project_root / database_path

    try:
        database_path.parent.mkdir(parents=True, exist_ok=True)
        connection = sqlite3.connect(str(database_path), timeout=5)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
    except (OSError, sqlite3.Error) as exc:
        raise DatabaseUnavailable("Die lokale SQLite-Datenbank ist nicht erreichbar.") from exc

    try:
        yield connection
        connection.commit()
    except sqlite3.Error as exc:
        connection.rollback()
        raise DatabaseUnavailable("Die SQLite-Datenbank konnte nicht aktualisiert werden.") from exc
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def initialize_schema(connection: sqlite3.Connection) -> None:
    migrations_dir = Path(__file__).parent / "migrations"
    for migration_path in sorted(migrations_dir.glob("*.sql")):
        migration = migration_path.read_text(encoding="utf-8")
        for statement in migration.split(";"):
            if statement.strip():
                connection.execute(statement)
