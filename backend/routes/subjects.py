from fastapi import APIRouter, HTTPException
from starlette.concurrency import run_in_threadpool

from backend.database.connection import DatabaseNotConfigured, DatabaseUnavailable
from backend.services.grade_service import sync_subjects
from backend.services.webuntis_service import (
    WebUntisNotConfigured,
    WebUntisUnavailable,
    get_subjects_data,
)

router = APIRouter()


@router.get("/subjects")
async def read_subjects():
    try:
        data = await run_in_threadpool(get_subjects_data)
    except WebUntisNotConfigured as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except WebUntisUnavailable as exc:
        raise HTTPException(
            status_code=502,
            detail="Die Fächer konnten momentan nicht aus WebUntis geladen werden.",
        ) from exc

    try:
        await run_in_threadpool(sync_subjects, data["subjects"])
        data["grade_store_available"] = True
        data["grade_store_message"] = ""
    except (DatabaseNotConfigured, DatabaseUnavailable) as exc:
        data["grade_store_available"] = False
        data["grade_store_message"] = str(exc)

    return {"source": "WebUntis", **data}
