const express = require("express");
const mongoose = require("mongoose");
const ActivityEvent = require("../models/ActivityEvent");
const PublishedPaper = require("../models/PublishedPaper");
const StudentAttempt = require("../models/StudentAttempt");
const StudentSession = require("../models/StudentSession");
const User = require("../models/user");
const { requireAuth, requireAdmin } = require("../middleware/requireAuth");

const router = express.Router();
router.use(requireAuth, requireAdmin);

function pageOptions(query, defaultSize = 25, maxSize = 100) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const pageSize = Math.min(maxSize, Math.max(1, Number.parseInt(query.page_size, 10) || defaultSize));
  return { page, pageSize };
}

function resultFromAttempt(attempt) {
  return {
    attempt_id: attempt.attemptId,
    paper_title: attempt.paperTitle,
    submitted_at: attempt.submittedAt?.getTime() || null,
    score: attempt.score ?? attempt.result?.score ?? 0,
    maximum_score: attempt.maximumScore ?? attempt.result?.maximumScore ?? 0,
    percentage: attempt.percentage ?? attempt.result?.percentage ?? 0,
    accuracy: attempt.accuracy ?? attempt.result?.accuracy ?? 0,
    correct_count: attempt.correctCount ?? attempt.result?.correctCount ?? 0,
    incorrect_count: attempt.incorrectCount ?? attempt.result?.incorrectCount ?? 0,
    unanswered_count: attempt.unansweredCount ?? attempt.result?.unansweredCount ?? 0,
    passed: Number(attempt.percentage ?? attempt.result?.percentage ?? 0) >= 40,
    mistakes: (attempt.mistakes || []).map((mistake) => ({
      question_id: mistake.question_id || mistake.questionId || "question",
      prompt: mistake.prompt || "",
      selected_answer: mistake.selected_answer || null,
      correct_answer: mistake.correct_answer || "Unavailable",
      explanation: mistake.explanation || null
    }))
  };
}

async function loadStudentSummaries() {
  const users = await User.find({ role: "student" }).select("name email createdAt").lean();
  if (!users.length) return [];
  const attempts = await StudentAttempt.find({ userId: { $in: users.map((user) => user._id) } })
    .sort({ submittedAt: -1 })
    .lean();
  const byUser = new Map(users.map((user) => [String(user._id), []]));
  for (const attempt of attempts) byUser.get(String(attempt.userId))?.push(attempt);

  const summaries = users.map((user) => {
    const submitted = (byUser.get(String(user._id)) || []).filter((attempt) => attempt.status === "submitted");
    const scores = submitted.map((attempt) => Number(attempt.percentage ?? attempt.result?.percentage ?? 0));
    const average = scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null;
    const chronological = [...submitted].sort((a, b) => a.submittedAt - b.submittedAt);
    const recent = submitted.slice(0, 10);
    return {
      id: String(user._id),
      name: user.name,
      email: user.email,
      attempt_count: submitted.length,
      passed_count: submitted.filter((attempt) => Number(attempt.percentage ?? attempt.result?.percentage ?? 0) >= 40).length,
      failed_count: submitted.filter((attempt) => Number(attempt.percentage ?? attempt.result?.percentage ?? 0) < 40).length,
      average_score: average,
      highest_score: scores.length ? Math.max(...scores) : null,
      improvement: chronological.length > 1
        ? Number(chronological[chronological.length - 1].percentage ?? 0) - Number(chronological[0].percentage ?? 0)
        : null,
      results: recent.map(resultFromAttempt)
    };
  });

  summaries.sort((a, b) => {
    if (a.average_score === null) return b.average_score === null ? a.name.localeCompare(b.name) : 1;
    if (b.average_score === null) return -1;
    return b.average_score - a.average_score || a.name.localeCompare(b.name);
  });
  summaries.forEach((student, index) => {
    student.rank = student.average_score === null ? null : index + 1;
  });
  return summaries;
}

router.get("/dashboard", async (req, res) => {
  const allStudents = await loadStudentSummaries();
  const search = String(req.query.search || "").trim().toLowerCase();
  const filtered = search
    ? allStudents.filter((student) => student.name.toLowerCase().includes(search) || student.email.toLowerCase().includes(search))
    : allStudents;
  const { page, pageSize } = pageOptions(req.query);
  const attempts = await StudentAttempt.find({
    userId: { $in: allStudents.map((student) => student.id) },
    status: "submitted"
  }).select("percentage result").lean();
  const percentages = attempts.map((attempt) => Number(attempt.percentage ?? attempt.result?.percentage ?? 0));
  const start = (page - 1) * pageSize;

  return res.json({
    success: true,
    student_count: allStudents.length,
    attempted_student_count: allStudents.filter((student) => student.attempt_count > 0).length,
    attempt_count: attempts.length,
    passed_count: percentages.filter((value) => value >= 40).length,
    failed_count: percentages.filter((value) => value < 40).length,
    average_score: percentages.length ? percentages.reduce((sum, value) => sum + value, 0) / percentages.length : null,
    filtered_student_count: filtered.length,
    page,
    page_count: Math.max(1, Math.ceil(filtered.length / pageSize)),
    students: filtered.slice(start, start + pageSize)
  });
});

