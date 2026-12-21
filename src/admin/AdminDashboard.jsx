import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { examFormats } from '../data/catalog.js'
import { localFreePapers } from '../data/localPapers.js'
import { createPaidPaper } from '../data/paidPapers.js'
import './admin.css'

function percentage(value) {
  return value === null || value === undefined ? '—' : `${Number(value).toFixed(1)}%`
}

function formatImprovement(value) {
  if (value === null || value === undefined) return '—'
  return `${value > 0 ? '+' : ''}${Number(value).toFixed(1)}%`
}

function formatDate(value) {
  if (!value) return '—'
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(value)
}

function formatDetailValue(value, format, row) {
  if (value === null || value === undefined) return '—'
  if (format === 'percentage') return percentage(value)
  if (format === 'timestamp') return formatDate(new Date(value * 1000))
  if (format === 'timestamp_ms') return formatDate(new Date(value))
  if (format === 'money') return `${row.currency || 'INR'} ${(value / 100).toFixed(2)}`
  if (format === 'outcome') return value ? 'Passed' : 'Failed'
  return String(value)
}

function responseMessage(payload, fallback) {
  if (typeof payload?.message === 'string') return payload.message
  if (typeof payload?.detail === 'string') return payload.detail
  if (Array.isArray(payload?.detail)) return payload.detail.map((item) => item.msg).join(' ')
  return fallback
}

async function fetchAdminData(path, fallback) {
  const response = await fetch(path)
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(responseMessage(payload, fallback))
  }
  return payload
}

