export const categories = [
  { name: 'JEE & engineering', short: 'JEE', icon: '∑', tone: 'lavender', detail: 'Build your problem-solving edge', image: '/images/study-team.jpg', imageAlt: 'Students studying together in a library' },
  { name: 'Quantitative aptitude', short: 'Quant', icon: '↗', tone: 'peach', detail: 'Get sharper with every question', image: '/images/study-books.jpg', imageAlt: 'Open books and handwritten study notes' },
  { name: 'Logical reasoning', short: 'Reasoning', icon: '◇', tone: 'mint', detail: 'Think clearly under pressure', image: '/images/study-notes.jpg', imageAlt: 'A student working through notes at a desk' },
  { name: 'General aptitude', short: 'Aptitude', icon: '◎', tone: 'blue', detail: 'Strengthen the fundamentals', image: '/images/learning-together.jpg', imageAlt: 'People reviewing a lesson together on a laptop' },
  { name: 'Competitive exams', short: 'Competitive', icon: '✳', tone: 'yellow', detail: 'Prepare across exam formats', image: '/images/classroom.jpg', imageAlt: 'Students participating in a classroom lesson' },
]

export const examFormats = [
  { title: 'JEE Main foundations', category: 'JEE', icon: '∑', description: 'Free physics, chemistry and mathematics practice.', label: 'Engineering', access: 'Free paper', accessType: 'free', examSlug: 'jee-main-foundations' },
  { title: 'JEE Main weekly paper', category: 'JEE', icon: '∑', description: 'A new paid paper published for the current week.', label: 'Engineering', access: 'Pro weekly paper', accessType: 'paid', examSlug: 'jee-main-pro' },
  { title: 'Quantitative aptitude practice', category: 'Quant', icon: '↗', description: 'Free number systems, arithmetic and data interpretation.', label: 'Quantitative aptitude', access: 'Free paper', accessType: 'free', examSlug: 'quantitative-aptitude-starter' },
  { title: 'Quantitative aptitude weekly paper', category: 'Quant', icon: '↗', description: 'A paid weekly set for timed quantitative practice.', label: 'Quantitative aptitude', access: 'Pro weekly paper', accessType: 'paid', examSlug: 'quantitative-aptitude-pro' },
  { title: 'Logical reasoning practice', category: 'Reasoning', icon: '◇', description: 'Free patterns, arrangements and analytical reasoning.', label: 'Logical reasoning', access: 'Free paper', accessType: 'free', examSlug: 'logical-reasoning-starter' },
  { title: 'Logical reasoning weekly paper', category: 'Reasoning', icon: '◇', description: 'A paid weekly paper for deeper reasoning practice.', label: 'Logical reasoning', access: 'Pro weekly paper', accessType: 'paid', examSlug: 'logical-reasoning-pro' },
  { title: 'General aptitude practice', category: 'Aptitude', icon: '◎', description: 'Free practice to strengthen aptitude fundamentals.', label: 'General aptitude', access: 'Free paper', accessType: 'free', examSlug: 'general-aptitude-starter' },
  { title: 'General aptitude weekly paper', category: 'Aptitude', icon: '◎', description: 'A paid weekly paper covering general aptitude skills.', label: 'General aptitude', access: 'Pro weekly paper', accessType: 'paid', examSlug: 'general-aptitude-pro' },
  { title: 'Competitive exam practice', category: 'Competitive', icon: '✳', description: 'Free practice across common competitive exam topics.', label: 'Competitive exams', access: 'Free paper', accessType: 'free', examSlug: 'competitive-exam-starter' },
  { title: 'Competitive exam weekly paper', category: 'Competitive', icon: '✳', description: 'A paid weekly paper for competitive exam preparation.', label: 'Competitive exams', access: 'Pro weekly paper', accessType: 'paid', examSlug: 'competitive-exam-pro' },
]

export const navigationItems = [
  ['Home', '#home'],
  ['Exams', '#exams'],
  ['Pricing', '#pricing'],
  ['Results', '#results'],
  ['About', '#about'],
]
