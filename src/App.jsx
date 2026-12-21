import { lazy, Suspense, useEffect, useState } from 'react'
import './App.css'
import { navigationItems } from './data/catalog.js'
import { getExamSuggestions, searchExams } from './data/examSearch.js'
import { LOCAL_ATTEMPTS_KEY } from './portal/localExamStore.js'
import { localFreePapers } from './data/localPapers.js'
import AuthGate from './auth/AuthGate.jsx'

const Portal = lazy(() => import('./portal/LocalPortal.jsx'))
const AdminDashboard = lazy(() => import('./admin/AdminDashboard.jsx'))

function BrandedLoader() {
  return (
    <div className="branded-loader" role="status" aria-live="polite">
      <div className="loader-emblem" aria-hidden="true">
        <span className="loader-page loader-page-one" />
        <span className="loader-page loader-page-two" />
        <span className="loader-page loader-page-three" />
      </div>
      <strong>EXAM PORTAL</strong>
      <span className="loader-caption">Preparing your learning space</span>
      <span className="loader-track" aria-hidden="true"><i /></span>
    </div>
  )
}

const currentYear = new Date().getFullYear()
const isAdminPath = () => window.location.pathname === '/admin' || window.location.pathname === '/admin/'
const heroCopyVariants = [
  {
    headlineBefore: 'One platform.',
    headlineMiddle: 'Every exam.',
    headlineAccent: 'Your pace.',
    description: 'Focused JEE, aptitude, reasoning and competitive exam practice—built to make preparation feel clear, confident and your own.',
  },
  {
    headlineBefore: 'Strong starts.',
    headlineMiddle: 'Steady progress.',
    headlineAccent: 'Real confidence.',
    description: 'Build a reliable study routine with focused practice, clear answers and progress you can follow.',
  },
  {
    headlineBefore: 'Think clearly.',
    headlineMiddle: 'Practice daily.',
    headlineAccent: 'Perform calmly.',
    description: 'Sharpen reasoning and decision-making through timed papers made for purposeful exam preparation.',
  },
  {
    headlineBefore: 'Know the format.',
    headlineMiddle: 'Train with purpose.',
    headlineAccent: 'Move forward.',
    description: 'Explore subject-wise exams, understand your weak areas and turn each attempt into a clearer next step.',
  },
  {
    headlineBefore: 'Small steps.',
    headlineMiddle: 'Focused effort.',
    headlineAccent: 'Big results.',
    description: 'Stay consistent with practice that fits your pace and keeps every exam goal within reach.',
  },
]

function Icon({ name, size = 20 }) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  }

  const paths = {
    arrow: <><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></>,
    arrowUp: <><path d="M7 17 17 7" /><path d="M7 7h10v10" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    menu: <><path d="M4 7h16" /><path d="M4 12h16" /><path d="M4 17h16" /></>,
    close: <><path d="m18 6-12 12" /><path d="m6 6 12 12" /></>,
    play: <><circle cx="12" cy="12" r="9" /><path d="m10 8 6 4-6 4z" /></>,
    spark: <><path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3Z" /><path d="m19 14 1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1 1-2.5Z" /></>,
  }

  return <svg {...common}>{paths[name]}</svg>
}

function Brand({ light = false }) {
  return (
    <a className={`brand${light ? ' brand-light' : ''}`} href="#home" aria-label="Exam Portal home">
      <span className="brand-mark" aria-hidden="true">
        <svg className="brand-symbol" viewBox="0 0 32 32" fill="none">
          <path className="brand-book brand-book-left" d="M5.5 8.5c4.1-1.8 7.6-1.4 10.5 1v15c-2.9-2.4-6.4-2.8-10.5-1z" />
          <path className="brand-book brand-book-right" d="M16 9.5c2.9-2.4 6.4-2.8 10.5-1v15c-4.1-1.8-7.6-1.4-10.5 1z" />
          <path className="brand-book-spine" d="M16 9.5v15" />
          <path className="brand-spark" d="m23 3 .8 2.2L26 6l-2.2.8L23 9l-.8-2.2L20 6l2.2-.8z" />
        </svg>
      </span>
      <span className="brand-wordmark">exam<span>portal</span></span>
    </a>
  )
}

