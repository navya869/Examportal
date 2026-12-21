const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true
    },
    password: {
      type: String,
      required: true,
      select: false
    },
    passwordResetTokenHash: {
      type: String,
      select: false
    },
    passwordResetExpiresAt: {
      type: Date,
      select: false
    },
    passwordResetRequestedAt: {
      type: Date,
      select: false
    },
    education: {
      type: String,
      default: ""
    },
    studentId: {
      type: String,
      default: ""
    },
    bookmarks: {
      type: [String],
      default: []
    },
    recentPapers: {
      type: [String],
      default: []
    },
    studyPlan: {
      dailyMinutes: { type: Number, default: 30 },
      weeklyGoal: { type: Number, default: 3 },
      targetDate: { type: String, default: "" }
    },
    role: {
      type: String,
      enum: ["student", "admin"],
      default: "student"
    },
    isActive: {
      type: Boolean,
      default: true
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model("User", userSchema);