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


def _combine_names(first: str, second: str) -> str:
    names: list[str] = []
    seen: set[str] = set()
    for value in (first, second):
        for name in value.split(","):
            clean_name = name.strip()
            normalized = clean_name.casefold()
            if clean_name and normalized not in seen:
                names.append(clean_name)
                seen.add(normalized)
    return ", ".join(names)


def _merge_duplicate_periods(lessons: list[dict[str, Any]]) -> list[dict[str, Any]]:
    merged: list[dict[str, Any]] = []
    by_period: dict[tuple[str, str, str, str, str], dict[str, Any]] = {}

    for lesson in lessons:
        subject = lesson["subject"].strip()
        if not subject:
            merged.append(lesson)
            continue

        key = (
            lesson["start"],
            lesson["end"],
            subject.casefold(),
            lesson["status"],
            lesson["note"].strip().casefold(),
        )
        existing = by_period.get(key)
        if existing is None:
            by_period[key] = lesson
            merged.append(lesson)
            continue

        existing["room"] = _combine_names(existing["room"], lesson["room"])
        existing["teacher"] = _combine_names(existing["teacher"], lesson["teacher"])

    return merged


def get_timetable_data(start: date, end: date) -> dict[str, Any]:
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
            time_markers: set[int] = set()
            try:
                for day in session.timegrid_units():
                    for unit in day.time_units:
                        time_markers.add(unit.start.hour * 60 + unit.start.minute)
                        time_markers.add(unit.end.hour * 60 + unit.end.minute)
            except Exception as exc:
                logger.warning("WebUntis time grid unavailable (%s).", type(exc).__name__)
            unavailable_metadata: set[str] = set()

            def names_for(period: Any, field: str) -> list[str]:
                if field in unavailable_metadata:
                    return []
                try:
                    return _names(getattr(period, field, None))
                except Exception as exc:
                    unavailable_metadata.add(field)
                    logger.warning("WebUntis %s metadata unavailable (%s).", field, type(exc).__name__)
                    return []

            for index, period in enumerate(periods):
                subjects = names_for(period, "subjects")
                if not subjects:
                    subjects = names_for(period, "subject")
                rooms = names_for(period, "rooms")
                teachers = names_for(period, "teachers")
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
            return {
                "lessons": _merge_duplicate_periods(lessons),
                "time_markers": sorted(time_markers),
            }
    except WebUntisNotConfigured:
        raise
    except Exception as exc:
        logger.warning("WebUntis request failed (%s).", type(exc).__name__)
        raise WebUntisUnavailable from exc


def get_timetable(start: date, end: date) -> list[dict[str, Any]]:
    return get_timetable_data(start, end)["lessons"]


def get_subjects_data() -> dict[str, Any]:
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
            schoolyear = session.schoolyears().current
            periods = session.my_timetable(start=schoolyear.start, end=schoolyear.end)
            subjects: dict[int, dict[str, Any]] = {}

            for period in periods:
                period_subjects = getattr(period, "subjects", None)
                if not period_subjects:
                    period_subjects = getattr(period, "subject", None)
                if period_subjects is None:
                    continue

                if isinstance(period_subjects, (str, bytes)):
                    period_subjects = [period_subjects]
                else:
                    try:
                        period_subjects = list(period_subjects)
                    except TypeError:
                        period_subjects = [period_subjects]

                for subject in period_subjects:
                    subject_id = getattr(subject, "id", None)
                    name = str(getattr(subject, "name", "") or "").strip()
                    if subject_id is None or not name:
                        continue

                    try:
                        long_name = str(getattr(subject, "long_name", "") or "").strip()
                    except Exception as exc:
                        logger.warning(
                            "WebUntis subject description unavailable (%s).",
                            type(exc).__name__,
                        )
                        long_name = ""

                    subjects[int(subject_id)] = {
                        "id": int(subject_id),
                        "name": name,
                        "long_name": long_name,
                    }

            return {
                "schoolyear": str(schoolyear.name),
                "subjects": sorted(subjects.values(), key=lambda item: item["name"].casefold()),
            }
    except WebUntisNotConfigured:
        raise
    except Exception as exc:
        logger.warning("WebUntis subject request failed (%s).", type(exc).__name__)
        raise WebUntisUnavailable from exc
