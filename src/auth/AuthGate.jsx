import { useCallback, useEffect, useState } from 'react'
import './auth.css'

function responseMessage(payload, fallback) {
  if (typeof payload?.detail === 'string') return payload.detail
  if (Array.isArray(payload?.detail)) return payload.detail.map((item) => item.msg).join(' ')
  return fallback
}

function BrandMark() {
  return (
    <span className="auth-brand" aria-label="Exam Portal">
      <span className="auth-brand-icon" aria-hidden="true">
        <svg viewBox="0 0 32 32" fill="none">
          <path className="auth-book-left" d="M5.5 8.5c4.1-1.8 7.6-1.4 10.5 1v15c-2.9-2.4-6.4-2.8-10.5-1z" />
          <path className="auth-book-right" d="M16 9.5c2.9-2.4 6.4-2.8 10.5-1v15c-4.1-1.8-7.6-2.8-10.5 1z" />
          <path className="auth-book-spine" d="M16 9.5v15" />
          <path className="auth-book-spark" d="m23 3 .8 2.2L26 6l-2.2.8L23 9l-.8-2.2L20 6l2.2-.8z" />
        </svg>
      </span>
      <span>exam<span className="auth-brand-accent">portal</span></span>
    </span>
  )
}

function EyeIcon({ visible }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M2.5 12s3.2-6 9.5-6 9.5 6 9.5 6-3.2 6-9.5 6-9.5-6-9.5-6Z" />
      <circle cx="12" cy="12" r="2.5" />
      {!visible && <path d="m4 4 16 16" />}
    </svg>
  )
}

