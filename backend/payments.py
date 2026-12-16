import hmac
import hashlib
import json
import os
import urllib.error
import urllib.request
from time import time

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import Float, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, Session, mapped_column

from auth import ALLOWED_ORIGINS, check_origin, current_student
from database import Base, get_db

router = APIRouter()
RAZORPAY_KEY_ID = os.getenv("RAZORPAY_KEY_ID", "").strip()
RAZORPAY_KEY_SECRET = os.getenv("RAZORPAY_KEY_SECRET", "").strip()
PAID_FORMAT_PRICES = {
    "jee-main-pro": 4900,
    "quantitative-aptitude-pro": 5900,
    "logical-reasoning-pro": 6900,
    "general-aptitude-pro": 7900,
    "competitive-exam-pro": 8900,
}


class PaymentPurchase(Base):
    __tablename__ = "payment_purchases"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    student_id: Mapped[int] = mapped_column(
        ForeignKey("students.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    exam_slug: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    razorpay_order_id: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    razorpay_payment_id: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    amount_minor: Mapped[int] = mapped_column(Integer, nullable=False)
    currency: Mapped[str] = mapped_column(String(10), nullable=False, default="INR")
    paid_at: Mapped[float] = mapped_column(Float, nullable=False)


class CreateOrderRequest(BaseModel):
    exam_slug: str = Field(min_length=1, max_length=100)
    amount_minor: int = Field(gt=0, le=100000)


class VerifyPaymentRequest(BaseModel):
    exam_slug: str = Field(min_length=1, max_length=100)
    amount_minor: int = Field(gt=0, le=100000)
    razorpay_order_id: str = Field(min_length=1, max_length=100)
    razorpay_payment_id: str = Field(min_length=1, max_length=100)
    razorpay_signature: str = Field(min_length=1, max_length=256)


def require_razorpay_credentials():
    if not RAZORPAY_KEY_ID or not RAZORPAY_KEY_SECRET:
        raise HTTPException(
            status_code=503,
            detail="Razorpay is not configured. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to backend/.env.",
        )


def razorpay_api(method: str, path: str, payload: dict):
    data = json.dumps(payload).encode("utf-8")
    credentials = f"{RAZORPAY_KEY_ID}:{RAZORPAY_KEY_SECRET}".encode("utf-8")
    authorization = "Basic " + __import__("base64").b64encode(credentials).decode("ascii")
    request = urllib.request.Request(
        f"https://api.razorpay.com/v1{path}",
        data=data,
        headers={
            "Authorization": authorization,
            "Content-Type": "application/json",
        },
        method=method,
    )
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as error:
        body = error.read().decode("utf-8", errors="replace")
        raise HTTPException(status_code=502, detail=f"Razorpay rejected the request: {body}") from error
    except urllib.error.URLError as error:
        raise HTTPException(status_code=502, detail="Could not reach Razorpay.") from error


@router.get("/config")
def payment_config(request: Request):
    check_origin(request)
    return {
        "configured": bool(RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET),
        "key_id": RAZORPAY_KEY_ID if RAZORPAY_KEY_ID else None,
    }


@router.post("/orders")
def create_order(
    payload: CreateOrderRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    check_origin(request)
    require_razorpay_credentials()
    expected_amount = PAID_FORMAT_PRICES.get(payload.exam_slug)
    if expected_amount is None or payload.amount_minor != expected_amount:
        raise HTTPException(status_code=400, detail="Invalid paid paper or price.")
    student = current_student(request, db)
    if not student:
        raise HTTPException(status_code=401, detail="Sign in before making a payment.")

    existing = db.query(PaymentPurchase).filter_by(
        student_id=student.id,
        exam_slug=payload.exam_slug,
    ).first()
    if existing:
        return {"status": "purchased", "exam_slug": payload.exam_slug}

    order = razorpay_api("POST", "/orders", {
        "amount": payload.amount_minor,
        "currency": "INR",
        "receipt": f"ep-{student.id}-{payload.exam_slug}"[:40],
        "notes": {
            "student_id": str(student.id),
            "exam_slug": payload.exam_slug,
        },
    })
    return {
        "key_id": RAZORPAY_KEY_ID,
        "order_id": order["id"],
        "amount": order["amount"],
        "currency": order["currency"],
        "exam_slug": payload.exam_slug,
    }


@router.post("/verify")
def verify_payment(
    payload: VerifyPaymentRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    check_origin(request)
    require_razorpay_credentials()
    expected_amount = PAID_FORMAT_PRICES.get(payload.exam_slug)
    if expected_amount is None or payload.amount_minor != expected_amount:
        raise HTTPException(status_code=400, detail="Invalid paid paper or price.")
    student = current_student(request, db)
    if not student:
        raise HTTPException(status_code=401, detail="Sign in before making a payment.")

    signed_data = f"{payload.razorpay_order_id}|{payload.razorpay_payment_id}"
    expected_signature = hmac.new(
        RAZORPAY_KEY_SECRET.encode("utf-8"),
        signed_data.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(expected_signature, payload.razorpay_signature):
        raise HTTPException(status_code=400, detail="Payment signature verification failed.")

    payment = razorpay_api("GET", f"/payments/{payload.razorpay_payment_id}", {})
    if (
        payment.get("order_id") != payload.razorpay_order_id
        or payment.get("amount") != payload.amount_minor
        or payment.get("currency") != "INR"
        or payment.get("status") != "captured"
    ):
        raise HTTPException(status_code=400, detail="Razorpay payment could not be confirmed.")

    existing = db.query(PaymentPurchase).filter_by(
        student_id=student.id,
        exam_slug=payload.exam_slug,
    ).first()
    if existing:
        return {"status": "purchased", "exam_slug": payload.exam_slug}

    purchase = PaymentPurchase(
        student_id=student.id,
        exam_slug=payload.exam_slug,
        razorpay_order_id=payload.razorpay_order_id,
        razorpay_payment_id=payload.razorpay_payment_id,
        amount_minor=payload.amount_minor,
        currency="INR",
        paid_at=time(),
    )
    db.add(purchase)
    db.commit()
    return {"status": "purchased", "exam_slug": payload.exam_slug}


@router.get("/purchases")
def list_purchases(request: Request, db: Session = Depends(get_db)):
    check_origin(request)
    student = current_student(request, db)
    if not student:
        raise HTTPException(status_code=401, detail="Sign in to view purchases.")

    purchases = db.query(PaymentPurchase).filter_by(student_id=student.id).all()
    return {
        "exam_slugs": [purchase.exam_slug for purchase in purchases],
    }
