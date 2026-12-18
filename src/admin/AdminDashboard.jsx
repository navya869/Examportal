import { useCallback, useEffect, useMemo, useState } from 'react'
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

function responseMessage(payload, fallback) {
  if (typeof payload?.detail === 'string') return payload.detail
  if (Array.isArray(payload?.detail)) return payload.detail.map((item) => item.msg).join(' ')
  return fallback
}

async function fetchDashboard() {
  const response = await fetch('/api/admin/dashboard')
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(responseMessage(payload, 'Could not load student performance.'))
  }
  return payload
}

export default function AdminDashboard({ admin, onClose, onSignOut }) {
  const [dashboard, setDashboard] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [signOutError, setSignOutError] = useState('')
  const [signingOut, setSigningOut] = useState(false)

  const refresh = useCallback(async (showLoading = false) => {
    if (showLoading) {
      setLoading(true)
      setError('')
    }
    try {
      setDashboard(await fetchDashboard())
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not load student performance.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    fetchDashboard()
      .then((data) => {
        if (active) setDashboard(data)
      })
      .catch((requestError) => {
        if (active) setError(requestError instanceof Error ? requestError.message : 'Could not load student performance.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  const students = useMemo(() => {
    const search = query.trim().toLowerCase()
    if (!search) return dashboard?.students || []
    return (dashboard?.students || []).filter((student) => (
      student.name.toLowerCase().includes(search)
      || student.email.toLowerCase().includes(search)
    ))
  }, [dashboard, query])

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
          <article><span>Registered students</span><strong>{dashboard?.student_count ?? '—'}</strong><small>Student accounts</small></article>
          <article><span>Students attempted</span><strong>{dashboard?.attempted_student_count ?? '—'}</strong><small>With submitted exams</small></article>
          <article><span>Total attempts</span><strong>{dashboard?.attempt_count ?? '—'}</strong><small>Submitted exam history</small></article>
          <article><span>Passed attempts</span><strong>{dashboard?.passed_count ?? '—'}</strong><small>Score of 40% or higher</small></article>
          <article><span>Failed attempts</span><strong>{dashboard?.failed_count ?? '—'}</strong><small>Score below 40%</small></article>
          <article><span>Average score</span><strong>{dashboard ? percentage(dashboard.average_score) : '—'}</strong><small>Across submitted attempts</small></article>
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
                onChange={(event) => setQuery(event.target.value)}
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
                    <th>Average</th><th>Best</th><th>Improvement</th><th>History & mistakes</th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((student) => (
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
                        {student.results.length ? (
                          <details className="admin-history-details">
                            <summary>View {student.results.length} {student.results.length === 1 ? 'attempt' : 'attempts'}</summary>
                            <div className="admin-history-list">
                              {student.results.map((result) => (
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
                            </div>
                          </details>
                        ) : <span className="admin-no-attempts">No attempts</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <p className="admin-dashboard-note">
          Scores and mistakes are calculated in the student’s browser for practice. They are reported for progress tracking and are not tamper-resistant or independently verified.
        </p>
      </main>
    </div>
  )
}