router.get("/overview", async (req, res) => {
  const students = await User.find({ role: "student" }).select("_id").lean();
  const studentIds = students.map((student) => student._id);
  const sessions = await StudentSession.find({ userId: { $in: studentIds } }).select("userId").lean();
  const attempts = await StudentAttempt.find({
    userId: { $in: studentIds },
    status: "submitted"
  }).select("accessType").lean();
  return res.json({
    success: true,
    unique_visitors: new Set(sessions.map((session) => String(session.userId))).size,
    total_visits: sessions.length,
    free_attempts: attempts.filter((attempt) => attempt.accessType !== "paid").length,
    paid_attempts: attempts.filter((attempt) => attempt.accessType === "paid").length,
    paid_member_count: null,
    purchase_count: null,
    revenue_minor: null
  });
});

router.get("/papers", async (req, res) => {
  const papers = await PublishedPaper.find().sort({ updatedAt: -1 }).lean();
  return res.json({
    success: true,
    papers: papers.map((publication) => ({
      id: publication.paperId,
      paper: publication.paper,
      status: publication.status,
      scheduled_at: publication.scheduledAt ? Math.floor(publication.scheduledAt.getTime() / 1000) : null,
      updated_at: publication.updatedAt
    }))
  });
});

router.put("/papers", async (req, res) => {
  const { paper, status, scheduled_at: scheduledAtValue } = req.body || {};
  if (
    !paper || typeof paper !== "object" || Array.isArray(paper) ||
    typeof paper.id !== "string" || paper.id.length > 160 ||
    typeof paper.title !== "string" || !paper.title.trim() ||
    !Array.isArray(paper.questions) || paper.questions.length === 0 ||
    !["draft", "published", "scheduled"].includes(status)
  ) {
    return res.status(400).json({ success: false, message: "Invalid question paper data" });
  }
  const scheduledAt = scheduledAtValue ? new Date(scheduledAtValue) : null;
  if (status === "scheduled" && (!scheduledAt || Number.isNaN(scheduledAt.getTime()))) {
    return res.status(400).json({ success: false, message: "A valid publication date is required" });
  }

  const publication = await PublishedPaper.findOneAndUpdate(
    { paperId: paper.id },
    {
      $set: {
        paper,
        status,
        scheduledAt: status === "scheduled" ? scheduledAt : null,
        updatedBy: req.auth.user._id
      }
    },
    { upsert: true, new: true, runValidators: true }
  );
  await ActivityEvent.create({
    userId: req.auth.user._id,
    sessionId: req.auth.sessionId,
    eventType: "admin_paper_saved",
    details: { paperId: paper.id, outcome: status }
  });
  return res.json({
    success: true,
    id: publication.paperId,
    paper: publication.paper,
    status: publication.status,
    scheduled_at: publication.scheduledAt ? Math.floor(publication.scheduledAt.getTime() / 1000) : null
  });
});

router.get("/students/:studentId/results", async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.studentId)) {
    return res.status(400).json({ success: false, message: "Invalid student ID" });
  }
  const { page, pageSize } = pageOptions(req.query, 10);
  const filter = { userId: req.params.studentId, status: "submitted" };
  const [attempts, total] = await Promise.all([
    StudentAttempt.find(filter).sort({ submittedAt: -1 }).skip((page - 1) * pageSize).limit(pageSize).lean(),
    StudentAttempt.countDocuments(filter)
  ]);
  return res.json({
    success: true,
    page,
    page_count: Math.max(1, Math.ceil(total / pageSize)),
    total,
    results: attempts.map(resultFromAttempt)
  });
});

router.get("/students/:studentId/activity", async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.studentId)) {
    return res.status(400).json({ success: false, message: "Invalid student ID" });
  }
  const { page, pageSize } = pageOptions(req.query, 50);
  const filter = { userId: req.params.studentId };
  const [events, total] = await Promise.all([
    ActivityEvent.find(filter).sort({ occurredAt: -1 }).skip((page - 1) * pageSize).limit(pageSize).lean(),
    ActivityEvent.countDocuments(filter)
  ]);
  return res.json({
    success: true,
    page,
    page_count: Math.max(1, Math.ceil(total / pageSize)),
    total,
    events: events.map((event) => ({
      event_type: event.eventType,
      occurred_at: event.occurredAt.getTime(),
      details: event.details || {},
      session_id: event.sessionId
    }))
  });
});

