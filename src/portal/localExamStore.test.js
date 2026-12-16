import test from 'node:test'
import assert from 'node:assert/strict'
import {
  LOCAL_BOOKMARKS_KEY,
  LOCAL_PROFILE_KEY,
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
  writeLocalJson,
} from './localExamStore.js'

function memoryStorage(initialValue = null) {
  let value = initialValue
  return {
    getItem: () => value,
    setItem: (key, next) => {
      assert.ok(typeof key === 'string' && key.length > 0)
      value = next
    },
  }
}

test('local attempts round-trip through browser storage', () => {
  const storage = memoryStorage()
  const attempts = [{ id: 'attempt-1', status: 'in_progress' }]
  writeLocalAttempts(storage, attempts)
  assert.deepEqual(readLocalAttempts(storage), attempts)
})

test('corrupt local attempt data is surfaced instead of silently discarded', () => {
  assert.throws(() => readLocalAttempts(memoryStorage('{broken')), /unreadable/)
  assert.throws(() => readLocalAttempts(memoryStorage('{}')), /invalid format/)
})

test('local scoring reports score, accuracy, unanswered and negative marking', () => {
  const paper = {
    questions: [
      { id: 'q1', answerIndex: 1, marks: 2, negativeMarks: 0.5, options: [{}, {}] },
      { id: 'q2', answerIndex: 0, marks: 1, negativeMarks: 0.25, options: [{}, {}] },
      { id: 'q3', answerIndex: 2, marks: 1, negativeMarks: 0, options: [{}, {}, {}] },
    ],
  }
  assert.deepEqual(scoreLocalPaper(paper, { q1: 1, q2: 1 }), {
    totalQuestions: 3,
    answeredCount: 2,
    correctCount: 1,
    incorrectCount: 1,
    unansweredCount: 1,
    score: 1.75,
    maximumScore: 4,
    percentage: 43.75,
    accuracy: 50,
    questionResults: [
      { questionId: 'q1', selectedIndex: 1, correct: true, earnedMarks: 2 },
      { questionId: 'q2', selectedIndex: 1, correct: false, earnedMarks: -0.25 },
      { questionId: 'q3', selectedIndex: null, correct: false, earnedMarks: 0 },
    ],
  })
})

test('dashboard statistics are calculated only from submitted local attempts', () => {
  const papers = [{
    id: 'paper-1',
    examSlug: 'quantitative-aptitude-starter',
  }]
  const attempts = [
    {
      paperId: 'paper-1',
      status: 'submitted',
      startedAt: 1000,
      submittedAt: 61000,
      result: { percentage: 75 },
    },
    {
      paperId: 'paper-1',
      status: 'submitted',
      startedAt: 70000,
      submittedAt: 130000,
      result: { percentage: 25 },
    },
  ]

  const dashboard = calculateLocalDashboard(attempts, papers)
  assert.equal(dashboard.attempted, 2)
  assert.equal(dashboard.completed, 2)
  assert.equal(dashboard.passed, 1)
  assert.equal(dashboard.failed, 1)
  assert.equal(dashboard.average, 50)
  assert.equal(dashboard.highest, 75)
  assert.equal(dashboard.studySeconds, 120000)
  assert.equal(dashboard.weakest[0].subject, 'quantitative-aptitude-starter')
})

test('study streak calendar counts consecutive submitted practice days', () => {
  const now = new Date(2026, 0, 10, 12).getTime()
  const attempts = [
    { status: 'submitted', submittedAt: new Date(2026, 0, 10, 10).getTime() },
    { status: 'submitted', submittedAt: new Date(2026, 0, 9, 10).getTime() },
    { status: 'submitted', submittedAt: new Date(2026, 0, 8, 10).getTime() },
    { status: 'in_progress', submittedAt: new Date(2026, 0, 10, 11).getTime() },
  ]
  assert.equal(calculateStudyStreak(attempts, now), 3)
  assert.equal(calculateStudyStreak([], now), 0)
})

test('exam comparison reports latest, previous and improvement scores', () => {
  const attempts = [
    { id: 'older', status: 'submitted', startedAt: 1000, submittedAt: 2000, result: { percentage: 60 } },
    { id: 'latest', status: 'submitted', startedAt: 3000, submittedAt: 4000, result: { percentage: 80 } },
  ]
  const comparison = calculateExamComparison(attempts)
  assert.equal(comparison.latest.id, 'latest')
  assert.equal(comparison.previous.id, 'older')
  assert.equal(comparison.latestScore, 80)
  assert.equal(comparison.previousScore, 60)
  assert.equal(comparison.improvement, 20)
})

test('paper selection rotates to a new subject paper and resumes unfinished work', () => {
  const papers = [
    { id: 'paper-1', examSlug: 'exam-a' },
    { id: 'paper-2', examSlug: 'exam-a' },
    { id: 'paper-3', examSlug: 'exam-a' },
    { id: 'other-paper', examSlug: 'exam-b' },
  ]
  const attempts = [
    { paperId: 'paper-1', status: 'submitted', submittedAt: 100 },
    { paperId: 'paper-2', status: 'in_progress', startedAt: 200 },
  ]

  assert.equal(selectNextPaper(papers, attempts, papers[0]).id, 'paper-2')
  assert.equal(selectNextPaper(papers, attempts, papers[1]).id, 'paper-2')
  assert.equal(selectNextPaper(papers, attempts, papers[2]).id, 'paper-3')
})

test('paper selection avoids immediately repeating a paper after the subject bank is used', () => {
  const papers = [
    { id: 'paper-1', examSlug: 'exam-a' },
    { id: 'paper-2', examSlug: 'exam-a' },
  ]
  const attempts = [
    { paperId: 'paper-1', status: 'submitted', startedAt: 100, submittedAt: 150 },
    { paperId: 'paper-2', status: 'submitted', startedAt: 200, submittedAt: 250 },
  ]

  assert.equal(selectNextPaper(papers, attempts, papers[1]).id, 'paper-1')
})

test('paper selection moves on from a submitted paper when unused papers remain', () => {
  const papers = [
    { id: 'paper-1', examSlug: 'exam-a' },
    { id: 'paper-2', examSlug: 'exam-a' },
  ]
  const attempts = [{ paperId: 'paper-1', status: 'submitted', startedAt: 100, submittedAt: 150 }]

  assert.equal(selectNextPaper(papers, attempts, papers[0]).id, 'paper-2')
})

test('achievements unlock for completed exams, goals and high scores', () => {
  const achievements = calculateAchievements(
    { completed: 3, highest: 85 },
    { weeklyGoal: 3 },
  )
  assert.ok(achievements.every((achievement) => achievement.earned))
})

test('bookmarks round-trip and invalid JSON falls back safely', () => {
  const storage = memoryStorage()
  writeLocalJson(storage, LOCAL_BOOKMARKS_KEY, ['paper-1', 'paper-2'])
  assert.deepEqual(readLocalJson(storage, LOCAL_BOOKMARKS_KEY, []), ['paper-1', 'paper-2'])
  assert.deepEqual(readLocalJson(memoryStorage('{broken'), LOCAL_BOOKMARKS_KEY, []), [])
})

test('profile and generic storage reads survive unavailable browser storage', () => {
  const unavailableStorage = {
    getItem: () => { throw new Error('storage blocked') },
  }
  assert.deepEqual(readLocalProfile(unavailableStorage), {
    name: '',
    email: '',
    education: '',
    studentId: '',
  })
  assert.deepEqual(readLocalJson(unavailableStorage, LOCAL_PROFILE_KEY, []), [])
})
