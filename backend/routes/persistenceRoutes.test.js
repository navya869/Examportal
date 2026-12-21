const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const jwt = require("jsonwebtoken");
const ActivityEvent = require("../models/ActivityEvent");
const PublishedPaper = require("../models/PublishedPaper");
const StudentAttempt = require("../models/StudentAttempt");
const StudentSession = require("../models/StudentSession");
const User = require("../models/user");
const { app } = require("../server");

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-only-jwt-secret";

const userId = "507f1f77bcf86cd799439011";
const sessionId = "test-session-id";
let role = "student";
let savedAttempt;
let savedPaper;
let activityEvents;
let server;
let baseUrl;

const originals = {
  userFindById: User.findById,
  userFind: User.find,
  sessionFindOne: StudentSession.findOne,
  attemptFind: StudentAttempt.find,
  attemptFindOneAndUpdate: StudentAttempt.findOneAndUpdate,
  paperFindOneAndUpdate: PublishedPaper.findOneAndUpdate,
  activityCreate: ActivityEvent.create
};

before(async () => {
  User.findById = async () => ({ _id: userId, role, isActive: true });
  StudentSession.findOne = async () => ({ sessionId, userId, endedAt: null });
  StudentAttempt.findOneAndUpdate = async (filter, update) => {
    savedAttempt = { filter, update };
    return {};
  };
  PublishedPaper.findOneAndUpdate = async (filter, update) => {
    savedPaper = { filter, update };
    return {
      paperId: filter.paperId,
      paper: update.$set.paper,
      status: update.$set.status,
      scheduledAt: update.$set.scheduledAt
    };
  };
  ActivityEvent.create = async (event) => {
    activityEvents.push(event);
    return event;
  };

  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  User.findById = originals.userFindById;
  User.find = originals.userFind;
  StudentSession.findOne = originals.sessionFindOne;
  StudentAttempt.find = originals.attemptFind;
  StudentAttempt.findOneAndUpdate = originals.attemptFindOneAndUpdate;
  PublishedPaper.findOneAndUpdate = originals.paperFindOneAndUpdate;
  ActivityEvent.create = originals.activityCreate;
  server.close();
});

function authCookie() {
  const token = jwt.sign({ sub: userId, role, sid: sessionId }, process.env.JWT_SECRET);
  return `examportal_token=${token}`;
}

test("attempt updates are owned by the authenticated account", async () => {
  savedAttempt = null;
  role = "student";
  const response = await fetch(`${baseUrl}/api/attempts/attempt-123`, {
    method: "PUT",
    headers: {
      Cookie: authCookie(),
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      id: "attempt-123",
      studentId: "507f1f77bcf86cd799439099",
      paperId: "sample-paper",
      paperTitle: "Sample paper",
      status: "in_progress",
      startedAt: Date.now(),
      expiresAt: Date.now() + 60000,
      answers: { q1: 2 },
      reviewed: [],
      warnings: [
        { id: "fullscreen-warning", type: "fullscreen_exit", createdAt: Date.now() },
        { id: "camera-warning", type: "face_not_visible", createdAt: Date.now() }
      ],
      warningCount: 2,
      attentionMonitoring: true
    })
  });

  assert.equal(response.status, 200);
  assert.equal(savedAttempt.filter.userId, userId);
  assert.equal(savedAttempt.filter.attemptId, "attempt-123");
  assert.equal(savedAttempt.update.$set.answers.q1, 2);
  assert.equal("studentId" in savedAttempt.update.$set, false);
  assert.equal(savedAttempt.update.$set.warningCount, 1);
  assert.deepEqual(savedAttempt.update.$set.warnings.map((warning) => warning.type), ["fullscreen_exit"]);
  assert.equal("attentionMonitoring" in savedAttempt.update.$set, false);
});