router.get("/metric-details", async (req, res) => {
  const metric = String(req.query.metric || "");
  if (["paid_members", "purchase_count", "verified_revenue"].includes(metric)) {
    return res.status(501).json({
      success: false,
      message: "Payment reporting is not configured on this server"
    });
  }
  const { page, pageSize } = pageOptions(req.query);
  const allStudents = await loadStudentSummaries();
  const submittedAttempts = await StudentAttempt.find({
    userId: { $in: allStudents.map((student) => student.id) },
    status: "submitted"
  }).sort({ submittedAt: -1 }).lean();
  let title = "Student activity";
  let columns = [];
  let rows = [];

  if (["registered_students", "students_attempted"].includes(metric)) {
    const source = metric === "students_attempted" ? allStudents.filter((student) => student.attempt_count > 0) : allStudents;
    title = metric === "registered_students" ? "Registered students" : "Students who submitted an exam";
    columns = [{ key: "name", label: "Student" }, { key: "email", label: "Email" }, { key: "attempt_count", label: "Submitted attempts" }, { key: "average_score", label: "Average score", format: "percentage" }];
    rows = source.map(({ name, email, attempt_count, average_score }) => ({ name, email, attempt_count, average_score }));
  } else if (["total_attempts", "passed_attempts", "failed_attempts", "average_score", "free_attempts", "paid_attempts"].includes(metric)) {
    const selected = submittedAttempts.filter((attempt) => {
      const score = Number(attempt.percentage ?? attempt.result?.percentage ?? 0);
      if (metric === "passed_attempts") return score >= 40;
      if (metric === "failed_attempts") return score < 40;
      if (metric === "free_attempts") return attempt.accessType !== "paid";
      if (metric === "paid_attempts") return attempt.accessType === "paid";
      return true;
    });
    title = metric.replace(/_/g, " ");
    columns = [{ key: "student_email", label: "Student" }, { key: "paper_title", label: "Paper" }, { key: "percentage", label: "Score", format: "percentage" }, { key: "submitted_at", label: "Submitted", format: "timestamp_ms" }, { key: "passed", label: "Outcome", format: "outcome" }];
    const users = await User.find({ _id: { $in: selected.map((attempt) => attempt.userId) } }).select("email").lean();
    const emailById = new Map(users.map((user) => [String(user._id), user.email]));
    rows = selected.map((attempt) => ({
      student_email: emailById.get(String(attempt.userId)) || "Student",
      paper_title: attempt.paperTitle,
      percentage: Number(attempt.percentage ?? attempt.result?.percentage ?? 0),
      submitted_at: attempt.submittedAt?.getTime(),
      passed: Number(attempt.percentage ?? attempt.result?.percentage ?? 0) >= 40
    }));
  } else if (["unique_visitors", "total_visits"].includes(metric)) {
    const students = await User.find({ role: "student" }).select("_id").lean();
    const sessions = await StudentSession.find({ userId: { $in: students.map((user) => user._id) } })
      .sort({ startedAt: -1 })
      .populate("userId", "name email")
      .lean();
    const distinct = new Map();
    sessions.forEach((session) => {
      const key = metric === "unique_visitors" ? String(session.userId?._id || session.userId) : session.sessionId;
      if (!distinct.has(key)) distinct.set(key, session);
    });
    title = metric === "unique_visitors" ? "Unique signed-in students" : "Sign-in sessions";
    columns = [{ key: "student_name", label: "Student" }, { key: "student_email", label: "Email" }, { key: "started_at", label: "Signed in", format: "timestamp_ms" }, { key: "ended_at", label: "Signed out", format: "timestamp_ms" }];
    rows = [...distinct.values()].map((session) => ({
      student_name: session.userId?.name || "Student",
      student_email: session.userId?.email || "",
      started_at: session.startedAt?.getTime(),
      ended_at: session.endedAt?.getTime() || null
    }));
  } else {
    title = metric.replace(/_/g, " ");
  }

  const start = (page - 1) * pageSize;
  const summary = metric === "average_score"
    ? { average_score: rows.length ? rows.reduce((sum, row) => sum + Number(row.percentage || 0), 0) / rows.length : 0 }
    : {};
  return res.json({
    success: true,
    title,
    total: rows.length,
    page,
    page_count: Math.max(1, Math.ceil(rows.length / pageSize)),
    summary,
    columns,
    rows: rows.slice(start, start + pageSize)
  });
});

router.get("/payments", (req, res) => {
  return res.status(501).json({
    success: false,
    message: "Payment reporting is not configured on this server"
  });
});

module.exports = router;