function Header({ onOpenPortal }) {
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <header className="site-header">
      <div className="container header-inner">
        <Brand />
        <button
          className="mobile-menu-toggle"
          type="button"
          aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(!menuOpen)}
        >
          <Icon name={menuOpen ? 'close' : 'menu'} />
        </button>
        <nav className={`main-nav${menuOpen ? ' main-nav-open' : ''}`} aria-label="Main navigation">
          {navigationItems.map(([label, href]) => (
            <a key={label} href={href} onClick={() => setMenuOpen(false)}>{label}</a>
          ))}
          <button className="nav-cta" type="button" onClick={() => { setMenuOpen(false); onOpenPortal() }}>
            Student portal <Icon name="arrow" size={16} />
          </button>
        </nav>
      </div>
    </header>
  )
}

function Hero() {
  const copy = heroCopyVariants[0]

  return (
    <section className="hero-section" id="home">
      <div className="container hero-grid">
        <div className="hero-copy">
          <div className="eyebrow"><span className="eyebrow-line" /> YOUR NEXT EXAM STARTS HERE</div>
          <h1 className="hero-copy-title">
            {copy.headlineBefore}<br />
            {copy.headlineMiddle} <span>{copy.headlineAccent}</span>
          </h1>
          <p className="hero-description">{copy.description}</p>
          <div className="hero-actions">
            <a className="button button-primary" href="#categories">Explore categories <Icon name="arrow" size={18} /></a>
            <a className="text-link" href="#about">Our approach <Icon name="arrow" size={15} /></a>
          </div>
          <div className="hero-footnote"><span className="footnote-star">✳</span> Free practice · Pro paper previews · Clear results</div>
        </div>
        <SmallStudySlides />
      </div>
      <div className="container subject-strip">
        <span className="strip-label">ROOM TO GROW IN</span>
        <div className="subject-list">
          <span><i className="subject-dot dot-purple" />JEE</span>
          <span><i className="subject-dot dot-orange" />Quantitative aptitude</span>
          <span><i className="subject-dot dot-green" />Logical reasoning</span>
          <span><i className="subject-dot dot-blue" />Competitive exams</span>
        </div>
        <a href="#categories" className="strip-link">Explore all <Icon name="arrow" size={15} /></a>
      </div>
    </section>
  )
}

const studySlides = [
  { title: 'JEE', detail: 'Engineering exams · 2 formats · 10 practice papers', image: '/images/study-team.jpg' },
  { title: 'Quantitative Aptitude', detail: 'Math & data skills · 2 formats · 10 practice papers', image: '/images/study-notes.jpg' },
  { title: 'Logical Reasoning', detail: 'Patterns & analysis · 2 formats · 10 practice papers', image: '/images/learning-together.jpg' },
  { title: 'General Aptitude', detail: 'Core fundamentals · 2 formats · 10 practice papers', image: '/images/study-books.jpg' },
  { title: 'Competitive Exams', detail: 'Mixed preparation · 2 formats · 10 practice papers', image: '/images/classroom.jpg' },
]

