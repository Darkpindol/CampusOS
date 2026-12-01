from datetime import date
from typing import Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from backend.database.connection import DatabaseNotConfigured, DatabaseUnavailable
from backend.services.task_service import (
    create_task,
    delete_task,
    list_tasks,
    list_upcoming_tasks,
    update_task,
    update_task_status,
)

router = APIRouter()
TaskType = Literal["test", "exam", "homework", "submission"]
TaskStatus = Literal["open", "in_progress", "completed"]


class TaskInput(BaseModel):
    title: str = Field(min_length=1, max_length=180)
    task_type: TaskType
    subject_id: int = Field(gt=0)
    due_date: date
    study_content: str = Field(default="", max_length=1600)
    status: TaskStatus = "open"
    description: str = Field(default="", max_length=4000)
    materials_url: str = Field(default="", max_length=2000)


class TaskStatusInput(BaseModel):
    status: TaskStatus


def _database_error(exc: Exception) -> HTTPException:
    return HTTPException(status_code=503, detail=str(exc))


def _normalized_payload(payload: TaskInput) -> dict:
    data = payload.model_dump() if hasattr(payload, "model_dump") else payload.dict()
    data["title"] = data["title"].strip()
    if not data["title"]:
        raise HTTPException(status_code=422, detail="Der Titel darf nicht leer sein.")
    data["due_date"] = data["due_date"].isoformat()
    for key in ("study_content", "description", "materials_url"):
        data[key] = data[key].strip()
    return data


@router.get("/tasks")
async def read_tasks():
    try:
        tasks = await run_in_threadpool(list_tasks)
    except (DatabaseNotConfigured, DatabaseUnavailable) as exc:
        raise _database_error(exc) from exc
    return {"tasks": tasks}


@router.get("/tasks/upcoming")
async def read_upcoming_tasks(limit: int = Query(default=3, ge=1, le=10)):
    try:
        tasks = await run_in_threadpool(list_upcoming_tasks, limit)
    except (DatabaseNotConfigured, DatabaseUnavailable) as exc:
        raise _database_error(exc) from exc
    return {"tasks": tasks}


@router.post("/tasks", status_code=201)
async def add_task(payload: TaskInput):
    try:
        task = await run_in_threadpool(create_task, _normalized_payload(payload))
    except (DatabaseNotConfigured, DatabaseUnavailable) as exc:
        raise _database_error(exc) from exc
    if task is None:
        raise HTTPException(status_code=404, detail="Das Fach ist in WebUntis nicht mehr verfügbar. Bitte lade die Fächer neu.")
    return task


@router.put("/tasks/{task_id}")
async def edit_task(task_id: int, payload: TaskInput):
    if task_id <= 0:
        raise HTTPException(status_code=422, detail="Die Aufgaben-ID ist ungültig.")
    try:
        task = await run_in_threadpool(update_task, task_id, _normalized_payload(payload))
    except (DatabaseNotConfigured, DatabaseUnavailable) as exc:
        raise _database_error(exc) from exc
    if task is None:
        raise HTTPException(status_code=404, detail="Die Aufgabe oder das gewählte Fach wurde nicht gefunden.")
    return task


@router.patch("/tasks/{task_id}/status")
async def edit_task_status(task_id: int, payload: TaskStatusInput):
    if task_id <= 0:
        raise HTTPException(status_code=422, detail="Die Aufgaben-ID ist ungültig.")
    try:
        task = await run_in_threadpool(update_task_status, task_id, payload.status)
    except (DatabaseNotConfigured, DatabaseUnavailable) as exc:
        raise _database_error(exc) from exc
    if task is None:
        raise HTTPException(status_code=404, detail="Die Aufgabe wurde nicht gefunden.")
    return task


@router.delete("/tasks/{task_id}", status_code=204)
async def remove_task(task_id: int):
    if task_id <= 0:
        raise HTTPException(status_code=422, detail="Die Aufgaben-ID ist ungültig.")
    try:
        removed = await run_in_threadpool(delete_task, task_id)
    except (DatabaseNotConfigured, DatabaseUnavailable) as exc:
        raise _database_error(exc) from exc
    if not removed:
        raise HTTPException(status_code=404, detail="Die Aufgabe wurde nicht gefunden.")
