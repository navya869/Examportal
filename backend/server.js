const express = require("express");
const cors = require("cors");
const path = require("path");
const mongoose = require("mongoose");
require("dotenv").config({ path: path.join(__dirname, ".env") });

const connectDB = require("./config/db");
const authRoutes = require("./routes/authRoutes");
const studentRoutes = require("./routes/studentRoutes");
const adminRoutes = require("./routes/adminRoutes");

const app = express();
let databaseConnectionPromise = null;
mongoose.connection.on("disconnected", () => {
  databaseConnectionPromise = null;
});

app.use(cors());
app.use(express.json({ limit: "1mb" }));

async function ensureDatabaseConnection() {
  if (mongoose.connection.readyState === 1) return;
  if (!databaseConnectionPromise) {
    databaseConnectionPromise = connectDB();
  }
  try {
    await databaseConnectionPromise;
  } catch (error) {
    databaseConnectionPromise = null;
    throw error;
  }
}

if (process.env.VERCEL || process.env.NETLIFY) {
  app.use("/api", async (req, res, next) => {
    try {
      await ensureDatabaseConnection();
      next();
    } catch (error) {
      next(error);
    }
  });
}

app.get("/", (req, res) => {
  res.json({ success: true, message: "Exam Portal Backend is running" });
});

app.get("/api/health", (req, res) => {
  const database = mongoose.connection.readyState === 1
    ? "connected"
    : "disconnected";

  res.status(database === "connected" ? 200 : 503).json({
    success: database === "connected",
    message: database === "connected"
      ? "Backend and database are ready"
      : "Database is unavailable",
    database,
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api", studentRoutes);

app.use("/api", (req, res) => {
  res.status(404).json({
    success: false,
    message: "API endpoint not found",
  });
});

app.use("/api", (error, req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }

  const status = Number.isInteger(error.status) ? error.status : 500;
  const databaseUnavailable = status >= 500 && mongoose.connection.readyState !== 1;
  res.status(databaseUnavailable ? 503 : status).json({
    success: false,
    message: status === 400
      ? "Invalid JSON request body"
      : databaseUnavailable
        ? "Database is unavailable. Check the backend database connection and try again."
        : "Unable to complete your request",
  });
});

async function connectWithRetry() {
  try {
    await connectDB();
  } catch (error) {
    console.error(
      `Database connection failed (${error.name || "UnknownError"}); retrying in 10 seconds.`,
    );
    const retryTimer = setTimeout(connectWithRetry, 10000);
    retryTimer.unref();
  }
}

const startServer = async () => {
  try {
    if (!process.env.JWT_SECRET) {
      throw new Error("JWT_SECRET is not configured");
    }

    const port = Number(process.env.PORT || 5000);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error("PORT must be a valid TCP port");
    }

    const server = app.listen(port);
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    console.log(`Server running on port ${port}`);
    void connectWithRetry();
    return server;
  } catch (error) {
    console.error(
      "Server startup failed:",
      error.code || error.message || error.name || "UnknownError",
    );
    throw error;
  }
};

if (require.main === module) {
  startServer().catch(() => {
    process.exitCode = 1;
  });
}

module.exports = app;