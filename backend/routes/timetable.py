from datetime import date

from fastapi import APIRouter, HTTPException, Query
from starlette.concurrency import run_in_threadpool

from backend.services.webuntis_service import (
    WebUntisNotConfigured,
    WebUntisUnavailable,
    get_timetable_data,
)

router = APIRouter()


@router.get("/timetable")
async def read_timetable(
    start: date = Query(..., description="First day to include, in ISO date format."),
    end: date = Query(..., description="Last day to include, in ISO date format."),
):
    if end < start:
        raise HTTPException(status_code=422, detail="Das Enddatum muss nach dem Startdatum liegen.")
    if (end - start).days > 6:
        raise HTTPException(status_code=422, detail="Es kann höchstens eine Woche geladen werden.")

    try:
        timetable = await run_in_threadpool(get_timetable_data, start, end)
    except WebUntisNotConfigured as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except WebUntisUnavailable as exc:
        raise HTTPException(
            status_code=502,
            detail="WebUntis ist momentan nicht erreichbar. Bitte Server und Zugangsdaten prüfen.",
        ) from exc

    return {"source": "WebUntis", **timetable}