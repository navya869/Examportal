const mongoose = require("mongoose");

const publishedPaperSchema = new mongoose.Schema(
  {
    paperId: {
      type: String,
      required: true,
      unique: true
    },
    paper: {
      type: mongoose.Schema.Types.Mixed,
      required: true
    },
    status: {
      type: String,
      enum: ["draft", "published", "scheduled"],
      required: true,
      default: "draft"
    },
    scheduledAt: Date,
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model("PublishedPaper", publishedPaperSchema);
