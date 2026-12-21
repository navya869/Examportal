const express = require("express");
const ActivityEvent = require("../models/ActivityEvent");
const PublishedPaper = require("../models/PublishedPaper");
const StudentAttempt = require("../models/StudentAttempt");
const User = require("../models/user");
const { requireAuth } = require("../middleware/requireAuth");

const router = express.Router();
const activityTypes = new Set([
  "portal_opened",
  "portal_exited",
  "section_viewed",
  "paper_opened",
  "attempt_started",
  "question_viewed",
  "answer_saved",
  "answer_cleared",
  "question_marked",
  "question_unmarked",
  "warning_recorded",
  "attempt_submitted",
  "profile_updated",
  "bookmark_added",
  "bookmark_removed",
  "study_plan_updated"
]);

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function toDate(value) {
  const timestamp = Number(value);
  return Number.isFinite(timestamp) ? new Date(timestamp) : null;
}

function safeAnswers(value) {
  if (!isPlainObject(value)) return {};
  const answers = {};
  Object.entries(value).slice(0, 500).forEach(([questionId, answerIndex]) => {
    if (questionId.length <= 160 && Number.isInteger(answerIndex) && answerIndex >= 0 && answerIndex <= 100) {
      answers[questionId] = answerIndex;
    }
  });
  return answers;
}

function safeWarnings(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 100).flatMap((warning) => {
    if (!isPlainObject(warning)) return [];
    if (!["tab_hidden", "fullscreen_exit"].includes(warning.type)) return [];
    return [{
      id: typeof warning.id === "string" ? warning.id.slice(0, 100) : "",
      type: warning.type,
      createdAt: Number.isFinite(Number(warning.createdAt)) ? Number(warning.createdAt) : null
    }];
  });
}

function safeResult(value) {
  if (!isPlainObject(value)) return null;
  const result = {};
  for (const key of ["score", "maximumScore", "percentage", "accuracy", "correctCount", "incorrectCount", "unansweredCount"]) {
    if (Number.isFinite(Number(value[key]))) result[key] = Number(value[key]);
  }
  result.questionResults = Array.isArray(value.questionResults)
    ? value.questionResults.slice(0, 500).flatMap((item) => {
      if (!isPlainObject(item) || typeof item.questionId !== "string" || item.questionId.length > 160) return [];
      return [{
        questionId: item.questionId,
        selectedIndex: Number.isInteger(item.selectedIndex) && item.selectedIndex >= 0 && item.selectedIndex <= 100
          ? item.selectedIndex
          : null,
        correct: item.correct === true,
        earnedMarks: Number.isFinite(Number(item.earnedMarks)) ? Number(item.earnedMarks) : 0
      }];
    })
    : [];
  return result;
}

function safeMistakes(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 500).flatMap((mistake) => {
    if (!isPlainObject(mistake)) return [];
    const text = (item) => typeof item === "string" ? item.slice(0, 2000) : null;
    return [{
      question_id: text(mistake.question_id) || "question",
      prompt: text(mistake.prompt) || "",
      selected_answer: text(mistake.selected_answer),
      correct_answer: text(mistake.correct_answer) || "Unavailable",
      explanation: text(mistake.explanation)
    }];
  });
}

function attemptFields(body, userId, attemptId) {
  const startedAt = toDate(body.startedAt);
  const submittedAt = body.submittedAt ? toDate(body.submittedAt) : null;
  const expiresAt = body.expiresAt ? toDate(body.expiresAt) : null;
  if (!startedAt || (body.submittedAt && !submittedAt) || (body.expiresAt && !expiresAt)) {
    return null;
  }

  const result = safeResult(body.result);
  const warnings = safeWarnings(body.warnings);
  return {
    userId,
    attemptId,
    paperId: body.paperId,
    paperTitle: typeof body.paperTitle === "string" ? body.paperTitle.slice(0, 250) : body.paperId,
    accessType: body.accessType === "paid" ? "paid" : "free",
    status: body.status,
    startedAt,
    expiresAt,
    submittedAt,
    submissionReason: typeof body.submissionReason === "string" ? body.submissionReason.slice(0, 80) : undefined,
    answers: safeAnswers(body.answers),
    reviewed: Array.isArray(body.reviewed) ? body.reviewed.filter((id) => typeof id === "string").slice(0, 500) : [],
    warnings,
    warningCount: warnings.length,
    fullscreenEntered: body.fullscreenEntered === true,
    result,
    mistakes: safeMistakes(body.mistakes),
    score: result && Number.isFinite(Number(result.score)) ? Number(result.score) : undefined,
    maximumScore: result && Number.isFinite(Number(result.maximumScore)) ? Number(result.maximumScore) : undefined,
    percentage: result && Number.isFinite(Number(result.percentage)) ? Number(result.percentage) : undefined,
    accuracy: result && Number.isFinite(Number(result.accuracy)) ? Number(result.accuracy) : undefined,
    correctCount: result && Number.isFinite(Number(result.correctCount)) ? Number(result.correctCount) : undefined,
    incorrectCount: result && Number.isFinite(Number(result.incorrectCount)) ? Number(result.incorrectCount) : undefined,
    unansweredCount: result && Number.isFinite(Number(result.unansweredCount)) ? Number(result.unansweredCount) : undefined
  };
}

