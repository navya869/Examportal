import os
import time
import secrets
import unittest
from datetime import datetime, timezone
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
    LoginSession,
    PasswordResetRequest,
    PasswordResetToken,
    PasswordUpdateRequest,
    Student,
    hash_password,
    request_password_reset,
    student_response,
    token_digest,
    update_password,
    verify_password,
)
from database import Base
from analytics import Visitor, record_visit
from papers import PaperPublication, SavePaperRequest, available_papers, save_admin_paper
from payments import PaymentPurchase
from results import (
    StudentSubmission,
    SubmissionRequest,
    admin_dashboard,
    admin_metric_details,
    admin_overview,
    admin_payments,
    admin_student_results,
    save_result,
)


class ResultsTests(unittest.TestCase):
    def setUp(self):
        self.environment = patch.dict(os.environ, {
            "ADMIN_EMAIL": "admin@example.com",
            "ADMIN_PASSWORD": "A-strong-admin-password",
            "SMTP_HOST": "smtp.example.test",
            "SMTP_FROM_EMAIL": "no-reply@example.test",
            "PUBLIC_BASE_URL": "http://localhost:5173",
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

    def visitor_request(self, token):
        return Request({
            "type": "http",
            "method": "POST",
            "scheme": "http",
            "path": "/api/analytics/visit",
            "headers": [
                (b"host", b"localhost"),
                (b"cookie", f"examportal_visitor={token}".encode()),
            ],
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
                admin_dashboard(self.request_for("alice@example.com"), db=db)
            self.assertEqual(error.exception.status_code, 403)

            report = admin_dashboard(self.request_for("admin@example.com"), db=db)
            student_id = db.query(Student).filter_by(email="alice@example.com").one().id
            latest = admin_student_results(
                student_id,
                self.request_for("admin@example.com"),
                page=1,
                page_size=1,
                db=db,
            )
            previous = admin_student_results(
                student_id,
                self.request_for("admin@example.com"),
                page=2,
                page_size=1,
                db=db,
            )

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
        self.assertEqual(latest["total"], 2)
        self.assertEqual(len(latest["results"]), 1)
        self.assertEqual(len(previous["results"]), 1)
        self.assertNotEqual(latest["results"][0]["attempt_id"], previous["results"][0]["attempt_id"])
        self.assertEqual(
            rows["alice@example.com"]["results"][1]["mistakes"][0]["correct_answer"],
            "B. Right",
        )

    def test_dashboard_paginates_students_and_limits_history_to_recent_attempts(self):
        with self.Session() as db:
            for index in range(27):
                db.add(Student(
                    name=f"Student {index:02}",
                    email=f"student-{index}@example.com",
                    password_hash=hash_password("student-password"),
                ))
            db.commit()
            first_page = admin_dashboard(
                self.request_for("admin@example.com"),
                page=1,
                page_size=10,
                db=db,
            )
            second_page = admin_dashboard(
                self.request_for("admin@example.com"),
                page=2,
                page_size=10,
                db=db,
            )

        self.assertEqual(first_page["student_count"], 31)
        self.assertEqual(first_page["page_count"], 4)
        self.assertEqual(len(first_page["students"]), 10)
        self.assertEqual(len(second_page["students"]), 10)
        self.assertNotEqual(first_page["students"][0]["id"], second_page["students"][0]["id"])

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
        with self.Session() as db:
            admin = db.query(Student).filter_by(email="admin@example.com").one()
            db.query(LoginSession).filter_by(student_id=admin.id).delete()
            db.query(AdminAccount).filter_by(student_id=admin.id).delete()
            db.delete(admin)
            db.commit()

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

    def test_password_reset_sends_a_hashed_one_time_link_and_revokes_sessions(self):
        response = self.request_for(method="POST")
        with patch("auth.send_password_reset_email") as send_email:
            with self.Session() as db:
                request_password_reset(
                    PasswordResetRequest(email="alice@example.com"),
                    response,
                    db,
                )
                reset = db.query(PasswordResetToken).one()
                sent_link = send_email.call_args.args[1]
                token = sent_link.split("reset_token=", 1)[1]
                self.assertIn("/", sent_link)
                self.assertNotEqual(reset.token_hash, token)
                result = update_password(
                    PasswordUpdateRequest(token=token, password="new-secure-password"),
                    response,
                    db,
                )
                self.assertEqual(result["status"], "password_updated")
                self.assertTrue(verify_password(
                    "new-secure-password",
                    db.query(Student).filter_by(email="alice@example.com").one().password_hash,
                ))
                self.assertEqual(db.query(LoginSession).filter_by(student_id=2).count(), 0)
                with self.assertRaises(HTTPException) as error:
                    update_password(
                        PasswordUpdateRequest(token=token, password="another-password"),
                        response,
                        db,
                    )
                self.assertEqual(error.exception.status_code, 400)
                send_email.assert_called_once()

    def test_password_reset_for_admin_uses_admin_route_and_expired_tokens_fail(self):
        response = self.request_for(method="POST")
        with patch("auth.send_password_reset_email") as send_email:
            with self.Session() as db:
                request_password_reset(
                    PasswordResetRequest(email="admin@example.com"),
                    response,
                    db,
                )
                self.assertIn("/admin?reset_token=", send_email.call_args.args[1])
                admin_token = send_email.call_args.args[1].split("reset_token=", 1)[1]
                update_password(
                    PasswordUpdateRequest(token=admin_token, password="updated-admin-password"),
                    response,
                    db,
                )
                with patch.object(auth, "SessionLocal", self.Session):
                    auth.ensure_admin_account()
                admin = db.query(Student).filter_by(email="admin@example.com").one()
                self.assertTrue(verify_password("updated-admin-password", admin.password_hash))
                expired_token = secrets.token_urlsafe(32)
                expired = PasswordResetToken(
                    student_id=2,
                    token_hash=token_digest(expired_token),
                    expires_at=time.time() - 1,
                    created_at=time.time() - 3600,
                )
                db.add(expired)
                db.commit()
                with self.assertRaises(HTTPException) as error:
                    update_password(
                        PasswordUpdateRequest(token=expired_token, password="new-password"),
                        response,
                        db,
                    )
                self.assertEqual(error.exception.status_code, 400)

    def test_admin_overview_and_payments_include_verified_purchase_and_anonymous_visits(self):
        with self.Session() as db:
            db.add(Visitor(
                token_hash="a" * 64,
                first_seen_at=1,
                last_seen_at=2,
                visit_count=3,
            ))
            db.add(PaymentPurchase(
                student_id=2,
                exam_slug="jee-main-pro",
                razorpay_order_id="order-test-1",
                razorpay_payment_id="payment-test-1",
                amount_minor=4900,
                currency="INR",
                paid_at=10,
            ))
            db.commit()
            save_result(
                self.submission("paid-paper-attempt", 80, 100_000).model_copy(
                    update={"paper_id": "jee-main-pro-custom-1"},
                ),
                self.request_for("alice@example.com"),
                db,
            )
            overview = admin_overview(self.request_for("admin@example.com"), db)
            payments = admin_payments(self.request_for("admin@example.com"), db=db)
            student_details = admin_metric_details(
                self.request_for("admin@example.com"),
                metric="registered_students",
                page=1,
                page_size=2,
                db=db,
            )
            next_student_details = admin_metric_details(
                self.request_for("admin@example.com"),
                metric="registered_students",
                page=2,
                page_size=2,
                db=db,
            )
            attempt_details = admin_metric_details(
                self.request_for("admin@example.com"),
                metric="paid_attempts",
                db=db,
            )
            member_details = admin_metric_details(
                self.request_for("admin@example.com"),
                metric="paid_members",
                db=db,
            )
            purchase_count_details = admin_metric_details(
                self.request_for("admin@example.com"),
                metric="purchase_count",
                db=db,
            )
            passed_details = admin_metric_details(
                self.request_for("admin@example.com"),
                metric="passed_attempts",
                db=db,
            )
            visitor_details = admin_metric_details(
                self.request_for("admin@example.com"),
                metric="total_visits",
                db=db,
            )
            payment_details = admin_metric_details(
                self.request_for("admin@example.com"),
                metric="verified_revenue",
                db=db,
            )

        self.assertEqual(overview["unique_visitors"], 1)
        self.assertEqual(overview["total_visits"], 3)
        self.assertEqual(overview["paid_member_count"], 1)
        self.assertEqual(overview["revenue_minor"], 4900)
        self.assertEqual(overview["paid_attempts"], 1)
        self.assertEqual(overview["free_attempts"], 0)
        self.assertEqual(payments["payments"][0]["student_email"], "alice@example.com")
        self.assertEqual(student_details["total"], 4)
        self.assertEqual(len(student_details["rows"]), 2)
        self.assertEqual(student_details["page_count"], 2)
        self.assertNotEqual(
            student_details["rows"][0]["email"],
            next_student_details["rows"][0]["email"],
        )
        self.assertEqual(attempt_details["rows"][0]["student_email"], "alice@example.com")
        self.assertEqual(member_details["rows"][0]["student_email"], "alice@example.com")
        self.assertEqual(purchase_count_details["rows"][0]["razorpay_payment_id"], "payment-test-1")
        self.assertEqual(passed_details["rows"][0]["passed"], True)
        self.assertEqual(visitor_details["summary"]["total_visits"], 3)
        self.assertEqual(visitor_details["rows"][0]["visit_count"], 3)
        self.assertEqual(payment_details["rows"][0]["razorpay_payment_id"], "payment-test-1")

        with self.Session() as db:
            with self.assertRaises(HTTPException) as error:
                admin_metric_details(
                    self.request_for("alice@example.com"),
                    metric="registered_students",
                    db=db,
                )
            self.assertEqual(error.exception.status_code, 403)
            with self.assertRaises(HTTPException) as error:
                admin_metric_details(
                    self.request_for("admin@example.com"),
                    metric="unknown_metric",
                    db=db,
                )
            self.assertEqual(error.exception.status_code, 400)

    def test_visit_tracking_handles_duplicate_requests_and_counts_later_visits_once(self):
        token = "shared-browser-token"
        initial_time = 1_800_000_000.0
        with self.Session() as db:
            with patch("analytics.time.time", return_value=initial_time):
                first = record_visit(self.visitor_request(token), Response(), db)
                duplicate = record_visit(self.visitor_request(token), Response(), db)
            self.assertEqual(first.status_code, 204)
            self.assertEqual(duplicate.status_code, 204)
            visitor = db.query(Visitor).one()
            self.assertEqual(visitor.visit_count, 1)

            with patch("analytics.time.time", return_value=initial_time + 31):
                record_visit(self.visitor_request(token), Response(), db)
            visitor = db.query(Visitor).one()
            self.assertEqual(visitor.visit_count, 2)
            self.assertEqual(visitor.first_seen_at, initial_time)

    def test_admin_can_schedule_and_edit_a_paper_and_students_only_see_live_papers(self):
        paper = {
            "id": "future-practice-paper",
            "examSlug": "jee-main-foundations",
            "title": "Scheduled paper",
            "durationSeconds": 3600,
            "accessType": "free",
            "questions": [{
                "id": "question-1",
                "prompt": "Question?",
                "options": [{"label": "A", "text": "Yes"}, {"label": "B", "text": "No"}],
                "answerIndex": 0,
            }],
        }
        with self.Session() as db:
            with self.assertRaises(HTTPException) as error:
                save_admin_paper(
                    SavePaperRequest(
                        status="published",
                        paper=paper,
                    ),
                    self.request_for("alice@example.com", method="PUT"),
                    db,
                )
            self.assertEqual(error.exception.status_code, 403)

            saved = save_admin_paper(
                SavePaperRequest(
                    status="scheduled",
                    scheduled_at=datetime.fromtimestamp(time.time() + 3600, timezone.utc),
                    paper=paper,
                ),
                self.request_for("admin@example.com", method="PUT"),
                db,
            )
            self.assertEqual(saved["status"], "scheduled")
            papers = available_papers(self.request_for("alice@example.com"), db)
            self.assertEqual(papers["papers"], [])

            publication = db.get(PaperPublication, paper["id"])
            publication.scheduled_at = time.time() - 1
            db.commit()
            papers = available_papers(self.request_for("alice@example.com"), db)
            self.assertEqual(papers["papers"][0]["id"], paper["id"])

        with self.assertRaises(ValidationError):
            SavePaperRequest(
                status="scheduled",
                paper=paper,
            )


if __name__ == "__main__":
    unittest.main()
