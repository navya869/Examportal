import { examFormats, categories } from './catalog.js'

function normalize(value) {
  return String(value || '').toLowerCase().trim()
}

function levenshtein(a, b) {
  if (!a.length) return b.length
  if (!b.length) return a.length

  let previous = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i += 1) {
    let current = [i]
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(
        current[j - 1] + 1,
        previous[j] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      )
    }
    previous = current
  }
  return previous[b.length]
}

function fuzzyIncludes(haystack, needle) {
  const text = normalize(haystack)
  const query = normalize(needle)
  if (!query) return true
  if (text.includes(query)) return true
  if (query.length < 4) return false

  return text.split(/[\s,-]+/).some((word) => (
    word.length >= 4 && levenshtein(word, query) <= (query.length >= 8 ? 2 : 1)
  ))
}

export function searchExams(query, options = {}) {
  const {
    filter = 'All Exams',
    sort = 'Popular',
    attempts = [],
  } = options
  const normalizedQuery = normalize(query)
  const attemptedSlugs = new Set(attempts
    .filter((attempt) => attempt.status === 'submitted')
    .map((attempt) => {
      const paper = options.papers?.find((item) => item.id === attempt.paperId)
      return paper?.examSlug
    })
    .filter(Boolean))
  const attemptCounts = attempts.reduce((counts, attempt) => {
    const paper = options.papers?.find((item) => item.id === attempt.paperId)
    if (paper?.examSlug) counts.set(paper.examSlug, (counts.get(paper.examSlug) || 0) + 1)
    return counts
  }, new Map())
  let results = examFormats.filter((exam) => {
    const category = categories.find((item) => item.short === exam.category)
    const searchable = [
      exam.title,
      exam.category,
      exam.label,
      exam.description,
      exam.access,
      category?.name,
    ].join(' ')

    if (normalizedQuery === 'paid') return exam.accessType === 'paid'
    if (normalizedQuery === 'free' || normalizedQuery === 'unpaid') return exam.accessType === 'free'
    if (normalizedQuery && !fuzzyIncludes(searchable, normalizedQuery)) return false

    if (filter === 'Free Exams') return exam.accessType === 'free'
    if (filter === 'Paid Exams') return exam.accessType === 'paid'
    if (filter === 'Completed Exams') return attemptedSlugs.has(exam.examSlug)
    if (filter === 'Not Attempted') return !attempts.some((attempt) => {
      const paper = options.papers?.find((item) => item.id === attempt.paperId)
      return paper?.examSlug === exam.examSlug
    })
    if (filter === 'Subject-wise Exams') return true
    if (filter === 'Recently Added' || filter === 'Recent Activity') {
      const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000
      return attempts.some((attempt) => {
        const paper = options.papers?.find((item) => item.id === attempt.paperId)
        return paper?.examSlug === exam.examSlug && attempt.startedAt >= weekAgo
      })
    }
    if (filter === 'Popular Exams') return (attemptCounts.get(exam.examSlug) || 0) > 0
    return true
  })

  if (sort === 'Popularity') {
    results = [...results].sort((a, b) => (
      (attemptCounts.get(b.examSlug) || 0) - (attemptCounts.get(a.examSlug) || 0)
    ))
  } else if (sort === 'Price: Low to High') {
    results = [...results].sort((a, b) => (a.priceMinor || 0) - (b.priceMinor || 0))
  } else if (sort === 'Duration') {
    results = [...results].sort((a, b) => (
      (options.durationBySlug?.get(a.examSlug) || 3600)
      - (options.durationBySlug?.get(b.examSlug) || 3600)
    ))
  } else if (sort === 'Latest' || sort === 'Latest Activity') {
    results = [...results].sort((a, b) => {
      const aPaper = options.papers?.find((paper) => paper.examSlug === a.examSlug)
      const bPaper = options.papers?.find((paper) => paper.examSlug === b.examSlug)
      const aLatest = attempts.find((attempt) => attempt.paperId === aPaper?.id)?.startedAt || 0
      const bLatest = attempts.find((attempt) => attempt.paperId === bPaper?.id)?.startedAt || 0
      return bLatest - aLatest
    })
  }

  return results
}

export function getExamSuggestions(query, limit = 5) {
  const normalizedQuery = normalize(query)
  if (!normalizedQuery) return []
  return examFormats
    .filter((exam) => fuzzyIncludes(`${exam.title} ${exam.category} ${exam.label}`, normalizedQuery))
    .slice(0, limit)
}
