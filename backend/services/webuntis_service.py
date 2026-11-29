import logging
import os
from datetime import date
from typing import Any

logger = logging.getLogger(__name__)


class WebUntisNotConfigured(Exception):
    pass


class WebUntisUnavailable(Exception):
    pass


def _configured_values() -> dict[str, str]:
    keys = {
        "server": "WEBUNTIS_SERVER",
        "school": "WEBUNTIS_SCHOOL",
        "username": "WEBUNTIS_USERNAME",
        "password": "WEBUNTIS_PASSWORD",
    }
    values = {name: os.getenv(env_name, "").strip() for name, env_name in keys.items()}
    missing = [env_name for name, env_name in keys.items() if not values[name]]
    if missing:
        raise WebUntisNotConfigured(
            "WebUntis ist noch nicht konfiguriert. Bitte diese Variablen in der lokalen .env setzen: "
            + ", ".join(missing)
            + "."
        )
    values["useragent"] = os.getenv("WEBUNTIS_USERAGENT", "CampusOS/0.1").strip() or "CampusOS/0.1"
    return values


def _names(items: Any) -> list[str]:
    if items is None:
        return []
    if isinstance(items, (str, bytes)):
        value = items.decode() if isinstance(items, bytes) else items
        return [value.strip()] if value.strip() else []

    try:
        iterator = iter(items)
    except TypeError:
        iterator = iter((items,))

    names: list[str] = []
    for item in iterator:
        value = getattr(item, "name", item if isinstance(item, str) else "")
        if value is not None and str(value).strip():
            names.append(str(value).strip())
    return names


def _iso(value: Any) -> str:
    if value is None or not hasattr(value, "isoformat"):
        raise ValueError("WebUntis returned a period without a valid time.")
    return value.isoformat(timespec="minutes")


def get_timetable(start: date, end: date) -> list[dict[str, Any]]:
    config = _configured_values()

    try:
        import webuntis

        with webuntis.Session(
            server=config["server"],
            school=config["school"],
            username=config["username"],
            password=config["password"],
            useragent=config["useragent"],
        ).login() as session:
            periods = session.my_timetable(start=start, end=end)
            lessons = []
            for index, period in enumerate(periods):
                subjects = _names(getattr(period, "subjects", None))
                if not subjects:
                    subjects = _names(getattr(period, "subject", None))
                rooms = _names(getattr(period, "rooms", None))
                teachers = _names(getattr(period, "teachers", None))
                starts_at = _iso(getattr(period, "start", None))
                ends_at = _iso(getattr(period, "end", None))
                status_code = getattr(period, "code", None)

                if status_code == "cancelled":
                    status = "cancelled"
                elif status_code == "irregular":
                    status = "changed"
                else:
                    status = "scheduled"

                period_id = getattr(period, "id", None)
                stable_id = str(period_id) if period_id is not None else starts_at + "-" + str(index)
                substitution = getattr(period, "substText", None)

                lessons.append(
                    {
                        "id": stable_id,
                        "subject": ", ".join(subjects),
                        "room": ", ".join(rooms),
                        "teacher": ", ".join(teachers),
                        "start": starts_at,
                        "end": ends_at,
                        "status": status,
                        "note": str(substitution).strip() if substitution else "",
                    }
                )
            return lessons
    except WebUntisNotConfigured:
        raise
    except Exception as exc:
        logger.warning("WebUntis request failed (%s).", type(exc).__name__)
        raise WebUntisUnavailable from exc