function SmallStudySlides() {
  const [activeSlide, setActiveSlide] = useState(0)
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)

  useEffect(() => {
    if (reducedMotion) return undefined
    const timer = window.setInterval(() => {
      setActiveSlide((current) => (current + 1) % studySlides.length)
    }, 5000)
    return () => window.clearInterval(timer)
  }, [reducedMotion])

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const updatePreference = (event) => {
      setReducedMotion(event.matches)
    }
    preference.addEventListener('change', updatePreference)
    return () => preference.removeEventListener('change', updatePreference)
  }, [])

  function moveSlide(direction) {
    setActiveSlide((current) => (current + direction + studySlides.length) % studySlides.length)
  }

  return (
    <section
      className="small-study-section how-to-section"
      aria-label="Available exams and subjects"
    >
      <div className="small-study-frame">
        <div className="small-study-heading">
          <span>EXAM CATEGORIES</span>
          <div>
            <button type="button" aria-label="Previous study slide" onClick={() => moveSlide(-1)}>←</button>
            <button type="button" aria-label="Next study slide" onClick={() => moveSlide(1)}>→</button>
          </div>
        </div>
        <div className="small-study-track">
          {studySlides.map((slide, index) => (
            <article
              className={`small-study-card${activeSlide === index ? ' small-study-card-active' : ''}`}
              key={slide.title}
              onClick={() => setActiveSlide(index)}
            >
              <img src={slide.image} alt="" loading="lazy" />
              <div className="small-study-shade" />
              <div className="small-study-copy">
                <strong>{slide.title}</strong>
                <span>{slide.detail}</span>
              </div>
            </article>
          ))}
        </div>
        <div className="small-study-dots" aria-label="Choose a study slide">
          {studySlides.map((slide, index) => (
            <button
              type="button"
              key={slide.title}
              aria-label={`Show ${slide.title}`}
              className={activeSlide === index ? 'small-study-dot-active' : ''}
              onClick={() => setActiveSlide(index)}
            />
          ))}
        </div>
      </div>
    </section>
  )
}

function SectionHeading({ eyebrow, title, highlight, description, align = 'left' }) {
  return (
    <div className={`section-heading${align === 'center' ? ' section-heading-center' : ''}`}>
      <div className="eyebrow"><span className="eyebrow-line" /> {eyebrow}</div>
      <h2>{title} {highlight && <span>{highlight}</span>}</h2>
      {description && <p>{description}</p>}
    </div>
  )
}

