const jwt = require("jsonwebtoken");
const User = require("../models/user");
const StudentSession = require("../models/StudentSession");

function readCookie(request, name) {
  const cookies = request.headers.cookie || "";
  const prefix = `${name}=`;
  const entry = cookies.split(";").map((part) => part.trim()).find((part) => part.startsWith(prefix));
  if (!entry) return null;
  try {
    return decodeURIComponent(entry.slice(prefix.length));
  } catch {
    return null;
  }
}

async function requireAuth(req, res, next) {
  const token = readCookie(req, "examportal_token");
  if (!token) {
    return res.status(401).json({ success: false, message: "Sign in to continue" });
  }

  try {
    const claims = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(claims.sub);
    if (!user || !user.isActive) {
      return res.status(401).json({ success: false, message: "Sign in to continue" });
    }

    if (claims.sid) {
      const session = await StudentSession.findOne({
        sessionId: claims.sid,
        userId: user._id,
        endedAt: null
      });
      if (!session) {
        return res.status(401).json({ success: false, message: "This session has ended. Sign in again." });
      }
    }

    req.auth = { user, sessionId: claims.sid || null };
    return next();
  } catch (error) {
    if (error.name === "JsonWebTokenError" || error.name === "TokenExpiredError") {
      return res.status(401).json({ success: false, message: "Sign in to continue" });
    }
    return next(error);
  }
}

function requireAdmin(req, res, next) {
  if (req.auth?.user.role !== "admin") {
    return res.status(403).json({ success: false, message: "Administrator access required" });
  }
  return next();
}

module.exports = { requireAuth, requireAdmin, readCookie };
