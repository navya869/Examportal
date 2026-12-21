const mongoose = require("mongoose");

const studentSessionSchema = new mongoose.Schema(
  {
    sessionId: {
      type: String,
      required: true,
      unique: true
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    startedAt: {
      type: Date,
      required: true,
      default: Date.now
    },
    lastSeenAt: {
      type: Date,
      required: true,
      default: Date.now
    },
    endedAt: Date,
    exitReason: String
  },
  { timestamps: true }
);

studentSessionSchema.index({ userId: 1, startedAt: -1 });

module.exports = mongoose.model("StudentSession", studentSessionSchema);
