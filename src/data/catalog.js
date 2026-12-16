export const categories = [
  { name: 'JEE & engineering', short: 'JEE', freeExamSlug: 'jee-main-foundations', icon: '∑', tone: 'lavender', detail: 'Build your problem-solving edge', image: '/images/study-team.jpg', imageAlt: 'Students studying together in a library' },
  { name: 'Quantitative aptitude', short: 'Quant', freeExamSlug: 'quantitative-aptitude-starter', icon: '↗', tone: 'peach', detail: 'Get sharper with every question', image: '/images/study-books.jpg', imageAlt: 'Open books and handwritten study notes' },
  { name: 'Logical reasoning', short: 'Reasoning', freeExamSlug: 'logical-reasoning-starter', icon: '◇', tone: 'mint', detail: 'Think clearly under pressure', image: '/images/study-notes.jpg', imageAlt: 'A student working through notes at a desk' },
  { name: 'General aptitude', short: 'Aptitude', freeExamSlug: 'general-aptitude-starter', icon: '◎', tone: 'blue', detail: 'Strengthen the fundamentals', image: '/images/learning-together.jpg', imageAlt: 'People reviewing a lesson together on a laptop' },
  { name: 'Competitive exams', short: 'Competitive', freeExamSlug: 'competitive-exam-starter', icon: '✳', tone: 'yellow', detail: 'Prepare across exam formats', image: '/images/classroom.jpg', imageAlt: 'Students participating in a classroom lesson' },
]

export const examFormats = [
  { title: 'JEE Main foundations', category: 'JEE', icon: '∑', description: 'Free physics, chemistry and mathematics practice.', label: 'Engineering', access: 'Free paper', accessType: 'free', examSlug: 'jee-main-foundations' },
  { title: 'JEE Main weekly paper', category: 'JEE', icon: '∑', description: 'Challenging multi-step questions with a rotating set for each attempt.', label: 'Engineering', access: 'Pro hard paper', accessType: 'paid', examSlug: 'jee-main-pro', priceMinor: 4900 },
  { title: 'Quantitative aptitude practice', category: 'Quant', icon: '↗', description: 'Free number systems, arithmetic and data interpretation.', label: 'Quantitative aptitude', access: 'Free paper', accessType: 'free', examSlug: 'quantitative-aptitude-starter' },
  { title: 'Quantitative aptitude weekly paper', category: 'Quant', icon: '↗', description: 'Challenging multi-step questions with a rotating set for each attempt.', label: 'Quantitative aptitude', access: 'Pro hard paper', accessType: 'paid', examSlug: 'quantitative-aptitude-pro', priceMinor: 5900 },
  { title: 'Logical reasoning practice', category: 'Reasoning', icon: '◇', description: 'Free patterns, arrangements and analytical reasoning.', label: 'Logical reasoning', access: 'Free paper', accessType: 'free', examSlug: 'logical-reasoning-starter' },
  { title: 'Logical reasoning weekly paper', category: 'Reasoning', icon: '◇', description: 'Challenging multi-step questions with a rotating set for each attempt.', label: 'Logical reasoning', access: 'Pro hard paper', accessType: 'paid', examSlug: 'logical-reasoning-pro', priceMinor: 6900 },
  { title: 'General aptitude practice', category: 'Aptitude', icon: '◎', description: 'Free practice to strengthen aptitude fundamentals.', label: 'General aptitude', access: 'Free paper', accessType: 'free', examSlug: 'general-aptitude-starter' },
  { title: 'General aptitude weekly paper', category: 'Aptitude', icon: '◎', description: 'Challenging multi-step questions with a rotating set for each attempt.', label: 'General aptitude', access: 'Pro hard paper', accessType: 'paid', examSlug: 'general-aptitude-pro', priceMinor: 7900 },
  { title: 'Competitive exam practice', category: 'Competitive', icon: '✳', description: 'Free practice across common competitive exam topics.', label: 'Competitive exams', access: 'Free paper', accessType: 'free', examSlug: 'competitive-exam-starter' },
  { title: 'Competitive exam weekly paper', category: 'Competitive', icon: '✳', description: 'Challenging multi-step questions with a rotating set for each attempt.', label: 'Competitive exams', access: 'Pro hard paper', accessType: 'paid', examSlug: 'competitive-exam-pro', priceMinor: 8900 },
]

export const navigationItems = [
  ['Home', '#home'],
  ['Exams', '#exams'],
  ['Pricing', '#pricing'],
  ['Results', '#results'],
  ['About', '#about'],
]