export default function AdminDashboard({ admin, onClose, onSignOut }) {
  const [dashboard, setDashboard] = useState(null)
  const [overview, setOverview] = useState(null)
  const [papers, setPapers] = useState([])
  const [payments, setPayments] = useState(null)
  const [paymentError, setPaymentError] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [studentPage, setStudentPage] = useState(1)
  const [paymentPage, setPaymentPage] = useState(1)
  const [studentHistory, setStudentHistory] = useState({})
  const [studentActivity, setStudentActivity] = useState({})
  const [selectedMetric, setSelectedMetric] = useState('')
  const [metricDetails, setMetricDetails] = useState(null)
  const [detailsPage, setDetailsPage] = useState(1)
  const [detailsLoading, setDetailsLoading] = useState(false)
  const [detailsError, setDetailsError] = useState('')
  const [selectedPaperId, setSelectedPaperId] = useState('')
  const [paperJson, setPaperJson] = useState('')
  const [publicationStatus, setPublicationStatus] = useState('draft')
  const [publishAt, setPublishAt] = useState('')
  const [paperError, setPaperError] = useState('')
  const [paperNotice, setPaperNotice] = useState('')
  const [savingPaper, setSavingPaper] = useState(false)
  const draftSequence = useRef(0)
  const [signOutError, setSignOutError] = useState('')
  const [signingOut, setSigningOut] = useState(false)

  const refresh = useCallback(async (showLoading = false) => {
    if (showLoading) {
      setLoading(true)
      setError('')
    }
    try {
      const [nextDashboard, nextOverview, nextPapers] = await Promise.all([
        fetchAdminData(`/api/admin/dashboard?page=${studentPage}&page_size=25&search=${encodeURIComponent(searchQuery)}`, 'Could not load student performance.'),
        fetchAdminData('/api/admin/overview', 'Could not load dashboard summary.'),
        fetchAdminData('/api/admin/papers', 'Could not load question papers.'),
      ])
      setDashboard(nextDashboard)
      setOverview(nextOverview)
      setPapers(nextPapers.papers || [])
      try {
        const nextPayments = await fetchAdminData(`/api/admin/payments?page=${paymentPage}&page_size=25`, 'Could not load payment records.')
        setPayments(nextPayments)
        setPaymentError('')
      } catch (paymentRequestError) {
        setPayments(null)
        setPaymentError(paymentRequestError instanceof Error ? paymentRequestError.message : 'Payment reporting is unavailable.')
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not load student performance.')
    } finally {
      setLoading(false)
    }
  }, [studentPage, paymentPage, searchQuery])

  useEffect(() => {
    const timer = window.setTimeout(() => setSearchQuery(query), 300)
    return () => window.clearTimeout(timer)
  }, [query])

  useEffect(() => {
    Promise.resolve().then(refresh)
  }, [refresh])

  useEffect(() => {
    if (!selectedMetric) return undefined
    let active = true
    setDetailsLoading(true)
    setDetailsError('')
    fetchAdminData(
      `/api/admin/metric-details?metric=${encodeURIComponent(selectedMetric)}&page=${detailsPage}&page_size=25`,
      'Could not load metric details.',
    ).then((payload) => {
      if (active) setMetricDetails(payload)
    }).catch((requestError) => {
      if (active) {
        setMetricDetails(null)
        setDetailsError(requestError instanceof Error ? requestError.message : 'Could not load metric details.')
      }
    }).finally(() => {
      if (active) setDetailsLoading(false)
    })
    return () => { active = false }
  }, [selectedMetric, detailsPage])

  useEffect(() => {
    if (!selectedMetric) return undefined
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setSelectedMetric('')
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [selectedMetric])

  const templatePapers = useMemo(() => {
    const paidPapers = examFormats
      .filter((format) => format.accessType === 'paid')
      .map((format) => createPaidPaper(format.examSlug, 1))
      .filter(Boolean)
    const templates = new Map([...localFreePapers, ...paidPapers].map((paper) => [paper.id, paper]))
    papers.forEach((publication) => templates.set(publication.id, publication.paper))
    return [...templates.values()]
  }, [papers])

  const selectedTemplate = templatePapers.find((paper) => paper.id === selectedPaperId)

  function selectPaper(id) {
    setSelectedPaperId(id)
    const paper = templatePapers.find((item) => item.id === id)
    setPaperJson(paper ? JSON.stringify(paper, null, 2) : '')
    setPaperError('')
    setPaperNotice('')
    const published = papers.find((item) => item.id === id)
    setPublicationStatus(published?.status || 'draft')
    setPublishAt(published?.scheduled_at
      ? new Date(published.scheduled_at * 1000).toISOString().slice(0, 16)
      : '')
  }

  function createPaperDraft() {
    if (!selectedTemplate) return
    draftSequence.current += 1
    const paper = {
      ...selectedTemplate,
      id: `${selectedTemplate.examSlug}-custom-${draftSequence.current}`,
      title: `${selectedTemplate.title} · New paper`,
      description: 'Custom question paper.',
    }
    setSelectedPaperId(paper.id)
    setPaperJson(JSON.stringify(paper, null, 2))
    setPublicationStatus('draft')
    setPublishAt('')
    setPaperNotice('')
    setPaperError('')
  }

  async function savePaper(event) {
    event.preventDefault()
    setPaperError('')
    setPaperNotice('')
    let paper
    try {
      paper = JSON.parse(paperJson)
    } catch {
      setPaperError('Paper content must be valid JSON.')
      return
    }
    if (publicationStatus === 'scheduled' && !publishAt) {
      setPaperError('Choose a date and time to schedule publication.')
      return
    }

    setSavingPaper(true)
    try {
      const response = await fetch('/api/admin/papers', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paper,
          status: publicationStatus,
          scheduled_at: publicationStatus === 'scheduled' ? new Date(publishAt).toISOString() : null,
        }),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(responseMessage(payload, 'Could not save this paper.'))
      setPapers((current) => [payload, ...current.filter((item) => item.id !== payload.id)])
      setSelectedPaperId(payload.id)
      setPaperNotice(publicationStatus === 'scheduled' ? 'Paper saved and scheduled.' : `Paper saved as ${publicationStatus}.`)
    } catch (requestError) {
      setPaperError(requestError instanceof Error ? requestError.message : 'Could not save this paper.')
    } finally {
      setSavingPaper(false)
    }
  }

  const students = useMemo(() => {
    const search = query.trim().toLowerCase()
    if (!search) return dashboard?.students || []
    return (dashboard?.students || []).filter((student) => (
      student.name.toLowerCase().includes(search)
      || student.email.toLowerCase().includes(search)
    ))
  }, [dashboard, query])

  async function loadOlderAttempts(student) {
    const current = studentHistory[student.id] || {
      results: student.results,
      page: 1,
      total: student.attempt_count,
    }
    const nextPage = current.page + 1
    setStudentHistory((history) => ({
      ...history,
      [student.id]: { ...current, loading: true, error: '' },
    }))
    try {
      const payload = await fetchAdminData(
        `/api/admin/students/${student.id}/results?page=${nextPage}&page_size=10`,
        'Could not load older student attempts.',
      )
      setStudentHistory((history) => ({
        ...history,
        [student.id]: {
          ...current,
          page: payload.page,
          total: payload.total,
          results: [...current.results, ...payload.results],
          loading: false,
          error: '',
        },
      }))
    } catch (requestError) {
      setStudentHistory((history) => ({
        ...history,
        [student.id]: {
          ...current,
          loading: false,
          error: requestError instanceof Error ? requestError.message : 'Could not load older student attempts.',
        },
      }))
    }
  }

  async function loadStudentActivity(student, nextPage = 1) {
    setStudentActivity((activity) => ({
      ...activity,
      [student.id]: { ...(activity[student.id] || {}), loading: true, error: '' },
    }))
    try {
      const payload = await fetchAdminData(
        `/api/admin/students/${student.id}/activity?page=${nextPage}&page_size=50`,
        'Could not load student activity.',
      )
      setStudentActivity((activity) => {
        const current = activity[student.id] || { events: [] }
        return {
          ...activity,
          [student.id]: {
            ...payload,
            events: nextPage === 1 ? payload.events : [...current.events, ...payload.events],
            loading: false,
            error: '',
          },
        }
      })
    } catch (requestError) {
      setStudentActivity((activity) => ({
        ...activity,
        [student.id]: {
          ...(activity[student.id] || { events: [], page: 1 }),
          loading: false,
          error: requestError instanceof Error ? requestError.message : 'Could not load student activity.',
        },
      }))
    }
  }

  function showMetricDetails(metric) {
    setSelectedMetric(metric)
    setDetailsPage(1)
    setMetricDetails(null)
  }

  async function signOut() {
    setSigningOut(true)
    setSignOutError('')
    try {
      await onSignOut()
    } catch (requestError) {
      setSignOutError(requestError instanceof Error ? requestError.message : 'Unable to sign out.')
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <div className="admin-dashboard">
      <header className="admin-dashboard-header">
        <a className="admin-dashboard-brand" href="#home" onClick={(event) => { event.preventDefault(); onClose() }}>
          <span className="admin-dashboard-mark" aria-hidden="true">E</span>
          <span>exam<span>portal</span></span>
        </a>
        <div className="admin-dashboard-account">
          <span><strong>{admin?.name || 'Administrator'}</strong><small>Administrator</small></span>
          <button type="button" className="admin-dashboard-secondary" onClick={onClose}>Website</button>
          <button type="button" className="admin-dashboard-signout" onClick={signOut} disabled={signingOut}>
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      </header>

      <main className="admin-dashboard-main">
        <div className="admin-dashboard-heading">
          <div>
            <span className="admin-dashboard-eyebrow">ADMINISTRATION · STUDENT OUTCOMES</span>
            <h1>Student performance</h1>
            <p>Review every student’s exam history, results, pass rate, mistakes, and progress.</p>
          </div>
          <button type="button" className="admin-dashboard-refresh" onClick={() => void refresh(true)} disabled={loading}>
            {loading ? 'Refreshing…' : '↻ Refresh data'}
          </button>
        </div>

        {signOutError && <p className="admin-dashboard-error" role="alert">{signOutError}</p>}
        {error && (
          <div className="admin-dashboard-error" role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => void refresh(true)}>Try again</button>
          </div>
        )}

        <section className="admin-dashboard-metrics" aria-label="Student performance summary">
          <button type="button" className="admin-metric-card" onClick={() => showMetricDetails('registered_students')}><span>Registered students</span><strong>{dashboard?.student_count ?? '—'}</strong><small>Student accounts · View details</small></button>
          <button type="button" className="admin-metric-card" onClick={() => showMetricDetails('students_attempted')}><span>Students attempted</span><strong>{dashboard?.attempted_student_count ?? '—'}</strong><small>With submitted exams · View details</small></button>
          <button type="button" className="admin-metric-card" onClick={() => showMetricDetails('total_attempts')}><span>Total attempts</span><strong>{dashboard?.attempt_count ?? '—'}</strong><small>Submitted exam history · View details</small></button>
          <button type="button" className="admin-metric-card" onClick={() => showMetricDetails('passed_attempts')}><span>Passed attempts</span><strong>{dashboard?.passed_count ?? '—'}</strong><small>Score of 40% or higher · View details</small></button>
          <button type="button" className="admin-metric-card" onClick={() => showMetricDetails('failed_attempts')}><span>Failed attempts</span><strong>{dashboard?.failed_count ?? '—'}</strong><small>Score below 40% · View details</small></button>
          <button type="button" className="admin-metric-card" onClick={() => showMetricDetails('average_score')}><span>Average score</span><strong>{dashboard ? percentage(dashboard.average_score) : '—'}</strong><small>Across submitted attempts · View details</small></button>
        </section>

        <section className="admin-dashboard-metrics admin-dashboard-metrics-secondary" aria-label="Website, access, and payment summary">
          <button type="button" className="admin-metric-card" onClick={() => showMetricDetails('unique_visitors')}><span>Unique signed-in students</span><strong>{overview?.unique_visitors ?? '—'}</strong><small>Students with a login session · View details</small></button>
          <button type="button" className="admin-metric-card" onClick={() => showMetricDetails('total_visits')}><span>Sign-in sessions</span><strong>{overview?.total_visits ?? '—'}</strong><small>Login sessions recorded · View details</small></button>
          <button type="button" className="admin-metric-card" onClick={() => showMetricDetails('free_attempts')}><span>Free paper attempts</span><strong>{overview?.free_attempts ?? '—'}</strong><small>Submitted practice results · View details</small></button>
          <button type="button" className="admin-metric-card" onClick={() => showMetricDetails('paid_attempts')}><span>Paid paper attempts</span><strong>{overview?.paid_attempts ?? '—'}</strong><small>Submitted Pro results · View details</small></button>
          <button type="button" className="admin-metric-card" onClick={() => showMetricDetails('paid_members')}><span>Paid members</span><strong>{overview?.paid_member_count ?? '—'}</strong><small>Payment reporting not configured · View details</small></button>
          <button type="button" className="admin-metric-card" onClick={() => showMetricDetails('purchase_count')}><span>Verified purchases</span><strong>{overview?.purchase_count ?? '—'}</strong><small>Payment reporting not configured · View details</small></button>
          <button type="button" className="admin-metric-card" onClick={() => showMetricDetails('verified_revenue')}><span>Verified revenue</span><strong>{overview?.revenue_minor === null || overview?.revenue_minor === undefined ? '—' : `₹${(overview.revenue_minor / 100).toFixed(2)}`}</strong><small>Payment reporting not configured · View details</small></button>
        </section>

        <section className="admin-dashboard-panel admin-paper-editor">
          <div className="admin-dashboard-panel-heading">
            <div>
              <span className="admin-dashboard-eyebrow">DATABASE-BACKED QUESTION PAPERS</span>
              <h2>Edit or schedule a paper</h2>
            </div>
          </div>
          <form className="admin-paper-form" onSubmit={savePaper}>
            <label>
              <span>Paper template</span>
              <select value={selectedPaperId} onChange={(event) => selectPaper(event.target.value)} required>
                <option value="">Select a free paper or Pro paper template</option>
                {templatePapers.map((paper) => (
                  <option value={paper.id} key={paper.id}>{paper.title} · {paper.examSlug}</option>
                ))}
              </select>
            </label>
            <button type="button" className="admin-dashboard-secondary" onClick={createPaperDraft} disabled={!selectedTemplate}>
              Create a new paper from this template
            </button>
            <label className="admin-paper-json-field">
              <span>Paper content (JSON). Edit question prompts, options, answers, and explanations here.</span>
              <textarea
                value={paperJson}
                onChange={(event) => setPaperJson(event.target.value)}
                placeholder="Select a paper template to begin."
                rows={14}
                spellCheck="false"
                required
              />
            </label>
            <div className="admin-paper-schedule-row">
              <label>
                <span>Publication</span>
                <select value={publicationStatus} onChange={(event) => setPublicationStatus(event.target.value)}>
                  <option value="draft">Save as draft</option>
                  <option value="published">Publish now</option>
                  <option value="scheduled">Schedule publication</option>
                </select>
              </label>
              {publicationStatus === 'scheduled' && (
                <label>
                  <span>Publish at your local time</span>
                  <input type="datetime-local" value={publishAt} onChange={(event) => setPublishAt(event.target.value)} required />
                </label>
              )}
              <button type="submit" className="admin-dashboard-signout" disabled={savingPaper || !selectedPaperId}>
                {savingPaper ? 'Saving…' : 'Save paper'}
              </button>
            </div>
            {paperError && <p className="admin-dashboard-error" role="alert">{paperError}</p>}
            {paperNotice && <p className="admin-paper-success" role="status">{paperNotice}</p>}
          </form>
          {papers.length > 0 && (
            <div className="admin-paper-publications">
              <h3>Saved papers</h3>
              <ul>
                {papers.map((publication) => (
                  <li key={publication.id}>
                    <strong>{publication.paper.title}</strong>
                    <span>{publication.status === 'scheduled'
                      ? `Scheduled · ${formatDate(new Date(publication.scheduled_at * 1000))}`
                      : publication.status}</span>
                    <button type="button" onClick={() => selectPaper(publication.id)}>Edit</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section className="admin-dashboard-panel admin-payments-panel">
          <div className="admin-dashboard-panel-heading">
            <div>
              <span className="admin-dashboard-eyebrow">VERIFIED RAZORPAY PURCHASES</span>
              <h2>Payment records</h2>
            </div>
          </div>
          {paymentError ? (
            <p className="admin-dashboard-error" role="status">{paymentError}</p>
          ) : !payments?.payments?.length ? (
            <p className="admin-dashboard-empty">No verified purchases yet.</p>
          ) : (
            <div className="admin-dashboard-table-wrap">
              <table className="admin-dashboard-table">
                <thead><tr><th>Student</th><th>Paper</th><th>Amount</th><th>Paid at</th><th>Payment ID</th></tr></thead>
                <tbody>
                  {payments.payments.map((payment) => (
                    <tr key={payment.id}>
                      <td data-label="Student"><div className="admin-student-cell"><strong>{payment.student_name}</strong><span>{payment.student_email}</span></div></td>
                      <td data-label="Paper">{payment.exam_slug}</td>
                      <td data-label="Amount">{payment.currency} {(payment.amount_minor / 100).toFixed(2)}</td>
                      <td data-label="Paid at">{formatDate(new Date(payment.paid_at * 1000))}</td>
                      <td data-label="Payment ID">{payment.razorpay_payment_id}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {payments?.total > 0 && (
            <div className="admin-pagination" aria-label="Payment pages">
              <button type="button" onClick={() => setPaymentPage((page) => Math.max(1, page - 1))} disabled={paymentPage <= 1 || loading}>Previous</button>
              <span>Page {payments.page} of {Math.max(1, Math.ceil(payments.total / payments.page_size))} · {payments.total} payments</span>
              <button
                type="button"
                onClick={() => setPaymentPage((page) => Math.min(Math.ceil(payments.total / payments.page_size), page + 1))}
                disabled={paymentPage >= Math.ceil(payments.total / payments.page_size) || loading}
              >Next</button>
            </div>
          )}
        </section>

        <section className="admin-dashboard-panel">
          <div className="admin-dashboard-panel-heading">
            <div>
              <span className="admin-dashboard-eyebrow">RANKED BY AVERAGE SCORE</span>
              <h2>Student leaderboard & history</h2>
            </div>
            <label className="admin-dashboard-search">
              <span aria-hidden="true">⌕</span>
              <input
                type="search"
                value={query}
                onChange={(event) => { setQuery(event.target.value); setStudentPage(1) }}
                placeholder="Search students"
                aria-label="Search students by name or email"
              />
            </label>
          </div>

          {loading && !dashboard ? (
            <p className="admin-dashboard-empty" role="status">Loading student results…</p>
          ) : !error && students.length === 0 ? (
            <p className="admin-dashboard-empty">
              {query ? 'No students match your search.' : 'No student accounts or submitted results yet.'}
            </p>
          ) : (
            <div className="admin-dashboard-table-wrap">
              <table className="admin-dashboard-table">
                <thead>
                  <tr>
                    <th>Rank</th><th>Student</th><th>Attempts</th><th>Passed</th><th>Failed</th>
                    <th>Average</th><th>Best</th><th>Improvement</th><th>History & mistakes</th><th>Login & activity</th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((student) => {
                    const history = studentHistory[student.id] || {
                      results: student.results,
                      page: 1,
                      total: student.attempt_count,
                    }
                    return (
                    <tr key={student.id}>
                      <td data-label="Rank"><span className={student.rank === 1 ? 'admin-rank admin-rank-first' : 'admin-rank'}>{student.rank ? `#${student.rank}` : '—'}</span></td>
                      <td data-label="Student"><div className="admin-student-cell"><strong>{student.name}</strong><span>{student.email}</span></div></td>
                      <td data-label="Attempts">{student.attempt_count}</td>
                      <td data-label="Passed">{student.passed_count}</td>
                      <td data-label="Failed">{student.failed_count}</td>
                      <td data-label="Average" className="admin-score-cell">{percentage(student.average_score)}</td>
                      <td data-label="Best">{percentage(student.highest_score)}</td>
                      <td data-label="Improvement" className={student.improvement > 0 ? 'admin-improvement-positive' : student.improvement < 0 ? 'admin-improvement-negative' : ''}>
                        {formatImprovement(student.improvement)}
                      </td>
                      <td data-label="History & mistakes">
                        {student.attempt_count ? (
                          <details className="admin-history-details">
                            <summary>View {student.attempt_count} {student.attempt_count === 1 ? 'attempt' : 'attempts'}</summary>
                            <div className="admin-history-list">
                              {history.results.map((result) => (
                                <article className="admin-attempt-card" key={result.attempt_id}>
                                  <div className="admin-attempt-heading">
                                    <div><strong>{result.paper_title}</strong><span>{formatDate(result.submitted_at)}</span></div>
                                    <span className={result.passed ? 'admin-status-pass' : 'admin-status-fail'}>
                                      {result.passed ? 'Passed' : 'Failed'}
                                    </span>
                                  </div>
                                  <div className="admin-attempt-metrics">
                                    <span>Score <strong>{result.score} / {result.maximum_score} ({percentage(result.percentage)})</strong></span>
                                    <span>Accuracy <strong>{percentage(result.accuracy)}</strong></span>
                                    <span>Correct / wrong / skipped <strong>{result.correct_count} / {result.incorrect_count} / {result.unanswered_count}</strong></span>
                                  </div>
                                  {result.mistakes.length > 0 ? (
                                    <details className="admin-mistakes-details">
                                      <summary>{result.mistakes.length} mistakes or skipped questions</summary>
                                      <div className="admin-mistake-list">
                                        {result.mistakes.map((mistake) => (
                                          <article className="admin-mistake" key={mistake.question_id}>
                                            <strong>{mistake.question_id}</strong>
                                            <p>{mistake.prompt}</p>
                                            <span>Your answer: {mistake.selected_answer || 'No answer submitted'}</span>
                                            <span>Correct answer: {mistake.correct_answer}</span>
                                            {mistake.explanation && <small>{mistake.explanation}</small>}
                                          </article>
                                        ))}
                                      </div>
                                    </details>
                                  ) : <p className="admin-no-mistakes">No incorrect or skipped questions.</p>}
                                </article>
                              ))}
                              {history.error && <p className="admin-dashboard-error" role="alert">{history.error}</p>}
                              {history.results.length < history.total && (
                                <button
                                  type="button"
                                  className="admin-history-more"
                                  onClick={() => void loadOlderAttempts(student)}
                                  disabled={history.loading}
                                >
                                  {history.loading ? 'Loading…' : `Load older attempts (${history.total - history.results.length} remaining)`}
                                </button>
                              )}
                            </div>
                          </details>
                        ) : <span className="admin-no-attempts">No attempts</span>}
                      </td>
                      <td data-label="Login & activity">
                        <details
                          className="admin-student-activity"
                          onToggle={(event) => {
                            if (event.currentTarget.open && !studentActivity[student.id]) {
                              void loadStudentActivity(student)
                            }
                          }}
                        >
                          <summary>View activity timeline</summary>
                          {studentActivity[student.id]?.loading && <p className="admin-dashboard-empty">Loading account activity…</p>}
                          {studentActivity[student.id]?.error && <p className="admin-dashboard-error" role="alert">{studentActivity[student.id].error}</p>}
                          {studentActivity[student.id]?.events?.map((activity, index) => (
                            <article className="admin-activity-event" key={`${activity.session_id || 'event'}-${activity.occurred_at}-${index}`}>
                              <time>{formatDate(new Date(activity.occurred_at))}</time>
                              <strong>{activity.event_type.replace(/_/g, ' ')}</strong>
                              {activity.details?.paperId && <span>Paper: {activity.details.paperId}</span>}
                              {activity.details?.questionId && <span>Question: {activity.details.questionId}</span>}
                              {Number.isInteger(activity.details?.answerIndex) && <span>Selected option: {activity.details.answerIndex + 1}</span>}
                              {activity.details?.reason && <span>Detail: {activity.details.reason}</span>}
                              {activity.details?.section && <span>Section: {activity.details.section}</span>}
                              {activity.details?.score !== undefined && <span>Score: {percentage(activity.details.score)}</span>}
                            </article>
                          ))}
                          {studentActivity[student.id]?.events?.length === 0 && !studentActivity[student.id]?.loading && (
                            <p className="admin-dashboard-empty">No activity events recorded.</p>
                          )}
                          {studentActivity[student.id]?.events?.length < studentActivity[student.id]?.total && (
                            <button
                              type="button"
                              className="admin-history-more"
                              onClick={() => void loadStudentActivity(student, (studentActivity[student.id]?.page || 1) + 1)}
                              disabled={studentActivity[student.id]?.loading}
                            >
                              {studentActivity[student.id]?.loading ? 'Loading…' : 'Load older activity'}
                            </button>
                          )}
                        </details>
                      </td>
                    </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
          {dashboard && (
            <div className="admin-pagination" aria-label="Student pages">
              <button type="button" onClick={() => setStudentPage((page) => Math.max(1, page - 1))} disabled={studentPage <= 1 || loading}>Previous</button>
              <span>Page {dashboard.page} of {dashboard.page_count} · {dashboard.filtered_student_count} students</span>
              <button type="button" onClick={() => setStudentPage((page) => Math.min(dashboard.page_count, page + 1))} disabled={studentPage >= dashboard.page_count || loading}>Next</button>
            </div>
          )}
        </section>

        <p className="admin-dashboard-note">
          Scores and mistakes are calculated in the student’s browser for practice. They are reported for progress tracking and are not tamper-resistant or independently verified.
        </p>
      </main>
      {selectedMetric && (
        <div className="admin-details-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setSelectedMetric('')
        }}>
          <section className="admin-details-dialog" role="dialog" aria-modal="true" aria-labelledby="admin-details-title">
            <header className="admin-details-heading">
              <div>
                <span className="admin-dashboard-eyebrow">DASHBOARD METRIC DETAILS</span>
                <h2 id="admin-details-title">{metricDetails?.title || 'Loading metric details'}</h2>
                {metricDetails && <p>{metricDetails.total} records · Page {metricDetails.page} of {metricDetails.page_count}</p>}
              </div>
              <button type="button" className="admin-dashboard-secondary" onClick={() => setSelectedMetric('')} aria-label="Close metric details">Close</button>
            </header>
            {metricDetails && Object.keys(metricDetails.summary).length > 0 && (
              <div className="admin-details-summary">
                {Object.entries(metricDetails.summary).map(([key, value]) => (
                  <span key={key}><strong>{key.replace(/_/g, ' ')}:</strong> {key === 'revenue_minor' ? `INR ${(value / 100).toFixed(2)}` : value}</span>
                ))}
              </div>
            )}
            {detailsLoading ? (
              <p className="admin-dashboard-empty" role="status">Loading details…</p>
            ) : detailsError ? (
              <p className="admin-dashboard-error" role="alert">{detailsError}</p>
            ) : !metricDetails?.rows.length ? (
              <p className="admin-dashboard-empty">No records are available for this metric yet.</p>
            ) : (
              <div className="admin-dashboard-table-wrap admin-details-table-wrap">
                <table className="admin-dashboard-table">
                  <thead><tr>{metricDetails.columns.map((column) => <th key={column.key}>{column.label}</th>)}</tr></thead>
                  <tbody>
                    {metricDetails.rows.map((row, index) => (
                      <tr key={`${index}-${row.student_email || row.visitor_id || row.razorpay_payment_id || row.paper_title || ''}`}>
                        {metricDetails.columns.map((column) => (
                          <td key={column.key} data-label={column.label}>
                            {formatDetailValue(row[column.key], column.format, row)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {metricDetails && metricDetails.page_count > 1 && (
              <div className="admin-pagination" aria-label="Metric detail pages">
                <button type="button" onClick={() => setDetailsPage((page) => Math.max(1, page - 1))} disabled={detailsPage <= 1 || detailsLoading}>Previous</button>
                <span>Page {metricDetails.page} of {metricDetails.page_count}</span>
                <button type="button" onClick={() => setDetailsPage((page) => Math.min(metricDetails.page_count, page + 1))} disabled={detailsPage >= metricDetails.page_count || detailsLoading}>Next</button>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
