export function nextPaidPaperRollover(papers, now = Date.now()) {
  let nextRollover = null

  for (const paper of papers ?? []) {
    const exam = Array.isArray(paper.exams) ? paper.exams[0] : paper.exams
    if (exam?.access_type !== 'paid' || !paper.ends_at) continue

    const rollover = Date.parse(paper.ends_at)
    if (Number.isFinite(rollover) && rollover > now && (nextRollover === null || rollover < nextRollover)) {
      nextRollover = rollover
    }
  }

  return nextRollover
}
