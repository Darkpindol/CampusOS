from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from backend.routes.timetable import router as timetable_router
from backend.routes.subjects import router as subjects_router
from backend.routes.grades import router as grades_router
from backend.routes.applications import router as applications_router
from backend.routes.tasks import router as tasks_router

PROJECT_ROOT = Path(__file__).resolve().parents[1]
FRONTEND_DIR = PROJECT_ROOT / "frontend"

load_dotenv(PROJECT_ROOT / ".env")

app = FastAPI(title="CampusOS")
app.include_router(timetable_router, prefix="/api")
app.include_router(subjects_router, prefix="/api")
app.include_router(grades_router, prefix="/api")
app.include_router(applications_router, prefix="/api")
app.include_router(tasks_router, prefix="/api")
app.mount("/", StaticFiles(directory=FRONTEND_DIR, html=True), name="frontend")
