export const LOCAL_ATTEMPTS_KEY = 'examportal.local-attempts.v1'
export const LOCAL_PROFILE_KEY = 'examportal.local-profile.v1'
export const LOCAL_BOOKMARKS_KEY = 'examportal.local-bookmarks.v1'
export const LOCAL_RECENT_KEY = 'examportal.local-recent.v1'
export const LOCAL_NOTIFICATIONS_KEY = 'examportal.local-notifications.v1'
export const LOCAL_STUDY_PLAN_KEY = 'examportal.local-study-plan.v1'

export function readLocalJson(storage, key, fallback) {
  try {
    const saved = storage.getItem(key)
    if (!saved) return fallback
    const value = JSON.parse(saved)
    return Array.isArray(fallback) ? (Array.isArray(value) ? value : fallback) : (value || fallback)
  } catch {
    return fallback
  }
}

export function writeLocalJson(storage, key, value) {
  storage.setItem(key, JSON.stringify(value))
}

export function readLocalAttempts(storage) {
  const saved = storage.getItem(LOCAL_ATTEMPTS_KEY)
  if (saved === null) return []

  let attempts
  try {
    attempts = JSON.parse(saved)
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error('Saved local exam data is unreadable. Clear local exam data to continue.')
    }
    throw error
  }

  if (!Array.isArray(attempts)) {
    throw new Error('Saved local exam data has an invalid format. Clear local exam data to continue.')
  }
  return attempts
}

export function writeLocalAttempts(storage, attempts) {
  if (!Array.isArray(attempts)) throw new TypeError('Exam attempts must be an array.')
  storage.setItem(LOCAL_ATTEMPTS_KEY, JSON.stringify(attempts))
}

export function readLocalProfile(storage) {
  const fallback = { name: '', email: '', education: '', studentId: '' }
  try {
    const saved = storage.getItem(LOCAL_PROFILE_KEY)
    if (!saved) return fallback
    const profile = JSON.parse(saved)
    return {
      name: typeof profile.name === 'string' ? profile.name : '',
      email: typeof profile.email === 'string' ? profile.email : '',
      education: typeof profile.education === 'string' ? profile.education : '',
      studentId: typeof profile.studentId === 'string' ? profile.studentId : '',
    }
  } catch {
    return fallback
  }
}

export function writeLocalProfile(storage, profile) {
  storage.setItem(LOCAL_PROFILE_KEY, JSON.stringify(profile))
}

export function calculateLocalDashboard(attempts, papers) {
  const paperById = new Map(papers.map((paper) => [paper.id, paper]))
  const submitted = attempts.filter((attempt) => attempt.status === 'submitted')
  const scores = submitted.map((attempt) => Number(attempt.result?.percentage || 0))
  const average = scores.length
    ? Math.round((scores.reduce((sum, score) => sum + score, 0) / scores.length) * 10) / 10
    : 0
  const highest = scores.length ? Math.max(...scores) : 0
  const passed = scores.filter((score) => score >= 40).length
  const failed = scores.filter((score) => score < 40).length
  const studySeconds = submitted.reduce((total, attempt) => {
    const elapsed = Math.max(0, (attempt.submittedAt || attempt.startedAt) - attempt.startedAt)
    return total + elapsed
  }, 0)

  const subjectScores = new Map()
  submitted.forEach((attempt) => {
    const paper = paperById.get(attempt.paperId)
    if (!paper) return
    const subject = paper.examSlug || paper.examTitle
    const values = subjectScores.get(subject) || []
    values.push(Number(attempt.result?.percentage || 0))
    subjectScores.set(subject, values)
  })
  const subjects = [...subjectScores.entries()].map(([subject, values]) => ({
    subject,
    average: Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 10) / 10,
  }))
  const weakest = [...subjects].sort((a, b) => a.average - b.average).slice(0, 3)

  return {
    attempted: submitted.length,
    practiceSessions: attempts.length,
    completed: submitted.length,
    passed,
    failed,
    average,
    highest,
    studySeconds,
    subjects,
    weakest,
  }
}

function dateKey(timestamp) {
  const date = new Date(timestamp)
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
}

export function calculateStudyStreak(attempts, now = Date.now()) {
  const practiceDateKeys = new Set(
    attempts
      .filter((attempt) => attempt.status === 'submitted')
      .map((attempt) => dateKey(attempt.submittedAt || attempt.startedAt)),
  )
  const today = new Date(now)
  today.setHours(0, 0, 0, 0)
  let streak = 0
  let startOffset = practiceDateKeys.has(dateKey(today.getTime())) ? 0 : null
  if (startOffset === null) {
    const yesterday = new Date(today)
    yesterday.setDate(yesterday.getDate() - 1)
    if (practiceDateKeys.has(dateKey(yesterday.getTime()))) startOffset = 1
  }
  if (startOffset === null) return 0

  for (let offset = startOffset; offset < 366; offset += 1) {
    const date = new Date(today)
    date.setDate(date.getDate() - offset)
    if (!practiceDateKeys.has(dateKey(date.getTime()))) break
    streak += 1
  }
  return streak
}

