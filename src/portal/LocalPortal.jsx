import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { categories, examFormats } from '../data/catalog.js'
import { localFreePapers } from '../data/localPapers.js'
import { createPaidPaper, paidPaperFromId } from '../data/paidPapers.js'
import { getFacePose, isFaceTurned } from './facePose.js'
import {
  LOCAL_ATTEMPTS_KEY,
  LOCAL_BOOKMARKS_KEY,
  LOCAL_RECENT_KEY,
  LOCAL_STUDY_PLAN_KEY,
  calculateAchievements,
  calculateExamComparison,
  calculateLocalDashboard,
  calculateStudyStreak,
  readLocalJson,
  readLocalAttempts,
  readLocalProfile,
  selectNextPaper,
  scoreLocalPaper,
  writeLocalAttempts,
  writeLocalProfile,
  writeLocalJson,
} from './localExamStore.js'
import { resultFeedback } from './resultFeedback.js'
import './portal.css'

const warningLimit = 5
const paperById = new Map(localFreePapers.map((paper) => [paper.id, paper]))
const publishedPaperById = new Map()
const paidFormats = examFormats.filter((format) => format.accessType === 'paid')

function getPaperById(id) {
  return publishedPaperById.get(id) || paperById.get(id) || paidPaperFromId(id)
}

function nextPaidPaper(format, attempts) {
  const prefix = `${format.examSlug}-variant-`
  const matchingAttempts = attempts.filter((attempt) => (
    typeof attempt.paperId === 'string' && attempt.paperId.startsWith(prefix)
  ))
  const inProgress = matchingAttempts
    .filter((attempt) => attempt.status === 'in_progress')
    .sort((a, b) => b.startedAt - a.startedAt)[0]
  if (inProgress) return getPaperById(inProgress.paperId)

  const latestVariant = matchingAttempts.reduce((latest, attempt) => {
    const paper = paidPaperFromId(attempt.paperId)
    const variant = Number(paper?.id.match(/-variant-(\d+)$/)?.[1] || 0)
    return Math.max(latest, variant)
  }, 0)
  const nextPaper = createPaidPaper(format.examSlug, latestVariant + 1)
  return nextPaper ? getPaperById(nextPaper.id) : null
}

function messageFrom(error, fallback) {
  return error instanceof Error ? error.message : fallback
}

function makeWarning(type) {
  const createdAt = Date.now()
  return { id: `${createdAt}-${type}`, type, createdAt }
}

function formatDate(value) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

function formatMoney(priceMinor) {
  return `₹${(priceMinor / 100).toFixed(0)}`
}

function loadRazorpayScript() {
  return new Promise((resolve, reject) => {
    if (window.Razorpay) {
      resolve(true)
      return
    }
    const existing = document.querySelector('script[data-razorpay-checkout]')
    if (existing) {
      existing.addEventListener('load', () => resolve(true), { once: true })
      existing.addEventListener('error', () => reject(new Error('Could not load Razorpay checkout.')), { once: true })
      return
    }
    const script = document.createElement('script')
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'
    script.async = true
    script.dataset.razorpayCheckout = 'true'
    script.onload = () => resolve(true)
    script.onerror = () => reject(new Error('Could not load Razorpay checkout.'))
    document.body.appendChild(script)
  })
}

function readInitialAttempts() {
  try {
    return { attempts: readLocalAttempts(window.localStorage), error: '' }
  } catch (error) {
    return { attempts: [], error: messageFrom(error, 'Browser storage is unavailable. Progress will not persist.') }
  }
}

function newAttempt(paper, fullscreenEntered, attentionMonitoring, studentId) {
  const startedAt = Date.now()
  return {
    id: globalThis.crypto?.randomUUID?.() || `attempt-${startedAt}-${Math.random().toString(16).slice(2)}`,
    studentId,
    paperId: paper.id,
    status: 'in_progress',
    startedAt,
    expiresAt: startedAt + paper.durationSeconds * 1000,
    answers: {},
    reviewed: [],
    warnings: [],
    warningCount: 0,
    fullscreenEntered,
    attentionMonitoring,
  }
}

