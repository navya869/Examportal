const User = require("../models/user");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const nodemailer = require("nodemailer");
const ActivityEvent = require("../models/ActivityEvent");
const StudentSession = require("../models/StudentSession");
const { readCookie } = require("../middleware/requireAuth");

const cookieName = "examportal_token";
const tokenLifetimeMs = 24 * 60 * 60 * 1000;
const resetTokenLifetimeMs = 60 * 60 * 1000;
const resetRequestCooldownMs = 60 * 1000;
const genericResetMessage = "If an account exists for that email, a reset link will be sent.";

const authCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/",
  maxAge: tokenLifetimeMs,
};

function sendError(res, status, message) {
  return res.status(status).json({ success: false, message });
}

function sendServerError(res, message) {
  if (mongoose.connection.readyState !== 1) {
    return sendError(
      res,
      503,
      "Database is unavailable. Check the backend database connection and try again.",
    );
  }
  return sendError(res, 500, message);
}

function getMailConfiguration() {
  const requiredKeys = [
    "SMTP_HOST",
    "SMTP_PORT",
    "SMTP_USERNAME",
    "SMTP_PASSWORD",
    "SMTP_FROM_EMAIL",
    "PUBLIC_BASE_URL",
  ];

  if (requiredKeys.some((key) => !process.env[key])) {
    return null;
  }

  const port = Number(process.env.SMTP_PORT);
  const publicUrl = new URL(process.env.PUBLIC_BASE_URL);
  if (
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    !["http:", "https:"].includes(publicUrl.protocol) ||
    publicUrl.username ||
    publicUrl.password ||
    (process.env.NODE_ENV === "production" && publicUrl.protocol !== "https:")
  ) {
    return null;
  }

  return {
    from: process.env.SMTP_FROM_EMAIL,
    publicUrl,
    transporter: nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: {
        user: process.env.SMTP_USERNAME,
        pass: process.env.SMTP_PASSWORD,
      },
    }),
  };
}

