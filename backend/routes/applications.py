from datetime import date
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from backend.database.connection import DatabaseNotConfigured, DatabaseUnavailable
from backend.services.application_service import (
    create_application,
    list_applications,
    update_application,
    update_application_status,
)

router = APIRouter()
ApplicationStatus = Literal[
    "draft", "prepared", "applied", "response", "interview", "accepted", "rejected", "withdrawn"
]


class ApplicationInput(BaseModel):
    company: str = Field(min_length=1, max_length=160)
    position: str = Field(min_length=1, max_length=160)
    application_date: date = Field(default_factory=date.today)
    status: ApplicationStatus = "applied"
    contact: str = Field(default="", max_length=160)
    posting_url: str = Field(default="", max_length=2000)
    next_action: str = Field(default="", max_length=240)
    next_action_date: date | None = None
    notes: str = Field(default="", max_length=4000)


class ApplicationStatusInput(BaseModel):
    status: ApplicationStatus


def _database_error(exc: Exception) -> HTTPException:
    return HTTPException(status_code=503, detail=str(exc))


def _normalized_payload(payload: ApplicationInput) -> dict:
    data = payload.model_dump() if hasattr(payload, "model_dump") else payload.dict()
    data["company"] = data["company"].strip()
    data["position"] = data["position"].strip()
    if not data["company"] or not data["position"]:
        raise HTTPException(status_code=422, detail="Unternehmen und Position dürfen nicht leer sein.")
    for key in ("application_date", "next_action_date"):
        if data[key] is not None:
            data[key] = data[key].isoformat()
    for key in ("contact", "posting_url", "next_action", "notes"):
        data[key] = data[key].strip()
    return data


@router.get("/applications")
async def read_applications():
    try:
        applications = await run_in_threadpool(list_applications)
    except (DatabaseNotConfigured, DatabaseUnavailable) as exc:
        raise _database_error(exc) from exc
    return {"applications": applications}


@router.post("/applications", status_code=201)
async def add_application(payload: ApplicationInput):
    try:
        application = await run_in_threadpool(create_application, _normalized_payload(payload))
    except (DatabaseNotConfigured, DatabaseUnavailable) as exc:
        raise _database_error(exc) from exc
    return application


@router.put("/applications/{application_id}")
async def edit_application(application_id: int, payload: ApplicationInput):
    if application_id <= 0:
        raise HTTPException(status_code=422, detail="Die Bewerbungs-ID ist ungültig.")
    try:
        application = await run_in_threadpool(
            update_application, application_id, _normalized_payload(payload)
        )
    except (DatabaseNotConfigured, DatabaseUnavailable) as exc:
        raise _database_error(exc) from exc
    if application is None:
        raise HTTPException(status_code=404, detail="Die Bewerbung wurde nicht gefunden.")
    return application


@router.patch("/applications/{application_id}/status")
async def edit_application_status(application_id: int, payload: ApplicationStatusInput):
    if application_id <= 0:
        raise HTTPException(status_code=422, detail="Die Bewerbungs-ID ist ungültig.")
    try:
        application = await run_in_threadpool(
            update_application_status, application_id, payload.status
        )
    except (DatabaseNotConfigured, DatabaseUnavailable) as exc:
        raise _database_error(exc) from exc
    if application is None:
        raise HTTPException(status_code=404, detail="Die Bewerbung wurde nicht gefunden.")
    return application
