import { useEffect, useState } from 'react'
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

export default function AuthGate({ intent, onAuthenticated, onBack }) {
  const [mode, setMode] = useState('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [passwordVisible, setPasswordVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [checkingSession, setCheckingSession] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    fetch('/api/auth/me')
      .then(async (response) => {
        const payload = await response.json()
        if (!response.ok) throw new Error(responseMessage(payload, 'Could not verify your session.'))
        return payload.user || null
      })
      .then((user) => {
        if (!active) return
        if (user) onAuthenticated(user)
        else setCheckingSession(false)
      })
      .catch(() => {
        if (active) {
          setCheckingSession(false)
          setError('We could not reach the account service. Check that the backend is running, then try again.')
        }
      })

    return () => { active = false }
  }, [onAuthenticated])

  async function submit(event) {
    event.preventDefault()
    setError('')

    if (mode === 'register' && password !== confirmation) {
      setError('Those passwords do not match.')
      return
    }

    setBusy(true)
    try {
      const response = await fetch(`/api/auth/${mode === 'login' ? 'login' : 'register'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(mode === 'login' ? { email, password } : { name, email, password }),
      })
      const payload = await response.json()
      if (!response.ok) throw new Error(responseMessage(payload, 'We could not complete that request.'))
      onAuthenticated(payload.user)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'We could not reach the account service.')
    } finally {
      setBusy(false)
    }
  }

  function changeMode(nextMode) {
    setMode(nextMode)
    setError('')
    setPassword('')
    setConfirmation('')
  }

  if (checkingSession) {
    return (
      <main className="auth-loading" role="status" aria-live="polite">
        <span className="auth-loading-orbit" />
        <span>Preparing your secure sign-in…</span>
      </main>
    )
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
          <span className="auth-form-kicker"><span className="auth-shield">✓</span> STUDENT ACCESS</span>
          <h2 id="auth-title">{mode === 'login' ? 'Welcome back' : 'Create your account'}</h2>
          <p className="auth-subtitle">
            {intent?.title
              ? <>Sign in to continue to <strong>{intent.title}</strong>.</>
              : 'Your next focused practice session is one step away.'}
          </p>

          <div className="auth-mode-switch" role="tablist" aria-label="Account access">
            <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'auth-mode-active' : ''} onClick={() => changeMode('login')}>Sign in</button>
            <button type="button" role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'auth-mode-active' : ''} onClick={() => changeMode('register')}>Create account</button>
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
                  minLength={mode === 'register' ? 6 : 1}
                  maxLength={128}
                  placeholder={mode === 'register' ? 'At least 6 characters' : 'Enter your password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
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
                <p className="auth-demo-note">Email verification and password recovery are not configured yet.</p>
              </>
            )}
            {error && <p className="auth-error" role="alert">{error}</p>}
            <button className="auth-submit" type="submit" disabled={busy}>
              <span>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in to your account' : 'Create student account'}</span>
              {!busy && <span aria-hidden="true">↗</span>}
            </button>
          </form>

          <p className="auth-switch-copy">
            {mode === 'login' ? 'New to Exam Portal?' : 'Already have an account?'}
            <button type="button" onClick={() => changeMode(mode === 'login' ? 'register' : 'login')}>
              {mode === 'login' ? 'Create account' : 'Sign in'}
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