exports.register = async (req, res) => {
  try {
    const { name, email, password } = req.body || {};

    if (
      typeof name !== "string" ||
      typeof email !== "string" ||
      typeof password !== "string" ||
      !name.trim() ||
      !email.trim() ||
      !password
    ) {
      return sendError(res, 400, "Name, email, and password are required");
    }

    if (password.length < 8) {
      return sendError(res, 400, "Password must be at least 8 characters");
    }

    if (Buffer.byteLength(password, "utf8") > 72) {
      return sendError(res, 400, "Password must be 72 bytes or fewer");
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existingUser = await User.findOne({
      email: normalizedEmail,
    });

    if (existingUser) {
      return sendError(res, 409, "Email already registered");
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      password: hashedPassword,
      role: "student",
    });

    return res.status(201).json({
      success: true,
      message: "Registration successful",
      user: {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    if (error.code === 11000) {
      return sendError(res, 409, "Email already registered");
    }
    console.error("Registration failed:", error.name || "UnknownError");
    return sendServerError(res, "Registration failed");
  }
};

exports.login = async (req, res) => {
  try {
    const { email, password } = req.body || {};

    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      !email.trim() ||
      !password
    ) {
      return sendError(res, 400, "Email and password are required");
    }

    const user = await User.findOne({
      email: email.trim().toLowerCase(),
    }).select("+password");

    if (!user || !user.isActive) {
      return sendError(res, 401, "Invalid email or password");
    }

    const isMatch = await bcrypt.compare(password, user.password);

    if (!isMatch) {
      return sendError(res, 401, "Invalid email or password");
    }

    const sessionId = crypto.randomUUID();
    const now = new Date();
    await StudentSession.create({
      sessionId,
      userId: user._id,
      startedAt: now,
      lastSeenAt: now,
    });
    await ActivityEvent.create({
      userId: user._id,
      sessionId,
      eventType: "login",
    });

    const token = jwt.sign(
      {
        sub: user._id.toString(),
        role: user.role,
        sid: sessionId,
      },
      process.env.JWT_SECRET,
      { expiresIn: "1d" },
    );

    return res
      .cookie(cookieName, token, authCookieOptions)
      .json({
        success: true,
        message: "Login successful",
        user: {
          id: user._id.toString(),
          name: user.name,
          email: user.email,
          role: user.role,
        },
      });
  } catch (error) {
    console.error("Login failed:", error.name || "UnknownError");
    return sendServerError(res, "Login failed");
  }
};

exports.logout = async (req, res) => {
  const token = readCookie(req, cookieName);
  if (token) {
    try {
      const claims = jwt.verify(token, process.env.JWT_SECRET);
      if (claims.sid) {
        const now = new Date();
        const session = await StudentSession.findOneAndUpdate(
          { sessionId: claims.sid, userId: claims.sub, endedAt: null },
          { $set: { endedAt: now, lastSeenAt: now, exitReason: "logout" } },
          { new: true },
        );
        if (session) {
          await ActivityEvent.create({
            userId: claims.sub,
            sessionId: claims.sid,
            eventType: "logout",
          });
        }
      }
    } catch (error) {
      if (error.name !== "JsonWebTokenError" && error.name !== "TokenExpiredError") {
        throw error;
      }
    }
  }

  return res.clearCookie(cookieName, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
    })
    .json({ success: true, message: "Logout successful" });
};

exports.forgotPassword = async (req, res) => {
  try {
    const { email } = req.body || {};
    if (typeof email !== "string" || !email.trim()) {
      return sendError(res, 400, "A valid email address is required");
    }

    const mailConfiguration = getMailConfiguration();
    if (!mailConfiguration) {
      return sendError(res, 503, "Password recovery is temporarily unavailable");
    }

    const user = await User.findOne({
      email: email.trim().toLowerCase(),
      isActive: true,
    });

    if (!user) {
      return res.json({ success: true, message: genericResetMessage });
    }

    const now = new Date();
    const resetToken = crypto.randomBytes(32).toString("hex");
    const resetTokenHash = crypto.createHash("sha256").update(resetToken).digest("hex");
    const cooldownCutoff = new Date(now.getTime() - resetRequestCooldownMs);
    const updatedUser = await User.findOneAndUpdate(
      {
        _id: user._id,
        isActive: true,
        $or: [
          { passwordResetRequestedAt: { $exists: false } },
          { passwordResetRequestedAt: { $lte: cooldownCutoff } },
        ],
      },
      {
        $set: {
          passwordResetTokenHash: resetTokenHash,
          passwordResetExpiresAt: new Date(now.getTime() + resetTokenLifetimeMs),
          passwordResetRequestedAt: now,
        },
      },
      { new: true },
    );

    if (!updatedUser) {
      return res.json({ success: true, message: genericResetMessage });
    }

    const resetUrl = new URL("/", mailConfiguration.publicUrl);
    resetUrl.searchParams.set("reset_token", resetToken);

    try {
      await mailConfiguration.transporter.sendMail({
        from: mailConfiguration.from,
        to: user.email,
        subject: "Reset your Exam Portal password",
        text: `Use this link within one hour to reset your password: ${resetUrl.toString()}`,
        html: `<p>Use this link within one hour to reset your Exam Portal password:</p><p><a href="${resetUrl.toString()}">Reset password</a></p><p>If you did not request this, you can ignore this email.</p>`,
      });
    } catch (error) {
      await User.updateOne(
        { _id: user._id, passwordResetTokenHash: resetTokenHash },
        {
          $unset: {
            passwordResetTokenHash: 1,
            passwordResetExpiresAt: 1,
            passwordResetRequestedAt: 1,
          },
        },
      );
      throw error;
    }

    return res.json({ success: true, message: genericResetMessage });
  } catch (error) {
    console.error("Password reset request failed:", error.name || "UnknownError");
    return sendError(res, 503, "Password recovery is temporarily unavailable");
  }
};

exports.resetPassword = async (req, res) => {
  try {
    const { resetToken, password, confirmation } = req.body || {};
    if (
      typeof resetToken !== "string" ||
      !/^[a-f0-9]{64}$/i.test(resetToken) ||
      typeof password !== "string" ||
      typeof confirmation !== "string"
    ) {
      return sendError(res, 400, "This password reset link is invalid or expired");
    }

    if (password.length < 8 || Buffer.byteLength(password, "utf8") > 72) {
      return sendError(res, 400, "Password must be 8 to 72 bytes long");
    }

    if (password !== confirmation) {
      return sendError(res, 400, "Passwords do not match");
    }

    const resetTokenHash = crypto.createHash("sha256").update(resetToken).digest("hex");
    const now = new Date();
    const hashedPassword = await bcrypt.hash(password, 12);
    const user = await User.findOneAndUpdate(
      {
        passwordResetTokenHash: resetTokenHash,
        passwordResetExpiresAt: { $gt: now },
        isActive: true,
      },
      {
        $set: { password: hashedPassword },
        $unset: {
          passwordResetTokenHash: 1,
          passwordResetExpiresAt: 1,
          passwordResetRequestedAt: 1,
        },
      },
      { new: true },
    );

    if (!user) {
      return sendError(res, 400, "This password reset link is invalid or expired");
    }

    return res
      .clearCookie(cookieName, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
      })
      .json({ success: true, message: "Password reset successful. Please sign in." });
  } catch (error) {
    console.error("Password reset failed:", error.name || "UnknownError");
    return sendServerError(res, "Unable to reset the password");
  }
};