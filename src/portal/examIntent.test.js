import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveExamIntent } from './examIntent.js'

const freePaper = { id: 'free-paper', exams: { slug: 'jee-free', access_type: 'free' } }
const paidPaper = { id: 'paid-paper', exams: { slug: 'jee-pro', access_type: 'paid' } }
const intent = { slug: 'jee-pro', accessType: 'paid' }

test('free paper intents start without requiring a payment record', () => {
  const result = resolveExamIntent({
    intent: { slug: 'jee-free', accessType: 'free' },
    papers: [freePaper],
    purchases: [],
    attempts: [],
  })

  assert.deepEqual(result, { state: 'start', paper: freePaper })
})

test('paid paper intents require verified payment and allow only an unused attempt', () => {
  const base = { intent, papers: [paidPaper], attempts: [] }

  assert.equal(resolveExamIntent({ ...base, purchases: [] }).state, 'payment')
  assert.equal(resolveExamIntent({
    ...base,
    purchases: [{ paper_id: paidPaper.id, status: 'verified' }],
  }).state, 'start')
  assert.equal(resolveExamIntent({
    ...base,
    purchases: [{ paper_id: paidPaper.id, status: 'verified' }],
    attempts: [{ paper_id: paidPaper.id, status: 'submitted' }],
  }).state, 'used')
})