function ExamCatalog({ onOpenExam }) {
  const [query, setQuery] = useState('')
  const [activeFilter, setActiveFilter] = useState('All Exams')
  const [sort, setSort] = useState('Popularity')
  const [suggestionsOpen, setSuggestionsOpen] = useState(false)
  const filters = ['All Exams', 'Free Exams', 'Paid Exams', 'Recent Activity', 'Popular Exams', 'Completed Exams', 'Not Attempted', 'Subject-wise Exams']
  const attempts = (() => {
    try {
      const saved = window.localStorage.getItem(LOCAL_ATTEMPTS_KEY)
      if (!saved) return []
      const parsed = JSON.parse(saved)
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  })()
  const durationBySlug = new Map()
  localFreePapers.forEach((paper) => {
    durationBySlug.set(paper.examSlug, paper.durationSeconds)
  })
  const visibleFormats = searchExams(query, {
    filter: activeFilter,
    sort,
    attempts,
    papers: localFreePapers,
    durationBySlug,
  })
  const suggestions = getExamSuggestions(query)

  return (
    <section className="exams-section section-space" id="exams">
      <div className="container">
        <div className="catalog-heading">
          <SectionHeading
            eyebrow="YOUR NEXT PRACTICE"
            title="Practice with"
            highlight="purpose."
            description="Explore focused practice formats across the subjects you care about."
          />
          <a className="text-link catalog-link" href="#pricing">See access options <Icon name="arrow" size={16} /></a>
        </div>
        <div className="exam-search-area">
          <div className="exam-search-control">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <circle cx="11" cy="11" r="6.5" />
              <path d="m16 16 4 4" />
            </svg>
            <input
              type="search"
              value={query}
              placeholder="Search exam, subject, category or Paid / Free"
              aria-label="Search examinations"
              aria-expanded={suggestionsOpen && suggestions.length > 0}
              onChange={(event) => { setQuery(event.target.value); setSuggestionsOpen(true) }}
              onFocus={() => setSuggestionsOpen(true)}
              onBlur={() => window.setTimeout(() => setSuggestionsOpen(false), 120)}
            />
            {query && (
              <button type="button" className="exam-search-clear" aria-label="Clear exam search" onClick={() => setQuery('')}>×</button>
            )}
            {suggestionsOpen && query && suggestions.length > 0 && (
              <div className="exam-search-suggestions" role="listbox">
                {suggestions.map((suggestion) => (
                  <button
                    type="button"
                    role="option"
                    key={suggestion.examSlug}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => { setQuery(suggestion.title); setSuggestionsOpen(false) }}
                  >
                    <span>{suggestion.title}</span>
                    <small>{suggestion.accessType === 'free' ? 'Free' : 'Paid'} · {suggestion.category}</small>
                  </button>
                ))}
              </div>
            )}
          </div>
          <label className="exam-sort-control">
            <span>Sort</span>
            <select value={sort} onChange={(event) => setSort(event.target.value)}>
              <option>Popularity</option>
              <option>Latest Activity</option>
              <option>Price: Low to High</option>
              <option>Duration</option>
            </select>
          </label>
        </div>
        <div className="filter-row" role="group" aria-label="Filter practice formats">
          {filters.map((filter) => (
            <button
              className={`filter-chip${activeFilter === filter ? ' filter-chip-active' : ''}`}
              key={filter}
              type="button"
              onClick={() => setActiveFilter(filter)}
              aria-pressed={activeFilter === filter}
            >
              {filter}
            </button>
          ))}
        </div>
        <div className="exam-results-meta" role="status">
          <strong>{visibleFormats.length}</strong> matching exam{visibleFormats.length === 1 ? '' : 's'}
          {query && <button type="button" onClick={() => setQuery('')}>Clear search</button>}
        </div>
        {visibleFormats.length > 0 ? (
        <div className="exam-grid">
          {visibleFormats.map((exam, index) => (
            <article className="exam-card" key={exam.title} style={{ '--card-index': index }}>
              <div className="exam-card-top">
                <span className={`exam-access ${exam.accessType === 'free' ? 'access-free' : 'access-premium'}`}>
                  <span />{exam.access}
                </span>
                <span className="exam-mark">{exam.icon}</span>
              </div>
              <span className="exam-label">{exam.label}</span>
              <h3>{exam.title}</h3>
              <p>{exam.description}</p>
              {exam.accessType === 'free' ? (
                <button
                  className="exam-mobile-start-button"
                  type="button"
                  aria-label={`Start exam: ${exam.title}`}
                  onClick={() => onOpenExam(exam)}
                >
                  Start exam
                  <Icon name="arrow" size={17} />
                </button>
              ) : (
                <button
                  className="exam-mobile-start-button exam-mobile-price-button"
                  type="button"
                  aria-label={`See price and pay for ${exam.title}`}
                  onClick={() => onOpenExam(exam)}
                >
                  See price · ₹{(exam.priceMinor / 100).toFixed(0)}
                  <Icon name="arrow" size={17} />
                </button>
              )}
              <div className="exam-card-footer">
                <span><Icon name="clock" size={15} /> Self-paced format</span>
                <button
                  className="exam-arrow"
                  type="button"
                  aria-label={exam.accessType === 'free' ? `Start free paper: ${exam.title}` : `View price and payment: ${exam.title}`}
                  onClick={() => onOpenExam(exam)}
                >
                  <span>{exam.accessType === 'free' ? 'Start free paper' : 'See price & pay'}</span>
                  <Icon name="arrow" size={17} />
                </button>
              </div>
            </article>
          ))}
        </div>
        ) : (
          <div className="exam-empty-state">
            <span aria-hidden="true">⌕</span>
            <h3>No matching examinations</h3>
            <p>Try another exam name, subject, category or access type.</p>
            <button type="button" onClick={() => { setQuery(''); setActiveFilter('All Exams') }}>Reset search</button>
          </div>
        )}
        <p className="catalog-note">Pro prices are available through the secure Razorpay checkout. Sign in to purchase and unlock a paper.</p>
      </div>
    </section>
  )
}