export default function AuthGate({ intent, onAuthenticated, onBack, requiredRole }) {
  const [mode, setMode] = useState('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [registrationCode, setRegistrationCode] = useState('')
  const [passwordVisible, setPasswordVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const acceptUser = useCallback((user) => {
    if (requiredRole && user?.role !== requiredRole) {
      setError('Administrator access is limited to the configured admin account. Sign in with an admin account to continue.')
      return
    }
    onAuthenticated(user)
  }, [onAuthenticated, requiredRole])

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    const timeoutId = window.setTimeout(() => controller.abort(), 8000)

    fetch('/api/auth/me', { signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json()
        if (!response.ok) throw new Error(responseMessage(payload, 'Could not verify your session.'))
        return payload.user || null
      })
      .then((user) => {
        if (!active) return
        if (user) acceptUser(user)
      })
      .catch((requestError) => {
        if (active) {
          setError(requestError.name === 'AbortError'
            ? 'Session check timed out. You can still sign in.'
            : 'We could not reach the account service. Check that the backend is running, then try again.')
        }
      })
      .finally(() => window.clearTimeout(timeoutId))

    return () => {
      active = false
      controller.abort()
      window.clearTimeout(timeoutId)
    }
  }, [acceptUser])

  async function submit(event) {
    event.preventDefault()
    setError('')

    if (mode === 'register' && password !== confirmation) {
      setError('Those passwords do not match.')
      return
    }

    const endpoint = mode === 'login'
      ? '/api/auth/login'
      : requiredRole === 'admin'
        ? '/api/auth/admin-register'
        : '/api/auth/register'
    const body = mode === 'login'
      ? { email, password }
      : requiredRole === 'admin'
        ? {
          name,
          email,
          password,
          registration_code: registrationCode,
        }
        : { name, email, password }

    setBusy(true)
    const controller = new AbortController()
    const timeoutId = window.setTimeout(() => controller.abort(), 15000)
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      })
      const payload = await response.json()
      if (!response.ok) throw new Error(responseMessage(payload, 'We could not complete that request.'))
      acceptUser(payload.user)
    } catch (requestError) {
      setError(requestError.name === 'AbortError'
        ? 'The sign-in request timed out. Check your connection and try again.'
        : requestError instanceof TypeError
          ? 'We could not reach the account service. Check your connection and try again.'
          : requestError instanceof Error ? requestError.message : 'We could not complete that request.')
    } finally {
      window.clearTimeout(timeoutId)
      setBusy(false)
    }
  }

  function changeMode(nextMode) {
    setMode(nextMode)
    setError('')
    setPassword('')
    setConfirmation('')
    setRegistrationCode('')
  }

  return (
    <main className="auth-page">
      <section className="auth-showcase" aria-label="Exam Portal introduction">
        <button className="auth-back auth-back-light" type="button" onClick={onBack}>
          <span aria-hidden="true">←</span> Back to website
        </button>
        <div className="auth-showcase-glow auth-showcase-glow-one" />
        <div className="auth-showcase-glow auth-showcase-glow-two" />
        <div className="auth-showcase-content">
          <BrandMark />
          <span className="auth-kicker"><i /> YOUR NEXT EXAM STARTS HERE</span>
          <h1>Small steps.<br />Stronger <em>results.</em></h1>
          <p>Sign in to continue your practice and keep your next goal in sight.</p>
          <div className="auth-showcase-card">
            <div className="auth-showcase-card-top">
              <span className="auth-card-icon">✳</span>
              <span>YOUR STUDY SPACE</span>
              <span className="auth-card-live"><i /> READY</span>
            </div>
            <div className="auth-card-progress"><span /></div>
            <div className="auth-card-bottom">
              <span>One focused attempt at a time</span>
              <span aria-hidden="true">↗</span>
            </div>
          </div>
          <div className="auth-social-proof">
            <span className="auth-avatar-stack" aria-hidden="true"><i>N</i><i>A</i><i>S</i></span>
            <span>Build confidence through focused practice.</span>
          </div>
        </div>
        <span className="auth-showcase-footnote">PRACTICE WITH PURPOSE <i>·</i> EXAM PORTAL</span>
      </section>

      <section className="auth-panel" aria-labelledby="auth-title">
        <div className="auth-form-wrap">
          <button className="auth-back auth-back-mobile" type="button" onClick={onBack}>
            <span aria-hidden="true">←</span> Back to website
          </button>
          <div className="auth-mobile-brand"><BrandMark /></div>
          <span className="auth-form-kicker"><span className="auth-shield">✓</span> {requiredRole === 'admin' ? 'ADMIN ACCESS' : 'STUDENT ACCESS'}</span>
          <h2 id="auth-title">
            {mode === 'login'
              ? 'Welcome back'
              : requiredRole === 'admin' ? 'Register administrator' : 'Create your account'}
          </h2>
          <p className="auth-subtitle">
            {requiredRole === 'admin'
              ? mode === 'login'
                ? 'Sign in with your administrator account to view student performance.'
                : 'Register an administrator account using the private registration code.'
              : intent?.title
              ? <>Sign in to continue to <strong>{intent.title}</strong>.</>
              : 'Your next focused practice session is one step away.'}
          </p>

          <div className="auth-mode-switch" role="tablist" aria-label="Account access">
            <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'auth-mode-active' : ''} onClick={() => changeMode('login')}>Sign in</button>
            <button type="button" role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'auth-mode-active' : ''} onClick={() => changeMode('register')}>
              {requiredRole === 'admin' ? 'Register' : 'Create account'}
            </button>
          </div>

          {intent?.title && (
            <div className="auth-exam-chip">
              <span className="auth-exam-chip-icon">✦</span>
              <span><small>READY TO PRACTICE</small><strong>{intent.title}</strong></span>
              <span className="auth-exam-chip-arrow" aria-hidden="true">↗</span>
            </div>
          )}

          <form className="auth-form" onSubmit={submit}>
            {mode === 'register' && (
              <label className="auth-field">
                <span>Full name</span>
                <input
                  type="text"
                  name="name"
                  autoComplete="name"
                  maxLength={100}
                  placeholder="Your name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                />
              </label>
            )}
            <label className="auth-field">
              <span>Email address</span>
              <input
                type="email"
                name="email"
                autoComplete="email"
                maxLength={254}
                placeholder="you@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </label>
            <label className="auth-field">
              <span>Password</span>
              <span className="auth-password-wrap">
                <input
                  type={passwordVisible ? 'text' : 'password'}
                  name="password"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  maxLength={128}
                  placeholder={mode === 'register'
                    ? 'At least 6 characters'
                    : 'Enter your password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  minLength={mode === 'register' ? 6 : 1}
                  required
                />
                <button type="button" className="auth-password-toggle" aria-label={passwordVisible ? 'Hide password' : 'Show password'} onClick={() => setPasswordVisible(!passwordVisible)}>
                  <EyeIcon visible={passwordVisible} />
                </button>
              </span>
            </label>
            {mode === 'register' && (
              <>
                <label className="auth-field">
                  <span>Confirm password</span>
                  <input
                    type={passwordVisible ? 'text' : 'password'}
                    name="confirmation"
                    autoComplete="new-password"
                    minLength={6}
                    maxLength={128}
                    placeholder="Enter your password again"
                    value={confirmation}
                    onChange={(event) => setConfirmation(event.target.value)}
                    required
                  />
                </label>
                {requiredRole === 'admin' ? (
                  <label className="auth-field">
                    <span>Administrator registration code</span>
                    <input
                      type="password"
                      name="registration_code"
                      autoComplete="off"
                      minLength={4}
                      maxLength={5}
                      placeholder="4 or 5 characters"
                      value={registrationCode}
                      onChange={(event) => setRegistrationCode(event.target.value)}
                      required
                    />
                    <small className="auth-field-hint">Ask the site owner for the private code configured on the backend.</small>
                  </label>
                ) : (
                  <p className="auth-demo-note">Email verification and password recovery are not configured yet.</p>
                )}
              </>
            )}
            {error && <p className="auth-error" role="alert">{error}</p>}
            <button className="auth-submit" type="submit" disabled={busy}>
              <span>{busy ? 'Please wait…' : mode === 'login'
                ? 'Sign in to your account'
                : requiredRole === 'admin' ? 'Register administrator account' : 'Create student account'}</span>
              {!busy && <span aria-hidden="true">↗</span>}
            </button>
          </form>

          <p className="auth-switch-copy">
            {mode === 'login'
              ? requiredRole === 'admin' ? 'Need an admin account?' : 'New to Exam Portal?'
              : 'Already have an account?'}
            <button type="button" onClick={() => changeMode(mode === 'login' ? 'register' : 'login')}>
              {mode === 'login' ? requiredRole === 'admin' ? 'Register' : 'Create account' : 'Sign in'}
            </button>
          </p>
          <p className="auth-privacy-note">
            <span aria-hidden="true">⌑</span>
            Passwords are stored as salted hashes. Practice progress still stays in this browser.
          </p>
        </div>
      </section>
    </main>
  )
}