function safeActivityDetails(value) {
  if (!isPlainObject(value)) return {};
  const details = {};
  for (const key of ["paperId", "questionId", "section", "reason", "outcome"]) {
    const item = value[key];
    if (typeof item === "string" && item.length <= 160) details[key] = item;
  }
  if (Number.isInteger(value.answerIndex) && value.answerIndex >= 0) details.answerIndex = value.answerIndex;
  if (Number.isFinite(Number(value.score))) details.score = Number(value.score);
  return details;
}

router.get("/attempts", requireAuth, async (req, res) => {
  const attempts = await StudentAttempt.find({ userId: req.auth.user._id })
    .sort({ startedAt: -1 })
    .lean();
  return res.json({
    success: true,
    attempts: attempts.map((attempt) => ({
      id: attempt.attemptId,
      studentId: req.auth.user._id.toString(),
      paperId: attempt.paperId,
      paperTitle: attempt.paperTitle,
      accessType: attempt.accessType || "free",
      status: attempt.status,
      startedAt: attempt.startedAt.getTime(),
      expiresAt: attempt.expiresAt?.getTime(),
      submittedAt: attempt.submittedAt?.getTime(),
      submissionReason: attempt.submissionReason,
      answers: attempt.answers || {},
      reviewed: attempt.reviewed || [],
      warnings: attempt.warnings || [],
      warningCount: attempt.warningCount || 0,
      fullscreenEntered: attempt.fullscreenEntered,
      result: attempt.result || null
    }))
  });
});

router.put("/attempts/:attemptId", requireAuth, async (req, res) => {
  const { attemptId } = req.params;
  const { paperId, status } = req.body || {};
  if (
    typeof attemptId !== "string" || attemptId.length > 128 ||
    typeof paperId !== "string" || !paperId.trim() || paperId.length > 160 ||
    !["in_progress", "submitted"].includes(status)
  ) {
    return res.status(400).json({ success: false, message: "Invalid attempt data" });
  }
  const fields = attemptFields(req.body, req.auth.user._id, attemptId);
  if (!fields || (status === "submitted" && !fields.submittedAt)) {
    return res.status(400).json({ success: false, message: "Attempt timestamps or result are invalid" });
  }

  await StudentAttempt.findOneAndUpdate(
    { userId: req.auth.user._id, attemptId },
    { $set: fields },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  );
  return res.json({ success: true, message: "Attempt saved" });
});

router.delete("/attempts", requireAuth, async (req, res) => {
  await StudentAttempt.deleteMany({ userId: req.auth.user._id });
  return res.json({ success: true, message: "Your attempts were cleared" });
});

router.post("/results", requireAuth, async (req, res) => {
  const body = req.body || {};
  const attemptId = body.attempt_id;
  const submittedAt = toDate(body.submitted_at);
  const startedAt = toDate(body.started_at);
  const numbers = ["score", "maximum_score", "percentage", "accuracy", "correct_count", "incorrect_count", "unanswered_count"];
  if (
    typeof attemptId !== "string" || attemptId.length > 128 ||
    typeof body.paper_id !== "string" || typeof body.paper_title !== "string" ||
    !submittedAt || !startedAt ||
    numbers.some((key) => !Number.isFinite(Number(body[key])))
  ) {
    return res.status(400).json({ success: false, message: "Invalid result data" });
  }

  const summary = {
    score: Number(body.score),
    maximumScore: Number(body.maximum_score),
    percentage: Number(body.percentage),
    accuracy: Number(body.accuracy),
    correctCount: Number(body.correct_count),
    incorrectCount: Number(body.incorrect_count),
    unansweredCount: Number(body.unanswered_count)
  };
  await StudentAttempt.findOneAndUpdate(
    { userId: req.auth.user._id, attemptId },
    {
      $set: {
        paperId: body.paper_id.slice(0, 160),
        paperTitle: body.paper_title.slice(0, 250),
        status: "submitted",
        startedAt,
        submittedAt,
        ...summary,
        mistakes: safeMistakes(body.mistakes)
      },
      $setOnInsert: { answers: {}, reviewed: [], warnings: [] }
    },
    { upsert: true, new: true, runValidators: true }
  );
  return res.json({ success: true, message: "Result saved" });
});

