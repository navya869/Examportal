export function resolveExamIntent({ intent, papers, purchases, attempts }) {
  if (!intent) return { state: 'idle', paper: null }

  const paper = papers.find((item) => {
    const exam = Array.isArray(item.exams) ? item.exams[0] : item.exams
    return exam?.slug === intent.slug && exam.access_type === intent.accessType
  })
  if (!paper) return { state: 'missing', paper: null }

  const exam = Array.isArray(paper.exams) ? paper.exams[0] : paper.exams
  if (exam.access_type === 'free') return { state: 'start', paper }

  const attempt = attempts.find((item) => item.paper_id === paper.id)
  if (attempt?.status === 'submitted') return { state: 'used', paper }

  const purchase = purchases.find((item) => item.paper_id === paper.id && item.status === 'verified')
  if (!purchase && !attempt) return { state: 'payment', paper }

  return { state: 'start', paper }
}
