export const LOCAL_ATTEMPTS_KEY = 'examportal.local-attempts.v1'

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
