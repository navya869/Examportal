const assert = require("node:assert/strict");
const { after, before, beforeEach, test } = require("node:test");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const nodemailer = require("nodemailer");
const ActivityEvent = require("../models/ActivityEvent");
const StudentSession = require("../models/StudentSession");
const User = require("../models/user");
const { app } = require("../server");

const userId = "507f1f77bcf86cd799439011";
let savedUser;
let server;
let baseUrl;
let sentResetMail;
let resetMailCount;
const originalFindOne = User.findOne;
const originalCreate = User.create;
const originalFindOneAndUpdate = User.findOneAndUpdate;
const originalUpdateOne = User.updateOne;
const originalSessionCreate = StudentSession.create;
const originalSessionFindOneAndUpdate = StudentSession.findOneAndUpdate;
const originalActivityCreate = ActivityEvent.create;
const originalCreateTransport = nodemailer.createTransport;
let createdSessions;
let createdActivity;

before(async () => {
  User.findOne = ({ email }) => {
    const result = savedUser?.email === email ? savedUser : null;
    return {
      select: async () => result,
      then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
    };
  };
  User.create = async (data) => {
    savedUser = {
      ...data,
      _id: { toString: () => userId },
      isActive: true,
    };
    return savedUser;
  };
  User.findOneAndUpdate = async (filter, update) => {
    if (!savedUser) return null;
    if (filter._id && savedUser._id.toString() !== filter._id.toString()) return null;
    if (
      filter.passwordResetTokenHash &&
      savedUser.passwordResetTokenHash !== filter.passwordResetTokenHash
    ) {
      return null;
    }
    if (
      filter.passwordResetExpiresAt?.$gt &&
      savedUser.passwordResetExpiresAt <= filter.passwordResetExpiresAt.$gt
    ) {
      return null;
    }
    if (filter.isActive && !savedUser.isActive) return null;
    if (filter.$or && savedUser.passwordResetRequestedAt) {
      const cooldownCutoff = filter.$or.find(
        (condition) => condition.passwordResetRequestedAt?.$lte,
      )?.passwordResetRequestedAt.$lte;
      if (!cooldownCutoff || savedUser.passwordResetRequestedAt > cooldownCutoff) return null;
    }

    Object.assign(savedUser, update.$set || {});
    Object.keys(update.$unset || {}).forEach((key) => delete savedUser[key]);
    return savedUser;
  };
  User.updateOne = async (filter, update) => {
    if (savedUser?._id.toString() === filter._id.toString()) {
      Object.keys(update.$unset || {}).forEach((key) => delete savedUser[key]);
    }
    return { acknowledged: true };
  };
  StudentSession.create = async (data) => {
    createdSessions.push(data);
    return data;
  };
  StudentSession.findOneAndUpdate = async (filter, update) => {
    const session = createdSessions.find((item) => item.sessionId === filter.sessionId);
    if (!session) return null;
    Object.assign(session, update.$set || {});
    return session;
  };
  ActivityEvent.create = async (data) => {
    createdActivity.push(data);
    return data;
  };
  nodemailer.createTransport = () => ({
    sendMail: async (message) => {
      sentResetMail = message;
      resetMailCount += 1;
    },
  });

  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

beforeEach(() => {
  savedUser = null;
  sentResetMail = null;
  resetMailCount = 0;
  createdSessions = [];
  createdActivity = [];
});

after(() => {
  User.findOne = originalFindOne;
  User.create = originalCreate;
  User.findOneAndUpdate = originalFindOneAndUpdate;
  User.updateOne = originalUpdateOne;
  StudentSession.create = originalSessionCreate;
  StudentSession.findOneAndUpdate = originalSessionFindOneAndUpdate;
  ActivityEvent.create = originalActivityCreate;
  nodemailer.createTransport = originalCreateTransport;
  server.close();
});

test("registration and login return JSON and keep the JWT in an HttpOnly cookie", async () => {
  const registration = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "  Exam Student ",
      email: " STUDENT@example.com ",
      password: "correct horse battery",
    }),
  });
  const registrationBody = await registration.json();

  assert.equal(registration.status, 201);
  assert.equal(registrationBody.success, true);
  assert.equal(registrationBody.user.name, "Exam Student");
  assert.equal(registrationBody.user.email, "student@example.com");
  assert.equal(savedUser.password === "correct horse battery", false);
  assert.equal(await bcrypt.compare("correct horse battery", savedUser.password), true);

  const duplicate = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Exam Student",
      email: "student@example.com",
      password: "correct horse battery",
    }),
  });
  assert.equal(duplicate.status, 409);
  assert.equal((await duplicate.json()).success, false);

  const login = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "STUDENT@example.com",
      password: "correct horse battery",
    }),
  });
  const loginBody = await login.json();
  const setCookie = login.headers.get("set-cookie");
  const token = setCookie.split(";")[0].slice("examportal_token=".length);

  assert.equal(login.status, 200);
  assert.equal(loginBody.success, true);
  assert.equal(loginBody.user.id, userId);
  assert.equal("token" in loginBody, false);
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Lax/i);
  const claims = jwt.verify(token, process.env.JWT_SECRET);
  assert.equal(claims.sub, userId);
  assert.equal(typeof claims.sid, "string");
  assert.equal(createdSessions.length, 1);
  assert.equal(createdSessions[0].sessionId, claims.sid);
  assert.equal(createdActivity[0].eventType, "login");

  const logout = await fetch(`${baseUrl}/api/auth/logout`, {
    method: "POST",
    headers: { Cookie: `examportal_token=${token}` },
  });
  assert.equal(logout.status, 200);
  assert.equal((await logout.json()).success, true);
  assert.match(logout.headers.get("set-cookie"), /examportal_token=/);
  assert.ok(createdSessions[0].endedAt instanceof Date);
  assert.equal(createdActivity[1].eventType, "logout");
});

