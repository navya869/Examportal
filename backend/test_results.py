import os
import time
import unittest
from unittest.mock import patch

from fastapi import HTTPException, Response
from pydantic import ValidationError
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from starlette.requests import Request

import auth
from auth import (
    AdminAccount,
    AdminRegistrationThrottle,
    AdminSetupRequest,
    LoginSession,
    Student,
    hash_password,
    register_admin_from_login,
    student_response,
    token_digest,
    verify_password,
)
from database import Base
from results import (
    StudentSubmission,
    SubmissionRequest,
    admin_dashboard,
    save_result,
)


class ResultsTests(unittest.TestCase):
    def setUp(self):
        self.environment = patch.dict(os.environ, {
            "ADMIN_EMAIL": "admin@example.com",
            "ADMIN_PASSWORD": "A-strong-admin-password",
            "ADMIN_REGISTRATION_CODE": "A5x9Q",
        })
        self.environment.start()
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.Session = sessionmaker(bind=self.engine, autocommit=False, autoflush=False)
        with self.Session() as db:
            self.users = [
                Student(name=name, email=email, password_hash=hash_password("student-password"))
                for name, email in (
                    ("Admin", "admin@example.com"),
                    ("Alice", "alice@example.com"),
                    ("Bob", "bob@example.com"),
                    ("Casey", "casey@example.com"),
                    ("No Attempts", "none@example.com"),
                )
            ]
            db.add_all(self.users)
            db.flush()
            db.add(AdminAccount(student_id=self.users[0].id))
            db.add(AdminRegistrationThrottle(
                id=1,
                window_started_at=time.time(),
                failed_attempts=0,
            ))
            self.tokens = {}
            for user in self.users:
                token = f"session-{user.id}"
                self.tokens[user.email] = token
                db.add(LoginSession(
                    student_id=user.id,
                    token_hash=token_digest(token),
                    expires_at=time.time() + 3600,
                ))
            db.commit()

    def tearDown(self):
        self.engine.dispose()
        self.environment.stop()

    def request_for(self, email=None, method="GET"):
        headers = [(b"host", b"localhost")]
        if email:
            token = self.tokens[email]
            headers.append((b"cookie", f"examportal_session={token}".encode()))
        return Request({
            "type": "http",
            "method": method,
            "scheme": "http",
            "path": "/api/admin/dashboard",
            "headers": headers,
            "query_string": b"",
            "server": ("localhost", 80),
            "client": ("127.0.0.1", 1),
        })

    def submission(self, attempt_id, percentage, submitted_at, mistakes=None):
        return SubmissionRequest(
            attempt_id=attempt_id,
            paper_id="paper-1",
            paper_title="Practice paper",
            started_at=submitted_at - 60_000,
            submitted_at=submitted_at,
            score=percentage,
            maximum_score=100,
            percentage=percentage,
            accuracy=percentage,
            correct_count=10,
            incorrect_count=2,
            unanswered_count=1,
            mistakes=mistakes or [],
        )

    def test_dashboard_requires_admin_and_reports_student_performance(self):
        mistake = {
            "question_id": "q1",
            "prompt": "Example question?",
            "selected_answer": "A. Wrong",
            "correct_answer": "B. Right",
            "explanation": "Review this concept.",
        }
        with self.Session() as db:
            save_result(
                self.submission("alice-1", 80, 1_000_000, [mistake]),
                self.request_for("alice@example.com"),
                db,
            )
            save_result(
                self.submission("alice-2", 60, 2_000_000),
                self.request_for("alice@example.com"),
                db,
            )
            save_result(
                self.submission("bob-1", 70, 3_000_000),
                self.request_for("bob@example.com"),
                db,
            )
            save_result(
                self.submission("casey-1", 35, 4_000_000),
                self.request_for("casey@example.com"),
                db,
            )

            with self.assertRaises(HTTPException) as error:
                admin_dashboard(self.request_for("alice@example.com"), db)
            self.assertEqual(error.exception.status_code, 403)

            report = admin_dashboard(self.request_for("admin@example.com"), db)

        rows = {student["email"]: student for student in report["students"]}
        self.assertEqual(report["student_count"], 4)
        self.assertEqual(report["attempted_student_count"], 3)
        self.assertEqual(report["attempt_count"], 4)
        self.assertEqual(report["passed_count"], 3)
        self.assertEqual(report["failed_count"], 1)
        self.assertEqual(rows["alice@example.com"]["passed_count"], 2)
        self.assertEqual(rows["alice@example.com"]["failed_count"], 0)
        self.assertEqual(rows["alice@example.com"]["improvement"], -20)
        self.assertEqual(rows["alice@example.com"]["rank"], rows["bob@example.com"]["rank"])
        self.assertEqual(rows["casey@example.com"]["rank"], 3)
        self.assertIsNone(rows["none@example.com"]["rank"])
        self.assertEqual(
            rows["alice@example.com"]["results"][1]["mistakes"][0]["correct_answer"],
            "B. Right",
        )

    def test_submission_upserts_per_student_and_rejects_admin(self):
        with self.Session() as db:
            request = self.request_for("alice@example.com")
            save_result(self.submission("same-attempt", 80, 1_000_000), request, db)
            save_result(self.submission("same-attempt", 85, 1_000_000), request, db)
            self.assertEqual(db.query(StudentSubmission).count(), 1)
            self.assertEqual(
                db.query(StudentSubmission).one().percentage,
                85,
            )

            with self.assertRaises(HTTPException) as error:
                save_result(
                    self.submission("admin-attempt", 100, 2_000_000),
                    self.request_for("admin@example.com"),
                    db,
                )
            self.assertEqual(error.exception.status_code, 403)

        with self.assertRaises(ValidationError):
            valid = self.submission("valid-time", 80, 100_000)
            SubmissionRequest.model_validate({
                **valid.model_dump(),
                "started_at": 200,
                "submitted_at": 100,
            })

    def test_admin_account_is_provisioned_and_returned_with_role(self):
        with patch.object(auth, "SessionLocal", self.Session):
            auth.ensure_admin_account()
            auth.ensure_admin_account()

        with self.Session() as db:
            admin = db.query(Student).filter_by(email="admin@example.com").one()
            self.assertEqual(admin.name, "Administrator")
            self.assertEqual(student_response(admin, db)["role"], "admin")
            self.assertTrue(verify_password("A-strong-admin-password", admin.password_hash))
            self.assertEqual(
                student_response(db.query(Student).filter_by(email="alice@example.com").one(), db)["role"],
                "student",
            )

    def test_admin_can_register_from_login_with_registration_code(self):
        payload = AdminSetupRequest(
            name="Invited Admin",
            email="invited-admin@example.com",
            password="six123",
            registration_code="A5x9Q",
        )
        response = Response()
        with self.Session() as db:
            result = register_admin_from_login(payload, self.request_for(method="POST"), response, db)
            admin = db.query(Student).filter_by(email=payload.email).one()
            self.assertEqual(result["user"]["role"], "admin")
            self.assertEqual(student_response(admin, db)["role"], "admin")
            self.assertIn("examportal_session", response.headers["set-cookie"])

            with self.assertRaises(HTTPException) as error:
                register_admin_from_login(
                    AdminSetupRequest(
                        name="Uninvited Admin",
                        email="uninvited-admin@example.com",
                        password="Another-strong-password",
                        registration_code="BAD!",
                    ),
                    self.request_for(method="POST"),
                    Response(),
                    db,
                )
            self.assertEqual(error.exception.status_code, 403)

            with self.assertRaises(HTTPException) as error:
                register_admin_from_login(
                    AdminSetupRequest(
                        name="Duplicate Admin",
                        email="admin@example.com",
                        password="An-admin-password-that-is-long",
                        registration_code="A5x9Q",
                    ),
                    self.request_for(method="POST"),
                    Response(),
                    db,
                )
            self.assertEqual(error.exception.status_code, 409)

        with self.assertRaises(ValidationError):
            AdminSetupRequest(
                name="Short Password",
                email="short-password@example.com",
                password="short",
                registration_code="A5x9Q",
            )
        self.assertEqual(
            AdminSetupRequest(
                name="Four Character Code",
                email="four-character-code@example.com",
                password="six123",
                registration_code="A5x9",
            ).registration_code,
            "A5x9",
        )

    def test_admin_registration_codes_are_rate_limited(self):
        with self.Session() as db:
            for attempt in range(5):
                with self.assertRaises(HTTPException) as error:
                    register_admin_from_login(
                        AdminSetupRequest(
                            name="Invalid Code",
                            email=f"invalid-{attempt}@example.com",
                            password="six123",
                            registration_code="BAD!",
                        ),
                        self.request_for(method="POST"),
                        Response(),
                        db,
                    )
                self.assertEqual(error.exception.status_code, 403)

            with self.assertRaises(HTTPException) as error:
                register_admin_from_login(
                    AdminSetupRequest(
                        name="Rate Limited",
                        email="rate-limited@example.com",
                        password="six123",
                        registration_code="BAD!",
                    ),
                    self.request_for(method="POST"),
                    Response(),
                    db,
                )
            self.assertEqual(error.exception.status_code, 429)


if __name__ == "__main__":
    unittest.main()
