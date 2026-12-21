import { useState } from "react";
import "./auth.css";

const API_URL = "/api/auth";

export default function AuthGate({
  onAuthenticated,
  onBack = () => {},
  requiredRole = "student",
}) {
  const [resetToken] = useState(
    () => new URLSearchParams(window.location.search).get("reset_token") || "",
  );
  const [mode, setMode] = useState(resetToken ? "reset" : "login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const isAdmin = requiredRole === "admin";
  const isRegister = mode === "register";
  const isForgot = mode === "forgot";
  const isReset = mode === "reset";
  const needsPassword = mode === "login" || isRegister || isReset;

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setNotice("");

    if ((isRegister || isReset) && password.length < 8) {
      setError("Use a password with at least 8 characters.");
      return;
    }

    if ((isRegister || isReset) && password !== confirmation) {
      setError("Those passwords don’t match yet.");
      return;
    }

    if (isReset && !resetToken) {
      setError("This reset link is missing its token. Request a new link.");
      return;
    }

    setBusy(true);

    try {
      const endpoint = isRegister
        ? `${API_URL}/register`
        : isForgot
          ? `${API_URL}/forgot-password`
          : isReset
            ? `${API_URL}/reset-password`
            : `${API_URL}/login`;
      const body = isRegister
        ? { name: name.trim(), email: email.trim(), password }
        : isForgot
          ? { email: email.trim() }
          : isReset
            ? { resetToken, password, confirmation }
            : { email: email.trim(), password };

      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      let payload;
      try {
        payload = await response.json();
      } catch {
        throw new Error(
          "The server returned an invalid response. Check that the backend is running.",
        );
      }

      if (!response.ok) {
        throw new Error(payload.message || "Unable to complete your request.");
      }

      if (isForgot) {
        setNotice(payload.message);
        return;
      }

      if (isReset) {
        window.history.replaceState(
          {},
          "",
          `${window.location.pathname}${window.location.hash}`,
        );
        setMode("login");
        setPassword("");
        setConfirmation("");
        setNotice(payload.message || "Password reset. Please sign in.");
        return;
      }

      if (isRegister) {
        setNotice("You’re registered. Sign in to continue.");
        setMode("login");
        setPassword("");
        setConfirmation("");
        return;
      }

      if (!payload.user) {
        throw new Error("Login response is missing the user.");
      }

      if (requiredRole && payload.user.role !== requiredRole) {
        const logoutResponse = await fetch(`${API_URL}/logout`, { method: "POST" });
        if (!logoutResponse.ok) {
          throw new Error("The account role is not permitted here, and sign-out did not complete.");
        }
        throw new Error(
          `This account does not have the required ${requiredRole} role.`,
        );
      }

      localStorage.removeItem("token");
      localStorage.removeItem("user");
      onAuthenticated?.(payload.user);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Something went wrong. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  function changeMode(nextMode) {
    setMode(nextMode);
    setError("");
    setNotice("");
    setPassword("");
    setConfirmation("");
    setShowPassword(false);
  }

  const heading = isRegister
    ? "Create your account"
    : isForgot
      ? "Find your way back"
      : isReset
        ? "Choose a new password"
        : isAdmin
          ? "Administrator sign in"
          : "Welcome back";

  const subtitle = isRegister
    ? "A little practice today can make tomorrow feel easier."
    : isForgot
      ? "Enter your email and we’ll send a secure reset link if it’s registered."
      : isReset
        ? "Choose a strong password you haven’t used here before."
        : isAdmin
          ? "Sign in to manage learners and keep the portal moving."
          : "Sign in to pick up where your progress left off.";

  const submitLabel = busy
    ? "One moment…"
    : isRegister
      ? "Create my account"
      : isForgot
        ? "Send reset link"
        : isReset
          ? "Save new password"
          : isAdmin
            ? "Enter dashboard"
            : "Sign in";

  return (
    <main className="auth-page">
      <section className="auth-showcase" aria-label="Exam Portal introduction">
        <span className="auth-orbit auth-orbit-one" aria-hidden="true" />
        <span className="auth-orbit auth-orbit-two" aria-hidden="true" />
        <span className="auth-glow auth-glow-one" aria-hidden="true" />
        <span className="auth-glow auth-glow-two" aria-hidden="true" />

        <button
          className="auth-back auth-back-light"
          type="button"
          onClick={onBack}
        >
          <span aria-hidden="true">←</span> Back to the portal
        </button>

        <div className="auth-showcase-content">
          <a className="auth-brand" href="/" aria-label="Exam Portal home">
            <span className="auth-brand-icon" aria-hidden="true">
              <svg viewBox="0 0 32 32" fill="none">
                <path className="auth-book-left" d="M4.5 8.5c4.3-1.6 8.1-1 11.5 1.5v15c-3.4-2.5-7.2-3.1-11.5-1.5z" />
                <path className="auth-book-right" d="M16 10c3.4-2.5 7.2-3.1 11.5-1.5v15C23.2 21 19.4 21.5 16 24z" />
                <path className="auth-book-spine" d="M16 10v14" />
                <path className="auth-book-spark" d="m23 3 .8 2.2L26 6l-2.2.8L23 9l-.8-2.2L20 6l2.2-.8z" />
              </svg>
            </span>
            <span>exam<span className="auth-brand-accent">portal</span></span>
          </a>

          <span className="auth-kicker"><i /> {isAdmin ? "THE CONTROL ROOM" : "YOUR NEXT CHAPTER"}</span>
          <h1>
            Small steps.<br />
            <em>Big confidence.</em>
          </h1>
          <p>
            A calmer place to prepare, practice and see just how far you’ve
            come.
          </p>

          <div className="auth-showcase-card">
            <div className="auth-showcase-card-top">
              <span className="auth-card-icon" aria-hidden="true">✦</span>
              <span className="auth-card-live"><i /> YOUR LEARNING SPACE</span>
            </div>
            <strong>Progress is built one answer at a time.</strong>
            <div className="auth-card-progress" aria-hidden="true">
              <span />
            </div>
            <div className="auth-card-bottom">
              <span>Show up. Try again. Grow.</span>
              <span>01 — ∞</span>
            </div>
          </div>

          <div className="auth-social-proof">
            <span className="auth-avatar-stack" aria-hidden="true">
              <i>✦</i><i>✓</i><i>+</i>
            </span>
            <span>Every focused session moves you forward.</span>
          </div>
        </div>
        <span className="auth-showcase-footnote">LEARN AT YOUR OWN PACE · EXAM PORTAL</span>
      </section>

      <section className="auth-panel">
        <div className="auth-form-wrap">
          <button
            className="auth-back auth-back-panel"
            type="button"
            onClick={onBack}
          >
            <span aria-hidden="true">←</span> Back
          </button>

          <span className="auth-form-kicker">
            <span className="auth-shield" aria-hidden="true">✳</span>
            {isAdmin ? "ADMINISTRATOR ACCESS" : "A GOOD PLACE TO BEGIN"}
          </span>
          <h2>{heading}</h2>
          <p className="auth-subtitle">{subtitle}</p>

          {!isAdmin && (mode === "login" || isRegister) && (
            <div className="auth-mode-switch" role="tablist" aria-label="Account action">
              <button
                type="button"
                role="tab"
                aria-selected={mode === "login"}
                className={mode === "login" ? "auth-mode-active" : ""}
                onClick={() => changeMode("login")}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={isRegister}
                className={isRegister ? "auth-mode-active" : ""}
                onClick={() => changeMode("register")}
              >
                Create account
              </button>
            </div>
          )}

          <form className="auth-form" onSubmit={handleSubmit} aria-busy={busy}>
            {isRegister && (
              <label className="auth-field" htmlFor="auth-name">
                Full name
                <input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  placeholder="Your name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                />
              </label>
            )}

            {(mode === "login" || isRegister || isForgot) && (
              <label className="auth-field" htmlFor="auth-email">
                Email address
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
              </label>
            )}

            {needsPassword && (
              <label className="auth-field" htmlFor="auth-password">
                {isReset ? "New password" : "Password"}
                <span className="auth-password-wrap">
                  <input
                    id="auth-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete={
                      isReset
                        ? "new-password"
                        : isRegister
                          ? "new-password"
                          : "current-password"
                    }
                    placeholder={isReset ? "At least 8 characters" : "Enter your password"}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    minLength={8}
                    required
                  />
                  <button
                    className="auth-password-toggle"
                    type="button"
                    onClick={() => setShowPassword((visible) => !visible)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </span>
              </label>
            )}

            {(isRegister || isReset) && (
              <label className="auth-field" htmlFor="auth-confirmation">
                Confirm password
                <input
                  id="auth-confirmation"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="Type it once more"
                  value={confirmation}
                  onChange={(event) => setConfirmation(event.target.value)}
                  minLength={8}
                  required
                />
              </label>
            )}

            {mode === "login" && (
              <button
                className="auth-forgot-link"
                type="button"
                onClick={() => changeMode("forgot")}
              >
                Forgot password?
              </button>
            )}

            {error && <p className="auth-error" role="alert">{error}</p>}
            {notice && <p className="auth-success" role="status">{notice}</p>}

            <button className="auth-submit" type="submit" disabled={busy}>
              <span>{submitLabel}</span>
              <span className="auth-submit-arrow" aria-hidden="true">↗</span>
            </button>
          </form>

          <p className="auth-switch-copy">
            {isForgot || isReset ? (
              <>
                Remembered it?{" "}
                <button type="button" onClick={() => changeMode("login")}>
                  Back to sign in
                </button>
              </>
            ) : isRegister ? (
              <>
                Already have an account?{" "}
                <button type="button" onClick={() => changeMode("login")}>
                  Sign in
                </button>
              </>
            ) : (
              <>
                {isAdmin ? "Not an administrator?" : "New to Exam Portal?"}{" "}
                {isAdmin ? (
                  <button type="button" onClick={onBack}>Return to the portal</button>
                ) : (
                  <button type="button" onClick={() => changeMode("register")}>
                    Create an account
                  </button>
                )}
              </>
            )}
          </p>

          <p className="auth-privacy-note">
            Your account is protected. We’ll never ask you to share your
            password with anyone.
          </p>
        </div>
      </section>
    </main>
  );
}
