const mongoose = require("mongoose");

const activityEventSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    sessionId: {
      type: String,
      default: null
    },
    eventType: {
      type: String,
      required: true,
      enum: [
        "login",
        "logout",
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
        "study_plan_updated",
        "admin_paper_saved"
      ]
    },
    occurredAt: {
      type: Date,
      default: Date.now,
      index: true
    },
    details: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    }
  },
  { timestamps: true }
);

activityEventSchema.index({ userId: 1, occurredAt: -1 });

module.exports = mongoose.model("ActivityEvent", activityEventSchema);
