import hashlib
import hmac
import logging
import os
import re
import secrets
import smtplib
import time
from email.message import EmailMessage
from typing import Optional
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import Float, ForeignKey, Integer, String
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Mapped, Session, mapped_column

from database import Base, SessionLocal, get_db

router = APIRouter()
logger = logging.getLogger(__name__)
COOKIE_NAME = "examportal_session"
SESSION_SECONDS = 60 * 60 * 24 * 7
PASSWORD_RESET_SECONDS = 60 * 60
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


class PasswordResetToken(Base):
    __tablename__ = "password_reset_tokens"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    student_id: Mapped[int] = mapped_column(
        ForeignKey("students.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    expires_at: Mapped[float] = mapped_column(Float, nullable=False)
    created_at: Mapped[float] = mapped_column(Float, nullable=False)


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


class PasswordResetRequest(BaseModel):
    email: str = Field(min_length=3, max_length=254)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value):
        value = value.strip().casefold()
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", value):
            raise ValueError("Enter a valid email address.")
        return value


class PasswordUpdateRequest(BaseModel):
    token: str = Field(min_length=20, max_length=128)
    password: str = Field(min_length=6, max_length=128)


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
        if not email:
            return

        student = db.query(Student).filter_by(email=email).first()
        created = student is None
        if student is None:
            student = Student(name="Administrator", email=email, password_hash=hash_password(password))
            db.add(student)
            db.flush()
        changed = False
        if student.name != "Administrator":
            student.name = "Administrator"
            changed = True
        if db.get(AdminAccount, student.id) is None:
            if not created:
                student.password_hash = hash_password(password)
            db.add(AdminAccount(student_id=student.id))
            changed = True
        if changed:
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


def password_reset_email_config():
    host = os.getenv("SMTP_HOST", "").strip()
    sender = os.getenv("SMTP_FROM_EMAIL", "").strip()
    base_url = os.getenv("PUBLIC_BASE_URL", "").strip().rstrip("/")
    if not host or not sender or not base_url:
        raise HTTPException(
            status_code=503,
            detail="Password recovery is not configured. Set SMTP_HOST, SMTP_FROM_EMAIL, and PUBLIC_BASE_URL.",
        )
    if not base_url.startswith("https://") and not base_url.startswith("http://localhost"):
        raise HTTPException(status_code=503, detail="PUBLIC_BASE_URL must use HTTPS.")
    try:
        port = int(os.getenv("SMTP_PORT", "587"))
    except ValueError as error:
        raise HTTPException(status_code=503, detail="SMTP_PORT must be a valid port number.") from error
    if not 1 <= port <= 65535:
        raise HTTPException(status_code=503, detail="SMTP_PORT must be between 1 and 65535.")
    return host, sender, base_url, port


def send_password_reset_email(email: str, link: str):
    host, sender, base_url, port = password_reset_email_config()

    message = EmailMessage()
    message["Subject"] = "Reset your Exam Portal password"
    message["From"] = sender
    message["To"] = email
    message.set_content(
        "Use this link within 60 minutes to reset your Exam Portal password:\n\n"
        f"{base_url}{link}\n\n"
        "If you did not request this change, you can ignore this email."
    )
    username = os.getenv("SMTP_USERNAME", "").strip()
    password = os.getenv("SMTP_PASSWORD", "")
    use_tls = os.getenv("SMTP_USE_TLS", "true").strip().lower() in {"1", "true", "yes"}
    try:
        with smtplib.SMTP(host, port, timeout=10) as smtp:
            if use_tls:
                smtp.starttls()
            if username:
                smtp.login(username, password)
            smtp.send_message(message)
    except (OSError, smtplib.SMTPException) as error:
        logger.exception("Password reset email delivery failed")
        raise HTTPException(
            status_code=503,
            detail="Password reset email could not be sent. Please try again later.",
        ) from error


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


@router.post("/password-reset-requests")
def request_password_reset(
    payload: PasswordResetRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    check_origin(request)
    password_reset_email_config()

    account = db.query(Student).filter_by(email=payload.email).first()
    if account is not None:
        now = time.time()
        previous_request = db.query(PasswordResetToken).filter_by(
            student_id=account.id,
        ).order_by(PasswordResetToken.created_at.desc()).first()
        if previous_request and now - previous_request.created_at < 60:
            return {"message": "If an account exists for that email, a password reset link has been sent."}
        db.query(PasswordResetToken).filter_by(student_id=account.id).delete()
        token = secrets.token_urlsafe(32)
        reset = PasswordResetToken(
            student_id=account.id,
            token_hash=token_digest(token),
            expires_at=now + PASSWORD_RESET_SECONDS,
            created_at=now,
        )
        db.add(reset)
        db.commit()
        route = "/admin" if is_admin(account, db) else "/"
        try:
            send_password_reset_email(account.email, f"{route}?reset_token={quote(token)}")
        except HTTPException:
            db.delete(reset)
            db.commit()
            raise
    return {"message": "If an account exists for that email, a password reset link has been sent."}


@router.post("/password-resets")
def update_password(
    payload: PasswordUpdateRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    check_origin(request)
    reset = db.query(PasswordResetToken).filter_by(
        token_hash=token_digest(payload.token),
    ).first()
    if reset is None or reset.expires_at <= time.time():
        if reset is not None:
            db.delete(reset)
            db.commit()
        raise HTTPException(status_code=400, detail="This password reset link is invalid or expired.")

    account = db.get(Student, reset.student_id)
    if account is None:
        db.delete(reset)
        db.commit()
        raise HTTPException(status_code=400, detail="This password reset link is invalid or expired.")

    account.password_hash = hash_password(payload.password)
    db.query(PasswordResetToken).filter_by(student_id=account.id).delete()
    db.query(LoginSession).filter_by(student_id=account.id).delete()
    db.commit()
    return {"status": "password_updated"}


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
