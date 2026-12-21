import json
import math
import time
from datetime import datetime, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import Float, String, Text
from sqlalchemy.orm import Mapped, Session, mapped_column

from auth import Student, check_origin, current_student
from database import Base, get_db
from payments import PaymentPurchase
from results import authenticated_admin

router = APIRouter()


class PaperPublication(Base):
    __tablename__ = "paper_publications"

    id: Mapped[str] = mapped_column(String(200), primary_key=True)
    exam_slug: Mapped[str] = mapped_column(String(100), index=True, nullable=False)
    access_type: Mapped[str] = mapped_column(String(10), nullable=False)
    status: Mapped[str] = mapped_column(String(12), index=True, nullable=False)
    scheduled_at: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    paper_json: Mapped[str] = mapped_column(Text, nullable=False)
    updated_at: Mapped[float] = mapped_column(Float, nullable=False)


class SavePaperRequest(BaseModel):
    status: Literal["draft", "scheduled", "published"]
    scheduled_at: Optional[datetime] = None
    paper: dict = Field()

    @model_validator(mode="after")
    def validate_paper(self):
        paper = self.paper
        if not isinstance(paper.get("id"), str) or not 1 <= len(paper["id"]) <= 200:
            raise ValueError("Paper id must contain 1 to 200 characters.")
        if not isinstance(paper.get("examSlug"), str) or not 1 <= len(paper["examSlug"]) <= 100:
            raise ValueError("Paper examSlug must contain 1 to 100 characters.")
        if not isinstance(paper.get("title"), str) or not paper["title"].strip() or len(paper["title"]) > 200:
            raise ValueError("Paper title must contain 1 to 200 characters.")
        if paper.get("description") is not None and (
            not isinstance(paper["description"], str) or len(paper["description"]) > 2000
        ):
            raise ValueError("Paper description is too long.")
        duration = paper.get("durationSeconds")
        if not isinstance(duration, int) or isinstance(duration, bool) or not 60 <= duration <= 86400:
            raise ValueError("Paper durationSeconds must be between 60 and 86400.")
        if paper.get("accessType", "free") not in ("free", "paid"):
            raise ValueError("Paper accessType must be free or paid.")
        questions = paper.get("questions")
        if not isinstance(questions, list) or not 1 <= len(questions) <= 100:
            raise ValueError("A paper must contain between 1 and 100 questions.")
        question_ids = set()
        for index, question in enumerate(questions, start=1):
            if not isinstance(question, dict):
                raise ValueError(f"Question {index} must be an object.")
            if not isinstance(question.get("prompt"), str) or not question["prompt"].strip() or len(question["prompt"]) > 2000:
                raise ValueError(f"Question {index} needs a prompt.")
            if not isinstance(question.get("id"), str) or not 1 <= len(question["id"]) <= 100:
                raise ValueError(f"Question {index} needs an id.")
            if question["id"] in question_ids:
                raise ValueError(f"Question {index} has a duplicate id.")
            question_ids.add(question["id"])
            options = question.get("options")
            answer_index = question.get("answerIndex")
            if not isinstance(options, list) or not 2 <= len(options) <= 10:
                raise ValueError(f"Question {index} needs between 2 and 10 options.")
            if any(
                not isinstance(option, dict)
                or not isinstance(option.get("label"), str)
                or not option["label"].strip()
                or len(option["label"]) > 12
                or not isinstance(option.get("text"), str)
                or not option["text"].strip()
                or len(option["text"]) > 1000
                for option in options
            ):
                raise ValueError(f"Question {index} has an invalid option.")
            if not isinstance(answer_index, int) or isinstance(answer_index, bool) or not 0 <= answer_index < len(options):
                raise ValueError(f"Question {index} has an invalid answerIndex.")
            for field in ("marks", "negativeMarks"):
                value = question.get(field)
                if value is not None and (
                    not isinstance(value, (int, float))
                    or isinstance(value, bool)
                    or not math.isfinite(value)
                    or value < 0
                ):
                    raise ValueError(f"Question {index} has an invalid {field}.")
            explanation = question.get("explanation")
            if explanation is not None and (
                not isinstance(explanation, str) or len(explanation) > 4000
            ):
                raise ValueError(f"Question {index} has an invalid explanation.")
        if self.status == "scheduled" and self.scheduled_at is None:
            raise ValueError("Choose a publication date and time.")
        if self.scheduled_at is not None and self.scheduled_at.tzinfo is None:
            raise ValueError("Scheduled publication time must include a timezone.")
        if (
            self.status == "scheduled"
            and self.scheduled_at.astimezone(timezone.utc) <= datetime.now(timezone.utc)
        ):
            raise ValueError("Scheduled publication time must be in the future.")
        return self


def publication_response(publication: PaperPublication):
    return {
        "id": publication.id,
        "exam_slug": publication.exam_slug,
        "access_type": publication.access_type,
        "status": publication.status,
        "scheduled_at": publication.scheduled_at,
        "updated_at": publication.updated_at,
        "paper": json.loads(publication.paper_json),
    }


def authenticated_student(request: Request, db: Session) -> Student:
    student = current_student(request, db)
    if student is None:
        raise HTTPException(status_code=401, detail="Sign in to access published papers.")
    return student


@router.get("/papers/available")
def available_papers(request: Request, db: Session = Depends(get_db)):
    check_origin(request)
    student = authenticated_student(request, db)
    available = db.query(PaperPublication).filter(
        PaperPublication.status.in_(("published", "scheduled")),
        (PaperPublication.status == "published")
        | (PaperPublication.scheduled_at <= time.time()),
    ).order_by(PaperPublication.updated_at.desc()).all()
    purchased_slugs = {
        row[0] for row in db.query(PaymentPurchase.exam_slug)
        .filter_by(student_id=student.id).all()
    }
    return {
        "papers": [
            publication_response(paper)
            for paper in available
            if paper.access_type == "free" or paper.exam_slug in purchased_slugs
        ],
    }


@router.get("/admin/papers")
def admin_papers(request: Request, db: Session = Depends(get_db)):
    check_origin(request)
    authenticated_admin(request, db)
    papers = db.query(PaperPublication).order_by(
        PaperPublication.updated_at.desc(),
        PaperPublication.id,
    ).all()
    return {"papers": [publication_response(paper) for paper in papers]}


@router.put("/admin/papers")
def save_admin_paper(
    payload: SavePaperRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    check_origin(request)
    authenticated_admin(request, db)
    paper = payload.paper
    if payload.status == "scheduled":
        scheduled_at = payload.scheduled_at.astimezone(timezone.utc).timestamp()
    elif payload.status == "published":
        scheduled_at = time.time()
    else:
        scheduled_at = None

    publication = db.get(PaperPublication, paper["id"])
    if publication is None:
        publication = PaperPublication(
            id=paper["id"],
            exam_slug=paper["examSlug"],
            access_type=paper.get("accessType", "free"),
            status=payload.status,
            scheduled_at=scheduled_at,
            paper_json=json.dumps(paper, ensure_ascii=False),
            updated_at=time.time(),
        )
        db.add(publication)
    else:
        publication.exam_slug = paper["examSlug"]
        publication.access_type = paper.get("accessType", "free")
        publication.status = payload.status
        publication.scheduled_at = scheduled_at
        publication.paper_json = json.dumps(paper, ensure_ascii=False)
        publication.updated_at = time.time()
    db.commit()
    return publication_response(publication)