function AccessSection() {
  return (
    <section className="access-section section-space" id="pricing">
      <div className="container access-layout">
        <div className="access-intro">
          <div className="eyebrow eyebrow-light"><span className="eyebrow-line" /> SIMPLE, CLEAR ACCESS</div>
          <h2>Start where you are.<br /><span>Go as far as you want.</span></h2>
          <p>Practice free in your browser, or use secure Razorpay checkout to unlock a Pro paper for one-time access.</p>
          <a className="button button-light" href="#exams">Explore practice <Icon name="arrow" size={18} /></a>
          <span className="access-footnote"><Icon name="check" size={15} /> No payment needed to explore</span>
        </div>
        <div className="access-cards">
          <article className="access-card access-card-free">
            <div className="access-card-head"><span className="access-icon">○</span><span className="access-tag">A GOOD PLACE TO START</span></div>
            <h3>Free practice</h3>
            <div className="access-price"><strong>₹0</strong><span>always free</span></div>
            <p>Build familiarity with core subjects and explore the practice experience at your own pace.</p>
            <div className="access-card-rule" />
            <div className="access-benefit"><Icon name="check" size={16} /> Explore selected practice formats</div>
            <div className="access-benefit"><Icon name="check" size={16} /> No payment to get started</div>
            <a href="#exams" className="access-card-link">Browse free practice <Icon name="arrow" size={16} /></a>
          </article>
          <article className="access-card access-card-premium">
            <div className="access-card-head"><span className="access-icon"><Icon name="spark" size={19} /></span><span className="access-tag">PRO · PRICE PREVIEW</span></div>
            <h3>Pro paper preview</h3>
            <div className="access-price"><strong>Under ₹100</strong><span>one-time paper access</span></div>
            <p>Unlock weekly Pro papers through secure Razorpay checkout and keep the purchase connected to your account.</p>
            <div className="access-card-rule" />
            <div className="access-benefit"><Icon name="check" size={16} /> Secure Razorpay checkout</div>
            <div className="access-benefit"><Icon name="check" size={16} /> Server-verifiable purchase</div>
            <a href="#exams" className="access-card-link">View practice formats <Icon name="arrow" size={16} /></a>
          </article>
        </div>
      </div>
    </section>
  )
}


function AboutSection() {
  return (
    <section className="about-section" id="about">
      <div className="container about-inner">
        <div className="about-stamp"><span>MADE FOR<br />WHAT'S NEXT</span><i>✳</i></div>
        <div className="about-copy">
          <div className="eyebrow"><span className="eyebrow-line" /> WHY EXAM PORTAL</div>
          <h2>Less noise.<br /><span>More meaningful practice.</span></h2>
          <p>Preparing for an exam is a journey, not a single score. EXAM PORTAL is being built to make that journey feel clearer, more focused and a little more human.</p>
          <a className="text-link" href="#home">Back to the beginning <Icon name="arrow" size={16} /></a>
        </div>
        <div className="about-points">
          <div><span>01</span><b>Purposeful practice</b><p>Subject areas with a clear place to begin.</p></div>
          <div><span>02</span><b>Honest by design</b><p>Transparent access, without the guesswork.</p></div>
          <div><span>03</span><b>Built to grow</b><p>A platform shaped around learners and educators.</p></div>
        </div>
      </div>
    </section>
  )
}

function Footer() {
  const [backendStatus, setBackendStatus] = useState('checking')

  useEffect(() => {
    let active = true

    fetch('/api/health')
      .then((response) => {
        if (!response.ok) throw new Error('Backend health check failed')
        return response.json()
      })
      .then((health) => {
        if (active) {
          setBackendStatus(health.status === 'success' && health.database === 'connected' ? 'connected' : 'unavailable')
        }
      })
      .catch(() => {
        if (active) setBackendStatus('unavailable')
      })

    return () => { active = false }
  }, [])

  return (
    <footer className="site-footer">
      <div className="container footer-main">
        <div className="footer-brand">
          <Brand light />
          <p>Make your next step<br />a confident one.</p>
        </div>
        <div className="footer-nav-group">
          <span>EXPLORE</span>
          <a href="#exams">Exam practice</a>
          <a href="#categories">Subjects</a>
          <a href="#pricing">Access options</a>
        </div>
        <div className="footer-nav-group">
          <span>EXAM PORTAL</span>
          <a href="#about">Our approach</a>
          <a href="#results">Dashboard previews</a>
          <a href="#home">Back to top <Icon name="arrowUp" size={13} /></a>
        </div>
        <div className="footer-note">
          <span className="footer-note-icon"><Icon name="spark" size={18} /></span>
          <p>Made for the work<br />behind every big goal.</p>
        </div>
      </div>
      <div className="container footer-bottom">
        <span>© {currentYear} EXAM PORTAL</span>
        <span>Practice with purpose.</span>
        <span className={`backend-status backend-status-${backendStatus}`} role="status" aria-live="polite">
          API: {backendStatus}
        </span>
        <a href="#home">India <span>↗</span></a>
      </div>
    </footer>
  )
}

