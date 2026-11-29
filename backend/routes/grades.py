from datetime import date
from decimal import Decimal

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from backend.database.connection import DatabaseNotConfigured, DatabaseUnavailable
from backend.services.grade_service import add_grade, list_grades, remove_grade

router = APIRouter()


class GradeCreate(BaseModel):
    subject_id: int = Field(gt=0)
    grade: Decimal = Field(ge=1, le=5)
    assessment: str = Field(default="", max_length=120)
    graded_on: date = Field(default_factory=date.today)


def _database_error(exc: Exception) -> HTTPException:
    return HTTPException(status_code=503, detail=str(exc))


@router.get("/grades")
async def read_grades(subject_id: int | None = Query(default=None, gt=0)):
    try:
        grades = await run_in_threadpool(list_grades, subject_id)
    except (DatabaseNotConfigured, DatabaseUnavailable) as exc:
        raise _database_error(exc) from exc
    return {"grades": grades}


@router.post("/grades", status_code=201)
async def create_grade(payload: GradeCreate):
    try:
        grade = await run_in_threadpool(
            add_grade,
            payload.subject_id,
            payload.grade,
            payload.assessment,
            payload.graded_on,
        )
    except (DatabaseNotConfigured, DatabaseUnavailable) as exc:
        raise _database_error(exc) from exc
    if grade is None:
        raise HTTPException(
            status_code=404,
            detail="Das Fach ist nicht mehr in WebUntis vorhanden. Bitte die Fächer neu laden.",
        )
    return grade


@router.delete("/grades/{grade_id}", status_code=204)
async def delete_grade(grade_id: int):
    if grade_id <= 0:
        raise HTTPException(status_code=422, detail="Die Noten-ID ist ungültig.")
    try:
        removed = await run_in_threadpool(remove_grade, grade_id)
    except (DatabaseNotConfigured, DatabaseUnavailable) as exc:
        raise _database_error(exc) from exc
    if not removed:
        raise HTTPException(status_code=404, detail="Die Note wurde nicht gefunden.")
