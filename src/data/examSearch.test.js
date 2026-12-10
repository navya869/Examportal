import assert from 'node:assert/strict'
import test from 'node:test'
import { getExamSuggestions, searchExams } from './examSearch.js'

test('searches paid and free exams using catalog access data', () => {
  assert.ok(searchExams('paid').every((exam) => exam.accessType === 'paid'))
  assert.ok(searchExams('free').every((exam) => exam.accessType === 'free'))
  assert.ok(searchExams('unpaid').every((exam) => exam.accessType === 'free'))
  assert.ok(searchExams('PAID').every((exam) => exam.accessType === 'paid'))
  assert.ok(searchExams('FrEe').every((exam) => exam.accessType === 'free'))
})

test('searches names, subjects and categories case-insensitively', () => {
  assert.ok(searchExams('QUANT').some((exam) => exam.category === 'Quant'))
  assert.ok(searchExams('reasonnig').some((exam) => exam.category === 'Reasoning'))
  assert.ok(searchExams('JEE Main foundations').length > 0)
})

test('filters completed and not attempted exams from real local attempts', () => {
  const papers = [{ id: 'jee-paper', examSlug: 'jee-main-foundations' }]
  const attempts = [{ paperId: 'jee-paper', status: 'submitted', startedAt: Date.now() }]
  assert.ok(searchExams('', { filter: 'Completed Exams', attempts, papers }).every((exam) => exam.examSlug === 'jee-main-foundations'))
  assert.ok(searchExams('', { filter: 'Not Attempted', attempts: [], papers }).length > 0)
})

test('live suggestions are relevant and limited', () => {
  const suggestions = getExamSuggestions('logical', 3)
  assert.ok(suggestions.length > 0)
  assert.ok(suggestions.length <= 3)
  assert.ok(suggestions.every((exam) => `${exam.title} ${exam.category} ${exam.label}`.toLowerCase().includes('logical')))
})
