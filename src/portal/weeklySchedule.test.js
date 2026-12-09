import assert from 'node:assert/strict'
import test from 'node:test'
import { nextPaidPaperRollover } from './weeklySchedule.js'

test('next rollover uses the nearest active paid paper end time', () => {
  const now = Date.parse('2026-12-09T10:00:00Z')
  const papers = [
    { ends_at: '2026-12-15T00:00:00Z', exams: { access_type: 'paid' } },
    { ends_at: '2026-12-12T00:00:00Z', exams: { access_type: 'paid' } },
    { ends_at: '2026-12-10T00:00:00Z', exams: { access_type: 'free' } },
  ]

  assert.equal(nextPaidPaperRollover(papers, now), Date.parse('2026-12-12T00:00:00Z'))
})

test('missing, expired and non-paid papers do not schedule a rollover', () => {
  const now = Date.parse('2026-12-09T10:00:00Z')
  const papers = [
    { ends_at: '2026-12-08T00:00:00Z', exams: { access_type: 'paid' } },
    { ends_at: '2026-12-15T00:00:00Z', exams: { access_type: 'free' } },
    { exams: { access_type: 'paid' } },
  ]

  assert.equal(nextPaidPaperRollover(papers, now), null)
  assert.equal(nextPaidPaperRollover([], now), null)
})
