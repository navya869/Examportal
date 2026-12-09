export function resultFeedback(percentage) {
  const score = Number(percentage)
  if (score >= 85) return { emoji: '🏆', title: 'Excellent work!', message: 'Your preparation is paying off.' }
  if (score >= 60) return { emoji: '🎉', title: 'Great progress!', message: 'Keep building on what you know.' }
  if (score >= 35) return { emoji: '💪', title: 'Good effort!', message: 'A little more practice will take you further.' }
  return { emoji: '🌱', title: 'Every attempt helps you grow.', message: 'Review the answers and keep going.' }
}
