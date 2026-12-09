import { useCallback, useEffect, useRef, useState } from 'react'
import { isSupabaseConfigured, supabase } from '../lib/supabase.js'
import { resolveExamIntent } from './examIntent.js'
import { getFacePose, isFaceTurned } from './facePose.js'
import { resultFeedback } from './resultFeedback.js'
import { nextPaidPaperRollover } from './weeklySchedule.js'
import './portal.css'

const paymentsEnabled = import.meta.env.VITE_PAYMENTS_ENABLED === 'true'
const violationEventTypes = new Set([
  'tab_hidden',
  'fullscreen_exit',
  'camera_stopped',
  'looking_away',
  'face_not_visible',
])

const questionUploadExample = JSON.stringify([
  {
    prompt: 'Example question prompt',
    options: [
      { label: 'A', text: 'First option' },
      { label: 'B', text: 'Second option' },
      { label: 'C', text: 'Third option' },
      { label: 'D', text: 'Fourth option' },
    ],
    answer_index: 1,
    marks: 1,
    negative_marks: 0.25,
    explanation: 'Optional explanation shown after submission.',
  },
], null, 2)

function messageFrom(error, fallback) {
  return error instanceof Error ? error.message : fallback
}

function ExamPortalHeader({ profile, onClose, closeAllowed }) {
  return (
    <header className="portal-header">
      <a className="portal-brand" href="#home" onClick={(event) => { event.preventDefault(); if (closeAllowed) onClose() }}>
        <span className="portal-brand-mark">E</span>
        <span>exam<span>portal</span></span>
      </a>
      <div className="portal-header-actions">
        <span className="portal-role">{profile.role === 'admin' ? 'Administrator' : 'Student workspace'}</span>
        {closeAllowed && <button className="portal-quiet-button" type="button" onClick={onClose}>Back to website</button>}
        <button className="portal-quiet-button" type="button" onClick={() => supabase.auth.signOut()}>Sign out</button>
      </div>
    </header>
  )
}

function AuthPanel() {
  const [mode, setMode] = useState('login')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [notice, setNotice] = useState('')

  async function handleSubmit(event) {
    event.preventDefault()
    setBusy(true)
    setErrorMessage('')
    setNotice('')
    try {
      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { full_name: fullName.trim() } },
        })
        if (error) throw error
        if (!data.session) {
          setNotice('Check your email to confirm your account, then sign in here.')
        } else {
          setNotice('Your student account is ready.')
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
      }
    } catch (error) {
      setErrorMessage(messageFrom(error, 'Unable to authenticate. Please try again.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="portal-auth-layout">
      <div className="portal-auth-aside">
        <span className="portal-overline">YOUR EXAM PORTAL</span>
        <h1>A focused place<br />to move forward.</h1>
        <p>Sign in to find your published exam papers, save attempts and review your results.</p>
        <div className="portal-auth-note">Your account is private. Exam answers and scores are handled by the secured Supabase project.</div>
      </div>
      <section className="portal-auth-card" aria-labelledby="auth-title">
        <span className="portal-overline">{mode === 'signup' ? 'CREATE YOUR ACCOUNT' : 'WELCOME BACK'}</span>
        <h2 id="auth-title">{mode === 'signup' ? 'Create a student account' : 'Sign in to continue'}</h2>
        <p className="portal-muted">Student access only. Administrator privileges are assigned securely by the project owner.</p>
        <form className="portal-form" onSubmit={handleSubmit}>
          {mode === 'signup' && (
            <label>
              Full name
              <input autoComplete="name" value={fullName} onChange={(event) => setFullName(event.target.value)} required maxLength={120} />
            </label>
          )}
          <label>
            Email address
            <input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
          </label>
          <label>
            Password
            <input
              type="password"
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              minLength={8}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </label>
          {errorMessage && <p className="portal-alert portal-alert-error" role="alert">{errorMessage}</p>}
          {notice && <p className="portal-alert portal-alert-success" role="status">{notice}</p>}
          <button className="portal-primary-button" type="submit" disabled={busy}>
            {busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : 'Sign in'}
          </button>
        </form>
        <p className="portal-switch">
          {mode === 'signup' ? 'Already registered?' : 'New to Exam Portal?'}{' '}
          <button type="button" onClick={() => { setMode(mode === 'signup' ? 'login' : 'signup'); setNotice(''); setErrorMessage('') }}>
            {mode === 'signup' ? 'Sign in' : 'Create an account'}
          </button>
        </p>
        {mode === 'signup' && <p className="portal-legal">By registering, you agree to use the exam monitoring features transparently and responsibly.</p>}
      </section>
    </main>
  )
}

export default function Portal({ onClose, examIntent, onExamIntentHandled }) {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [profileError, setProfileError] = useState('')
  const [attemptActive, setAttemptActive] = useState(false)

  useEffect(() => {
    if (!isSupabaseConfigured) return undefined

    let active = true
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (active) {
        setSession(nextSession)
        setProfile(null)
        setProfileError('')
        setLoading(false)
      }
    })
    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return
      if (error) setProfileError(error.message)
      setSession(data.session)
      setLoading(false)
    }).catch((error) => {
      if (active) {
        setProfileError(messageFrom(error, 'Unable to restore the current session.'))
        setLoading(false)
      }
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!session?.user?.id) return undefined

    let active = true
    supabase.from('profiles')
      .select('id,email,full_name,role')
      .eq('id', session.user.id)
      .single()
      .then(({ data, error }) => {
        if (!active) return
        if (error) setProfileError(error.message)
        else setProfile(data)
      })
      .catch((error) => {
        if (active) setProfileError(messageFrom(error, 'Unable to load your profile.'))
      })
    return () => { active = false }
  }, [session?.user?.id])

  if (!isSupabaseConfigured) {
    return (
      <div className="portal-shell">
        <header className="portal-header">
          <span className="portal-brand"><span className="portal-brand-mark">E</span><span>exam<span>portal</span></span></span>
          <button className="portal-quiet-button" type="button" onClick={onClose}>Back to website</button>
        </header>
        <main className="portal-setup">
          <span className="portal-overline">DATABASE CONNECTION REQUIRED</span>
          <h1>Connect your Supabase project to continue.</h1>
          <p>Set <code>VITE_SUPABASE_URL</code> to your project root URL (ending in <code>.supabase.co</code>, without <code>/rest/v1</code>) and <code>VITE_SUPABASE_ANON_KEY</code> to its public anon or publishable key.</p>
          <p>For local development, put these in <code>.env.local</code> and restart Vite. For Vercel, add both under Project Settings → Environment Variables for the Production and Preview environments, then redeploy.</p>
          <p>Live authentication, exams and results stay disabled until these build-time variables are available.</p>
        </main>
      </div>
    )
  }

  if (loading) {
    return <div className="portal-shell"><p className="portal-loading">Restoring your secure session…</p></div>
  }

  if (!session) {
    return (
      <div className="portal-shell">
        <header className="portal-header">
          <span className="portal-brand"><span className="portal-brand-mark">E</span><span>exam<span>portal</span></span></span>
          <button className="portal-quiet-button" type="button" onClick={onClose}>Back to website</button>
        </header>
        {profileError && <p className="portal-alert portal-alert-error portal-global-error" role="alert">{profileError}</p>}
        <AuthPanel />
      </div>
    )
  }

  if (!profile) {
    return (
      <div className="portal-shell">
        <header className="portal-header">
          <span className="portal-brand"><span className="portal-brand-mark">E</span><span>exam<span>portal</span></span></span>
          <button className="portal-quiet-button" type="button" onClick={() => supabase.auth.signOut()}>Sign out</button>
        </header>
        <main className="portal-setup">
          <span className="portal-overline">PROFILE ACCESS ERROR</span>
          <h1>Your secure profile could not be loaded.</h1>
          <p>{profileError || 'Check that the Supabase profile trigger and row-level security migration have been applied.'}</p>
          <button className="portal-secondary-button" type="button" onClick={() => supabase.auth.signOut()}>Sign out and try again</button>
        </main>
      </div>
    )
  }

  return (
    <div className="portal-shell">
      <ExamPortalHeader profile={profile} onClose={onClose} closeAllowed={!attemptActive} />
      {profile.role === 'admin'
        ? <AdminDashboard />
        : <StudentDashboard
            user={session.user}
            examIntent={examIntent}
            onExamIntentHandled={onExamIntentHandled}
            onAttemptStatus={setAttemptActive}
          />}
    </div>
  )
}

