from contextlib import asynccontextmanager
import logging
import os

from fastapi import FastAPI
from fastapi import HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from analytics import router as analytics_router
from auth import ensure_admin_account, router as auth_router
from database import Base, engine
from papers import router as papers_router
from payments import router as payments_router
from results import router as results_router

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    ensure_admin_account()
    yield


app = FastAPI(
    title="Smart Exam Portal API",
    description="Backend for our Exam Portal",
    version="1.0.0",
    lifespan=lifespan,
)

app.include_router(auth_router, prefix="/api/auth", tags=["authentication"])
app.include_router(payments_router, prefix="/api/payments", tags=["payments"])
app.include_router(results_router, prefix="/api", tags=["results"])
app.include_router(papers_router, prefix="/api", tags=["papers"])
app.include_router(analytics_router, prefix="/api", tags=["analytics"])

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        origin.strip()
        for origin in os.getenv(
            "FRONTEND_ORIGINS",
            "http://localhost:5173,http://127.0.0.1:5173",
        ).split(",")
        if origin.strip()
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def home():
    return {"message": "Smart Exam Portal Backend is running!"}


@app.get("/api/health")
def health():
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
    except SQLAlchemyError as error:
        logger.exception("Database health check failed")
        raise HTTPException(
            status_code=503,
            detail="Database is unavailable",
        ) from error

    return {
        "status": "success",
        "message": "Backend and database connected successfully",
        "database": "connected",
    }