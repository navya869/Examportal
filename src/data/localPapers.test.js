import assert from 'node:assert/strict'
import test from 'node:test'
import { localFreePapers } from './localPapers.js'

test('offline catalog contains ten complete free papers for every category', () => {
  const slugs = [...new Set(localFreePapers.map((paper) => paper.examSlug))]
  assert.equal(slugs.length, 5)

  for (const slug of slugs) {
    const papers = localFreePapers.filter((paper) => paper.examSlug === slug)
    assert.equal(papers.length, 10, `${slug} should have ten papers`)
  }

  for (const paper of localFreePapers) {
    assert.equal(paper.questions.length, 20, `${paper.title} should have 20 questions`)
    for (const question of paper.questions) {
      assert.equal(question.options.length, 4)
      assert.ok(question.answerIndex >= 0 && question.answerIndex < question.options.length)
    }
  }
})