test("invalid registration input returns a consistent JSON error", async () => {
  const response = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: {}, email: "student@example.com", password: "password" }),
  });
  const body = await response.json();

  assert.equal(response.status, 400);
  assert.equal(body.success, false);
  assert.equal(typeof body.message, "string");
});

test("password reset emails an expiring one-time link and updates the password", async () => {
  const mailSettings = {
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_PORT: process.env.SMTP_PORT,
    SMTP_USERNAME: process.env.SMTP_USERNAME,
    SMTP_PASSWORD: process.env.SMTP_PASSWORD,
    SMTP_FROM_EMAIL: process.env.SMTP_FROM_EMAIL,
    PUBLIC_BASE_URL: process.env.PUBLIC_BASE_URL,
  };
  Object.assign(process.env, {
    SMTP_HOST: "smtp.test.invalid",
    SMTP_PORT: "587",
    SMTP_USERNAME: "mailer",
    SMTP_PASSWORD: "test-password",
    SMTP_FROM_EMAIL: "Exam Portal <no-reply@example.test>",
    PUBLIC_BASE_URL: "http://127.0.0.1:5173",
  });

  try {
    savedUser = {
      _id: { toString: () => userId },
      name: "Exam Student",
      email: "student@example.com",
      password: await bcrypt.hash("old password here", 12),
      role: "student",
      isActive: true,
    };

    const request = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "STUDENT@example.com" }),
    });
    const requestBody = await request.json();
    const resetUrl = new URL(sentResetMail.text.match(/https?:\/\/\S+/)[0]);
    const resetToken = resetUrl.searchParams.get("reset_token");

    assert.equal(request.status, 200);
    assert.equal(requestBody.success, true);
    assert.match(requestBody.message, /If an account exists/);
    assert.equal("resetToken" in requestBody, false);
    assert.equal(resetUrl.origin, "http://127.0.0.1:5173");
    assert.equal(savedUser.passwordResetTokenHash.length, 64);
    assert.notEqual(savedUser.passwordResetTokenHash, resetToken);

    const repeatedRequest = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "student@example.com" }),
    });
    assert.equal(repeatedRequest.status, 200);
    assert.equal(resetMailCount, 1);

    const reset = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        resetToken,
        password: "new secure password",
        confirmation: "new secure password",
      }),
    });
    assert.equal(reset.status, 200);
    assert.equal((await reset.json()).success, true);
    assert.equal(await bcrypt.compare("new secure password", savedUser.password), true);
    assert.equal(savedUser.passwordResetTokenHash, undefined);

    const reused = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        resetToken,
        password: "another secure password",
        confirmation: "another secure password",
      }),
    });
    assert.equal(reused.status, 400);
    assert.equal((await reused.json()).success, false);
  } finally {
    Object.entries(mailSettings).forEach(([key, value]) => {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    });
  }
});

test("password recovery reports unavailable when SMTP is not configured", async () => {
  const keys = [
    "SMTP_HOST",
    "SMTP_PORT",
    "SMTP_USERNAME",
    "SMTP_PASSWORD",
    "SMTP_FROM_EMAIL",
    "PUBLIC_BASE_URL",
  ];
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  keys.forEach((key) => delete process.env[key]);

  try {
    const response = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "student@example.com" }),
    });
    const body = await response.json();

    assert.equal(response.status, 503);
    assert.equal(body.success, false);
  } finally {
    Object.entries(previous).forEach(([key, value]) => {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    });
  }
});
