import assert from 'node:assert/strict'
import test from 'node:test'
import { examFormats } from './catalog.js'
import { createPaidPaper, paidPaperFromId } from './paidPapers.js'

test('paid paper variants are hard, complete, and change questions between attempts', () => {
  const paidSlugs = examFormats
    .filter((format) => format.accessType === 'paid')
    .map((format) => format.examSlug)

  for (const slug of paidSlugs) {
    const first = createPaidPaper(slug, 1)
    const second = createPaidPaper(slug, 2)
    const later = createPaidPaper(slug, 13)

    assert.equal(first.difficulty, 'hard')
    assert.equal(first.questions.length, 10)
    assert.notDeepEqual(
      first.questions.map((question) => question.prompt),
      second.questions.map((question) => question.prompt),
      `${slug} should rotate to a different question set`,
    )
    assert.notDeepEqual(
      first.questions.map((question) => question.prompt),
      later.questions.map((question) => question.prompt),
      `${slug} should reshuffle the bank before returning to the same window`,
    )
    for (const question of first.questions) {
      assert.equal(question.options.length, 4)
      assert.ok(question.answerIndex >= 0 && question.answerIndex < question.options.length)
      assert.ok(question.explanation)
    }
    assert.equal(paidPaperFromId(second.id).id, second.id)
  }
})
