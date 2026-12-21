import secrets
import time

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import Float, Integer, String, update
from sqlalchemy.dialects.postgresql import insert as postgresql_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.orm import Mapped, Session, mapped_column

from auth import COOKIE_SECURE, token_digest, check_origin
from database import Base, get_db

router = APIRouter()
VISITOR_COOKIE = "examportal_visitor"
VISITOR_COOKIE_SECONDS = 60 * 60 * 24 * 365


class Visitor(Base):
    __tablename__ = "website_visitors"

    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    first_seen_at: Mapped[float] = mapped_column(Float, nullable=False)
    last_seen_at: Mapped[float] = mapped_column(Float, nullable=False)
    visit_count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)


@router.post("/analytics/visit", status_code=204)
def record_visit(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    check_origin(request)
    token = request.cookies.get(VISITOR_COOKIE)
    if not token:
        token = secrets.token_urlsafe(32)
        response.set_cookie(
            VISITOR_COOKIE,
            token,
            max_age=VISITOR_COOKIE_SECONDS,
            httponly=True,
            secure=COOKIE_SECURE,
            samesite="lax",
            path="/",
        )

    now = time.time()
    digest = token_digest(token)
    values = {
        "token_hash": digest,
        "first_seen_at": now,
        "last_seen_at": now,
        "visit_count": 1,
    }
    dialect = db.get_bind().dialect.name
    if dialect == "postgresql":
        insert_statement = postgresql_insert(Visitor)
    elif dialect == "sqlite":
        insert_statement = sqlite_insert(Visitor)
    else:
        raise RuntimeError(f"Visitor analytics does not support the {dialect} database dialect.")

    insert_result = db.execute(
        insert_statement.values(**values).on_conflict_do_nothing(
            index_elements=[Visitor.token_hash],
        ),
    )
    if insert_result.rowcount == 0:
        db.execute(
            update(Visitor).where(
                Visitor.token_hash == digest,
                Visitor.last_seen_at <= now - 30,
            ).values(
                last_seen_at=now,
                visit_count=Visitor.visit_count + 1,
            ),
        )
    db.commit()
    response.status_code = 204
    return response
