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