export default function LocalPortal({ onClose, examIntent, onExamIntentHandled, student, onSignOut }) {
  const studentId = student?.id
  const [initial] = useState(readInitialAttempts)
  const [attempts, setAttempts] = useState(initial.attempts)
  const attemptsRef = useRef(initial.attempts)
  const [storageError, setStorageError] = useState(initial.error)
  const [workspaceView, setWorkspaceView] = useState('Practice')
  const [profile, setProfile] = useState(() => readLocalProfile(window.localStorage))
  const [profileDraft, setProfileDraft] = useState(profile)
  const [bookmarks, setBookmarks] = useState(() => readLocalJson(window.localStorage, LOCAL_BOOKMARKS_KEY, []))
  const [recentPapers, setRecentPapers] = useState(() => readLocalJson(window.localStorage, LOCAL_RECENT_KEY, []))
  const [studyPlan, setStudyPlan] = useState(() => readLocalJson(window.localStorage, LOCAL_STUDY_PLAN_KEY, { dailyMinutes: 30, weeklyGoal: 3, targetDate: '' }))
  const [activityRange, setActivityRange] = useState('Weekly')
  const [rangeNow] = useState(() => Date.now())
  const [selectedCategory, setSelectedCategory] = useState('All')
  const [paperSearch, setPaperSearch] = useState('')
  const [selectedPaper, setSelectedPaper] = useState(null)
  const [activeAttempt, setActiveAttempt] = useState(null)
  const [activeResult, setActiveResult] = useState(null)
  const [purchasePrompt, setPurchasePrompt] = useState(null)
  const [purchasedExamSlugs, setPurchasedExamSlugs] = useState([])
  const [purchasesLoaded, setPurchasesLoaded] = useState(false)
  const [publishedPapers, setPublishedPapers] = useState([])
  const [stream, setStream] = useState(null)
  const streamRef = useRef(null)
  const [errorMessage, setErrorMessage] = useState('')
  const [notice, setNotice] = useState('')
  const [submissionSyncStatus, setSubmissionSyncStatus] = useState('idle')
  const [submissionSyncError, setSubmissionSyncError] = useState('')
  const paperCatalog = useMemo(() => {
    const catalog = new Map(localFreePapers.map((paper) => [paper.id, paper]))
    publishedPapers.forEach((paper) => catalog.set(paper.id, paper))
    return [...catalog.values()].filter((paper) => paper.accessType !== 'paid')
  }, [publishedPapers])

  const syncSubmittedAttempt = useCallback(async (attempt) => {
    if (!studentId || String(attempt.studentId) !== String(studentId)) {
      throw new Error('This attempt is not associated with the signed-in student.')
    }
    const paper = getPaperById(attempt.paperId)
    if (!attempt.result || !attempt.submittedAt) {
      throw new Error('This saved attempt does not contain a complete result.')
    }
    const questionResultById = new Map(
      attempt.result.questionResults.map((item) => [item.questionId, item]),
    )
    const mistakes = (paper?.questions || []).flatMap((question) => {
      const detail = questionResultById.get(question.id)
      if (!detail || detail.correct) return []
      const selected = Number.isInteger(detail.selectedIndex)
        ? question.options[detail.selectedIndex]
        : null
      const correct = question.options[question.answerIndex]
      return [{
        question_id: question.id,
        prompt: question.prompt,
        selected_answer: selected ? `${selected.label}. ${selected.text}` : null,
        correct_answer: correct ? `${correct.label}. ${correct.text}` : 'Unavailable',
        explanation: question.explanation || null,
      }]
    })
    const response = await fetch('/api/results', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        attempt_id: attempt.id,
        paper_id: attempt.paperId,
        paper_title: paper?.title || attempt.paperId,
        started_at: attempt.startedAt,
        submitted_at: attempt.submittedAt,
        score: attempt.result.score,
        maximum_score: attempt.result.maximumScore,
        percentage: attempt.result.percentage,
        accuracy: attempt.result.accuracy,
        correct_count: attempt.result.correctCount,
        incorrect_count: attempt.result.incorrectCount,
        unanswered_count: attempt.result.unansweredCount,
        mistakes,
      }),
    })
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}))
      throw new Error(typeof payload.detail === 'string' ? payload.detail : 'Could not sync this practice result.')
    }
  }, [studentId])

  useEffect(() => {
    let active = true
    attemptsRef.current
      .filter((attempt) => (
        attempt.status === 'submitted' && String(attempt.studentId) === String(studentId)
      ))
      .forEach((attempt) => {
        syncSubmittedAttempt(attempt).catch((error) => {
          if (active) {
            setErrorMessage(`A saved result could not be synced to the admin dashboard: ${messageFrom(error, 'request failed')}`)
          }
        })
      })
    return () => { active = false }
  }, [studentId, syncSubmittedAttempt])

  useEffect(() => {
    let active = true
    fetch('/api/payments/purchases')
      .then((response) => {
        if (!response.ok) throw new Error('Could not load purchases.')
        return response.json()
      })
      .then((payload) => {
        if (active) {
          setPurchasedExamSlugs(payload.exam_slugs || [])
          setPurchasesLoaded(true)
        }
      })
      .catch((error) => {
        if (active) {
          setErrorMessage(messageFrom(error, 'Could not load paid-paper access.'))
          setPurchasesLoaded(true)
        }
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    fetch('/api/papers/available')
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(typeof payload.detail === 'string' ? payload.detail : 'Could not load published question papers.')
        return payload.papers || []
      })
      .then((papers) => {
        if (!active) return
        publishedPaperById.clear()
        papers.forEach((paper) => publishedPaperById.set(paper.id, paper))
        setPublishedPapers(papers)
      })
      .catch((error) => {
        if (active) setErrorMessage(messageFrom(error, 'Could not load published question papers.'))
      })
    return () => { active = false }
  }, [])

  function persistAttempts(nextAttempts) {
    attemptsRef.current = nextAttempts
    setAttempts(nextAttempts)
    try {
      writeLocalAttempts(window.localStorage, nextAttempts)
      setStorageError('')
    } catch (error) {
      setStorageError(`Your current session is still available, but this browser could not save it: ${messageFrom(error, 'storage is unavailable')}`)
    }
  }

  function saveProfile(event) {
    event.preventDefault()
    try {
      writeLocalProfile(window.localStorage, profileDraft)
      setProfile(profileDraft)
      setNotice('Local profile updated.')
    } catch (error) {
      setStorageError(messageFrom(error, 'Unable to save your local profile.'))
    }
  }

  function toggleBookmark(paperId) {
    const next = bookmarks.includes(paperId)
      ? bookmarks.filter((id) => id !== paperId)
      : [paperId, ...bookmarks]
    setBookmarks(next)
    try {
      writeLocalJson(window.localStorage, LOCAL_BOOKMARKS_KEY, next)
    } catch (error) {
      setStorageError(messageFrom(error, 'Unable to save bookmarks.'))
    }
  }

  function openPaper(paper) {
    const selected = paper.accessType === 'paid'
      ? getPaperById(paper.id)
      : selectNextPaper(paperCatalog, attemptsRef.current, paper)
    if (!selected) {
      setErrorMessage('No paper is available for this exam.')
      return
    }
    const next = [selected.id, ...recentPapers.filter((id) => id !== selected.id)].slice(0, 8)
    setRecentPapers(next)
    try {
      writeLocalJson(window.localStorage, LOCAL_RECENT_KEY, next)
    } catch (error) {
      setStorageError(messageFrom(error, 'Unable to save recent exam activity.'))
    }
    setSelectedPaper(selected)
    setErrorMessage('')
  }

  function openPaidPaper(format) {
    if (!purchasedExamSlugs.includes(format.examSlug)) {
      setPurchasePrompt(format)
      return
    }
    const paper = nextPaidPaper(format, attemptsRef.current)
    if (paper) openPaper(paper)
  }

  function handlePaidUnlock(examSlug) {
    setPurchasedExamSlugs((slugs) => [...new Set([...slugs, examSlug])])
    const format = paidFormats.find((item) => item.examSlug === examSlug)
    if (format) setSelectedPaper(nextPaidPaper(format, attemptsRef.current))
    setPurchasePrompt(null)
  }

  function saveStudyPlan(event) {
    event.preventDefault()
    try {
      writeLocalJson(window.localStorage, LOCAL_STUDY_PLAN_KEY, studyPlan)
      setNotice('Study plan saved on this device.')
    } catch (error) {
      setStorageError(messageFrom(error, 'Unable to save the study plan.'))
    }
  }

  function printCertificate(attempt, paper) {
    if (!attempt?.result || attempt.result.percentage < 40) return
    const certificateWindow = window.open('', '_blank', 'noopener,noreferrer')
    if (!certificateWindow) {
      setNotice('Your browser blocked the certificate window. Allow pop-ups and try again.')
      return
    }
    const studentName = profile.name?.trim() || 'Exam Portal Student'
    certificateWindow.document.write(`<!doctype html><html><head><title>Practice Certificate</title><style>
      body{font-family:'DM Sans',sans-serif;margin:0;display:grid;min-height:100vh;place-items:center;background:#f7f5fb;color:#24213b}
      article{width:760px;max-width:calc(100vw - 60px);padding:55px;text-align:center;border:10px solid #7654d9;outline:2px solid #d9d0ef;outline-offset:-20px;background:white}
      h1{font-size:38px;margin:18px 0}h2{font-size:28px;margin:12px 0;color:#7654d9}.score{font-size:22px;font-weight:bold}.meta{margin-top:28px;font-size:13px;color:#777487}
      @media print{body{background:white}article{max-width:none}}
    </style></head><body><article><p>EXAM PORTAL</p><h1>Certificate of Practice Completion</h1><p>This certifies that</p><h2>${studentName.replace(/[<>&]/g, '')}</h2><p>completed</p><p><strong>${paper?.title || 'Practice examination'}</strong></p><p class="score">${attempt.result.percentage}% score</p><div class="meta">Issued ${new Date(attempt.submittedAt).toLocaleDateString()} · Browser-verified practice record · Not an official certification</div></article><script>window.onload=()=>window.print()<\\/script></body></html>`)
    certificateWindow.document.close()
  }

  function saveAttempt(updatedAttempt) {
    const previous = attemptsRef.current
    const index = previous.findIndex((attempt) => attempt.id === updatedAttempt.id)
    const next = index === -1
      ? [...previous, updatedAttempt]
      : previous.map((attempt) => attempt.id === updatedAttempt.id ? updatedAttempt : attempt)
    persistAttempts(next)
  }

  async function beginAttempt(paper, settings) {
    setErrorMessage('')
    setNotice('')
    let cameraStream = null
    let fullscreenEntered = false
    try {
      if (settings.useCamera) {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser does not support camera access.')
        cameraStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false })
      }

      if (document.fullscreenEnabled && document.documentElement.requestFullscreen) {
        try {
          await document.documentElement.requestFullscreen()
          fullscreenEntered = Boolean(document.fullscreenElement)
        } catch {
          fullscreenEntered = false
        }
      }

      const savedAttempt = attemptsRef.current.find((attempt) => (
        attempt.paperId === paper.id
        && attempt.status === 'in_progress'
        && (!attempt.studentId || String(attempt.studentId) === String(studentId))
      ))
      const attempt = savedAttempt
        ? {
          ...savedAttempt,
          studentId,
          fullscreenEntered,
          attentionMonitoring: settings.attentionMonitoring,
        }
        : newAttempt(paper, fullscreenEntered, settings.attentionMonitoring, studentId)

      if (!savedAttempt || !savedAttempt.studentId) saveAttempt(attempt)
      setStream(cameraStream)
      setSelectedPaper(null)
      setActiveResult(null)
      setActiveAttempt(attempt)
      onExamIntentHandled?.()
    } catch (error) {
      cameraStream?.getTracks().forEach((track) => track.stop())
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {})
      setErrorMessage(messageFrom(error, 'Unable to start the practice paper.'))
      throw error
    }
  }

  function finishAttempt(attempt, paper, reason) {
    const completed = {
      ...attempt,
      status: 'submitted',
      submittedAt: Date.now(),
      submissionReason: reason,
      result: scoreLocalPaper(paper, attempt.answers),
    }
    setSubmissionSyncStatus('syncing')
    setSubmissionSyncError('')
    saveAttempt(completed)
    syncSubmittedAttempt(completed)
      .then(() => setSubmissionSyncStatus('synced'))
      .catch((error) => {
        setSubmissionSyncStatus('error')
        setSubmissionSyncError(messageFrom(error, 'Could not sync this practice result.'))
      })
    setActiveAttempt(null)
    setActiveResult({ attempt: completed, paper })
    stream?.getTracks().forEach((track) => track.stop())
    setStream(null)
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
  }

  function clearSavedAttempts() {
    if (!window.confirm('Clear all attempts and results saved in this browser? This cannot be undone.')) return
    try {
      window.localStorage.removeItem(LOCAL_ATTEMPTS_KEY)
      attemptsRef.current = []
      setAttempts([])
      setStorageError('')
      setNotice('Local attempts and results have been cleared.')
    } catch (error) {
      setStorageError(messageFrom(error, 'Unable to clear local exam data.'))
    }
  }

  useEffect(() => {
    streamRef.current = stream
  }, [stream])

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach((track) => track.stop())
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
  }, [])

  const intentFreePaper = examIntent?.accessType === 'free'
    ? selectNextPaper(
      paperCatalog,
        attempts,
      paperCatalog.find((paper) => paper.examSlug === examIntent.slug) || { examSlug: examIntent.slug },
      )
    : null
  const intentPaidFormat = examIntent?.accessType === 'paid'
    ? paidFormats.find((format) => format.examSlug === examIntent.slug)
    : null
  const intentPaidPaper = intentPaidFormat && purchasedExamSlugs.includes(intentPaidFormat.examSlug)
    ? nextPaidPaper(intentPaidFormat, attempts)
    : null
  const preflightPaper = selectedPaper || intentFreePaper || intentPaidPaper
  const categoryFilteredPapers = selectedCategory === 'All'
    ? paperCatalog
    : paperCatalog.filter((paper) => {
        const category = categories.find((item) => item.short === selectedCategory)
        return paper.examSlug === category?.freeExamSlug
      })
  const normalizedPaperSearch = paperSearch.trim().toLowerCase()
  const filteredPapers = normalizedPaperSearch
    ? normalizedPaperSearch === 'paid'
      ? []
      : categoryFilteredPapers.filter((paper) =>
          [paper.title, paper.examTitle, paper.description, 'free']
            .filter(Boolean)
            .some((text) => text.toLowerCase().includes(normalizedPaperSearch)))
    : categoryFilteredPapers
  const filteredPaidFormats = normalizedPaperSearch === 'free'
    ? []
    : normalizedPaperSearch === 'paid'
      ? paidFormats
      : normalizedPaperSearch
        ? paidFormats.filter((format) =>
            [format.title, format.category, format.label, format.description, 'paid']
              .filter(Boolean)
              .some((text) => text.toLowerCase().includes(normalizedPaperSearch)))
        : paidFormats
  const filteredPublishedPaidPapers = normalizedPaperSearch === 'free'
    ? []
    : publishedPapers.filter((paper) => (
        paper.accessType === 'paid'
        && purchasedExamSlugs.includes(paper.examSlug)
        && (!normalizedPaperSearch || normalizedPaperSearch === 'paid'
          || [paper.title, paper.examTitle, paper.description, paper.examSlug]
            .filter(Boolean)
            .some((text) => text.toLowerCase().includes(normalizedPaperSearch)))
      ))
  const attemptsByPaper = new Map()
  for (const attempt of attempts) {
    const previous = attemptsByPaper.get(attempt.paperId)
    if (!previous || attempt.startedAt > previous.startedAt) attemptsByPaper.set(attempt.paperId, attempt)
  }
  const dashboardPapers = [
    ...paperCatalog,
    ...attempts.map((attempt) => getPaperById(attempt.paperId)).filter(Boolean),
  ]
  const dashboard = calculateLocalDashboard(attempts, dashboardPapers)
  const rangeDays = activityRange === 'Daily' ? 1 : activityRange === 'Weekly' ? 7 : activityRange === 'Monthly' ? 30 : 365
  const rangeStart = activityRange === 'All Time' ? 0 : rangeNow - rangeDays * 24 * 60 * 60 * 1000
  const rangedAttempts = attempts.filter((attempt) => attempt.startedAt >= rangeStart)
  const rangedSubmitted = rangedAttempts.filter((attempt) => attempt.status === 'submitted')
  const rangedAverage = rangedSubmitted.length
    ? Math.round(rangedSubmitted.reduce((sum, attempt) => sum + Number(attempt.result?.percentage || 0), 0) / rangedSubmitted.length)
    : 0
  const submittedAttempts = attempts
    .filter((attempt) => attempt.status === 'submitted')
    .sort((a, b) => (b.submittedAt || b.startedAt) - (a.submittedAt || a.startedAt))
  const practiceDateKeys = new Set(submittedAttempts.map((attempt) => {
    const date = new Date(attempt.submittedAt || attempt.startedAt)
    return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
  }))
  const currentStreak = calculateStudyStreak(attempts, rangeNow)
  const calendarDays = Array.from({ length: 28 }, (_, index) => {
    const date = new Date(rangeNow)
    date.setHours(0, 0, 0, 0)
    date.setDate(date.getDate() - (27 - index))
    const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
    return {
      date,
      practiced: practiceDateKeys.has(key),
    }
  })
  const comparison = calculateExamComparison(attempts)
  const latestAttempt = comparison.latest
  const previousAttempt = comparison.previous
  const latestScore = comparison.latestScore || 0
  const previousScore = comparison.previousScore || 0
  const scoreImprovement = comparison.improvement
  const achievements = calculateAchievements(dashboard, studyPlan)

  return (
    <div className={`portal-shell local-portal${workspaceView === 'Dashboard' ? ' portal-dashboard-mode' : ''}`}>
      <header className="portal-header">
        <a className="portal-brand" href="#home" onClick={(event) => { event.preventDefault(); if (!activeAttempt) onClose() }}>
          <span className="portal-brand-mark" aria-hidden="true">
            <svg className="portal-brand-symbol" viewBox="0 0 32 32" fill="none">
              <path className="brand-book brand-book-left" d="M5.5 8.5c4.1-1.8 7.6-1.4 10.5 1v15c-2.9-2.4-6.4-2.8-10.5-1z" />
              <path className="brand-book brand-book-right" d="M16 9.5c2.9-2.4 6.4-2.8 10.5-1v15c-4.1-1.8-7.6-1.4-10.5 1z" />
              <path className="brand-book-spine" d="M16 9.5v15" />
              <path className="brand-spark" d="m23 3 .8 2.2L26 6l-2.2.8L23 9l-.8-2.2L20 6l2.2-.8z" />
            </svg>
          </span>
          <span>exam<span>portal</span></span>
        </a>
        <div className="portal-header-actions">
          <span className="portal-role">Signed in · progress stays on this device</span>
          <nav className="portal-view-tabs" aria-label="Workspace">
            {['Practice', 'Dashboard', 'History', 'Plan', 'Updates'].map((view) => (
              <button
                type="button"
                key={view}
                className={workspaceView === view ? 'portal-view-tab portal-view-tab-active' : 'portal-view-tab'}
                onClick={() => setWorkspaceView(view)}
                disabled={Boolean(activeAttempt)}
              >
                {view}
              </button>
            ))}
          </nav>
          <button
            className="portal-quiet-button"
            type="button"
            onClick={async () => {
              try {
                await onSignOut()
              } catch (error) {
                setErrorMessage(messageFrom(error, 'Unable to sign out.'))
              }
            }}
            disabled={Boolean(activeAttempt)}
            aria-label={`Sign out ${student?.name || 'student'}`}
          >
            Sign out
          </button>
          <button className="portal-quiet-button" type="button" onClick={onClose} disabled={Boolean(activeAttempt)}>
            {activeAttempt ? 'Exam in progress' : 'Back to website'}
          </button>
        </div>
      </header>

      {activeAttempt ? (
        <LocalExamRunner
          attempt={activeAttempt}
          paper={getPaperById(activeAttempt.paperId)}
          stream={stream}
          onSave={saveAttempt}
          onFinish={finishAttempt}
          onError={setErrorMessage}
          storageError={storageError}
        />
      ) : activeResult ? (
        <LocalResultReport
          attempt={activeResult.attempt}
          paper={activeResult.paper}
          attempts={attempts}
          syncStatus={submissionSyncStatus}
          syncError={submissionSyncError}
          onRetrySync={() => {
            setSubmissionSyncStatus('syncing')
            setSubmissionSyncError('')
            syncSubmittedAttempt(activeResult.attempt)
              .then(() => setSubmissionSyncStatus('synced'))
              .catch((error) => {
                setSubmissionSyncStatus('error')
                setSubmissionSyncError(messageFrom(error, 'Could not sync this practice result.'))
              })
          }}
          onBack={() => { setActiveResult(null); setNotice('') }}
        />
      ) : (
        <main className="portal-content">
          {errorMessage && <p className="portal-alert portal-alert-error" role="alert">{errorMessage}</p>}
          {storageError && (
            <p className="portal-alert portal-alert-warning" role="alert">
              {storageError} This is browser-only storage, not a cloud backup.
            </p>
          )}
          {notice && <p className="portal-alert portal-alert-success" role="status">{notice}</p>}
          <div className="portal-page-heading">
            <div>
              <span className="portal-overline">BROWSER-ONLY PRACTICE</span>
              <h1>Your practice workspace.</h1>
              <p>Choose any free paper. Your progress and results stay in this browser.</p>
            </div>
            <button className="portal-secondary-button" type="button" onClick={clearSavedAttempts} disabled={!attempts.length}>
              Clear local history
            </button>
          </div>
          <p className="local-privacy-note">
            Account and paid access are server-managed. Practice answers and results stay in this browser; they are for practice, not secure assessment.
          </p>
          {workspaceView === 'Practice' && (
            <button
              className="portal-mobile-exam-start portal-primary-button"
              type="button"
              disabled={!filteredPapers.length}
              onClick={() => openPaper(filteredPapers[0])}
            >
              Start exam
              {filteredPapers[0] ? ` · ${filteredPapers[0].title}` : ''}
            </button>
          )}

          {workspaceView === 'Dashboard' && (
            <>
              <div className="portal-dashboard-layout">
                <aside className="portal-dashboard-sidebar" aria-label="Dashboard navigation">
                  <div className="portal-dashboard-sidebar-brand">
                    <span className="portal-profile-avatar">{(profile.name || 'Student').trim().charAt(0).toUpperCase()}</span>
                    <div>
                      <strong>{profile.name || 'Student'}</strong>
                      <span>Student account</span>
                    </div>
                  </div>
                  <nav className="portal-dashboard-side-nav">
                    {['Practice', 'Dashboard', 'History', 'Plan', 'Updates'].map((view) => (
                      <button
                        type="button"
                        key={view}
                        className={workspaceView === view ? 'portal-dashboard-side-active' : ''}
                        onClick={() => setWorkspaceView(view)}
                      >
                        <span aria-hidden="true">{view === 'Practice' ? '◫' : view === 'Dashboard' ? '▦' : view === 'History' ? '◷' : view === 'Plan' ? '✓' : '○'}</span>
                        {view}
                      </button>
                    ))}
                  </nav>
                  <div className="portal-dashboard-side-progress">
                    <span>Weekly goal</span>
                    <strong>{dashboard.completed} / {studyPlan.weeklyGoal} exams</strong>
                    <div><i style={{ width: `${Math.max(5, Math.min(100, (dashboard.completed / Math.max(1, studyPlan.weeklyGoal)) * 100))}%` }} /></div>
                  </div>
                </aside>
                <div className="portal-dashboard-main">
              <section className="portal-dashboard-welcome">
                <div>
                  <span className="portal-overline">STUDENT DASHBOARD</span>
                  <h2>Good morning, {profile.name || 'Student'}!</h2>
                  <p>Here is what is happening with your exam preparation today.</p>
                </div>
                <div className="portal-dashboard-welcome-actions">
                  <button type="button" aria-label="Dashboard notifications">◌</button>
                  <span className="portal-dashboard-mini-avatar">{(profile.name || 'Student').trim().charAt(0).toUpperCase()}</span>
                </div>
              </section>
              <section className="portal-panel local-dashboard-profile">
                <div className="portal-profile-summary">
                  <span className="portal-profile-avatar">{(profile.name || 'Student').trim().charAt(0).toUpperCase()}</span>
                  <div>
                    <span className="portal-overline">LOCAL STUDENT PROFILE</span>
                    <h2>{profile.name || 'Student learner'}</h2>
                    <p>{profile.email || 'No email saved'} · {profile.education || 'Education not added'}</p>
                  </div>
                </div>
                <form className="portal-profile-form" onSubmit={saveProfile}>
                  <label>Full name<input value={profileDraft.name} onChange={(event) => setProfileDraft({ ...profileDraft, name: event.target.value })} /></label>
                  <label>Email<input type="email" value={profileDraft.email} onChange={(event) => setProfileDraft({ ...profileDraft, email: event.target.value })} /></label>
                  <label>Education<input value={profileDraft.education} onChange={(event) => setProfileDraft({ ...profileDraft, education: event.target.value })} /></label>
                  <label>Student ID<input value={profileDraft.studentId} onChange={(event) => setProfileDraft({ ...profileDraft, studentId: event.target.value })} /></label>
                  <button className="portal-primary-button" type="submit">Save profile</button>
                </form>
              </section>

              <section className="portal-dashboard-grid" aria-label="Performance summary">
                {[
                  ['Exams attempted', dashboard.attempted],
                  ['Completed', dashboard.completed],
                  ['Passed', dashboard.passed],
                  ['Failed', dashboard.failed],
                  ['Average score', `${dashboard.average}%`],
                  ['Highest score', `${dashboard.highest}%`],
                  ['Practice sessions', dashboard.practiceSessions],
                  ['Study time', `${Math.max(1, Math.round(dashboard.studySeconds / 60))} min`],
                ].map(([label, value]) => (
                  <article className="portal-stat-card" key={label}><span>{label}</span><strong>{value}</strong></article>
                ))}
              </section>

              <section className="portal-feature-grid" aria-label="Advanced study features">
                <article className="portal-feature-card portal-streak-card">
                  <div className="portal-feature-heading">
                    <div><span className="portal-overline">STUDY STREAK CALENDAR</span><h2>Practice consistency</h2></div>
                    <strong>{currentStreak} day{currentStreak === 1 ? '' : 's'}</strong>
                  </div>
                  <div className="portal-streak-calendar" aria-label="Last 28 days of submitted practice">
                    {calendarDays.map(({ date, practiced }) => (
                      <span
                        key={date.toISOString()}
                        className={practiced ? 'portal-streak-day portal-streak-active' : 'portal-streak-day'}
                        title={`${date.toLocaleDateString()}${practiced ? ' - Practice completed' : ' - No practice'}`}
                      />
                    ))}
                  </div>
                  <p>{submittedAttempts.length ? 'Completed practice is marked across the last 28 days.' : 'Submit an exam to begin your practice streak.'}</p>
                </article>

                <article className="portal-feature-card portal-comparison-card">
                  <div className="portal-feature-heading">
                    <div><span className="portal-overline">EXAM COMPARISON</span><h2>Latest attempt</h2></div>
                    {scoreImprovement !== null && (
                      <strong className={scoreImprovement >= 0 ? 'portal-improvement-positive' : 'portal-improvement-negative'}>
                        {scoreImprovement >= 0 ? '+' : ''}{scoreImprovement}%
                      </strong>
                    )}
                  </div>
                  {latestAttempt ? (
                    <>
                      <div className="portal-comparison-scores">
                        <div><span>Previous</span><strong>{previousAttempt ? `${previousScore}%` : '—'}</strong></div>
                        <div><span>Latest</span><strong>{latestScore}%</strong></div>
                      </div>
                      <p>{previousAttempt
                        ? scoreImprovement >= 0
                          ? 'Your latest result improved compared with your previous submitted attempt.'
                          : 'Your latest result decreased; review weak subjects and try again.'
                        : 'Complete one more exam to compare improvement.'}</p>
                    </>
                  ) : (
                    <p>Submit two exams to compare your results and improvement.</p>
                  )}
                </article>
              </section>

              <section className="portal-panel">
                <div className="portal-panel-heading">
                  <div><span className="portal-overline">ACTIVITY PERFORMANCE</span><h2>{activityRange} progress</h2></div>
                  <div className="portal-range-tabs" role="group" aria-label="Activity range">
                    {['Daily', 'Weekly', 'Monthly', 'All Time'].map((range) => (
                      <button type="button" key={range} className={activityRange === range ? 'portal-range-active' : ''} onClick={() => setActivityRange(range)}>{range}</button>
                    ))}
                  </div>
                </div>
                <div className="portal-activity-summary">
                  <article><span>Attempts</span><strong>{rangedAttempts.length}</strong></article>
                  <article><span>Submitted</span><strong>{rangedSubmitted.length}</strong></article>
                  <article><span>Average score</span><strong>{rangedAverage}%</strong></article>
                  <article><span>Study time</span><strong>{Math.max(0, Math.round(rangedSubmitted.reduce((sum, attempt) => sum + Math.max(0, (attempt.submittedAt || attempt.startedAt) - attempt.startedAt), 0) / 60000))}m</strong></article>
                </div>
                <div className="portal-progress-chart" aria-label={`${activityRange} score chart`}>
                  {(activityRange === 'All Time' ? rangedSubmitted.slice(-12) : rangedSubmitted.slice(-7)).map((attempt) => (
                    <div className="portal-chart-column" key={attempt.id} title={`${attempt.result?.percentage || 0}%`}>
                      <span style={{ height: `${Math.max(8, Math.min(100, Number(attempt.result?.percentage || 0)))}%` }} />
                      <small>{attempt.result?.percentage || 0}%</small>
                    </div>
                  ))}
                  {rangedSubmitted.length === 0 && <p className="portal-muted">No submitted activity in this range.</p>}
                </div>
              </section>

              <section className="portal-panel">
                <div className="portal-panel-heading">
                  <div><span className="portal-overline">PRIVATE LOCAL SCOREBOARD</span><h2>Your personal ranking</h2></div>
                  <span className="portal-count">No public student data</span>
                </div>
                {dashboard.completed === 0 ? (
                  <p className="portal-muted">Complete a submitted exam to compare your own result against your previous attempts.</p>
                ) : (
                  <div className="portal-local-ranking">
                    <article><span>Highest score</span><strong>{dashboard.highest}%</strong></article>
                    <article><span>Average score</span><strong>{dashboard.average}%</strong></article>
                    <article><span>Rank among own attempts</span><strong>{[...attempts].filter((attempt) => attempt.status === 'submitted').sort((a, b) => b.result.percentage - a.result.percentage)[0]?.result.percentage === dashboard.highest ? '#1' : '—'}</strong></article>
                  </div>
                )}
              </section>

              <section className="portal-panel">
                <div className="portal-panel-heading">
                  <div><span className="portal-overline">SUBJECT PERFORMANCE</span><h2>Progress by subject</h2></div>
                  <span className="portal-count">{dashboard.subjects.length} subjects</span>
                </div>
                {dashboard.subjects.length === 0 ? (
                  <div className="portal-empty"><strong>No subject scores yet.</strong><span>Complete a practice paper to calculate subject performance.</span></div>
                ) : (
                  <div className="portal-subject-bars">
                    {dashboard.subjects.map((item) => (
                      <div className="portal-subject-bar" key={item.subject}>
                        <div><span>{item.subject}</span><strong>{item.average}%</strong></div>
                        <span className="portal-progress-track"><i style={{ width: `${Math.max(0, Math.min(100, item.average))}%` }} /></span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="portal-panel">
                <div className="portal-panel-heading">
                  <div><span className="portal-overline">SMART RECOMMENDATIONS</span><h2>Weak subjects to practice</h2></div>
                </div>
                {dashboard.weakest.length === 0 ? (
                  <p className="portal-muted">Complete an exam to receive recommendations based on your actual scores.</p>
                ) : (
                  <div className="portal-recommendations">
                    {dashboard.weakest.map((item) => (
                      <article key={item.subject}>
                        <strong>{item.subject}</strong>
                        <span>{item.average}% average · Recommended: another free practice paper</span>
                      </article>
                    ))}
                  </div>
                )}
              </section>
                </div>
              </div>
            </>
          )}

          {workspaceView === 'Practice' && (
            <>

          {attempts.some((attempt) => attempt.status === 'in_progress') && (
            <section className="portal-panel portal-continue-panel">
              <div className="portal-panel-heading">
                <div><span className="portal-overline">CONTINUE PRACTICE</span><h2>Unfinished saved attempt</h2></div>
              </div>
              {[...attempts].filter((attempt) => attempt.status === 'in_progress').sort((a, b) => b.startedAt - a.startedAt).slice(0, 3).map((attempt) => {
                const paper = getPaperById(attempt.paperId)
                return (
                  <button type="button" className="portal-continue-row" key={attempt.id} onClick={() => paper && openPaper(paper)}>
                    <span><strong>{paper?.title || 'Practice paper'}</strong><small>{Object.keys(attempt.answers || {}).length} answers saved</small></span>
                    <span>Continue →</span>
                  </button>
                )
              })}
            </section>
          )}

          {workspaceView === 'Practice' && (
            <section className="portal-panel portal-paper-search-panel">
              <label className="portal-paper-search">
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.8" />
                  <path d="m16 16 4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
                <input
                  type="search"
                  value={paperSearch}
                  onChange={(event) => setPaperSearch(event.target.value)}
                  placeholder="Search papers or subjects · try Paid or Free"
                  aria-label="Search paid and free practice papers"
                />
                {paperSearch && (
                  <button type="button" aria-label="Clear paper search" onClick={() => setPaperSearch('')}>×</button>
                )}
              </label>
            </section>
          )}

          {normalizedPaperSearch !== 'paid' && <section className="portal-panel">
            <div className="portal-panel-heading">
              <div><span className="portal-overline">FREE PRACTICE</span><h2>Choose a paper</h2></div>
              <span className="portal-count">{filteredPapers.length} papers</span>
            </div>
            <div className="admin-tabs local-category-tabs" role="group" aria-label="Filter papers by category">
              <button
                type="button"
                className={`admin-tab${selectedCategory === 'All' ? ' admin-tab-active' : ''}`}
                onClick={() => setSelectedCategory('All')}
              >
                All
              </button>
              {categories.map((category) => (
                <button
                  type="button"
                  className={`admin-tab${selectedCategory === category.short ? ' admin-tab-active' : ''}`}
                  key={category.short}
                  onClick={() => setSelectedCategory(category.short)}
                >
                  {category.short}
                </button>
              ))}
            </div>
            <div className="portal-paper-grid">
              {filteredPapers.map((paper) => {
                const attempt = attemptsByPaper.get(paper.id)
                return (
                  <article className="portal-paper-card" key={paper.id}>
                    <div className="portal-paper-tags">
                      <span className="portal-tag tag-free">FREE · EASY</span>
                      <button
                        type="button"
                        className={bookmarks.includes(paper.id) ? 'portal-bookmark portal-bookmark-active' : 'portal-bookmark'}
                        aria-label={bookmarks.includes(paper.id) ? `Remove bookmark: ${paper.title}` : `Bookmark: ${paper.title}`}
                        onClick={() => toggleBookmark(paper.id)}
                      >{bookmarks.includes(paper.id) ? '★' : '☆'}</button>
                    </div>
                    <span className="portal-paper-exam">{paper.examTitle}</span>
                    <h3>{paper.title}</h3>
                    <p>{paper.description}</p>
                    <div className="portal-paper-facts">
                      <span>{paper.questions.length} questions</span>
                      <span>{Math.floor(paper.durationSeconds / 60)} min</span>
                    </div>
                    {attempt?.status === 'in_progress' && <p className="portal-purchase-note">Saved attempt · timer continues while you are away.</p>}
                    <button className="portal-primary-button" type="button" onClick={() => openPaper(paper)}>
                      {attempt?.status === 'in_progress' ? 'Resume exam' : attempt ? 'Retake exam' : 'Start exam'}
                    </button>
                  </article>
                )
              })}
              {filteredPapers.length === 0 && (
                <div className="portal-empty portal-paper-empty">
                  <strong>No matching papers</strong>
                  <span>Try another subject or clear the search.</span>
                  <button type="button" className="portal-secondary-button" onClick={() => setPaperSearch('')}>Clear search</button>
                </div>
              )}
            </div>
          </section>}

          {normalizedPaperSearch !== 'free' && <section className="portal-panel">
            <div className="portal-panel-heading">
              <div><span className="portal-overline">PRO PAPER ACCESS</span><h2>Purchase a paid paper</h2></div>
              <span className="portal-count">{normalizedPaperSearch === 'paid' ? `${filteredPaidFormats.length} paid papers` : 'Razorpay checkout'}</span>
            </div>
            <p className="portal-muted">Sign in and complete Razorpay checkout to unlock paid paper access for your account.</p>
            <div className="portal-paper-grid">
              {filteredPaidFormats.map((format) => (
                <article className="portal-paper-card" key={format.examSlug}>
                  <div className="portal-paper-tags">
                    <span className="portal-tag tag-premium">
                      {purchasedExamSlugs.includes(format.examSlug) ? 'PRO · UNLOCKED' : 'PRO · HARD PAPER'}
                    </span>
                  </div>
                  <span className="portal-paper-exam">{format.label}</span>
                  <h3>{format.title}</h3>
                  <p>{purchasedExamSlugs.includes(format.examSlug) ? 'A new challenging question set is ready for each attempt.' : 'Purchase to unlock challenging, multi-step questions.'}</p>
                  <div className="portal-paper-facts"><span>{formatMoney(format.priceMinor)} one-time</span><span>10 hard questions</span></div>
                  <button className="portal-secondary-button" type="button" onClick={() => openPaidPaper(format)}>
                    {purchasedExamSlugs.includes(format.examSlug) ? 'Start next hard paper' : 'See price & pay'}
                  </button>
                </article>
              ))}
              {filteredPublishedPaidPapers.map((paper) => (
                <article className="portal-paper-card" key={paper.id}>
                  <div className="portal-paper-tags"><span className="portal-tag tag-premium">PRO · PUBLISHED</span></div>
                  <span className="portal-paper-exam">{paper.examTitle}</span>
                  <h3>{paper.title}</h3>
                  <p>{paper.description}</p>
                  <div className="portal-paper-facts"><span>{paper.questions.length} questions</span><span>{Math.floor(paper.durationSeconds / 60)} min</span></div>
                  <button className="portal-secondary-button" type="button" onClick={() => openPaper(paper)}>Start published paper</button>
                </article>
              ))}
              {filteredPaidFormats.length === 0 && filteredPublishedPaidPapers.length === 0 && (
                <div className="portal-empty portal-paper-empty">
                  <strong>No matching paid papers</strong>
                  <span>Try “paid” or search for a subject.</span>
                  <button type="button" className="portal-secondary-button" onClick={() => setPaperSearch('')}>Clear search</button>
                </div>
              )}
            </div>
          </section>}

          <section className="portal-panel">
            <div className="portal-panel-heading">
              <div><span className="portal-overline">THIS BROWSER</span><h2>Attempts and results</h2></div>
              <span className="portal-count">{attempts.length} saved</span>
            </div>
            {attempts.length === 0 ? (
              <div className="portal-empty"><strong>No practice attempts yet.</strong><span>Finished scores will appear here and remain on this device.</span></div>
            ) : (
              <div className="portal-table-wrap">
                <table className="portal-table">
                  <thead><tr><th>Paper</th><th>Status</th><th>Started</th><th>Score</th></tr></thead>
                  <tbody>{[...attempts].sort((a, b) => b.startedAt - a.startedAt).map((attempt) => {
                    const paper = getPaperById(attempt.paperId)
                    return (
                      <tr key={attempt.id}>
                        <td>{paper?.title || 'Practice paper'}</td>
                        <td><span className={`portal-status ${attempt.status === 'submitted' ? 'status-done' : 'status-active'}`}>{attempt.status.replace('_', ' ')}</span></td>
                        <td>{formatDate(attempt.startedAt)}</td>
                        <td>{attempt.status === 'submitted'
                          ? <button className="portal-inline-button" type="button" onClick={() => setActiveResult({ attempt, paper })}>{attempt.result.percentage}% · View</button>
                          : <button className="portal-inline-button" type="button" onClick={() => { setSelectedPaper(paper); setErrorMessage('') }}>Resume</button>}
                        </td>
                      </tr>
                    )
                  })}</tbody>
                </table>
              </div>
            )}
          </section>
            </>
          )}

          {workspaceView === 'History' && (
            <>
              <section className="portal-panel">
                <div className="portal-panel-heading">
                  <div><span className="portal-overline">EXAM HISTORY</span><h2>Every saved attempt</h2></div>
                  <span className="portal-count">{attempts.length} attempts</span>
                </div>
                {attempts.length === 0 ? (
                  <div className="portal-empty"><strong>No exam history yet.</strong><span>Submit or start a free paper to build your local history.</span></div>
                ) : (
                  <div className="portal-table-wrap">
                    <table className="portal-table">
                      <thead><tr><th>Paper</th><th>Access</th><th>Status</th><th>Attempt date</th><th>Score</th></tr></thead>
                      <tbody>{[...attempts].sort((a, b) => b.startedAt - a.startedAt).map((attempt) => {
                        const paper = getPaperById(attempt.paperId)
                        return (
                          <tr key={attempt.id}>
                            <td>{paper?.title || 'Practice paper'}</td>
                            <td>{paper?.accessType === 'paid' ? 'Pro' : 'Free'}</td>
                            <td><span className={`portal-status ${attempt.status === 'submitted' ? 'status-done' : 'status-active'}`}>{attempt.status.replace('_', ' ')}</span></td>
                            <td>{formatDate(attempt.startedAt)}</td>
                            <td>{attempt.status === 'submitted'
                              ? <button className="portal-inline-button" type="button" onClick={() => setActiveResult({ attempt, paper })}>{attempt.result.percentage}% · View</button>
                              : <button className="portal-inline-button" type="button" onClick={() => openPaper(paper)}>Resume</button>}
                            </td>
                          </tr>
                        )
                      })}</tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="portal-panel">
                <div className="portal-panel-heading">
                  <div><span className="portal-overline">SHORTCUTS</span><h2>Saved and recently viewed</h2></div>
                </div>
                <div className="portal-history-shortcuts">
                  <div>
                    <strong>Bookmarked exams</strong>
                    {bookmarks.length === 0
                      ? <p className="portal-muted">No saved exams yet.</p>
                      : paperCatalog.filter((paper) => bookmarks.includes(paper.id)).map((paper) => (
                          <button type="button" key={paper.id} onClick={() => openPaper(paper)}>{paper.title}</button>
                        ))}
                  </div>
                  <div>
                    <strong>Recently viewed</strong>
                    {recentPapers.length === 0
                      ? <p className="portal-muted">No recent exam setup opened.</p>
                      : paperCatalog.filter((paper) => recentPapers.includes(paper.id)).sort((a, b) => recentPapers.indexOf(a.id) - recentPapers.indexOf(b.id)).map((paper) => (
                          <button type="button" key={paper.id} onClick={() => openPaper(paper)}>{paper.title}</button>
                        ))}
                  </div>
                </div>
              </section>

              <section className="portal-panel">
                <div className="portal-panel-heading">
                  <div><span className="portal-overline">CERTIFICATES</span><h2>Eligible practice certificates</h2></div>
                  <span className="portal-count">40% or higher</span>
                </div>
                {attempts.filter((attempt) => attempt.status === 'submitted' && Number(attempt.result?.percentage || 0) >= 40).length === 0 ? (
                  <p className="portal-muted">Complete a submitted practice exam with at least 40% to unlock a printable certificate.</p>
                ) : (
                  <div className="portal-certificate-list">
                    {[...attempts].filter((attempt) => attempt.status === 'submitted' && Number(attempt.result?.percentage || 0) >= 40).sort((a, b) => b.submittedAt - a.submittedAt).map((attempt) => {
                      const paper = getPaperById(attempt.paperId)
                      return (
                        <article key={attempt.id}>
                          <div><strong>{paper?.title || 'Practice examination'}</strong><span>{attempt.result.percentage}% · {formatDate(attempt.submittedAt)}</span></div>
                          <button type="button" className="portal-secondary-button" onClick={() => printCertificate(attempt, paper)}>Print certificate</button>
                        </article>
                      )
                    })}
                  </div>
                )}
              </section>
            </>
          )}

          {workspaceView === 'Plan' && (
            <>
              <section className="portal-panel">
                <div className="portal-panel-heading">
                  <div><span className="portal-overline">PERSONAL STUDY PLANNER</span><h2>Set your preparation targets</h2></div>
                  <span className="portal-count">{Math.round(dashboard.studySeconds / 60)} minutes recorded</span>
                </div>
                <form className="portal-plan-form" onSubmit={saveStudyPlan}>
                  <label>Daily study target
                    <select value={studyPlan.dailyMinutes} onChange={(event) => setStudyPlan({ ...studyPlan, dailyMinutes: Number(event.target.value) })}>
                      <option value={15}>15 minutes</option>
                      <option value={30}>30 minutes</option>
                      <option value={45}>45 minutes</option>
                      <option value={60}>60 minutes</option>
                      <option value={90}>90 minutes</option>
                    </select>
                  </label>
                  <label>Weekly exam goal
                    <select value={studyPlan.weeklyGoal} onChange={(event) => setStudyPlan({ ...studyPlan, weeklyGoal: Number(event.target.value) })}>
                      {[1, 2, 3, 4, 5, 7].map((goal) => <option value={goal} key={goal}>{goal} exam{goal === 1 ? '' : 's'}</option>)}
                    </select>
                  </label>
                  <label>Target date
                    <input type="date" value={studyPlan.targetDate} onChange={(event) => setStudyPlan({ ...studyPlan, targetDate: event.target.value })} />
                  </label>
                  <button className="portal-primary-button" type="submit">Save study plan</button>
                </form>
              </section>

              <section className="portal-dashboard-grid" aria-label="Study plan progress">
                <article className="portal-stat-card"><span>Completed exams</span><strong>{dashboard.completed}</strong></article>
                <article className="portal-stat-card"><span>Weekly goal</span><strong>{studyPlan.weeklyGoal}</strong></article>
                <article className="portal-stat-card"><span>Practice sessions</span><strong>{dashboard.practiceSessions}</strong></article>
                <article className="portal-stat-card"><span>Daily target</span><strong>{studyPlan.dailyMinutes}m</strong></article>
              </section>

              <section className="portal-panel">
                <div className="portal-panel-heading">
                  <div><span className="portal-overline">ACHIEVEMENTS</span><h2>Genuine local milestones</h2></div>
                </div>
                <div className="portal-achievements">
                  {achievements.map((achievement, index) => {
                    const descriptions = {
                      'first-exam': 'Complete one submitted exam',
                      'consistent-practice': 'Complete three submitted exams',
                      'study-goal': `Complete ${studyPlan.weeklyGoal} exams`,
                      'high-score': 'Score at least 80%',
                    }
                    return (
                      <article className={achievement.earned ? 'achievement-earned' : ''} key={achievement.id}>
                        <span>{index === 2 ? '↗' : index === 3 ? '80' : String(index + 1).padStart(2, '0')}</span>
                        <strong>{achievement.name}</strong>
                        <small>{achievement.earned ? 'Earned' : descriptions[achievement.id]}</small>
                      </article>
                    )
                  })}
                </div>
              </section>
            </>
          )}

          {workspaceView === 'Updates' && (
            <section className="portal-panel">
              <div className="portal-panel-heading">
                <div><span className="portal-overline">NOTIFICATIONS</span><h2>Practice updates</h2></div>
                <span className="portal-count">Local activity</span>
              </div>
              <div className="portal-notifications">
                {dashboard.completed > 0 && (
                  <article><span>Result</span><strong>{dashboard.completed} submitted exam{dashboard.completed === 1 ? '' : 's'} recorded</strong><small>Your latest average is {dashboard.average}%.</small></article>
                )}
                {attempts.some((attempt) => attempt.status === 'in_progress') && (
                  <article><span>Reminder</span><strong>You have an unfinished practice attempt</strong><small>Open Practice and continue your saved answers.</small></article>
                )}
                {dashboard.weakest.length > 0 && (
                  <article><span>Study</span><strong>Practice {dashboard.weakest[0].subject}</strong><small>Your lowest subject average is {dashboard.weakest[0].average}%.</small></article>
                )}
                {bookmarks.length > 0 && (
                  <article><span>Saved</span><strong>{bookmarks.length} bookmarked paper{bookmarks.length === 1 ? '' : 's'}</strong><small>Find your saved exams in History.</small></article>
                )}
                <article><span>Free practice</span><strong>{localFreePapers.length} offline papers are available</strong><small>All listed free practice is ready in this browser.</small></article>
                {dashboard.completed === 0 && !attempts.some((attempt) => attempt.status === 'in_progress') && bookmarks.length === 0 && (
                  <p className="portal-muted">No new personalized activity yet. Completing a paper or bookmarking an exam creates updates here.</p>
                )}
              </div>
            </section>
          )}
        </main>
      )}

      {preflightPaper && !activeAttempt && !activeResult && (
        <LocalPreflightDialog
          paper={preflightPaper}
          onStart={beginAttempt}
          onCancel={() => { setSelectedPaper(null); onExamIntentHandled?.() }}
        />
      )}
      {examIntent && examIntent.accessType === 'free' && !intentFreePaper && (
        <p className="portal-alert portal-alert-error local-intent-error" role="alert">
          No offline free paper is available for {examIntent.title}.
        </p>
      )}
      {purchasePrompt && (
        <LocalPaidLockDialog
          format={purchasePrompt}
          onClose={() => setPurchasePrompt(null)}
          purchased={purchasedExamSlugs.includes(purchasePrompt.examSlug)}
          student={student}
          onPurchased={handlePaidUnlock}
        />
      )}
      {examIntent?.accessType === 'paid' && intentPaidFormat && !purchasesLoaded && (
        <p className="portal-alert" role="status">Checking your Pro paper access…</p>
      )}
      {examIntent?.accessType === 'paid' && intentPaidFormat && purchasesLoaded && !purchasedExamSlugs.includes(intentPaidFormat.examSlug) && (
        <LocalPaidLockDialog
          format={intentPaidFormat}
          onClose={() => onExamIntentHandled?.()}
          purchased={false}
          student={student}
          onPurchased={(examSlug) => {
            handlePaidUnlock(examSlug)
            onExamIntentHandled?.()
          }}
        />
      )}
    </div>
  )
}

function LocalPreflightDialog({ paper, onStart, onCancel }) {
  const [consent, setConsent] = useState(false)
  const [useCamera, setUseCamera] = useState(false)
  const [attentionMonitoring, setAttentionMonitoring] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function start() {
    setBusy(true)
    setError('')
    try {
      await onStart(paper, { useCamera, attentionMonitoring })
    } catch (startError) {
      setError(messageFrom(startError, 'Unable to start this paper.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="portal-modal-backdrop" role="presentation">
      <section className="portal-modal" role="dialog" aria-modal="true" aria-labelledby="local-preflight-title">
        <button className="portal-modal-close" type="button" aria-label="Close exam setup" onClick={onCancel} disabled={busy}>×</button>
        <span className="portal-overline">{paper.difficulty === 'hard' ? 'PRO · HARD QUESTIONS' : 'FREE · EASY PRACTICE'}</span>
        <h2 id="local-preflight-title">Prepare your exam</h2>
        <p className="portal-muted">{paper.title} · {paper.questions.length} questions · {Math.floor(paper.durationSeconds / 60)} minutes</p>
        <ul className="portal-checklist">
          <li>Answers and scores are calculated in this browser and are not secure or verified by a server.</li>
          <li>Changing tabs or leaving fullscreen records a local warning. Five warnings submit the attempt in this running page; browser checks can be bypassed.</li>
          <li>Camera preview is optional. If enabled, video remains in this page and is not recorded or uploaded.</li>
          <li>Face-direction warnings are optional and estimate head orientation only; they do not track eye gaze or verify identity.</li>
          <li>Account and payment details are handled by the server; exam attempts and local practice warnings remain browser-only.</li>
        </ul>
        <label className="portal-consent">
          <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
          <span>I understand this is browser-only practice and consent to the local focus warnings.</span>
        </label>
        <label className="portal-consent">
          <input type="checkbox" checked={useCamera} onChange={(event) => { setUseCamera(event.target.checked); if (!event.target.checked) setAttentionMonitoring(false) }} />
          <span>Enable optional camera preview (requires browser permission).</span>
        </label>
        <label className="portal-consent portal-attention-consent">
          <input type="checkbox" checked={attentionMonitoring} onChange={(event) => setAttentionMonitoring(event.target.checked)} disabled={!useCamera} />
          <span>Enable optional local face-direction warnings.</span>
        </label>
        {error && <p className="portal-alert portal-alert-error" role="alert">{error}</p>}
        <div className="portal-modal-actions">
          <button className="portal-quiet-button" type="button" onClick={onCancel} disabled={busy}>Not now</button>
          <button className="portal-primary-button" type="button" onClick={start} disabled={!consent || busy}>
            {busy ? 'Starting…' : paper.accessType === 'paid' ? 'Start hard Pro paper' : 'Start free paper'}
          </button>
        </div>
      </section>
    </div>
  )
}

function LocalPaidLockDialog({ format, onClose, purchased, student, onPurchased }) {
  const [paymentNotice, setPaymentNotice] = useState('')
  const [busy, setBusy] = useState(false)

  async function startPayment() {
    setPaymentNotice('')
    setBusy(true)
    try {
      await loadRazorpayScript()
      const orderResponse = await fetch('/api/payments/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          exam_slug: format.examSlug,
          amount_minor: format.priceMinor,
        }),
      })
      const orderPayload = await orderResponse.json()
      if (!orderResponse.ok) throw new Error(orderPayload.detail || 'Could not start checkout.')
      if (orderPayload.status === 'purchased') {
        onPurchased?.(format.examSlug)
        return
      }

      const checkout = new window.Razorpay({
        key: orderPayload.key_id,
        amount: orderPayload.amount,
        currency: orderPayload.currency,
        name: 'Exam Portal',
        description: format.title,
        order_id: orderPayload.order_id,
        prefill: {
          name: student?.name || '',
          email: student?.email || '',
        },
        handler: async (response) => {
          setBusy(true)
          try {
            const verifyResponse = await fetch('/api/payments/verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                exam_slug: format.examSlug,
                amount_minor: format.priceMinor,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              }),
            })
            const verifyPayload = await verifyResponse.json()
            if (!verifyResponse.ok) throw new Error(verifyPayload.detail || 'Payment verification failed.')
            onPurchased?.(format.examSlug)
          } catch (error) {
            setPaymentNotice(messageFrom(error, 'Payment verification failed.'))
          } finally {
            setBusy(false)
          }
        },
        modal: {
          ondismiss: () => setBusy(false),
        },
        theme: { color: '#356757' },
      })
      checkout.on('payment.failed', (response) => {
        setPaymentNotice(response.error?.description || 'Payment failed. Please try again.')
        setBusy(false)
      })
      checkout.open()
    } catch (error) {
      setPaymentNotice(messageFrom(error, 'Could not start payment checkout.'))
      setBusy(false)
    }
  }

  return (
    <div className="portal-modal-backdrop" role="presentation">
      <section className="portal-modal" role="dialog" aria-modal="true" aria-labelledby="local-paid-title">
        <button className="portal-modal-close" type="button" aria-label="Close paid paper information" onClick={onClose}>×</button>
        <span className="portal-overline">{purchased ? 'PRO PAPER · PURCHASED' : 'PRO PAPER PREVIEW · LOCKED'}</span>
        <h2 id="local-paid-title">{purchased ? 'This paper is unlocked' : 'Purchase this Pro paper'}</h2>
        <p className="portal-muted">{format.title}</p>
        <div className="purchase-prompt-price">{formatMoney(format.priceMinor)} <span>one-time payment</span></div>
        {!purchased && (
          <p className="portal-alert portal-alert-warning" role="status">
            Payment is verified securely with Razorpay before Pro access is unlocked.
          </p>
        )}
        {paymentNotice && <p className="portal-alert portal-alert-error" role="alert">{paymentNotice}</p>}
        <div className="portal-modal-actions">
          <button className="portal-quiet-button" type="button" onClick={onClose}>Continue with free practice</button>
          <button
            className="portal-primary-button"
            type="button"
            onClick={startPayment}
            disabled={busy || purchased}
          >
            {purchased ? 'Unlocked' : busy ? 'Opening checkout…' : `Pay ${formatMoney(format.priceMinor)}`}
          </button>
        </div>
      </section>
    </div>
  )
}

function LocalExamRunner({ attempt, paper, stream, onSave, onFinish, onError, storageError }) {
  const [currentAttempt, setCurrentAttempt] = useState(attempt)
  const attemptRef = useRef(attempt)
  const [activeQuestion, setActiveQuestion] = useState(0)
  const [secondsRemaining, setSecondsRemaining] = useState(null)
  const [cameraStatus, setCameraStatus] = useState(stream ? 'Camera preview active' : 'Camera preview not enabled')
  const [fullscreenStatus, setFullscreenStatus] = useState(() => (
    document.fullscreenElement ? 'Fullscreen active' : attempt.fullscreenEntered ? 'Fullscreen exited' : 'Fullscreen not active'
  ))
  const [warningNotice, setWarningNotice] = useState('')
  const [faceCheckStatus, setFaceCheckStatus] = useState('')
  const videoRef = useRef(null)
  const finishedRef = useRef(false)
  const warningRef = useRef(false)
  const fullscreenWarningRef = useRef(false)
  const warningTimeoutRef = useRef(null)
  const recordWarningRef = useRef(() => {})
  const finishRef = useRef(() => {})

  const updateAttempt = useCallback((patch) => {
    const updated = { ...attemptRef.current, ...patch }
    attemptRef.current = updated
    setCurrentAttempt(updated)
    onSave(updated)
    return updated
  }, [onSave])

  const finish = useCallback((reason, suppliedAttempt = attemptRef.current) => {
    if (finishedRef.current) return
    finishedRef.current = true
    onFinish(suppliedAttempt, paper, reason)
  }, [onFinish, paper])

  const recordWarning = useCallback((type) => {
    if (warningRef.current || finishedRef.current) return
    warningRef.current = true
    const warning = makeWarning(type)
    const warnings = [...attemptRef.current.warnings, warning]
    const warningCount = warnings.length
    const updated = updateAttempt({ warnings, warningCount })
    setWarningNotice(warningCount >= warningLimit
      ? `Warning ${warningCount}/${warningLimit}: ${type.replaceAll('_', ' ')}. This practice attempt is being submitted.`
      : `Warning ${warningCount}/${warningLimit}: ${type.replaceAll('_', ' ')}. This warning is saved in this browser.`)
    window.clearTimeout(warningTimeoutRef.current)
    warningTimeoutRef.current = window.setTimeout(() => setWarningNotice(''), 7000)
    warningRef.current = false
    if (warningCount >= warningLimit) finish('violation', updated)
  }, [finish, updateAttempt])

  useEffect(() => {
    recordWarningRef.current = recordWarning
    finishRef.current = finish
  }, [recordWarning, finish])

  useEffect(() => {
    if (videoRef.current && stream) videoRef.current.srcObject = stream
  }, [stream])

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') recordWarningRef.current('tab_hidden')
    }
    const onFullscreenChange = () => {
      if (document.fullscreenElement) {
        fullscreenWarningRef.current = false
        setFullscreenStatus('Fullscreen active')
      } else {
        setFullscreenStatus('Fullscreen exited')
        if (attemptRef.current.fullscreenEntered && !fullscreenWarningRef.current) {
          fullscreenWarningRef.current = true
          recordWarningRef.current('fullscreen_exit')
        }
      }
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    document.addEventListener('fullscreenchange', onFullscreenChange)
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      document.removeEventListener('fullscreenchange', onFullscreenChange)
      window.clearTimeout(warningTimeoutRef.current)
    }
  }, [])

  useEffect(() => {
    const updateCountdown = () => {
      const remaining = Math.max(0, Math.floor((attemptRef.current.expiresAt - Date.now()) / 1000))
      setSecondsRemaining(remaining)
      if (remaining === 0) finishRef.current('timeout')
    }
    updateCountdown()
    const timer = window.setInterval(updateCountdown, 500)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    const track = stream?.getVideoTracks()[0]
    if (!track) return undefined
    const onEnded = () => {
      setCameraStatus('Camera unavailable')
      recordWarningRef.current('camera_stopped')
    }
    track.addEventListener('ended', onEnded)
    return () => track.removeEventListener('ended', onEnded)
  }, [stream])

  useEffect(() => {
    if (!currentAttempt.attentionMonitoring || !stream) return undefined
    let cancelled = false
    let frameId = 0
    let landmarker
    let lastDetectionAt = 0
    let calibration = []
    let baseline = null
    let turnedAt = null
    let awayWarned = false
    let missingAt = null
    let missingWarned = false

    async function startFaceCheck() {
      try {
        setFaceCheckStatus('Loading local face-direction check…')
        const { FilesetResolver, FaceLandmarker } = await import('@mediapipe/tasks-vision')
        const vision = await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm')
        landmarker = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: '/models/face_landmarker.task', delegate: 'CPU' },
          runningMode: 'VIDEO',
          numFaces: 1,
        })
        if (cancelled) { landmarker.close(); return }

        const video = videoRef.current
        if (!video) throw new Error('Camera preview is not available.')
        setFaceCheckStatus('Calibrating — look toward the screen')

        function detect() {
          if (cancelled) return
          const now = performance.now()
          if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && now - lastDetectionAt >= 400) {
            lastDetectionAt = now
            try {
              const face = landmarker.detectForVideo(video, now).faceLandmarks?.[0]
              if (!face) {
                if (missingAt === null) missingAt = now
                if (!missingWarned && now - missingAt >= 3000) {
                  missingWarned = true
                  setFaceCheckStatus('Face not visible — local warning recorded')
                  recordWarningRef.current('face_not_visible')
                }
              } else {
                missingAt = null
                missingWarned = false
                const pose = getFacePose(face)
                if (pose && !baseline) {
                  calibration.push(pose)
                  if (calibration.length >= 8) {
                    baseline = {
                      yaw: calibration.reduce((sum, item) => sum + item.yaw, 0) / calibration.length,
                      pitch: calibration.reduce((sum, item) => sum + item.pitch, 0) / calibration.length,
                    }
                    setFaceCheckStatus('Face-direction check active')
                  }
                } else if (pose && baseline && isFaceTurned(pose, baseline)) {
                  if (turnedAt === null) turnedAt = now
                  if (!awayWarned && now - turnedAt >= 2000) {
                    awayWarned = true
                    setFaceCheckStatus('Head turned away — local warning recorded')
                    recordWarningRef.current('looking_away')
                  }
                } else {
                  turnedAt = null
                  awayWarned = false
                  if (baseline) setFaceCheckStatus('Face-direction check active')
                }
              }
            } catch (error) {
              setFaceCheckStatus('Face-direction check unavailable')
              onError(messageFrom(error, 'Local face-direction analysis stopped. Focus warnings remain active.'))
              return
            }
          }
          frameId = requestAnimationFrame(detect)
        }
        frameId = requestAnimationFrame(detect)
      } catch (error) {
        if (!cancelled) {
          setFaceCheckStatus('Face-direction check unavailable')
          onError(messageFrom(error, 'Optional face-direction analysis could not start. Focus warnings remain active.'))
        }
      }
    }

    void startFaceCheck()
    return () => {
      cancelled = true
      cancelAnimationFrame(frameId)
      landmarker?.close()
    }
  }, [currentAttempt.attentionMonitoring, stream, onError])

  const question = paper.questions[activeQuestion]
  const answeredCount = Object.values(currentAttempt.answers).filter((value) => Number.isInteger(value)).length
  const timeLabel = secondsRemaining === null
    ? '--:--'
    : `${String(Math.floor(secondsRemaining / 60)).padStart(2, '0')}:${String(secondsRemaining % 60).padStart(2, '0')}`

  function selectAnswer(optionIndex) {
    updateAttempt({ answers: { ...attemptRef.current.answers, [question.id]: optionIndex } })
  }

  function toggleReview() {
    const reviewed = attemptRef.current.reviewed.includes(question.id)
      ? attemptRef.current.reviewed.filter((id) => id !== question.id)
      : [...attemptRef.current.reviewed, question.id]
    updateAttempt({ reviewed })
  }

  return (
    <main className="portal-content exam-content">
      <div className="exam-header">
        <div>
          <span className="portal-overline">{paper.examTitle} · OFFLINE PRACTICE</span>
          <h1>{paper.title}</h1>
          <p>{answeredCount} of {paper.questions.length} answered · {currentAttempt.reviewed.length} marked for review · saved locally</p>
        </div>
        <div className={`exam-timer${secondsRemaining < 300 ? ' timer-warning' : ''}`} aria-live="polite">
          <span>TIME REMAINING</span><strong>{timeLabel}</strong>
        </div>
      </div>
      <div className="exam-monitor-strip">
        {stream && <video ref={videoRef} autoPlay muted playsInline aria-label="Local camera preview" />}
        <div><strong>{cameraStatus}</strong><span>Camera is not recorded or uploaded.</span></div>
        <div><strong>{fullscreenStatus}</strong><span>{currentAttempt.warningCount}/{warningLimit} local warnings</span></div>
        {faceCheckStatus && <div><strong>{faceCheckStatus}</strong><span>On-device head-orientation estimate only.</span></div>}
      </div>
      <p className="portal-alert portal-alert-warning local-exam-disclaimer">
        Local timer and scores are for practice only; they cannot be enforced or verified by a server.
      </p>
      {storageError && <p className="portal-alert portal-alert-error" role="alert">{storageError}</p>}
      {warningNotice && <p className="portal-alert portal-alert-warning" role="alert">{warningNotice}</p>}

      <div className="exam-layout">
        <section className="exam-question-panel">
          <div className="exam-question-meta">
            <span>QUESTION {activeQuestion + 1} OF {paper.questions.length}</span>
            <span>{question.marks} mark{question.marks === 1 ? '' : 's'} · −{question.negativeMarks} for incorrect</span>
          </div>
          <h2>{question.prompt}</h2>
          <div className="exam-options">
            {question.options.map((option, index) => (
              <label className={`exam-option${currentAttempt.answers[question.id] === index ? ' exam-option-selected' : ''}`} key={option.label}>
                <input
                  type="radio"
                  name={`question-${question.id}`}
                  checked={currentAttempt.answers[question.id] === index}
                  onChange={() => selectAnswer(index)}
                />
                <span className="exam-option-label">{option.label}</span>
                <span>{option.text}</span>
              </label>
            ))}
          </div>
          <div className="exam-question-actions">
            <button className="portal-secondary-button" type="button" onClick={toggleReview}>
              {currentAttempt.reviewed.includes(question.id) ? 'Remove review mark' : 'Mark for review'}
            </button>
            <span className="exam-save-state">Saved on this device</span>
          </div>
          <div className="exam-navigation">
            <button className="portal-secondary-button" type="button" onClick={() => setActiveQuestion((index) => Math.max(0, index - 1))} disabled={activeQuestion === 0}>Previous</button>
            <button className="portal-primary-button" type="button" onClick={() => setActiveQuestion((index) => Math.min(paper.questions.length - 1, index + 1))} disabled={activeQuestion === paper.questions.length - 1}>Next question</button>
          </div>
        </section>

        <aside className="exam-palette-panel">
          <div className="exam-palette-heading"><strong>Question palette</strong><span>{answeredCount}/{paper.questions.length}</span></div>
          <div className="exam-palette">
            {paper.questions.map((item, index) => {
              const answered = Number.isInteger(currentAttempt.answers[item.id])
              const reviewed = currentAttempt.reviewed.includes(item.id)
              const classes = ['palette-number']
              if (index === activeQuestion) classes.push('palette-current')
              if (answered) classes.push('palette-answered')
              if (reviewed) classes.push('palette-review')
              return <button className={classes.join(' ')} type="button" key={item.id} onClick={() => setActiveQuestion(index)} aria-label={`Go to question ${index + 1}`}>{index + 1}</button>
            })}
          </div>
          <div className="palette-legend">
            <span><i className="legend-answered" /> Answered</span>
            <span><i className="legend-review" /> Marked for review</span>
            <span><i className="legend-empty" /> Not answered</span>
          </div>
          <div className="exam-warning-history">
            <strong>Local warning history</strong>
            {currentAttempt.warnings.length === 0
              ? <span>No warnings recorded.</span>
              : currentAttempt.warnings.slice(-5).map((warning) => (
                  <span key={warning.id}>{warning.type.replaceAll('_', ' ')} · {formatDate(warning.createdAt)}</span>
                ))}
          </div>
          <button className="portal-submit-button" type="button" onClick={() => {
            if (window.confirm('Submit this practice paper and calculate your score in this browser?')) finish('manual')
          }}>
            Submit practice
          </button>
          <p className="exam-submit-note">The local timer will submit when it reaches zero.</p>
        </aside>
      </div>
    </main>
  )
}

