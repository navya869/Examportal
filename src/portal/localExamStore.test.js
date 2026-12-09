import test from 'node:test'
import assert from 'node:assert/strict'
import { LOCAL_ATTEMPTS_KEY, readLocalAttempts, scoreLocalPaper, writeLocalAttempts } from './localExamStore.js'

function memoryStorage(initialValue = null) {
  let value = initialValue
  return {
    getItem: () => value,
    setItem: (key, next) => {
      assert.equal(key, LOCAL_ATTEMPTS_KEY)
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
