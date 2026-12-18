import hashlib
import hmac
import os
import re
import secrets
import time
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import Float, ForeignKey, Integer, String
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Mapped, Session, mapped_column

from database import Base, SessionLocal, get_db

router = APIRouter()
COOKIE_NAME = "examportal_session"
SESSION_SECONDS = 60 * 60 * 24 * 7
ADMIN_REGISTRATION_FAILURE_LIMIT = 5
ADMIN_REGISTRATION_FAILURE_WINDOW_SECONDS = 60 * 60
COOKIE_SECURE = os.getenv(
    "COOKIE_SECURE",
    "true" if os.getenv("VERCEL") == "1" else "false",
).strip().lower() in {"1", "true", "yes"}
ALLOWED_ORIGINS = {
    origin.strip()
    for origin in os.getenv(
        "FRONTEND_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173",
    ).split(",")
    if origin.strip()
}


class Student(Base):
    __tablename__ = "students"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(256), nullable=False)


class LoginSession(Base):
    __tablename__ = "student_sessions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("students.id", ondelete="CASCADE"), nullable=False)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    expires_at: Mapped[float] = mapped_column(Float, nullable=False)


class AdminAccount(Base):
    __tablename__ = "admin_accounts"

    student_id: Mapped[int] = mapped_column(
        ForeignKey("students.id", ondelete="CASCADE"),
        primary_key=True,
    )


class AdminRegistrationThrottle(Base):
    __tablename__ = "admin_registration_throttle"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    window_started_at: Mapped[float] = mapped_column(Float, nullable=False)
    failed_attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class RegisterRequest(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=6, max_length=128)

    @field_validator("name")
    @classmethod
    def normalize_name(cls, value):
        value = value.strip()
        if not value:
            raise ValueError("Enter your name.")
        return value

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value):
        value = value.strip().casefold()
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", value):
            raise ValueError("Enter a valid email address.")
        return value


class SignInRequest(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value):
        value = value.strip().casefold()
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", value):
            raise ValueError("Enter a valid email address.")
        return value


class AdminRegisterRequest(RegisterRequest):
    password: str = Field(min_length=6, max_length=128)


class AdminSetupRequest(AdminRegisterRequest):
    registration_code: str = Field(min_length=4, max_length=5)


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    derived = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=2**14, r=8, p=1, dklen=64)
    return f"scrypt${salt.hex()}${derived.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        algorithm, salt_hex, derived_hex = stored_hash.split("$")
        if algorithm != "scrypt":
            return False
        expected = bytes.fromhex(derived_hex)
        actual = hashlib.scrypt(
            password.encode("utf-8"),
            salt=bytes.fromhex(salt_hex),
            n=2**14,
            r=8,
            p=1,
            dklen=len(expected),
        )
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(actual, expected)


def token_digest(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def is_admin(student: Student, db: Optional[Session] = None) -> bool:
    admin_email, _ = admin_credentials()
    if admin_email and student.email == admin_email:
        return True
    return bool(
        db
        and db.query(AdminAccount.student_id).filter_by(student_id=student.id).first()
    )


def student_response(student: Student, db: Optional[Session] = None):
    return {
        "id": student.id,
        "name": student.name,
        "email": student.email,
        "role": "admin" if is_admin(student, db) else "student",
    }


def admin_credentials():
    email = os.getenv("ADMIN_EMAIL", "").strip().casefold()
    password = os.getenv("ADMIN_PASSWORD", "")
    if bool(email) != bool(password):
        raise RuntimeError("Set both ADMIN_EMAIL and ADMIN_PASSWORD to configure the admin account.")
    if email and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise RuntimeError("ADMIN_EMAIL must be a valid email address.")
    if password and not 12 <= len(password) <= 128:
        raise RuntimeError("ADMIN_PASSWORD must be between 12 and 128 characters.")
    return email, password


def ensure_admin_account():
    email, password = admin_credentials()
    with SessionLocal() as db:
        throttle = db.get(AdminRegistrationThrottle, 1)
        if throttle is None:
            db.add(AdminRegistrationThrottle(
                id=1,
                window_started_at=time.time(),
                failed_attempts=0,
            ))
            db.commit()
        if not email:
            return

        student = db.query(Student).filter_by(email=email).first()
        if student is None:
            student = Student(name="Administrator", email=email, password_hash=hash_password(password))
            db.add(student)
            db.commit()
        else:
            changed = False
            if student.name != "Administrator":
                student.name = "Administrator"
                changed = True
            if not verify_password(password, student.password_hash):
                student.password_hash = hash_password(password)
                changed = True
            if changed:
                db.commit()
        if db.get(AdminAccount, student.id) is None:
            db.add(AdminAccount(student_id=student.id))
            db.commit()


def create_admin_account(payload: AdminRegisterRequest, db: Session) -> Student:
    account = Student(
        name=payload.name,
        email=payload.email,
        password_hash=hash_password(payload.password),
    )
    db.add(account)
    try:
        db.flush()
        db.add(AdminAccount(student_id=account.id))
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="An account with this email already exists.",
        ) from error
    return account