function App() {
  const [portalOpen, setPortalOpen] = useState(false)
  const [adminRoute, setAdminRoute] = useState(isAdminPath)
  const [authOpen, setAuthOpen] = useState(() => isAdminPath() || new URLSearchParams(window.location.search).has('reset_token'))
  const [student, setStudent] = useState(null)
  const [examIntent, setExamIntent] = useState(null)

  useEffect(() => {
    function syncRoute() {
      const onAdminRoute = isAdminPath()
      setAdminRoute(onAdminRoute)
      setPortalOpen(false)
      setAuthOpen(onAdminRoute || new URLSearchParams(window.location.search).has('reset_token'))
      setExamIntent(null)
    }
    window.addEventListener('popstate', syncRoute)
    return () => window.removeEventListener('popstate', syncRoute)
  }, [])

  useEffect(() => {
    if (!adminRoute) {
      fetch('/api/analytics/visit', { method: 'POST', keepalive: true })
        .catch((error) => console.warn('Website visit analytics could not be recorded.', error))
    }
  }, [adminRoute])

  function openStudentPortal(intent = null) {
    setExamIntent(intent)
    if (student) setPortalOpen(true)
    else setAuthOpen(true)
  }

  function navigateToAdmin() {
    window.history.pushState({}, '', '/admin')
    setAdminRoute(true)
    setPortalOpen(false)
    setAuthOpen(true)
    setExamIntent(null)
  }

  function handleAuthenticated(user) {
    setStudent(user)
    setAuthOpen(false)
    if (adminRoute || user?.role === 'admin') {
      if (!adminRoute) navigateToAdmin()
      else setPortalOpen(true)
    } else {
      setPortalOpen(true)
    }
  }

  async function signOut() {
    const response = await fetch('/api/auth/logout', { method: 'POST' })
    if (!response.ok) throw new Error('Unable to sign out. Please try again.')
    setStudent(null)
    setExamIntent(null)
    setPortalOpen(false)
    if (adminRoute) setAuthOpen(true)
  }

  if (adminRoute && student?.role === 'admin' && portalOpen) {
    return (
      <Suspense fallback={<BrandedLoader />}>
        <AdminDashboard
          admin={student}
          onSignOut={signOut}
          onClose={() => {
            window.history.pushState({}, '', '/')
            setAdminRoute(false)
            setPortalOpen(false)
          }}
        />
      </Suspense>
    )
  }

  if (authOpen) {
    return (
      <AuthGate
        intent={examIntent}
        requiredRole={adminRoute ? 'admin' : undefined}
        onAuthenticated={handleAuthenticated}
        onBack={() => {
          if (adminRoute) {
            window.history.pushState({}, '', '/')
            setAdminRoute(false)
          } else if (new URLSearchParams(window.location.search).has('reset_token')) {
            window.history.replaceState({}, '', '/')
          }
          setAuthOpen(false)
          setExamIntent(null)
        }}
      />
    )
  }

  if (portalOpen) {
    return (
      <Suspense fallback={<BrandedLoader />}>
        <Portal
          examIntent={examIntent}
          student={student}
          onSignOut={signOut}
          onExamIntentHandled={() => setExamIntent(null)}
          onClose={() => {
            setPortalOpen(false)
            setExamIntent(null)
            if (student?.role === 'admin') navigateToAdmin()
          }}
        />
      </Suspense>
    )
  }

  function openExam(exam) {
    openStudentPortal({ slug: exam.examSlug, accessType: exam.accessType, title: exam.title })
  }

  return (
    <div className="marketing-site">
      <Header
        onOpenPortal={() => openStudentPortal()}
      />
      <main>
        <Hero />
        <ExamCatalog onOpenExam={openExam} />
        <AccessSection />
        <AboutSection />
      </main>
      <Footer />
    </div>
  )
}

export default App
