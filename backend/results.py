import json
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import BigInteger, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, Session, mapped_column

from auth import (
    AdminAccount,
    Student,
    check_origin,
    current_student,
    is_admin,
    student_response,
)
from database import Base, get_db

router = APIRouter()
PASS_PERCENTAGE = 40


class StudentSubmission(Base):
    __tablename__ = "student_submissions"
    __table_args__ = (
        UniqueConstraint("student_id", "attempt_id", name="uq_student_attempt"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("students.id", ondelete="CASCADE"), index=True, nullable=False)
    attempt_id: Mapped[str] = mapped_column(String(100), nullable=False)
    paper_id: Mapped[str] = mapped_column(String(200), nullable=False)
    paper_title: Mapped[str] = mapped_column(String(200), nullable=False)
    started_at: Mapped[int] = mapped_column(BigInteger, nullable=False)
    submitted_at: Mapped[int] = mapped_column(BigInteger, nullable=False)
    score: Mapped[float] = mapped_column(Float, nullable=False)
    maximum_score: Mapped[float] = mapped_column(Float, nullable=False)
    percentage: Mapped[float] = mapped_column(Float, nullable=False)
    accuracy: Mapped[float] = mapped_column(Float, nullable=False)
    correct_count: Mapped[int] = mapped_column(Integer, nullable=False)
    incorrect_count: Mapped[int] = mapped_column(Integer, nullable=False)
    unanswered_count: Mapped[int] = mapped_column(Integer, nullable=False)
    mistakes_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")


class MistakeRequest(BaseModel):
    question_id: str = Field(min_length=1, max_length=100)
    prompt: str = Field(min_length=1, max_length=2000)
    selected_answer: Optional[str] = Field(default=None, max_length=1000)
    correct_answer: str = Field(min_length=1, max_length=1000)
    explanation: Optional[str] = Field(default=None, max_length=2000)


class SubmissionRequest(BaseModel):
    attempt_id: str = Field(min_length=1, max_length=100)
    paper_id: str = Field(min_length=1, max_length=200)
    paper_title: str = Field(min_length=1, max_length=200)
    started_at: int = Field(gt=0)
    submitted_at: int = Field(gt=0)
    score: float = Field(allow_inf_nan=False)
    maximum_score: float = Field(gt=0, allow_inf_nan=False)
    percentage: float = Field(ge=-100, le=100, allow_inf_nan=False)
    accuracy: float = Field(ge=0, le=100, allow_inf_nan=False)
    correct_count: int = Field(ge=0)
    incorrect_count: int = Field(ge=0)
    unanswered_count: int = Field(ge=0)
    mistakes: list[MistakeRequest] = Field(default_factory=list, max_length=100)

    @model_validator(mode="after")
    def validate_submission(self):
        if self.submitted_at < self.started_at:
            raise ValueError("Submission time cannot be before the attempt start time.")
        return self


def authenticated_student(request: Request, db: Session) -> Student:
    student = current_student(request, db)
    if student is None:
        raise HTTPException(status_code=401, detail="Sign in to continue.")
    return student


def authenticated_admin(request: Request, db: Session) -> Student:
    student = authenticated_student(request, db)
    if not is_admin(student, db):
        raise HTTPException(status_code=403, detail="Administrator access is required.")
    return student


def submission_response(submission: StudentSubmission):
    return {
        "attempt_id": submission.attempt_id,
        "paper_id": submission.paper_id,
        "paper_title": submission.paper_title,
        "started_at": submission.started_at,
        "submitted_at": submission.submitted_at,
        "score": submission.score,
        "maximum_score": submission.maximum_score,
        "percentage": submission.percentage,
        "accuracy": submission.accuracy,
        "correct_count": submission.correct_count,
        "incorrect_count": submission.incorrect_count,
        "unanswered_count": submission.unanswered_count,
        "passed": submission.percentage >= PASS_PERCENTAGE,
        "mistakes": json.loads(submission.mistakes_json),
    }


@router.post("/results", status_code=201)
def save_result(
    payload: SubmissionRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    check_origin(request)
    student = authenticated_student(request, db)
    if is_admin(student, db):
        raise HTTPException(status_code=403, detail="Administrator accounts cannot submit student results.")

    submission = db.query(StudentSubmission).filter_by(
        student_id=student.id,
        attempt_id=payload.attempt_id,
    ).first()
    if submission is None:
        submission = StudentSubmission(student_id=student.id, attempt_id=payload.attempt_id)
        db.add(submission)

    values = payload.model_dump(exclude={"mistakes"})
    for field, value in values.items():
        setattr(submission, field, value)
    submission.mistakes_json = json.dumps(
        [mistake.model_dump() for mistake in payload.mistakes],
        ensure_ascii=False,
    )
    db.commit()
    return {"status": "saved", "attempt_id": submission.attempt_id}


@router.get("/admin/dashboard")
def admin_dashboard(
    request: Request,
    db: Session = Depends(get_db),
):
    check_origin(request)
    authenticated_admin(request, db)

    admin_student_ids = db.query(AdminAccount.student_id)
    students = db.query(Student).filter(
        ~Student.id.in_(admin_student_ids),
    ).order_by(Student.name, Student.email).all()
    submissions = db.query(StudentSubmission).order_by(
        StudentSubmission.submitted_at.desc(),
        StudentSubmission.id.desc(),
    ).all()
    submissions_by_student = {}
    for submission in submissions:
        submissions_by_student.setdefault(submission.student_id, []).append(submission)

    rows = []
    for student in students:
        student_submissions = submissions_by_student.get(student.id, [])
        scores = [item.percentage for item in student_submissions]
        previous_score = scores[1] if len(scores) > 1 else None
        latest_score = scores[0] if scores else None
        rows.append({
            "id": student.id,
            "name": student.name,
            "email": student.email,
            "attempt_count": len(scores),
            "passed_count": sum(score >= PASS_PERCENTAGE for score in scores),
            "failed_count": sum(score < PASS_PERCENTAGE for score in scores),
            "average_score": round(sum(scores) / len(scores), 1) if scores else None,
            "highest_score": round(max(scores), 1) if scores else None,
            "improvement": (
                round(latest_score - previous_score, 1)
                if latest_score is not None and previous_score is not None
                else None
            ),
            "latest_submission": student_submissions[0].submitted_at if student_submissions else None,
            "results": [submission_response(item) for item in student_submissions],
        })

    ranked = sorted(
        (row for row in rows if row["average_score"] is not None),
        key=lambda row: (-row["average_score"], row["name"].casefold(), row["email"]),
    )
    previous_average = None
    previous_rank = 0
    for index, row in enumerate(ranked, start=1):
        if row["average_score"] != previous_average:
            previous_rank = index
            previous_average = row["average_score"]
        row["rank"] = previous_rank
    for row in rows:
        if row["average_score"] is None:
            row["rank"] = None
    rows.sort(key=lambda row: (
        row["rank"] is None,
        row["rank"] if row["rank"] is not None else 0,
        row["name"].casefold(),
        row["email"],
    ))

    all_scores = [item.percentage for item in submissions]
    return {
        "student_count": len(students),
        "attempted_student_count": sum(row["attempt_count"] > 0 for row in rows),
        "attempt_count": len(submissions),
        "passed_count": sum(score >= PASS_PERCENTAGE for score in all_scores),
        "failed_count": sum(score < PASS_PERCENTAGE for score in all_scores),
        "average_score": round(sum(all_scores) / len(all_scores), 1) if all_scores else 0,
        "highest_score": round(max(all_scores), 1) if all_scores else 0,
        "students": rows,
    }
