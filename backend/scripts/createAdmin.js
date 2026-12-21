const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const User = require("../models/user");

class SetupError extends Error {}

function prompt(question, { hidden = false } = {}) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    return Promise.reject(new SetupError("Run this command in an interactive terminal."));
  }

  return new Promise((resolve, reject) => {
    let value = "";
    const finish = (error) => {
      process.stdin.removeListener("keypress", onKeypress);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdout.write("\n");
      if (error) reject(error);
      else resolve(value);
    };

    const onKeypress = (character, key) => {
      if (key?.ctrl && key.name === "c") {
        finish(new SetupError("Admin setup cancelled."));
      } else if (key?.name === "return") {
        finish();
      } else if (key?.name === "backspace") {
        if (value.length > 0) {
          value = value.slice(0, -1);
          process.stdout.write("\b \b");
        }
      } else if (character && !key?.ctrl && !key?.meta) {
        value += character;
        process.stdout.write(hidden ? "*" : character);
      }
    };

    process.stdout.write(question);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on("keypress", onKeypress);
  });
}

async function createAdmin() {
  if (!process.env.MONGODB_URI) {
    throw new SetupError("MONGODB_URI is not configured in backend/.env.");
  }

  const email = (await prompt("Admin email: ")).trim().toLowerCase();
  if (!email || !email.includes("@")) {
    throw new SetupError("Enter a valid email address.");
  }

  await mongoose.connect(process.env.MONGODB_URI);

  const existingUser = await User.findOne({ email });

  if (existingUser) {
    if (!existingUser.isActive) {
      throw new SetupError("This account is inactive and was not promoted.");
    }

    const confirmation = (
      await prompt("Promote this existing account? Type yes to confirm: ")
    ).trim().toLowerCase();
    if (confirmation !== "yes") {
      throw new SetupError("Admin setup cancelled.");
    }

    existingUser.role = "admin";
    await existingUser.save();
    console.log("Admin account promoted. Sign in with its existing password.");
  } else {
    const name = (await prompt("Admin name: ")).trim();
    const password = await prompt("Admin password (hidden): ", { hidden: true });
    const passwordConfirmation = await prompt("Confirm password (hidden): ", { hidden: true });

    if (!name) {
      throw new SetupError("Enter an admin name.");
    }

    if (password.length < 12 || Buffer.byteLength(password, "utf8") > 72) {
      throw new SetupError("Password must be at least 12 characters and no more than 72 bytes.");
    }

    if (password !== passwordConfirmation) {
      throw new SetupError("Passwords do not match.");
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    await User.create({
      name,
      email,
      password: hashedPassword,
      role: "admin",
      isActive: true,
    });
    console.log("Admin account created.");
  }
}

async function main() {
  try {
    await createAdmin();
  } catch (error) {
    if (error instanceof SetupError) {
      console.error(error.message);
    } else {
      console.error("Admin setup failed:", error.name || "UnknownError");
    }
    process.exitCode = 1;
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }
}

process.stdin.setEncoding("utf8");
require("node:readline").emitKeypressEvents(process.stdin);
main();
