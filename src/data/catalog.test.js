import assert from 'node:assert/strict'
import test from 'node:test'
import { categories, examFormats } from './catalog.js'

test('every category offers both free practice and a Pro weekly paper', () => {
  for (const category of categories) {
    const formats = examFormats.filter((format) => format.category === category.short)

    assert.ok(formats.some((format) => format.accessType === 'free'), `${category.short} needs a free paper`)
    assert.ok(formats.some((format) => format.accessType === 'paid'), `${category.short} needs a Pro weekly paper`)
    assert.ok(formats.every((format) => format.examSlug), `${category.short} papers need a live exam route`)
  }
})
