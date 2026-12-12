from contextlib import asynccontextmanager
import logging
import os

from fastapi import FastAPI
from fastapi import HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from backend.auth import router as auth_router
from backend.database import Base, engine

logger = logging.getLogger(__name__)
FRONTEND_DIST = os.path.join(os.path.dirname(os.path.dirname(__file__)), "dist")


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    yield


app = FastAPI(
    title="Smart Exam Portal API",
    description="Backend for our Exam Portal",
    version="1.0.0",
    lifespan=lifespan,
)

app.include_router(auth_router, prefix="/api/auth", tags=["authentication"])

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


if os.getenv("VERCEL") == "1":
    app.frontend("/", directory=FRONTEND_DIST)