router.get("/student/data", requireAuth, (req, res) => {
  const user = req.auth.user;
  return res.json({
    success: true,
    profile: {
      name: user.name,
      email: user.email,
      education: user.education || "",
      studentId: user.studentId || ""
    },
    bookmarks: user.bookmarks || [],
    recentPapers: user.recentPapers || [],
    studyPlan: user.studyPlan || { dailyMinutes: 30, weeklyGoal: 3, targetDate: "" }
  });
});

router.put("/student/data", requireAuth, async (req, res) => {
  const body = req.body || {};
  const set = {};
  if (body.profile !== undefined) {
    if (!isPlainObject(body.profile)) {
      return res.status(400).json({ success: false, message: "Invalid profile data" });
    }
    for (const key of ["name", "education", "studentId"]) {
      if (body.profile[key] !== undefined) {
        if (typeof body.profile[key] !== "string" || body.profile[key].length > 160) {
          return res.status(400).json({ success: false, message: "Invalid profile data" });
        }
        set[key] = body.profile[key].trim();
      }
    }
    if (set.name !== undefined && !set.name) {
      return res.status(400).json({ success: false, message: "Name cannot be empty" });
    }
  }
  for (const key of ["bookmarks", "recentPapers"]) {
    if (body[key] !== undefined) {
      const maximum = key === "recentPapers" ? 8 : 300;
      if (!Array.isArray(body[key]) || body[key].length > maximum || body[key].some((id) => typeof id !== "string" || id.length > 160)) {
        return res.status(400).json({ success: false, message: `Invalid ${key} data` });
      }
      set[key] = [...new Set(body[key])];
    }
  }
  if (body.studyPlan !== undefined) {
    const plan = body.studyPlan;
    if (
      !isPlainObject(plan) ||
      ![15, 30, 45, 60, 90].includes(Number(plan.dailyMinutes)) ||
      ![1, 2, 3, 4, 5, 7].includes(Number(plan.weeklyGoal)) ||
      typeof plan.targetDate !== "string" || !/^\d{0,4}-?\d{0,2}-?\d{0,2}$/.test(plan.targetDate)
    ) {
      return res.status(400).json({ success: false, message: "Invalid study plan" });
    }
    set.studyPlan = {
      dailyMinutes: Number(plan.dailyMinutes),
      weeklyGoal: Number(plan.weeklyGoal),
      targetDate: plan.targetDate
    };
  }

  const user = await User.findByIdAndUpdate(
    req.auth.user._id,
    { $set: set },
    { new: true, runValidators: true }
  );
  return res.json({
    success: true,
    profile: {
      name: user.name,
      email: user.email,
      education: user.education || "",
      studentId: user.studentId || ""
    },
    bookmarks: user.bookmarks || [],
    recentPapers: user.recentPapers || [],
    studyPlan: user.studyPlan
  });
});

router.post("/activity", requireAuth, async (req, res) => {
  const { eventType } = req.body || {};
  if (!activityTypes.has(eventType)) {
    return res.status(400).json({ success: false, message: "Unsupported activity type" });
  }
  const details = safeActivityDetails(req.body.details);
  if (eventType === "warning_recorded" && !["tab_hidden", "fullscreen_exit"].includes(details.reason)) {
    return res.status(400).json({ success: false, message: "Unsupported warning activity" });
  }
  await ActivityEvent.create({
    userId: req.auth.user._id,
    sessionId: req.auth.sessionId,
    eventType,
    details
  });
  return res.status(201).json({ success: true });
});

router.get("/papers/available", async (req, res) => {
  const papers = await PublishedPaper.find({
    $or: [
      { status: "published" },
      { status: "scheduled", scheduledAt: { $lte: new Date() } }
    ]
  }).select("paper paperId").lean();
  return res.json({ success: true, papers: papers.map(({ paper }) => paper) });
});

router.get("/payments/purchases", requireAuth, (req, res) => {
  return res.status(501).json({
    success: false,
    message: "Paid-paper purchase access is not configured on this server"
  });
});

module.exports = router;
