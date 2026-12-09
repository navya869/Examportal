import test from 'node:test'
import assert from 'node:assert/strict'
import { resultFeedback } from './resultFeedback.js'

test('result feedback reflects score bands', () => {
  assert.equal(resultFeedback(90).emoji, '🏆')
  assert.equal(resultFeedback(70).emoji, '🎉')
  assert.equal(resultFeedback(40).emoji, '💪')
  assert.equal(resultFeedback(20).emoji, '🌱')
})
