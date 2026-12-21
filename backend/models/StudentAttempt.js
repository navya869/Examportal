const mongoose = require("mongoose");

const studentAttemptSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    attemptId: {
      type: String,
      required: true
    },
    paperId: {
      type: String,
      required: true
    },
    paperTitle: {
      type: String,
      required: true
    },
    accessType: {
      type: String,
      enum: ["free", "paid"],
      default: "free"
    },
    status: {
      type: String,
      enum: ["in_progress", "submitted"],
      required: true
    },
    startedAt: {
      type: Date,
      required: true
    },
    expiresAt: Date,
    submittedAt: Date,
    submissionReason: String,
    answers: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    reviewed: {
      type: [String],
      default: []
    },
    warnings: {
      type: [mongoose.Schema.Types.Mixed],
      default: []
    },
    warningCount: {
      type: Number,
      default: 0
    },
    fullscreenEntered: {
      type: Boolean,
      default: false
    },
    result: mongoose.Schema.Types.Mixed,
    score: Number,
    maximumScore: Number,
    percentage: Number,
    accuracy: Number,
    correctCount: Number,
    incorrectCount: Number,
    unansweredCount: Number,
    mistakes: {
      type: [mongoose.Schema.Types.Mixed],
      default: []
    }
  },
  { timestamps: true }
);

studentAttemptSchema.index({ userId: 1, attemptId: 1 }, { unique: true });
studentAttemptSchema.index({ userId: 1, submittedAt: -1 });

module.exports = mongoose.model("StudentAttempt", studentAttemptSchema);
