import json
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import BigInteger, Float, ForeignKey, Integer, String, Text, UniqueConstraint, case, func
from sqlalchemy.orm import Mapped, Session, mapped_column

from auth import (
    AdminAccount,
    Student,
    check_origin,
    current_student,
    is_admin,
    student_response,
)
from analytics import Visitor
from database import Base, get_db
from payments import PaymentPurchase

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
    page: int = 1,
    page_size: int = 25,
    search: str = "",
    db: Session = Depends(get_db),
):
    check_origin(request)
    authenticated_admin(request, db)
    if page < 1 or not 1 <= page_size <= 100:
        raise HTTPException(status_code=400, detail="Invalid student page.")

    admin_student_ids = db.query(AdminAccount.student_id)
    students = db.query(Student).filter(
        ~Student.id.in_(admin_student_ids),
    ).order_by(Student.name, Student.email).all()
    aggregates = db.query(
        StudentSubmission.student_id.label("student_id"),
        func.count(StudentSubmission.id).label("attempt_count"),
        func.sum(case(
            (StudentSubmission.percentage >= PASS_PERCENTAGE, 1),
            else_=0,
        )).label("passed_count"),
        func.avg(StudentSubmission.percentage).label("average_score"),
        func.max(StudentSubmission.percentage).label("highest_score"),
    ).group_by(StudentSubmission.student_id).all()
    aggregates_by_student = {row.student_id: row for row in aggregates}

    ranked_rows = []
    for student in students:
        aggregate = aggregates_by_student.get(student.id)
        ranked_rows.append({
            "id": student.id,
            "name": student.name,
            "email": student.email,
            "attempt_count": aggregate.attempt_count if aggregate else 0,
            "passed_count": int(aggregate.passed_count or 0) if aggregate else 0,
            "failed_count": (
                aggregate.attempt_count - int(aggregate.passed_count or 0)
                if aggregate else 0
            ),
            "average_score": round(aggregate.average_score, 1) if aggregate else None,
            "highest_score": round(aggregate.highest_score, 1) if aggregate else None,
            "improvement": None,
            "latest_submission": None,
            "results": [],
            "history_truncated": False,
        })

    ranked = sorted(
        (row for row in ranked_rows if row["average_score"] is not None),
        key=lambda row: (-row["average_score"], row["name"].casefold(), row["email"]),
    )
    previous_average = None
    previous_rank = 0
    for index, row in enumerate(ranked, start=1):
        if row["average_score"] != previous_average:
            previous_rank = index
            previous_average = row["average_score"]
        row["rank"] = previous_rank
    for row in ranked_rows:
        if row["average_score"] is None:
            row["rank"] = None
    ranked_rows.sort(key=lambda row: (
        row["rank"] is None,
        row["rank"] if row["rank"] is not None else 0,
        row["name"].casefold(),
        row["email"],
    ))

    overall = db.query(
        func.count(StudentSubmission.id),
        func.sum(case(
            (StudentSubmission.percentage >= PASS_PERCENTAGE, 1),
            else_=0,
        )),
        func.avg(StudentSubmission.percentage),
        func.max(StudentSubmission.percentage),
    ).one()
    attempt_count = int(overall[0] or 0)
    normalized_search = search.strip().casefold()
    filtered_rows = [
        row for row in ranked_rows
        if not normalized_search
        or normalized_search in row["name"].casefold()
        or normalized_search in row["email"].casefold()
    ]
    page_rows = filtered_rows[(page - 1) * page_size:page * page_size]
    student_ids = [row["id"] for row in page_rows]
    if student_ids:
        recent_ranked = db.query(
            StudentSubmission.id.label("id"),
            func.row_number().over(
                partition_by=StudentSubmission.student_id,
                order_by=(StudentSubmission.submitted_at.desc(), StudentSubmission.id.desc()),
            ).label("position"),
        ).filter(StudentSubmission.student_id.in_(student_ids)).subquery()
        history = db.query(StudentSubmission).join(
            recent_ranked,
            StudentSubmission.id == recent_ranked.c.id,
        ).filter(recent_ranked.c.position <= 10).order_by(
            StudentSubmission.student_id,
            StudentSubmission.submitted_at.desc(),
            StudentSubmission.id.desc(),
        ).all()
        history_by_student = {}
        for item in history:
            history_by_student.setdefault(item.student_id, []).append(item)
        for row in page_rows:
            student_history = history_by_student.get(row["id"], [])
            row["results"] = [submission_response(item) for item in student_history]
            row["history_truncated"] = row["attempt_count"] > len(student_history)
            row["latest_submission"] = student_history[0].submitted_at if student_history else None
            if len(student_history) > 1:
                row["improvement"] = round(
                    student_history[0].percentage - student_history[1].percentage,
                    1,
                )

    return {
        "student_count": len(ranked_rows),
        "filtered_student_count": len(filtered_rows),
        "attempted_student_count": sum(row["attempt_count"] > 0 for row in ranked_rows),
        "attempt_count": attempt_count,
        "passed_count": int(overall[1] or 0),
        "failed_count": attempt_count - int(overall[1] or 0),
        "average_score": round(overall[2], 1) if overall[2] is not None else 0,
        "highest_score": round(overall[3], 1) if overall[3] is not None else 0,
        "page": page,
        "page_size": page_size,
        "page_count": max(1, (len(filtered_rows) + page_size - 1) // page_size),
        "students": page_rows,
    }


@router.get("/admin/overview")
def admin_overview(
    request: Request,
    db: Session = Depends(get_db),
):
    check_origin(request)
    authenticated_admin(request, db)

    total_visits = db.query(func.coalesce(func.sum(Visitor.visit_count), 0)).scalar()
    paid_attempts = db.query(func.count(StudentSubmission.id)).filter(
        StudentSubmission.paper_id.like("%-pro-%"),
    ).scalar()
    purchases = db.query(
        func.count(PaymentPurchase.id),
        func.count(func.distinct(PaymentPurchase.student_id)),
        func.coalesce(func.sum(PaymentPurchase.amount_minor), 0),
    ).one()
    return {
        "unique_visitors": db.query(func.count(Visitor.token_hash)).scalar(),
        "total_visits": total_visits,
        "free_attempts": db.query(func.count(StudentSubmission.id)).filter(
            ~StudentSubmission.paper_id.like("%-pro-%"),
        ).scalar(),
        "paid_attempts": paid_attempts,
        "purchase_count": purchases[0],
        "paid_member_count": purchases[1],
        "revenue_minor": purchases[2],
    }


@router.get("/admin/metric-details")
def admin_metric_details(
    request: Request,
    metric: str,
    page: int = 1,
    page_size: int = 25,
    db: Session = Depends(get_db),
):
    check_origin(request)
    authenticated_admin(request, db)
    if page < 1 or not 1 <= page_size <= 100:
        raise HTTPException(status_code=400, detail="Invalid details page.")

    student_metrics = {
        "registered_students": ("Registered students", False),
        "students_attempted": ("Students who attempted papers", True),
    }
    attempt_metrics = {
        "total_attempts": ("Submitted attempts", None),
        "passed_attempts": ("Passed attempts", "passed"),
        "failed_attempts": ("Failed attempts", "failed"),
        "free_attempts": ("Free paper attempts", "free"),
        "paid_attempts": ("Paid paper attempts", "paid"),
        "average_score": ("Submitted scores contributing to the average", None),
    }
    payment_metrics = {
        "paid_members": ("Paid members", True),
        "purchase_count": ("Verified purchases", False),
        "verified_revenue": ("Verified payment transactions", False),
    }
    visitor_metrics = {
        "unique_visitors": ("Anonymous visitors", "unique"),
        "total_visits": ("Visitor activity", "visits"),
    }

    rows = []
    summary = {}
    if metric in student_metrics:
        title, attempted_only = student_metrics[metric]
        query = db.query(
            Student.id.label("id"),
            Student.name.label("name"),
            Student.email.label("email"),
            func.count(StudentSubmission.id).label("attempt_count"),
            func.sum(case(
                (StudentSubmission.percentage >= PASS_PERCENTAGE, 1),
                else_=0,
            )).label("passed_count"),
            func.avg(StudentSubmission.percentage).label("average_score"),
            func.max(StudentSubmission.percentage).label("highest_score"),
        ).outerjoin(
            StudentSubmission,
            StudentSubmission.student_id == Student.id,
        ).filter(
            ~Student.id.in_(db.query(AdminAccount.student_id)),
        ).group_by(Student.id, Student.name, Student.email)
        if attempted_only:
            query = query.having(func.count(StudentSubmission.id) > 0)
        total = query.order_by(None).count()
        query = query.order_by(Student.name, Student.email)
        rows = [
            {
                "name": row.name,
                "email": row.email,
                "attempt_count": row.attempt_count,
                "passed_count": int(row.passed_count or 0),
                "average_score": round(row.average_score, 1) if row.average_score is not None else None,
                "highest_score": round(row.highest_score, 1) if row.highest_score is not None else None,
            }
            for row in query.offset((page - 1) * page_size).limit(page_size).all()
        ]
        columns = [
            {"key": "name", "label": "Student"},
            {"key": "email", "label": "Email"},
            {"key": "attempt_count", "label": "Attempts"},
            {"key": "passed_count", "label": "Passed"},
            {"key": "average_score", "label": "Average score", "format": "percentage"},
            {"key": "highest_score", "label": "Best score", "format": "percentage"},
        ]
    elif metric in attempt_metrics:
        title, attempt_filter = attempt_metrics[metric]
        query = db.query(StudentSubmission, Student).join(
            Student,
            StudentSubmission.student_id == Student.id,
        ).filter(~Student.id.in_(db.query(AdminAccount.student_id)))
        if attempt_filter == "passed":
            query = query.filter(StudentSubmission.percentage >= PASS_PERCENTAGE)
        elif attempt_filter == "failed":
            query = query.filter(StudentSubmission.percentage < PASS_PERCENTAGE)
        elif attempt_filter == "paid":
            query = query.filter(StudentSubmission.paper_id.like("%-pro-%"))
        elif attempt_filter == "free":
            query = query.filter(~StudentSubmission.paper_id.like("%-pro-%"))
        total = query.count()
        submissions = query.order_by(
            StudentSubmission.submitted_at.desc(),
            StudentSubmission.id.desc(),
        ).offset((page - 1) * page_size).limit(page_size).all()
        rows = [
            {
                "student_name": student.name,
                "student_email": student.email,
                "paper_title": submission.paper_title,
                "access_type": "paid" if "-pro-" in submission.paper_id else "free",
                "percentage": submission.percentage,
                "score": submission.score,
                "maximum_score": submission.maximum_score,
                "passed": submission.percentage >= PASS_PERCENTAGE,
                "correct_count": submission.correct_count,
                "incorrect_count": submission.incorrect_count,
                "unanswered_count": submission.unanswered_count,
                "submitted_at": submission.submitted_at,
            }
            for submission, student in submissions
        ]
        columns = [
            {"key": "student_name", "label": "Student"},
            {"key": "student_email", "label": "Email"},
            {"key": "paper_title", "label": "Paper"},
            {"key": "access_type", "label": "Access"},
            {"key": "percentage", "label": "Score", "format": "percentage"},
            {"key": "passed", "label": "Outcome", "format": "outcome"},
            {"key": "correct_count", "label": "Correct"},
            {"key": "incorrect_count", "label": "Incorrect"},
            {"key": "unanswered_count", "label": "Skipped"},
            {"key": "submitted_at", "label": "Submitted", "format": "timestamp_ms"},
        ]
    elif metric in payment_metrics:
        title, grouped = payment_metrics[metric]
        if grouped:
            query = db.query(
                Student.name.label("student_name"),
                Student.email.label("student_email"),
                func.count(PaymentPurchase.id).label("purchase_count"),
                func.sum(PaymentPurchase.amount_minor).label("amount_minor"),
                func.max(PaymentPurchase.paid_at).label("last_paid_at"),
            ).join(
                PaymentPurchase,
                PaymentPurchase.student_id == Student.id,
            ).group_by(Student.id, Student.name, Student.email)
            total = query.order_by(None).count()
            grouped_rows = query.order_by(
                func.max(PaymentPurchase.paid_at).desc(),
                Student.name,
            ).offset((page - 1) * page_size).limit(page_size).all()
            rows = [
                {
                    "student_name": row.student_name,
                    "student_email": row.student_email,
                    "purchase_count": row.purchase_count,
                    "amount_minor": row.amount_minor,
                    "last_paid_at": row.last_paid_at,
                }
                for row in grouped_rows
            ]
            columns = [
                {"key": "student_name", "label": "Student"},
                {"key": "student_email", "label": "Email"},
                {"key": "purchase_count", "label": "Purchases"},
                {"key": "amount_minor", "label": "Total paid", "format": "money"},
                {"key": "last_paid_at", "label": "Last payment", "format": "timestamp"},
            ]
        else:
            query = db.query(PaymentPurchase, Student).join(
                Student,
                PaymentPurchase.student_id == Student.id,
            )
            total = query.count()
            purchases = query.order_by(
                PaymentPurchase.paid_at.desc(),
                PaymentPurchase.id.desc(),
            ).offset((page - 1) * page_size).limit(page_size).all()
            rows = [
                {
                    "student_name": student.name,
                    "student_email": student.email,
                    "exam_slug": purchase.exam_slug,
                    "amount_minor": purchase.amount_minor,
                    "currency": purchase.currency,
                    "paid_at": purchase.paid_at,
                    "razorpay_payment_id": purchase.razorpay_payment_id,
                }
                for purchase, student in purchases
            ]
            columns = [
                {"key": "student_name", "label": "Student"},
                {"key": "student_email", "label": "Email"},
                {"key": "exam_slug", "label": "Paper"},
                {"key": "amount_minor", "label": "Amount", "format": "money"},
                {"key": "paid_at", "label": "Paid at", "format": "timestamp"},
                {"key": "razorpay_payment_id", "label": "Payment ID"},
            ]
        summary = {
            "paid_members": db.query(func.count(func.distinct(PaymentPurchase.student_id))).scalar(),
            "purchase_count": db.query(func.count(PaymentPurchase.id)).scalar(),
            "revenue_minor": db.query(func.coalesce(func.sum(PaymentPurchase.amount_minor), 0)).scalar(),
        }
    elif metric in visitor_metrics:
        title, visitor_filter = visitor_metrics[metric]
        total_visitors = db.query(func.count(Visitor.token_hash)).scalar()
        total_visits = db.query(func.coalesce(func.sum(Visitor.visit_count), 0)).scalar()
        summary = {"unique_visitors": total_visitors, "total_visits": total_visits}
        total = total_visitors
        visitors = db.query(Visitor).order_by(
            Visitor.last_seen_at.desc(),
            Visitor.token_hash,
        ).offset((page - 1) * page_size).limit(page_size).all()
        rows = [
            {
                "visitor_id": f"Visitor {index + (page - 1) * page_size + 1}",
                "first_seen_at": visitor.first_seen_at,
                "last_seen_at": visitor.last_seen_at,
                "visit_count": visitor.visit_count,
            }
            for index, visitor in enumerate(visitors)
        ]
        columns = [
            {"key": "visitor_id", "label": "Anonymous browser"},
            {"key": "first_seen_at", "label": "First visit", "format": "timestamp"},
            {"key": "last_seen_at", "label": "Last visit", "format": "timestamp"},
            {"key": "visit_count", "label": "Visits"},
        ]
        if visitor_filter == "visits":
            title = "Visits by anonymous browser"
    else:
        raise HTTPException(status_code=400, detail="Unknown dashboard metric.")

    return {
        "metric": metric,
        "title": title,
        "total": total,
        "page": page,
        "page_size": page_size,
        "page_count": max(1, (total + page_size - 1) // page_size),
        "summary": summary,
        "columns": columns,
        "rows": rows,
    }


@router.get("/admin/students/{student_id}/results")
def admin_student_results(
    student_id: int,
    request: Request,
    page: int = 1,
    page_size: int = 10,
    db: Session = Depends(get_db),
):
    check_origin(request)
    authenticated_admin(request, db)
    if page < 1 or not 1 <= page_size <= 100:
        raise HTTPException(status_code=400, detail="Invalid student history page.")

    student = db.query(Student).filter(
        Student.id == student_id,
        ~Student.id.in_(db.query(AdminAccount.student_id)),
    ).first()
    if student is None:
        raise HTTPException(status_code=404, detail="Student was not found.")
    query = db.query(StudentSubmission).filter_by(student_id=student.id)
    total = query.count()
    submissions = query.order_by(
        StudentSubmission.submitted_at.desc(),
        StudentSubmission.id.desc(),
    ).offset((page - 1) * page_size).limit(page_size).all()
    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "results": [submission_response(item) for item in submissions],
    }


@router.get("/admin/payments")
def admin_payments(
    request: Request,
    page: int = 1,
    page_size: int = 25,
    db: Session = Depends(get_db),
):
    check_origin(request)
    authenticated_admin(request, db)
    if page < 1 or not 1 <= page_size <= 100:
        raise HTTPException(status_code=400, detail="Invalid payment page.")

    query = db.query(PaymentPurchase, Student).join(
        Student,
        PaymentPurchase.student_id == Student.id,
    )
    total = query.count()
    records = query.order_by(
        PaymentPurchase.paid_at.desc(),
        PaymentPurchase.id.desc(),
    ).offset((page - 1) * page_size).limit(page_size).all()
    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "payments": [
            {
                "id": purchase.id,
                "student_name": student.name,
                "student_email": student.email,
                "exam_slug": purchase.exam_slug,
                "amount_minor": purchase.amount_minor,
                "currency": purchase.currency,
                "paid_at": purchase.paid_at,
                "razorpay_order_id": purchase.razorpay_order_id,
                "razorpay_payment_id": purchase.razorpay_payment_id,
            }
            for purchase, student in records
        ],
    }