function StudentDashboard({ user, examIntent, onExamIntentHandled, onAttemptStatus }) {
  const [papers, setPapers] = useState([])
  const [purchases, setPurchases] = useState([])
  const [attempts, setAttempts] = useState([])
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [notice, setNotice] = useState('')
  const [selectedPaper, setSelectedPaper] = useState(null)
  const [activeAttempt, setActiveAttempt] = useState(null)
  const [activeResult, setActiveResult] = useState(null)
  const [mediaStream, setMediaStream] = useState(null)

  const refresh = useCallback(async () => {
    try {
      const [paperResponse, purchaseResponse, attemptResponse] = await Promise.all([
        supabase.from('papers')
          .select('id,exam_id,title,week_start,starts_at,ends_at,duration_seconds,question_count,price_minor,currency,is_published,exams!inner(id,slug,title,description,access_type,is_published,duration_seconds,max_violations)')
          .eq('is_published', true)
          .order('starts_at', { ascending: true }),
        supabase.from('payments')
          .select('id,paper_id,status,amount_minor,currency,created_at')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false }),
        supabase.from('attempts')
          .select('id,paper_id,status,started_at,submitted_at,expires_at,submission_reason')
          .eq('user_id', user.id)
          .order('started_at', { ascending: false }),
      ])
      if (paperResponse.error) throw paperResponse.error
      if (purchaseResponse.error) throw purchaseResponse.error
      if (attemptResponse.error) throw attemptResponse.error

      const attemptIds = (attemptResponse.data ?? [])
        .filter((attempt) => attempt.status === 'submitted')
        .map((attempt) => attempt.id)
      let resultRows = []
      if (attemptIds.length) {
        const resultResponse = await supabase.from('results')
          .select('attempt_id,score,maximum_score,percentage,accuracy,correct_count,incorrect_count,unanswered_count')
          .in('attempt_id', attemptIds)
        if (resultResponse.error) throw resultResponse.error
        resultRows = resultResponse.data ?? []
      }
      const resultsByAttempt = new Map(resultRows.map((result) => [result.attempt_id, result]))
      setErrorMessage('')
      setPapers(paperResponse.data ?? [])
      setPurchases(purchaseResponse.data ?? [])
      setAttempts((attemptResponse.data ?? []).map((attempt) => ({
        ...attempt,
        result: resultsByAttempt.get(attempt.id) ?? null,
      })))
    } catch (error) {
      setErrorMessage(messageFrom(error, 'Unable to load your exam workspace.'))
    } finally {
      setLoading(false)
    }
  }, [user.id])

  useEffect(() => {
    let active = true
    void Promise.resolve().then(() => active ? refresh() : undefined)
    return () => { active = false }
  }, [refresh])

  useEffect(() => {
    if (activeAttempt) return undefined
    const rolloverAt = nextPaidPaperRollover(papers)
    if (rolloverAt === null) return undefined

    const refreshIfRollover = () => {
      if (Date.now() >= rolloverAt) void refresh()
    }
    const timer = window.setTimeout(() => { void refresh() }, Math.max(0, rolloverAt - Date.now()) + 1000)
    document.addEventListener('visibilitychange', refreshIfRollover)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', refreshIfRollover)
    }
  }, [activeAttempt, papers, refresh])

  async function openPurchase(paper) {
    if (!paymentsEnabled) {
      setErrorMessage('Payment checkout is not enabled yet. No payment has been taken; this paper remains locked.')
      return
    }
    setErrorMessage('')
    setNotice('')
    try {
      const { data, error } = await supabase.functions.invoke('create-razorpay-order', {
        body: { paper_id: paper.id },
      })
      if (error) throw error
      if (data?.error) throw new Error(data.error)
      if (data?.purchased) {
        setNotice('This paper is already purchased. You can start its attempt.')
        await refresh()
        return
      }
      if (!data?.order_id || !data?.key_id) throw new Error('The payment order response is incomplete.')
      await openRazorpayCheckout(data, paper)
    } catch (error) {
      setErrorMessage(messageFrom(error, 'Unable to begin the secure payment.'))
    }
  }

  async function openRazorpayCheckout(order, paper) {
    await loadRazorpayCheckout()
    if (!window.Razorpay) throw new Error('Razorpay Checkout did not load.')
    const checkout = new window.Razorpay({
      key: order.key_id,
      amount: order.amount,
      currency: order.currency,
      name: 'EXAM PORTAL',
      description: order.description || paper.title,
      order_id: order.order_id,
      prefill: { email: user.email },
      theme: { color: '#7654d9' },
      handler: async (response) => {
        setErrorMessage('')
        try {
          const { data, error } = await supabase.functions.invoke('verify-razorpay-payment', {
            body: {
              order_id: response.razorpay_order_id,
              payment_id: response.razorpay_payment_id,
              signature: response.razorpay_signature,
            },
          })
          if (error) throw error
          if (data?.error || !data?.verified) throw new Error(data?.error || 'Payment is not verified yet.')
          setNotice('Payment verified by the server. Your paid attempt is now available.')
          await refresh()
        } catch (error) {
          setErrorMessage(messageFrom(error, 'The payment could not be verified. No paid attempt was unlocked.'))
        }
      },
    })
    checkout.on('payment.failed', (event) => {
      setErrorMessage(event?.error?.description || 'Payment did not complete. The paper remains locked.')
    })
    checkout.open()
  }

  async function beginAttempt(paper, exam, attentionMonitoring) {
    setErrorMessage('')
    setNotice('')
    let stream
    let fullscreenPromise = null
    try {
      if (document.fullscreenEnabled && document.documentElement.requestFullscreen) {
        fullscreenPromise = document.documentElement.requestFullscreen().then(() => true).catch(() => false)
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('This browser does not support camera access required for this exam.')
      }
      stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false })
      const fullscreenEntered = fullscreenPromise ? await fullscreenPromise : false

      const { data, error } = await supabase.rpc('start_exam', { p_paper_id: paper.id })
      if (error) throw error
      onExamIntentHandled?.()
      if (data.expired) {
        stream.getTracks().forEach((track) => track.stop())
        setSelectedPaper(null)
        if (document.fullscreenElement) await document.exitFullscreen().catch(() => {})
        await showResult(data.attempt_id)
        return
      }
      setMediaStream(stream)
      setSelectedPaper(null)
      setActiveResult(null)
      setActiveAttempt({
        id: data.attempt_id,
        startedAt: data.started_at,
        expiresAt: data.expires_at,
        resumed: data.resumed,
        fullscreenEntered: fullscreenEntered && Boolean(document.fullscreenElement),
        attentionMonitoring,
        paper,
        exam,
      })
      onAttemptStatus(true)
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop())
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {})
      setErrorMessage(messageFrom(error, 'Unable to start this exam.'))
    }
  }

  async function showResult(attemptId) {
    setErrorMessage('')
    try {
      const { data, error } = await supabase.rpc('get_attempt_result', { p_attempt_id: attemptId })
      if (error) throw error
      const { data: warnings, error: warningsError } = await supabase.from('warning_events')
        .select('id,event_type,created_at')
        .eq('attempt_id', attemptId)
        .order('created_at', { ascending: true })
      if (warningsError) throw warningsError
      setActiveResult({ ...data, warnings: warnings ?? [] })
      setActiveAttempt(null)
      onAttemptStatus(false)
      mediaStream?.getTracks().forEach((track) => track.stop())
      setMediaStream(null)
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {})
    } catch (error) {
      setErrorMessage(messageFrom(error, 'Unable to load the result report.'))
    }
  }

  async function leaveExam() {
    if (activeAttempt) {
      setErrorMessage('Submit the exam before leaving. The server will continue the timer if you close the browser.')
      return
    }
    setActiveResult(null)
    setSelectedPaper(null)
    onAttemptStatus(false)
    await refresh()
  }

  const purchasesByPaper = new Map(purchases.map((purchase) => [purchase.paper_id, purchase]))
  const activeByPaper = new Map(
    attempts.filter((attempt) => attempt.status === 'in_progress').map((attempt) => [attempt.paper_id, attempt]),
  )
  const intentResolution = resolveExamIntent({ intent: examIntent, papers, purchases, attempts })
  const intentPaper = intentResolution.paper
  const intentAlreadyUsed = intentResolution.state === 'used'
  const intentSelectedPaper = intentResolution.state === 'start' ? intentPaper : null
  const intentPurchasePrompt = intentResolution.state === 'payment' ? intentPaper : null

  return (
    <main className="portal-content">
      {activeAttempt ? (
        <ActiveExam
          attempt={activeAttempt}
          stream={mediaStream}
          onFinished={async (result) => {
            setActiveAttempt(null)
            setMediaStream(null)
            onAttemptStatus(false)
            await showResult(result.attempt_id || result.attempt?.id)
          }}
          onAttemptStatus={onAttemptStatus}
        />
      ) : activeResult ? (
        <ResultReport report={activeResult} onBack={leaveExam} />
      ) : (
        <>
          {errorMessage && <p className="portal-alert portal-alert-error" role="alert">{errorMessage}</p>}
          {examIntent && !loading && intentResolution.state === 'missing' && (
            <p className="portal-alert portal-alert-error" role="alert">
              There is no published {examIntent.accessType} paper for {examIntent.title} yet.
            </p>
          )}
          <div className="portal-page-heading">
            <div>
              <span className="portal-overline">STUDENT WORKSPACE</span>
              <h1>Welcome{user.user_metadata?.full_name ? `, ${user.user_metadata.full_name}` : ''}.</h1>
              <p>Published papers, your attempts and verified results in one place.</p>
            </div>
            <button className="portal-secondary-button" type="button" onClick={() => { setLoading(true); refresh() }} disabled={loading}>Refresh data</button>
          </div>
          {(notice || intentAlreadyUsed) && (
            <p className="portal-alert portal-alert-success" role="status">
              {notice || 'This paid paper allows one attempt and has already been used.'}
            </p>
          )}
          <section className="portal-panel">
            <div className="portal-panel-heading">
              <div><span className="portal-overline">PUBLISHED EXAMS</span><h2>Choose your next paper</h2></div>
              <span className="portal-count">{papers.length} available</span>
            </div>
            {loading ? <p className="portal-muted">Loading papers from your Supabase project…</p> : papers.length === 0 ? (
              <div className="portal-empty">
                <strong>No published papers yet.</strong>
                <span>Exam administrators will appear here after publishing real papers.</span>
              </div>
            ) : (
              <div className="portal-paper-grid">
                {papers.map((paper) => {
                  const exam = Array.isArray(paper.exams) ? paper.exams[0] : paper.exams
                  const purchase = purchasesByPaper.get(paper.id)
                  const active = activeByPaper.get(paper.id)
                  const paid = exam.access_type === 'paid'
                  const unlocked = !paid || purchase?.status === 'verified'
                  const alreadyAttempted = paid && attempts.some((attempt) => attempt.paper_id === paper.id)
                  return (
                    <article className="portal-paper-card" key={paper.id}>
                      <div className="portal-paper-tags">
                        <span className={paid ? 'portal-tag tag-premium' : 'portal-tag tag-free'}>{paid ? 'PAID PAPER' : 'FREE EXAM'}</span>
                        {paper.week_start && <span className="portal-tag tag-neutral">WEEK OF {paper.week_start}</span>}
                      </div>
                      <span className="portal-paper-exam">{exam.title}</span>
                      <h3>{paper.title}</h3>
                      <p>{exam.description || 'Exam paper published by your administrator.'}</p>
                      <div className="portal-paper-facts">
                        <span>{paper.question_count} questions</span>
                        <span>{Math.floor((paper.duration_seconds || exam.duration_seconds) / 60)} min</span>
                        {paid && <span>{formatMoney(paper.price_minor, paper.currency)}</span>}
                      </div>
                      {purchase?.status === 'pending' && <p className="portal-purchase-note">Payment pending. Retry checkout to continue the same order.</p>}
                      {active && <p className="portal-purchase-note">An attempt is in progress. Resume it to continue.</p>}
                      {alreadyAttempted && !active && <p className="portal-purchase-note">This paid paper has already been attempted.</p>}
                      {unlocked && (!alreadyAttempted || active) ? (
                        <button
                          className="portal-primary-button"
                          type="button"
                          onClick={() => setSelectedPaper(paper)}
                        >
                          {active ? 'Continue attempt' : 'Prepare exam'}
                        </button>
                      ) : !unlocked ? (
                        <>
                          <button
                            className="portal-secondary-button"
                            type="button"
                            onClick={() => openPurchase(paper)}
                            disabled={!paymentsEnabled}
                            title={!paymentsEnabled ? 'Payment checkout is not configured yet' : undefined}
                          >
                            {!paymentsEnabled
                              ? `Pay ${formatMoney(paper.price_minor, paper.currency)} to start`
                              : purchase?.status === 'pending'
                                ? 'Continue secure payment'
                                : `Pay ${formatMoney(paper.price_minor, paper.currency)} to start`}
                          </button>
                          {!paymentsEnabled && <p className="portal-purchase-note">Checkout is not enabled. The price is shown for reference; no payment can be taken yet.</p>}
                        </>
                      ) : null}
                    </article>
                  )
                })}
              </div>
            )}
          </section>

          <section className="portal-panel">
            <div className="portal-panel-heading">
              <div><span className="portal-overline">YOUR HISTORY</span><h2>Attempts and results</h2></div>
              <span className="portal-count">{attempts.length} attempts</span>
            </div>
            {loading ? <p className="portal-muted">Loading your saved attempts…</p> : attempts.length === 0 ? (
              <div className="portal-empty"><strong>No attempts yet.</strong><span>Completed exams and server-calculated scores will show here.</span></div>
            ) : (
              <div className="portal-table-wrap">
                <table className="portal-table">
                  <thead><tr><th>Paper</th><th>Status</th><th>Started</th><th>Result</th></tr></thead>
                  <tbody>
                    {attempts.map((attempt) => {
                      const paper = papers.find((item) => item.id === attempt.paper_id)
                      return (
                        <tr key={attempt.id}>
                          <td>{paper?.title || 'Exam paper'}</td>
                          <td><span className={`portal-status ${attempt.status === 'submitted' ? 'status-done' : 'status-active'}`}>{attempt.status.replace('_', ' ')}</span></td>
                          <td>{formatDate(attempt.started_at)}</td>
                          <td>
                            {attempt.status === 'submitted' && (
                              <button className="portal-inline-button" type="button" onClick={() => showResult(attempt.id)}>
                                {attempt.result ? `${attempt.result.percentage}% · View` : 'View report'}
                              </button>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="portal-panel">
            <div className="portal-panel-heading">
              <div><span className="portal-overline">PAID PAPER ACCESS</span><h2>Purchase history</h2></div>
              <span className="portal-count">{purchases.length} records</span>
            </div>
            {purchases.length === 0 ? (
              <div className="portal-empty"><strong>No purchases yet.</strong><span>Paid access is granted only after server-side payment verification.</span></div>
            ) : (
              <div className="portal-table-wrap">
                <table className="portal-table">
                  <thead><tr><th>Paper</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>
                  <tbody>{purchases.map((purchase) => (
                    <tr key={purchase.id}>
                      <td>{papers.find((paper) => paper.id === purchase.paper_id)?.title || `Paper ${purchase.paper_id.slice(0, 8)}`}</td>
                      <td>{formatMoney(purchase.amount_minor, purchase.currency)}</td>
                      <td><span className={`portal-status ${purchase.status === 'verified' ? 'status-done' : 'status-active'}`}>{purchase.status}</span></td>
                      <td>{formatDate(purchase.created_at)}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
      {(selectedPaper || intentSelectedPaper) && (
        <PreflightDialog
          paper={selectedPaper || intentSelectedPaper}
          exam={Array.isArray((selectedPaper || intentSelectedPaper).exams)
            ? (selectedPaper || intentSelectedPaper).exams[0]
            : (selectedPaper || intentSelectedPaper).exams}
          errorMessage={errorMessage}
          onStart={beginAttempt}
          onCancel={() => { setSelectedPaper(null); onExamIntentHandled?.(); setErrorMessage('') }}
        />
      )}
      {intentPurchasePrompt && (
        <PurchasePromptDialog
          paper={intentPurchasePrompt}
          onPay={() => {
            onExamIntentHandled?.()
            void openPurchase(intentPurchasePrompt)
          }}
          onCancel={() => onExamIntentHandled?.()}
        />
      )}
    </main>
  )
}

function PurchasePromptDialog({ paper, onPay, onCancel }) {
  const exam = Array.isArray(paper.exams) ? paper.exams[0] : paper.exams
  return (
    <div className="portal-modal-backdrop" role="presentation">
      <section className="portal-modal purchase-prompt" role="dialog" aria-modal="true" aria-labelledby="purchase-prompt-title">
        <button className="portal-modal-close" type="button" aria-label="Close payment information" onClick={onCancel}>×</button>
        <span className="portal-overline">PRO WEEKLY PAPER</span>
        <h2 id="purchase-prompt-title">Pay once to start this exam</h2>
        <p className="portal-muted">{paper.title} · {exam.title}</p>
        <div className="purchase-prompt-price">{formatMoney(paper.price_minor, paper.currency)} <span>one-time payment</span></div>
        <p className="portal-muted">A verified purchase unlocks one attempt for this paper. Payment is confirmed by the server before access is granted.</p>
        {!paymentsEnabled && (
          <p className="portal-alert portal-alert-warning" role="status">
            Secure checkout is not enabled yet. You cannot pay or start this paid paper right now; no payment will be taken.
          </p>
        )}
        <div className="portal-modal-actions">
          <button className="portal-quiet-button" type="button" onClick={onCancel}>Not now</button>
          <button className="portal-primary-button" type="button" onClick={onPay} disabled={!paymentsEnabled}>
            {paymentsEnabled ? 'Continue to secure payment' : 'Payment unavailable'}
          </button>
        </div>
      </section>
    </div>
  )
}

function PreflightDialog({ paper, exam, errorMessage, onStart, onCancel }) {
  const [consent, setConsent] = useState(false)
  const [attentionMonitoring, setAttentionMonitoring] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function start() {
    setBusy(true)
    setError('')
    try {
      await onStart(paper, exam, attentionMonitoring)
    } catch (startError) {
      setError(messageFrom(startError, 'Unable to start this exam.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="portal-modal-backdrop" role="presentation">
      <section className="portal-modal" role="dialog" aria-modal="true" aria-labelledby="preflight-title">
        <button className="portal-modal-close" type="button" aria-label="Close exam setup" onClick={onCancel}>×</button>
        <span className="portal-overline">BEFORE YOU BEGIN</span>
        <h2 id="preflight-title">Prepare your exam space</h2>
        <p className="portal-muted">{paper.title} · {paper.question_count} questions · {Math.floor((paper.duration_seconds || exam.duration_seconds) / 60)} minutes</p>
        <ul className="portal-checklist">
          <li>Camera permission is required and a live preview will be shown during your exam. No camera footage or audio is recorded by this app.</li>
          <li>Tab changes, fullscreen exits and camera interruptions are recorded. {exam.max_violations} counted warnings will submit the attempt through the server.</li>
          <li>Optional face-direction checks estimate head orientation only. They do not track eye gaze or verify identity; brief movement may cause false warnings.</li>
          <li>When enabled, face checks run in this browser. Camera frames are not uploaded or saved. The face-check runtime is downloaded from jsDelivr.</li>
          <li>Websites can detect some focus/fullscreen changes, but cannot prevent every form of cheating or establish identity from a camera.</li>
          <li>Your answers autosave to the server. The timer and score are enforced and calculated by Supabase.</li>
        </ul>
        <label className="portal-consent">
          <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
          <span>I understand the monitoring and privacy information above and consent to camera access for this exam.</span>
        </label>
        <label className="portal-consent portal-attention-consent">
          <input type="checkbox" checked={attentionMonitoring} onChange={(event) => setAttentionMonitoring(event.target.checked)} />
          <span>Enable optional face-direction warnings. This uses approximate, on-device head-orientation detection, not eye tracking.</span>
        </label>
        {(errorMessage || error) && <p className="portal-alert portal-alert-error" role="alert">{error || errorMessage}</p>}
        <div className="portal-modal-actions">
          <button className="portal-quiet-button" type="button" onClick={onCancel} disabled={busy}>Not now</button>
          <button className="portal-primary-button" type="button" onClick={start} disabled={!consent || busy}>
            {busy ? 'Requesting access…' : 'Allow camera and begin'}
          </button>
        </div>
      </section>
    </div>
  )
}

function ActiveExam({ attempt, stream, onFinished, onAttemptStatus }) {
  const [questions, setQuestions] = useState([])
  const [answers, setAnswers] = useState({})
  const [reviewed, setReviewed] = useState([])
  const [warnings, setWarnings] = useState([])
  const [warningCount, setWarningCount] = useState(0)
  const [secondsRemaining, setSecondsRemaining] = useState(() => Math.max(0, Math.floor((Date.parse(attempt.expiresAt) - Date.now()) / 1000)))
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [warningNotice, setWarningNotice] = useState('')
  const [cameraStatus, setCameraStatus] = useState('Camera preview active')
  const [fullscreenStatus, setFullscreenStatus] = useState(() => (
    document.fullscreenElement
      ? 'Fullscreen active'
      : attempt.fullscreenEntered
        ? 'Fullscreen exited'
        : 'Fullscreen unavailable or denied'
  ))
  const [activeQuestion, setActiveQuestion] = useState(0)
  const videoRef = useRef(null)
  const submittingRef = useRef(false)
  const finishedRef = useRef(false)
  const warningRef = useRef(false)
  const latestSubmitRef = useRef(null)
  const latestWarningRef = useRef(null)
  const warningNoticeTimeoutRef = useRef(null)

  const loadAttempt = useCallback(async () => {
    try {
      const [questionResponse, answerResponse, attemptResponse, warningResponse] = await Promise.all([
        supabase.from('questions')
          .select('id,position,prompt,marks,negative_marks,question_options(id,position,label,body)')
          .eq('paper_id', attempt.paper.id)
          .order('position'),
        supabase.from('answers')
          .select('question_id,selected_option_id')
          .eq('attempt_id', attempt.id),
        supabase.from('attempts')
          .select('reviewed_question_ids')
          .eq('id', attempt.id)
          .single(),
        supabase.from('warning_events')
          .select('id,event_type,created_at')
          .eq('attempt_id', attempt.id)
          .order('created_at', { ascending: true }),
      ])
      if (questionResponse.error) throw questionResponse.error
      if (answerResponse.error) throw answerResponse.error
      if (attemptResponse.error) throw attemptResponse.error
      if (warningResponse.error) throw warningResponse.error
      setErrorMessage('')
      const orderedQuestions = (questionResponse.data ?? []).map((question) => ({
        ...question,
        question_options: [...(question.question_options ?? [])].sort((a, b) => a.position - b.position),
      }))
      if (orderedQuestions.length !== attempt.paper.question_count) {
        throw new Error('The server question count does not match the published paper. Contact an administrator.')
      }
      setQuestions(orderedQuestions)
      setAnswers(Object.fromEntries((answerResponse.data ?? [])
        .map((answer) => [answer.question_id, answer.selected_option_id])))
      setReviewed(attemptResponse.data.reviewed_question_ids ?? [])
      setWarnings(warningResponse.data ?? [])
      setWarningCount((warningResponse.data ?? [])
        .filter((warning) => violationEventTypes.has(warning.event_type)).length)
      if (videoRef.current && stream) videoRef.current.srcObject = stream
    } catch (error) {
      setErrorMessage(messageFrom(error, 'Unable to load this attempt. Your exam is not ready.'))
    } finally {
      setLoading(false)
    }
  }, [attempt.id, attempt.paper.id, attempt.paper.question_count, stream])

  useEffect(() => {
    let active = true
    void Promise.resolve().then(() => active ? loadAttempt() : undefined)
    return () => { active = false }
  }, [loadAttempt])
  useEffect(() => {
    if (videoRef.current && stream) videoRef.current.srcObject = stream
  }, [stream])

  async function submitAttempt(reason = 'manual') {
    if (submittingRef.current || finishedRef.current) return
    submittingRef.current = true
    setSubmitting(true)
    setErrorMessage('')
    try {
      const { error } = await supabase.rpc('submit_attempt', {
        p_attempt_id: attempt.id,
        p_reason: reason,
      })
      if (error) throw error
      finishedRef.current = true
      onAttemptStatus(false)
      onFinished({ attempt_id: attempt.id })
      stream?.getTracks().forEach((track) => track.stop())
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {})
    } catch (error) {
      submittingRef.current = false
      setErrorMessage(messageFrom(error, 'The server could not submit this exam. Your attempt remains saved.'))
    } finally {
      setSubmitting(false)
    }
  }
  useEffect(() => { latestSubmitRef.current = submitAttempt })

  async function recordWarning(eventType) {
    if (warningRef.current || finishedRef.current) return false
    warningRef.current = true
    try {
      const { data, error } = await supabase.rpc('record_exam_warning', {
        p_attempt_id: attempt.id,
        p_event_type: eventType,
      })
      if (error) throw error
      setWarningCount(data.count ?? warningCount)
      setWarnings((current) => [...current, {
        id: `${eventType}-${Date.now()}`,
        event_type: eventType,
        created_at: new Date().toISOString(),
      }])
      const eventLabel = eventType.replaceAll('_', ' ')
      setWarningNotice(data.submitted
        ? `The exam was automatically submitted after repeated violations. Latest warning: ${eventLabel}.`
        : `Warning ${data.count ?? warningCount}/${attempt.exam.max_violations}: ${eventLabel}. This event has been recorded.`)
      window.clearTimeout(warningNoticeTimeoutRef.current)
      warningNoticeTimeoutRef.current = window.setTimeout(() => setWarningNotice(''), 7000)
      if (data.submitted) {
        finishedRef.current = true
        submittingRef.current = true
        onAttemptStatus(false)
        onFinished({ attempt_id: attempt.id })
        stream?.getTracks().forEach((track) => track.stop())
        if (document.fullscreenElement) await document.exitFullscreen().catch(() => {})
      }
      return true
    } catch (error) {
      setErrorMessage(messageFrom(error, 'Unable to record the monitoring warning.'))
      return false
    } finally {
      warningRef.current = false
    }
  }
  useEffect(() => { latestWarningRef.current = recordWarning })
  useEffect(() => () => window.clearTimeout(warningNoticeTimeoutRef.current), [])

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') latestWarningRef.current?.('tab_hidden')
    }
    const onFullscreenChange = () => {
      if (document.fullscreenElement) {
        setFullscreenStatus('Fullscreen active')
      } else if (!finishedRef.current) {
        setFullscreenStatus('Fullscreen exited')
        latestWarningRef.current?.('fullscreen_exit')
      }
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    document.addEventListener('fullscreenchange', onFullscreenChange)
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      document.removeEventListener('fullscreenchange', onFullscreenChange)
    }
  }, [])

  useEffect(() => {
    const timer = window.setInterval(() => {
      const next = Math.max(0, Math.floor((Date.parse(attempt.expiresAt) - Date.now()) / 1000))
      setSecondsRemaining(next)
      if (next === 0 && !submittingRef.current && !finishedRef.current) {
        latestSubmitRef.current?.('timeout')
      }
    }, 500)
    return () => window.clearInterval(timer)
  }, [attempt.expiresAt])

  useEffect(() => {
    const videoTrack = stream?.getVideoTracks()[0]
    if (!videoTrack) return undefined
    const onEnded = () => {
      setCameraStatus('Camera unavailable')
      latestWarningRef.current?.('camera_stopped')
    }
    videoTrack.addEventListener('ended', onEnded)
    return () => videoTrack.removeEventListener('ended', onEnded)
  }, [stream])

  useEffect(() => {
    if (!attempt.attentionMonitoring || !stream) return undefined

    let cancelled = false
    let animationFrame = 0
    let landmarker
    let lastDetectionAt = 0
    let baselineSamples = []
    let baseline = null
    let awaySince = null
    let neutralSince = null
    let faceMissingSince = null
    let faceMissingWarned = false
    let lookingAwayWarned = false

    async function startFaceDirectionCheck() {
      try {
        setCameraStatus('Loading face-direction check…')
        const { FilesetResolver, FaceLandmarker } = await import('@mediapipe/tasks-vision')
        const vision = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm',
        )
        landmarker = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: '/models/face_landmarker.task', delegate: 'CPU' },
          runningMode: 'VIDEO',
          numFaces: 1,
        })
        if (cancelled) {
          landmarker.close()
          return
        }

        const video = videoRef.current
        if (!video) throw new Error('The live camera preview is unavailable.')
        setCameraStatus('Calibrating — look toward your screen')

        function detectFrame() {
          if (cancelled) return
          const now = performance.now()
          if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && now - lastDetectionAt >= 400) {
            lastDetectionAt = now
            try {
              const result = landmarker.detectForVideo(video, now)
              const face = result.faceLandmarks?.[0]
              if (!face) {
                if (faceMissingSince === null) faceMissingSince = now
                if (!faceMissingWarned && now - faceMissingSince >= 3000) {
                  faceMissingWarned = true
                  setCameraStatus('Face not visible — warning pending')
                  void latestWarningRef.current?.('face_not_visible')?.then((recorded) => {
                    if (recorded && !finishedRef.current) setCameraStatus('Face not visible — warning recorded')
                  })
                }
              } else {
                faceMissingSince = null
                faceMissingWarned = false
                const pose = getFacePose(face)
                if (pose) {
                  if (!baseline) {
                    baselineSamples.push(pose)
                    if (baselineSamples.length >= 8) {
                      baseline = {
                        yaw: baselineSamples.reduce((sum, item) => sum + item.yaw, 0) / baselineSamples.length,
                        pitch: baselineSamples.reduce((sum, item) => sum + item.pitch, 0) / baselineSamples.length,
                      }
                      setCameraStatus('Face-direction check active')
                    }
                  } else if (isFaceTurned(pose, baseline)) {
                    neutralSince = null
                    if (awaySince === null) awaySince = now
                    if (!lookingAwayWarned && now - awaySince >= 2000) {
                      lookingAwayWarned = true
                      setCameraStatus('Head turned away — warning pending')
                      void latestWarningRef.current?.('looking_away')?.then((recorded) => {
                        if (recorded && !finishedRef.current) setCameraStatus('Head turned away — warning recorded')
                      })
                    }
                  } else {
                    awaySince = null
                    if (lookingAwayWarned) {
                      if (neutralSince === null) neutralSince = now
                      if (now - neutralSince >= 1000) {
                        lookingAwayWarned = false
                        neutralSince = null
                        setCameraStatus('Face-direction check active')
                      }
                    }
                  }
                }
              }
            } catch (error) {
              setCameraStatus('Face-direction check unavailable')
              setErrorMessage(messageFrom(error, 'Face-direction checks could not continue. Tab and fullscreen warnings remain active.'))
              return
            }
          }
          animationFrame = requestAnimationFrame(detectFrame)
        }

        animationFrame = requestAnimationFrame(detectFrame)
      } catch (error) {
        if (!cancelled) {
          setCameraStatus('Face-direction check unavailable')
          setErrorMessage(messageFrom(error, 'Face-direction checks could not start. Tab and fullscreen warnings remain active.'))
        }
      }
    }

    void startFaceDirectionCheck()
    return () => {
      cancelled = true
      cancelAnimationFrame(animationFrame)
      landmarker?.close()
    }
  }, [attempt.attentionMonitoring, stream])

  async function chooseAnswer(question, optionId) {
    setSaving(true)
    setErrorMessage('')
    try {
      const { data, error } = await supabase.rpc('save_answer', {
        p_attempt_id: attempt.id,
        p_question_id: question.id,
        p_option_id: optionId,
      })
      if (error) throw error
      if (data?.submitted) {
        await latestSubmitRef.current?.('timeout')
        return
      }
      if (!data?.saved) throw new Error('The answer was not saved.')
      setAnswers((current) => ({ ...current, [question.id]: optionId }))
    } catch (error) {
      setErrorMessage(messageFrom(error, 'Answer was not saved. Check your connection and retry.'))
    } finally {
      setSaving(false)
    }
  }

  async function toggleReview(question) {
    setErrorMessage('')
    try {
      const { data, error } = await supabase.rpc('toggle_review', {
        p_attempt_id: attempt.id,
        p_question_id: question.id,
      })
      if (error) throw error
      setReviewed(data ?? [])
    } catch (error) {
      setErrorMessage(messageFrom(error, 'Unable to save the review marker.'))
    }
  }

  if (loading) return <div className="portal-loading">Loading your securely saved attempt…</div>
  if (!questions.length) {
    return (
      <section className="portal-panel">
        <p className="portal-alert portal-alert-error" role="alert">{errorMessage || 'This paper has no accessible questions.'}</p>
        <p className="portal-muted">Your server-side timer remains active. Reload to resume the same attempt.</p>
      </section>
    )
  }

  const question = questions[activeQuestion]
  const answeredCount = questions.filter((item) => answers[item.id]).length
  const timeLabel = `${String(Math.floor(secondsRemaining / 60)).padStart(2, '0')}:${String(secondsRemaining % 60).padStart(2, '0')}`

  return (
    <main className="portal-content exam-content">
      <div className="exam-header">
        <div>
          <span className="portal-overline">{attempt.exam.title}</span>
          <h1>{attempt.paper.title}</h1>
          <p>{answeredCount} of {questions.length} answered · {reviewed.length} marked for review · server autosave enabled</p>
        </div>
        <div className={`exam-timer${secondsRemaining < 300 ? ' timer-warning' : ''}`} aria-live="polite">
          <span>TIME REMAINING</span><strong>{timeLabel}</strong>
        </div>
      </div>
      <div className="exam-monitor-strip">
        <video ref={videoRef} autoPlay muted playsInline aria-label="Live camera preview" />
        <div><strong>{cameraStatus}</strong><span>Camera is not recorded or stored.</span></div>
        <div><strong>{fullscreenStatus}</strong><span>{warningCount}/{attempt.exam.max_violations} focus/camera warnings</span></div>
        <button className="portal-secondary-button" type="button" onClick={() => { setLoading(true); loadAttempt() }} disabled={saving}>Sync status</button>
      </div>
      {errorMessage && <p className="portal-alert portal-alert-error" role="alert">{errorMessage}</p>}
      {warningNotice && <p className="portal-alert portal-alert-warning" role="alert">{warningNotice}</p>}
      <div className="exam-layout">
        <section className="exam-question-panel">
          <div className="exam-question-meta">
            <span>QUESTION {activeQuestion + 1} OF {questions.length}</span>
            <span>{question.marks} mark{Number(question.marks) === 1 ? '' : 's'} · −{question.negative_marks} for incorrect</span>
          </div>
          <h2>{question.prompt}</h2>
          <div className="exam-options">
            {question.question_options.map((option) => (
              <label className={`exam-option${answers[question.id] === option.id ? ' exam-option-selected' : ''}`} key={option.id}>
                <input
                  type="radio"
                  name={`question-${question.id}`}
                  checked={answers[question.id] === option.id}
                  onChange={() => chooseAnswer(question, option.id)}
                  disabled={saving || submitting}
                />
                <span className="exam-option-label">{option.label}</span>
                <span>{option.body}</span>
              </label>
            ))}
          </div>
          <div className="exam-question-actions">
            <button className="portal-secondary-button" type="button" onClick={() => toggleReview(question)}>
              {reviewed.includes(question.id) ? 'Remove review mark' : 'Mark for review'}
            </button>
            <button className="portal-quiet-button" type="button" onClick={() => chooseAnswer(question, null)} disabled={!answers[question.id] || saving}>
              Clear answer
            </button>
            <span className="exam-save-state" aria-live="polite">{saving ? 'Saving answer…' : 'Answer saved'}</span>
          </div>
          <div className="exam-navigation">
            <button className="portal-secondary-button" type="button" onClick={() => setActiveQuestion(Math.max(0, activeQuestion - 1))} disabled={activeQuestion === 0}>Previous</button>
            <button className="portal-primary-button" type="button" onClick={() => setActiveQuestion(Math.min(questions.length - 1, activeQuestion + 1))} disabled={activeQuestion === questions.length - 1}>Next question</button>
          </div>
        </section>
        <aside className="exam-palette-panel">
          <div className="exam-palette-heading"><strong>Question palette</strong><span>{answeredCount}/{questions.length}</span></div>
          <div className="exam-palette">
            {questions.map((item, index) => (
              <button
                className={`palette-number${activeQuestion === index ? ' palette-current' : ''}${answers[item.id] ? ' palette-answered' : ''}${reviewed.includes(item.id) ? ' palette-review' : ''}`}
                key={item.id}
                type="button"
                onClick={() => setActiveQuestion(index)}
                aria-label={`Question ${index + 1}${answers[item.id] ? ', answered' : ', unanswered'}${reviewed.includes(item.id) ? ', marked for review' : ''}`}
              >
                {index + 1}
              </button>
            ))}
          </div>
          <div className="palette-legend">
            <span><i className="legend-answered" />Answered</span>
            <span><i className="legend-review" />Review</span>
            <span><i className="legend-empty" />Unanswered</span>
          </div>
          <div className="exam-warning-history">
            <strong>Monitoring history</strong>
            {warnings.length === 0 ? <span>No warnings recorded.</span> : warnings.slice(-4).map((warning) => (
              <span key={warning.id}>{warning.event_type.replaceAll('_', ' ')} · {formatDate(warning.created_at)}</span>
            ))}
          </div>
          <button
            className="portal-submit-button"
            type="button"
            onClick={() => {
              if (window.confirm('Submit this exam now? Answers already saved will be scored by the server.')) submitAttempt('manual')
            }}
            disabled={submitting || saving}
          >
            {submitting ? 'Submitting…' : 'Submit exam'}
          </button>
          <p className="exam-submit-note">The server will also submit this attempt when the timer expires.</p>
        </aside>
      </div>
    </main>
  )
}

function ResultReport({ report, onBack }) {
  const result = report.result
  const feedback = resultFeedback(result.percentage)
  return (
    <main className="portal-content">
      <div className="portal-page-heading">
        <div><span className="portal-overline">SERVER-CALCULATED RESULT</span><h1>{report.attempt?.paper_id ? 'Your exam report' : 'Exam report'}</h1><p>Submitted {formatDate(report.attempt?.submitted_at)} · {report.attempt?.submission_reason || 'manual'}</p></div>
        <button className="portal-secondary-button" type="button" onClick={onBack}>Back to workspace</button>
      </div>
      <div className="result-celebration" role="status">
        <span className="result-celebration-emoji" role="img" aria-label={feedback.title}>{feedback.emoji}</span>
        <div><strong>{feedback.title}</strong><span>{feedback.message}</span></div>
      </div>
      <div className="result-metrics">
        <article><span>SCORE</span><strong>{result.score} / {result.maximum_score}</strong></article>
        <article><span>PERCENTAGE</span><strong>{result.percentage}%</strong></article>
        <article><span>ACCURACY</span><strong>{result.accuracy}%</strong></article>
        <article><span>CORRECT / INCORRECT / UNANSWERED</span><strong>{result.correct_count} / {result.incorrect_count} / {result.unanswered_count}</strong></article>
      </div>
      <section className="portal-panel">
        <div className="portal-panel-heading"><div><span className="portal-overline">QUESTION-BY-QUESTION</span><h2>Detailed review</h2></div><span className="portal-count">{report.questions.length} questions</span></div>
        <div className="result-question-list">
          {report.questions.map((item) => {
            const correct = item.selected_option_id === item.correct_option_id
            const selected = item.options.find((option) => option.id === item.selected_option_id)
            const answer = item.options.find((option) => option.id === item.correct_option_id)
            return (
              <article className="result-question" key={item.question_id}>
                <div className="result-question-top">
                  <strong>Question {item.position}</strong>
                  <span className={correct ? 'result-correct' : item.selected_option_id ? 'result-incorrect' : 'result-unanswered'}>
                    {correct ? 'Correct' : item.selected_option_id ? 'Incorrect' : 'Unanswered'} · {item.earned_marks} marks
                  </span>
                </div>
                <p>{item.prompt}</p>
                <div className="result-answer-row"><span>Your answer</span><b>{selected ? `${selected.label}. ${selected.body}` : 'No answer submitted'}</b></div>
                <div className="result-answer-row"><span>Correct answer</span><b>{answer ? `${answer.label}. ${answer.body}` : 'Unavailable'}</b></div>
                {item.explanation && <p className="result-explanation">{item.explanation}</p>}
              </article>
            )
          })}
        </div>
      </section>
      <section className="portal-panel">
        <div className="portal-panel-heading"><div><span className="portal-overline">MONITORING</span><h2>Warning history</h2></div><span className="portal-count">{report.warnings.length} events</span></div>
        {report.warnings.length === 0 ? <p className="portal-muted">No monitoring warnings were recorded for this attempt.</p> : (
          <div className="warning-list">{report.warnings.map((warning) => <span key={warning.id}>{warning.event_type.replaceAll('_', ' ')} · {formatDate(warning.created_at)}</span>)}</div>
        )}
      </section>
    </main>
  )
}

function AdminDashboard() {
  const [tab, setTab] = useState('papers')
  const [exams, setExams] = useState([])
  const [papers, setPapers] = useState([])
  const [students, setStudents] = useState([])
  const [payments, setPayments] = useState([])
  const [analytics, setAnalytics] = useState([])
  const [results, setResults] = useState([])
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [notice, setNotice] = useState('')
  const [examForm, setExamForm] = useState(null)
  const [paperForm, setPaperForm] = useState(null)
  const [questionJson, setQuestionJson] = useState(questionUploadExample)
  const [saving, setSaving] = useState(false)
  const [studentSearch, setStudentSearch] = useState('')
  const selectedPaperExam = paperForm ? exams.find((exam) => exam.id === paperForm.exam_id) : null
  const isPaidPaper = selectedPaperExam?.access_type === 'paid'

  const refresh = useCallback(async () => {
    try {
      const [
        examResponse, paperResponse, studentsResponse, paymentsResponse,
        analyticsResponse, resultsResponse,
      ] = await Promise.all([
        supabase.from('exams').select('*').order('created_at', { ascending: false }),
        supabase.from('papers').select('*,exams!inner(title,access_type)').order('starts_at', { ascending: false }),
        supabase.rpc('admin_list_students'),
        supabase.rpc('admin_list_payments'),
        supabase.rpc('admin_exam_analytics'),
        supabase.rpc('admin_exam_results'),
      ])
      for (const response of [examResponse, paperResponse, studentsResponse, paymentsResponse, analyticsResponse, resultsResponse]) {
        if (response.error) throw response.error
      }
      setErrorMessage('')
      setExams(examResponse.data ?? [])
      setPapers(paperResponse.data ?? [])
      setStudents(studentsResponse.data ?? [])
      setPayments(paymentsResponse.data ?? [])
      setAnalytics(analyticsResponse.data ?? [])
      setResults(resultsResponse.data ?? [])
    } catch (error) {
      setErrorMessage(messageFrom(error, 'Unable to load administrator data.'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    void Promise.resolve().then(() => active ? refresh() : undefined)
    return () => { active = false }
  }, [refresh])

  function newExam() {
    setExamForm({
      slug: '',
      title: '',
      description: '',
      access_type: 'free',
      duration_seconds: 3600,
      max_violations: 5,
      is_published: false,
    })
  }

  function newPaper() {
    const defaultExam = exams[0]
    setPaperForm({
      exam_id: defaultExam?.id || '',
      title: '',
      week_start: '',
      starts_at: '',
      ends_at: '',
      duration_seconds: '',
      price_minor: defaultExam?.access_type === 'paid' ? 9900 : 0,
      currency: 'INR',
      is_published: false,
    })
    setQuestionJson(questionUploadExample)
  }

  async function editPaper(paper) {
    setErrorMessage('')
    try {
      const { data, error } = await supabase.rpc('admin_get_paper', { p_paper_id: paper.id })
      if (error) throw error
      setPaperForm({
        id: data.id,
        exam_id: data.exam_id,
        title: data.title,
        week_start: data.week_start || '',
        starts_at: toLocalDateTime(data.starts_at),
        ends_at: toLocalDateTime(data.ends_at),
        duration_seconds: data.duration_seconds || '',
        price_minor: data.price_minor,
        currency: data.currency,
        is_published: data.is_published,
      })
      setQuestionJson(JSON.stringify(data.questions, null, 2))
      setTab('papers')
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (error) {
      setErrorMessage(messageFrom(error, 'Unable to load paper for editing.'))
    }
  }

  async function saveExam(event) {
    event.preventDefault()
    setSaving(true)
    setErrorMessage('')
    setNotice('')
    try {
      const { error } = await supabase.rpc('admin_save_exam', {
        p_exam: {
          ...examForm,
          duration_seconds: Number(examForm.duration_seconds),
          max_violations: Number(examForm.max_violations),
        },
      })
      if (error) throw error
      setExamForm(null)
      setNotice('Exam saved on the server.')
      await refresh()
    } catch (error) {
      setErrorMessage(messageFrom(error, 'Unable to save exam.'))
    } finally {
      setSaving(false)
    }
  }

  async function savePaper(event) {
    event.preventDefault()
    setSaving(true)
    setErrorMessage('')
    setNotice('')
    try {
      const parsedQuestions = JSON.parse(questionJson)
      if (!Array.isArray(parsedQuestions)) throw new Error('Question upload must be a JSON array.')
      const { error } = await supabase.rpc('admin_save_paper', {
        p_paper: {
          ...paperForm,
          duration_seconds: paperForm.duration_seconds ? Number(paperForm.duration_seconds) : null,
          price_minor: Number(paperForm.price_minor || 0),
          starts_at: paperForm.starts_at ? new Date(paperForm.starts_at).toISOString() : null,
          ends_at: paperForm.ends_at ? new Date(paperForm.ends_at).toISOString() : null,
        },
        p_questions: parsedQuestions,
      })
      if (error) throw error
      setPaperForm(null)
      setNotice('Paper and its question set were saved atomically on the server.')
      await refresh()
    } catch (error) {
      setErrorMessage(messageFrom(error, 'Unable to save paper.'))
    } finally {
      setSaving(false)
    }
  }

  async function deleteExam(exam) {
    if (!window.confirm(`Delete "${exam.title}"? Exams with payment or attempt history cannot be deleted.`)) return
    setErrorMessage('')
    try {
      const { error } = await supabase.rpc('admin_delete_exam', { p_exam_id: exam.id })
      if (error) throw error
      setNotice('Exam deleted.')
      await refresh()
    } catch (error) {
      setErrorMessage(messageFrom(error, 'Unable to delete exam.'))
    }
  }

  async function loadQuestionFile(file) {
    if (!file) return
    try {
      const text = await file.text()
      const parsed = JSON.parse(text)
      if (!Array.isArray(parsed)) throw new Error('The uploaded JSON file must contain an array of questions.')
      setQuestionJson(JSON.stringify(parsed, null, 2))
      setErrorMessage('')
      setNotice(`${parsed.length} questions loaded into the editor. Save the paper to publish them.`)
    } catch (error) {
      setErrorMessage(messageFrom(error, 'Unable to read question file.'))
    }
  }

  const filteredStudents = students.filter((student) => (
    `${student.full_name} ${student.email}`.toLowerCase().includes(studentSearch.toLowerCase())
  ))

  return (
    <main className="portal-content">
      <div className="portal-page-heading">
        <div><span className="portal-overline">AUTHORIZED ADMINISTRATOR</span><h1>Exam operations</h1><p>Manage published content, verified payments and server-scored results.</p></div>
        <button className="portal-secondary-button" type="button" onClick={() => { setLoading(true); refresh() }} disabled={loading}>Refresh data</button>
      </div>
      {errorMessage && <p className="portal-alert portal-alert-error" role="alert">{errorMessage}</p>}
      {notice && <p className="portal-alert portal-alert-success" role="status">{notice}</p>}
      <nav className="admin-tabs" aria-label="Administrator sections">
        {[
          ['papers', 'Papers'],
          ['exams', 'Exams'],
          ['students', 'Students'],
          ['payments', 'Payments'],
          ['results', 'Results & analysis'],
        ].map(([value, label]) => (
          <button className={tab === value ? 'admin-tab admin-tab-active' : 'admin-tab'} type="button" key={value} onClick={() => setTab(value)}>{label}</button>
        ))}
      </nav>

      {tab === 'exams' && (
        <section className="portal-panel">
          <div className="portal-panel-heading"><div><span className="portal-overline">EXAM CATALOG</span><h2>Exam definitions</h2></div><button className="portal-primary-button" type="button" onClick={newExam}>Add exam</button></div>
          {examForm && (
            <form className="portal-admin-form" onSubmit={saveExam}>
              <div className="portal-form-grid">
                <label>Title<input required value={examForm.title} onChange={(event) => setExamForm({ ...examForm, title: event.target.value })} /></label>
                <label>Slug<input required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" value={examForm.slug} onChange={(event) => setExamForm({ ...examForm, slug: event.target.value })} /></label>
                <label>Access<select value={examForm.access_type} onChange={(event) => setExamForm({ ...examForm, access_type: event.target.value })}><option value="free">Free · repeat attempts</option><option value="paid">Paid · one attempt per paper</option></select></label>
                <label>Duration (seconds)<input type="number" min="60" max="86400" required value={examForm.duration_seconds} onChange={(event) => setExamForm({ ...examForm, duration_seconds: event.target.value })} /></label>
                <label>Auto-submit after focus/camera warnings<input type="number" min="1" max="20" required value={examForm.max_violations} onChange={(event) => setExamForm({ ...examForm, max_violations: event.target.value })} /></label>
                <label className="portal-checkbox-label"><input type="checkbox" checked={examForm.is_published} onChange={(event) => setExamForm({ ...examForm, is_published: event.target.checked })} /> Exam visible to students</label>
                <label className="portal-form-wide">Description<textarea rows="2" value={examForm.description} onChange={(event) => setExamForm({ ...examForm, description: event.target.value })} /></label>
              </div>
              <div className="portal-form-actions"><button className="portal-primary-button" disabled={saving}>{saving ? 'Saving…' : 'Save exam'}</button><button type="button" className="portal-quiet-button" onClick={() => setExamForm(null)}>Cancel</button></div>
            </form>
          )}
          {loading ? <p className="portal-muted">Loading exam definitions…</p> : (
            <div className="admin-record-list">{exams.map((exam) => (
              <article className="admin-record" key={exam.id}>
                <div><strong>{exam.title}</strong><span>{exam.slug} · {exam.access_type} · {Math.floor(exam.duration_seconds / 60)} min</span></div>
                <span className={`portal-status ${exam.is_published ? 'status-done' : 'status-active'}`}>{exam.is_published ? 'published' : 'draft'}</span>
                <div className="admin-record-actions">
                  <button className="portal-inline-button" type="button" onClick={() => setExamForm({ ...exam })}>Edit</button>
                  <button className="portal-inline-button inline-danger" type="button" onClick={() => deleteExam(exam)}>Delete</button>
                </div>
              </article>
            ))}</div>
          )}
        </section>
      )}

      {tab === 'papers' && (
        <section className="portal-panel">
          <div className="portal-panel-heading"><div><span className="portal-overline">WEEKLY PAPER PUBLISHING</span><h2>Exam papers</h2></div><button className="portal-primary-button" type="button" onClick={newPaper} disabled={!exams.length}>Create paper</button></div>
          {paperForm && (
            <form className="portal-admin-form" onSubmit={savePaper}>
              <div className="portal-form-grid">
                <label>Exam<select required value={paperForm.exam_id} onChange={(event) => {
                  const examId = event.target.value
                  const exam = exams.find((item) => item.id === examId)
                  setPaperForm({ ...paperForm, exam_id: examId, price_minor: exam?.access_type === 'paid' ? 9900 : 0, currency: 'INR' })
                }}>{exams.map((exam) => <option value={exam.id} key={exam.id}>{exam.title} · {exam.access_type}</option>)}</select></label>
                <label>Paper title<input required value={paperForm.title} onChange={(event) => setPaperForm({ ...paperForm, title: event.target.value })} /></label>
                <label>Week starts (Monday for Pro)<input type="date" required={isPaidPaper && paperForm.is_published} value={paperForm.week_start} onChange={(event) => setPaperForm({ ...paperForm, week_start: event.target.value })} /></label>
                <label>Paper duration (seconds, optional)<input type="number" min="60" max="86400" value={paperForm.duration_seconds} onChange={(event) => setPaperForm({ ...paperForm, duration_seconds: event.target.value })} /></label>
                <label>Available from<input type="datetime-local" required={isPaidPaper && paperForm.is_published} value={paperForm.starts_at} onChange={(event) => setPaperForm({ ...paperForm, starts_at: event.target.value })} /></label>
                <label>Available until<input type="datetime-local" required={isPaidPaper && paperForm.is_published} value={paperForm.ends_at} onChange={(event) => setPaperForm({ ...paperForm, ends_at: event.target.value })} /></label>
                <label>Price (paise; Pro maximum 9,999 = ₹99.99)<input type="number" min={isPaidPaper ? 1 : 0} max={isPaidPaper ? 9999 : 0} step="1" disabled={!isPaidPaper} value={paperForm.price_minor} onChange={(event) => setPaperForm({ ...paperForm, price_minor: event.target.value })} /></label>
                <label>Currency<input value="INR" readOnly /></label>
                <label className="portal-checkbox-label"><input type="checkbox" checked={paperForm.is_published} onChange={(event) => setPaperForm({ ...paperForm, is_published: event.target.checked })} /> Publish paper to students</label>
              </div>
              {isPaidPaper && <p className="portal-form-note">Pro papers are available for one Monday-to-Monday week. Publish a new paper for each week; expired papers are hidden automatically. Each paper costs less than ₹100.</p>}
              <label className="portal-upload-label">Bulk question file (JSON)<input type="file" accept=".json,application/json" onChange={(event) => loadQuestionFile(event.target.files?.[0])} /></label>
              <label className="portal-json-label">Question set JSON <span>Free papers must contain exactly 10 or 20 questions. Correct answers stay server-side.</span>
                <textarea className="portal-json-editor" rows="12" value={questionJson} onChange={(event) => setQuestionJson(event.target.value)} spellCheck="false" />
              </label>
              <div className="portal-form-actions"><button className="portal-primary-button" disabled={saving}>{saving ? 'Saving paper…' : 'Save paper and question set'}</button><button type="button" className="portal-quiet-button" onClick={() => setPaperForm(null)}>Cancel</button></div>
            </form>
          )}
          {loading ? <p className="portal-muted">Loading papers…</p> : papers.length === 0 ? <div className="portal-empty"><strong>No papers have been created.</strong><span>Create an exam definition before adding a weekly paper.</span></div> : (
            <div className="admin-record-list">{papers.map((paper) => {
              const exam = Array.isArray(paper.exams) ? paper.exams[0] : paper.exams
              return (
                <article className="admin-record" key={paper.id}>
                  <div><strong>{paper.title}</strong><span>{exam.title} · {paper.question_count} questions · {paper.week_start || 'No week set'}</span></div>
                  <span className={`portal-status ${paper.is_published ? 'status-done' : 'status-active'}`}>{paper.is_published ? 'published' : 'draft'}</span>
                  <button className="portal-inline-button" type="button" onClick={() => editPaper(paper)}>Edit paper</button>
                </article>
              )
            })}</div>
          )}
        </section>
      )}

      {tab === 'students' && (
        <section className="portal-panel">
          <div className="portal-panel-heading"><div><span className="portal-overline">REGISTERED USERS</span><h2>Students</h2></div><span className="portal-count">{students.length} accounts</span></div>
          <label className="admin-search">Search students<input type="search" value={studentSearch} onChange={(event) => setStudentSearch(event.target.value)} placeholder="Name or email" /></label>
          <div className="portal-table-wrap"><table className="portal-table"><thead><tr><th>Name</th><th>Email</th><th>Registered</th></tr></thead><tbody>
            {filteredStudents.map((student) => <tr key={student.id}><td>{student.full_name || '—'}</td><td>{student.email}</td><td>{formatDate(student.created_at)}</td></tr>)}
          </tbody></table></div>
        </section>
      )}

      {tab === 'payments' && (
        <section className="portal-panel">
          <div className="portal-panel-heading"><div><span className="portal-overline">SERVER-VERIFIED PURCHASES</span><h2>Payments</h2></div><span className="portal-count">{payments.length} records</span></div>
          <div className="portal-table-wrap"><table className="portal-table"><thead><tr><th>Student</th><th>Paper</th><th>Amount</th><th>Status</th><th>Payment reference</th></tr></thead><tbody>
            {payments.map((payment) => <tr key={payment.id}><td>{payment.email}</td><td>{payment.paper_title}</td><td>{formatMoney(payment.amount_minor, payment.currency)}</td><td><span className={`portal-status ${payment.status === 'verified' ? 'status-done' : 'status-active'}`}>{payment.status}</span></td><td>{payment.provider_payment_id || payment.provider_order_id || '—'}</td></tr>)}
          </tbody></table></div>
        </section>
      )}

      {tab === 'results' && (
        <>
          <section className="portal-panel">
            <div className="portal-panel-heading"><div><span className="portal-overline">PAPER PERFORMANCE</span><h2>Exam analysis</h2></div><span className="portal-count">{analytics.length} papers</span></div>
            <div className="portal-table-wrap"><table className="portal-table"><thead><tr><th>Paper</th><th>Exam</th><th>Submitted attempts</th><th>Average score</th><th>Average accuracy</th></tr></thead><tbody>
              {analytics.map((item) => <tr key={item.paper_id}><td>{item.paper_title}</td><td>{item.exam_title}</td><td>{item.attempts_count}</td><td>{item.average_percentage ?? '—'}%</td><td>{item.average_accuracy ?? '—'}%</td></tr>)}
            </tbody></table></div>
          </section>
          <section className="portal-panel">
            <div className="portal-panel-heading"><div><span className="portal-overline">INDIVIDUAL REPORTS</span><h2>Student results</h2></div><span className="portal-count">{results.length} results</span></div>
            <div className="portal-table-wrap"><table className="portal-table"><thead><tr><th>Student</th><th>Paper</th><th>Submitted</th><th>Score</th><th>Percentage</th><th>Accuracy</th></tr></thead><tbody>
              {results.map((result) => <tr key={result.attempt_id}><td>{result.student_name || result.student_email}<small className="table-subtext">{result.student_email}</small></td><td>{result.paper_title}</td><td>{formatDate(result.submitted_at)}</td><td>{result.score} / {result.maximum_score}</td><td>{result.percentage}%</td><td>{result.accuracy}%</td></tr>)}
            </tbody></table></div>
          </section>
        </>
      )}
    </main>
  )
}

function formatMoney(amountMinor, currency = 'INR') {
  if (!Number.isFinite(Number(amountMinor))) return 'Price unavailable'
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(Number(amountMinor) / 100)
  } catch {
    return `${currency} ${(Number(amountMinor) / 100).toFixed(2)}`
  }
}

function formatDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function toLocalDateTime(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 16)
}

function loadRazorpayCheckout() {
  if (window.Razorpay) return Promise.resolve()
  const existing = document.querySelector('script[data-razorpay-checkout]')
  if (existing) {
    return new Promise((resolve, reject) => {
      existing.addEventListener('load', resolve, { once: true })
      existing.addEventListener('error', () => reject(new Error('Could not load Razorpay Checkout.')), { once: true })
    })
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'
    script.async = true
    script.dataset.razorpayCheckout = 'true'
    script.onload = resolve
    script.onerror = () => reject(new Error('Could not load Razorpay Checkout.'))
    document.head.appendChild(script)
  })
}