test("activity events retain safe exam actions but discard secrets", async () => {
  activityEvents = [];
  role = "student";
  const response = await fetch(`${baseUrl}/api/activity`, {
    method: "POST",
    headers: {
      Cookie: authCookie(),
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      eventType: "answer_saved",
      details: {
        paperId: "sample-paper",
        questionId: "q1",
        answerIndex: 2,
        password: "must-not-be-saved",
        token: "must-not-be-saved"
      }
    })
  });

  assert.equal(response.status, 201);
  assert.equal(activityEvents[0].userId, userId);
  assert.deepEqual(activityEvents[0].details, {
    paperId: "sample-paper",
    questionId: "q1",
    answerIndex: 2
  });

  const cameraEvent = await fetch(`${baseUrl}/api/activity`, {
    method: "POST",
    headers: {
      Cookie: authCookie(),
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      eventType: "warning_recorded",
      details: { reason: "looking_away" }
    })
  });
  assert.equal(cameraEvent.status, 400);
  assert.equal(activityEvents.length, 1);
});

test("only an administrator can save a published question paper", async () => {
  savedPaper = null;
  activityEvents = [];
  role = "admin";
  const paper = {
    id: "sample-paper",
    title: "Sample paper",
    questions: [{ id: "q1", options: ["a", "b"] }]
  };
  const response = await fetch(`${baseUrl}/api/admin/papers`, {
    method: "PUT",
    headers: {
      Cookie: authCookie(),
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ paper, status: "published" })
  });
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.equal(savedPaper.filter.paperId, paper.id);
  assert.deepEqual(savedPaper.update.$set.paper, paper);
  assert.equal(payload.id, paper.id);
  assert.equal(activityEvents[0].eventType, "admin_paper_saved");
});

test("student accounts cannot save question papers", async () => {
  role = "student";
  const response = await fetch(`${baseUrl}/api/admin/papers`, {
    method: "PUT",
    headers: {
      Cookie: authCookie(),
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      paper: { id: "blocked", title: "Blocked", questions: [{ id: "q1" }] },
      status: "published"
    })
  });

  assert.equal(response.status, 403);
  assert.equal((await response.json()).success, false);
});

test("admin APIs return a clear service-unavailable JSON response when MongoDB is disconnected", async () => {
  const originalFindById = User.findById;
  role = "admin";
  User.findById = async () => {
    throw new Error("test database connection failure");
  };

  try {
    const response = await fetch(`${baseUrl}/api/admin/dashboard`, {
      headers: { Cookie: authCookie() }
    });
    const payload = await response.json();

    assert.equal(response.status, 503);
    assert.equal(payload.success, false);
    assert.match(payload.message, /Database is unavailable/);
  } finally {
    User.findById = originalFindById;
  }
});

test("admin dashboard reports saved student attempt results", async () => {
  role = "admin";
  const submittedAt = new Date("2025-01-02T03:04:05.000Z");
  const attempt = {
    userId,
    attemptId: "attempt-result",
    paperId: "sample-paper",
    paperTitle: "Sample paper",
    status: "submitted",
    startedAt: new Date("2025-01-02T02:00:00.000Z"),
    submittedAt,
    score: 8,
    maximumScore: 10,
    percentage: 80,
    accuracy: 80,
    correctCount: 8,
    incorrectCount: 1,
    unansweredCount: 1,
    mistakes: [{
      question_id: "q2",
      prompt: "Question two",
      selected_answer: "A. Wrong",
      correct_answer: "B. Right"
    }]
  };
  User.find = () => ({
    select() { return this; },
    lean: async () => [{ _id: userId, name: "Student", email: "student@example.test" }]
  });
  StudentAttempt.find = () => ({
    sort() { return this; },
    select() { return this; },
    lean: async () => [attempt]
  });

  const response = await fetch(`${baseUrl}/api/admin/dashboard?page=1&page_size=25`, {
    headers: { Cookie: authCookie() }
  });
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.equal(payload.student_count, 1);
  assert.equal(payload.attempt_count, 1);
  assert.equal(payload.students[0].average_score, 80);
  assert.equal(payload.students[0].results[0].attempt_id, "attempt-result");
  assert.equal(payload.students[0].results[0].mistakes[0].correct_answer, "B. Right");
});