def record_admin_registration_failure(db: Session):
    throttle = (
        db.query(AdminRegistrationThrottle)
        .filter_by(id=1)
        .with_for_update()
        .first()
    )
    now = time.time()
    if throttle is None:
        throttle = AdminRegistrationThrottle(
            id=1,
            window_started_at=now,
            failed_attempts=0,
        )
        db.add(throttle)
        db.flush()
    elif now - throttle.window_started_at >= ADMIN_REGISTRATION_FAILURE_WINDOW_SECONDS:
        throttle.window_started_at = now
        throttle.failed_attempts = 0

    if throttle.failed_attempts >= ADMIN_REGISTRATION_FAILURE_LIMIT:
        raise HTTPException(
            status_code=429,
            detail="Too many incorrect registration codes. Try again after the rate limit resets.",
        )
    throttle.failed_attempts += 1
    db.commit()


def check_origin(request: Request):
    origin = request.headers.get("origin")
    request_origin = f"{request.url.scheme}://{request.headers.get('host', '')}"
    if origin and origin not in ALLOWED_ORIGINS and origin != request_origin:
        raise HTTPException(status_code=403, detail="Request origin is not allowed.")


def start_session(student: Student, response: Response, db: Session):
    token = secrets.token_urlsafe(32)
    db.add(LoginSession(
        student_id=student.id,
        token_hash=token_digest(token),
        expires_at=time.time() + SESSION_SECONDS,
    ))
    db.commit()
    response.set_cookie(
        COOKIE_NAME,
        token,
        max_age=SESSION_SECONDS,
        httponly=True,
        secure=COOKIE_SECURE,
        samesite="lax",
        path="/",
    )


def current_student(request: Request, db: Session) -> Optional[Student]:
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        return None

    session = db.query(LoginSession).filter_by(token_hash=token_digest(token)).first()
    if not session:
        return None
    if session.expires_at <= time.time():
        db.delete(session)
        db.commit()
        return None
    return db.get(Student, session.student_id)


@router.post("/register", status_code=201)
def register(payload: RegisterRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    check_origin(request)
    admin_email, _ = admin_credentials()
    if admin_email and payload.email == admin_email:
        raise HTTPException(status_code=409, detail="This email is reserved for the administrator account.")
    student = Student(
        name=payload.name,
        email=payload.email,
        password_hash=hash_password(payload.password),
    )
    db.add(student)
    try:
        db.flush()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=409, detail="An account with this email already exists.") from error

    start_session(student, response, db)
    return {"user": student_response(student, db)}


@router.post("/login")
def login(payload: SignInRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    check_origin(request)
    student = db.query(Student).filter_by(email=payload.email).first()
    if not student or not verify_password(
        payload.password,
        student.password_hash if student else hash_password("invalid-login-sentinel"),
    ):
        raise HTTPException(status_code=401, detail="Email or password is incorrect.")

    start_session(student, response, db)
    return {"user": student_response(student, db)}


@router.post("/admin-register", status_code=201)
def register_admin_from_login(
    payload: AdminSetupRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    check_origin(request)
    registration_code = os.getenv("ADMIN_REGISTRATION_CODE", "")
    if not registration_code:
        raise HTTPException(
            status_code=403,
            detail="Admin registration is disabled. Configure ADMIN_REGISTRATION_CODE on the backend.",
        )
    if not 4 <= len(registration_code) <= 5:
        raise HTTPException(
            status_code=503,
            detail="Admin registration is unavailable. Configure ADMIN_REGISTRATION_CODE with 4 or 5 characters.",
        )
    if not hmac.compare_digest(payload.registration_code, registration_code):
        record_admin_registration_failure(db)
        raise HTTPException(status_code=403, detail="The administrator registration code is incorrect.")

    account = create_admin_account(payload, db)
    start_session(account, response, db)
    return {"user": student_response(account, db)}


@router.get("/me")
def get_me(request: Request, db: Session = Depends(get_db)):
    student = current_student(request, db)
    return {"user": student_response(student, db) if student else None}


@router.post("/logout")
def logout(request: Request, response: Response, db: Session = Depends(get_db)):
    check_origin(request)
    token = request.cookies.get(COOKIE_NAME)
    if token:
        session = db.query(LoginSession).filter_by(token_hash=token_digest(token)).first()
        if session:
            db.delete(session)
            db.commit()
    response.delete_cookie(
        COOKIE_NAME,
        path="/",
        httponly=True,
        secure=COOKIE_SECURE,
        samesite="lax",
    )
    return {"status": "signed_out"}