export function calculateExamComparison(attempts) {
  const submitted = attempts
    .filter((attempt) => attempt.status === 'submitted')
    .sort((a, b) => (b.submittedAt || b.startedAt) - (a.submittedAt || a.startedAt))
  if (submitted.length === 0) return { latest: null, previous: null, improvement: null }

  const latest = submitted[0]
  const previous = submitted[1] || null
  const latestScore = Number(latest.result?.percentage || 0)
  const previousScore = previous ? Number(previous.result?.percentage || 0) : null
  return {
    latest,
    previous,
    latestScore,
    previousScore,
    improvement: previousScore === null ? null : Math.round((latestScore - previousScore) * 10) / 10,
  }
}

export function selectNextPaper(papers, attempts, requestedPaper) {
  const examPapers = papers.filter((paper) => paper.examSlug === requestedPaper.examSlug)
  if (examPapers.length === 0) return null

  const resumable = examPapers.find((paper) => (
    paper.id === requestedPaper.id
    && attempts.some((attempt) => attempt.paperId === paper.id && attempt.status === 'in_progress')
  ))
  if (resumable) return resumable

  const attemptedIds = new Set(
    attempts
      .filter((attempt) => attempt.status === 'submitted')
      .map((attempt) => attempt.paperId),
  )
  const requested = examPapers.find((paper) => paper.id === requestedPaper.id)
  if (requested && !attemptedIds.has(requested.id)) return requested

  const lastSubmitted = attempts
    .filter((attempt) => attempt.status === 'submitted' && examPapers.some((paper) => paper.id === attempt.paperId))
    .sort((a, b) => (b.submittedAt || b.startedAt) - (a.submittedAt || a.startedAt))[0]
  const requestedIndex = Math.max(0, examPapers.findIndex((paper) => paper.id === requestedPaper.id))
  const rotated = [
    ...examPapers.slice(requestedIndex + 1),
    ...examPapers.slice(0, requestedIndex + 1),
  ]
  const unattempted = rotated.find((paper) => !attemptedIds.has(paper.id))
  if (unattempted) return unattempted

  return rotated.find((paper) => paper.id !== lastSubmitted?.paperId) || rotated[0]
}

export function calculateAchievements(dashboard, studyPlan = {}) {
  const weeklyGoal = Number(studyPlan.weeklyGoal || 0)
  return [
    { id: 'first-exam', name: 'First exam completed', earned: dashboard.completed >= 1 },
    { id: 'consistent-practice', name: 'Consistent practice', earned: dashboard.completed >= 3 },
    { id: 'study-goal', name: 'Study goal reached', earned: weeklyGoal > 0 && dashboard.completed >= weeklyGoal },
    { id: 'high-score', name: 'High-score milestone', earned: dashboard.highest >= 80 },
  ]
}

export function scoreLocalPaper(paper, answers) {
  let score = 0
  let maximumScore = 0
  let correctCount = 0
  let incorrectCount = 0
  let answeredCount = 0

  const questionResults = paper.questions.map((question) => {
    const earned = Number(question.marks ?? 1)
    maximumScore += earned
    const selectedIndex = answers[question.id]
    const validAnswer = Number.isInteger(selectedIndex) && selectedIndex >= 0 && selectedIndex < question.options.length
    const correct = validAnswer && selectedIndex === question.answerIndex
    let earnedMarks = 0

    if (validAnswer) {
      answeredCount += 1
      if (correct) {
        correctCount += 1
        earnedMarks = earned
      } else {
        incorrectCount += 1
        earnedMarks = -Number(question.negativeMarks ?? 0)
      }
    }
    score += earnedMarks

    return {
      questionId: question.id,
      selectedIndex: validAnswer ? selectedIndex : null,
      correct,
      earnedMarks,
    }
  })

  const unansweredCount = paper.questions.length - answeredCount
  const round = (value) => Math.round(value * 100) / 100
  return {
    totalQuestions: paper.questions.length,
    answeredCount,
    correctCount,
    incorrectCount,
    unansweredCount,
    score: round(score),
    maximumScore: round(maximumScore),
    percentage: maximumScore > 0 ? round((score / maximumScore) * 100) : 0,
    accuracy: answeredCount > 0 ? round((correctCount / answeredCount) * 100) : 0,
    questionResults,
  }
}