function LocalResultReport({
  attempt,
  paper,
  attempts = [],
  syncStatus = 'idle',
  syncError = '',
  onRetrySync,
  onBack,
}) {
  const result = attempt.result
  const feedback = resultFeedback(result.percentage)
  const questionResults = new Map(result.questionResults.map((item) => [item.questionId, item]))
  const elapsedSeconds = Math.max(0, Math.round(((attempt.submittedAt || attempt.startedAt) - attempt.startedAt) / 1000))
  const elapsedLabel = `${Math.floor(elapsedSeconds / 60)}m ${elapsedSeconds % 60}s`
  const previous = [...attempts]
    .filter((item) => item.status === 'submitted' && item.paperId === attempt.paperId && item.id !== attempt.id)
    .sort((a, b) => b.submittedAt - a.submittedAt)[0]

  return (
    <main className="portal-content">
      <div className="portal-page-heading">
        <div>
          <span className="portal-overline">LOCAL PRACTICE RESULT</span>
          <h1>Your exam report</h1>
          <p>Submitted {formatDate(attempt.submittedAt)} · {attempt.submissionReason}</p>
        </div>
        <button className="portal-secondary-button" type="button" onClick={onBack}>Back to workspace</button>
      </div>
      <p className="portal-alert portal-alert-warning">
        This result was calculated in your browser and is not an official or tamper-resistant score.
      </p>
      {syncStatus === 'syncing' && <p className="portal-alert" role="status">Saving this score to the admin dashboard…</p>}
      {syncStatus === 'synced' && <p className="portal-alert portal-alert-success" role="status">Score synced to the admin dashboard.</p>}
      {syncStatus === 'error' && (
        <p className="portal-alert portal-alert-warning" role="alert">
          This score remains saved on this device but could not be synced: {syncError}{' '}
          <button type="button" className="portal-inline-button" onClick={onRetrySync}>Try again</button>
        </p>
      )}
      <div className="result-celebration" role="status">
        <span className="result-celebration-emoji" role="img" aria-label={feedback.title}>{feedback.emoji}</span>
        <div><strong>{feedback.title}</strong><span>{feedback.message}</span></div>
      </div>
      <div className="result-metrics">
        <article><span>SCORE</span><strong>{result.score} / {result.maximumScore}</strong></article>
        <article><span>PERCENTAGE</span><strong>{result.percentage}%</strong></article>
        <article><span>ACCURACY</span><strong>{result.accuracy}%</strong></article>
        <article><span>CORRECT / INCORRECT / UNANSWERED</span><strong>{result.correctCount} / {result.incorrectCount} / {result.unansweredCount}</strong></article>
        <article><span>TIME TAKEN</span><strong>{elapsedLabel}</strong></article>
        <article><span>PREVIOUS ATTEMPT</span><strong>{previous ? `${previous.result?.percentage || 0}% → ${result.percentage}%` : 'First attempt'}</strong></article>
      </div>
      <section className="portal-panel">
        <div className="portal-panel-heading">
          <div><span className="portal-overline">QUESTION-BY-QUESTION</span><h2>Review your answers</h2></div>
          <span className="portal-count">{paper.questions.length} questions</span>
        </div>
        <div className="result-question-list">
          {paper.questions.map((question, index) => {
            const detail = questionResults.get(question.id)
            const selected = Number.isInteger(detail?.selectedIndex) ? question.options[detail.selectedIndex] : null
            const correct = question.options[question.answerIndex]
            return (
              <article className="result-question" key={question.id}>
                <div className="result-question-top">
                  <strong>Question {index + 1}</strong>
                  <span className={detail?.correct ? 'result-correct' : selected ? 'result-incorrect' : 'result-unanswered'}>
                    {detail?.correct ? 'Correct' : selected ? 'Incorrect' : 'Unanswered'} · {detail?.earnedMarks ?? 0} marks
                  </span>
                </div>
                <p>{question.prompt}</p>
                <div className="result-answer-row"><span>Your answer</span><b>{selected ? `${selected.label}. ${selected.text}` : 'No answer submitted'}</b></div>
                <div className="result-answer-row"><span>Correct answer</span><b>{correct.label}. {correct.text}</b></div>
                {question.explanation && <p className="result-explanation">{question.explanation}</p>}
              </article>
            )
          })}
        </div>
      </section>
      <section className="portal-panel">
        <div className="portal-panel-heading">
          <div><span className="portal-overline">MONITORING</span><h2>Local warning history</h2></div>
          <span className="portal-count">{attempt.warnings.length} events</span>
        </div>
        {attempt.warnings.length === 0
          ? <p className="portal-muted">No focus or camera warnings were recorded for this attempt.</p>
          : <div className="warning-list">{attempt.warnings.map((warning) => (
              <span key={warning.id}>{warning.type.replaceAll('_', ' ')} · {formatDate(warning.createdAt)}</span>
            ))}</div>}
      </section>
    </main>
  )
}
