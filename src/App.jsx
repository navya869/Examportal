import { lazy, Suspense, useEffect, useState } from 'react'
import './App.css'
import { categories, navigationItems } from './data/catalog.js'
import { getExamSuggestions, searchExams } from './data/examSearch.js'
import { LOCAL_ATTEMPTS_KEY } from './portal/localExamStore.js'
import { localFreePapers } from './data/localPapers.js'

const Portal = lazy(() => import('./portal/LocalPortal.jsx'))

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
const heroSlides = [
  {
    category: 'JEE · ENGINEERING',
    quote: 'Every big goal begins with one good question.',
    message: 'A focused start to your JEE journey.',
    image: '/images/study-team.jpg',
    imageAlt: 'Students working together in a library',
  },
  {
    category: 'QUANTITATIVE APTITUDE',
    quote: 'Confidence is built one clear step at a time.',
    message: 'Practice the fundamentals. Trust your pace.',
    image: '/images/study-notes.jpg',
    imageAlt: 'A student working through notes at a desk',
  },
  {
    category: 'LOGICAL REASONING',
    quote: 'Think it through. Then make your move.',
    message: 'Give every pattern the attention it deserves.',
    image: '/images/learning-together.jpg',
    imageAlt: 'Two people reviewing work together on a laptop',
  },
  {
    category: 'COMPETITIVE EXAMS',
    quote: 'Preparation turns possibility into progress.',
    message: 'Build your confidence, one session at a time.',
    image: '/images/classroom.jpg',
    imageAlt: 'Students taking part in a classroom lesson',
  },
  {
    category: 'YOUR NEXT CHAPTER',
    quote: 'Your next opportunity starts with today.',
    message: 'Make room for the goals you are working toward.',
    image: '/images/study-books.jpg',
    imageAlt: 'Open books and handwritten study notes',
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

function HeroPreview() {
  const [activeSlide, setActiveSlide] = useState(0)
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [autoplayEnabled, setAutoplayEnabled] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [interactionPaused, setInteractionPaused] = useState(false)

  useEffect(() => {
    if (!autoplayEnabled || interactionPaused || reducedMotion) return undefined

    const timer = window.setInterval(() => {
      setActiveSlide((current) => (current + 1) % heroSlides.length)
    }, 4800)
    return () => window.clearInterval(timer)
  }, [autoplayEnabled, interactionPaused, reducedMotion])

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const updatePreference = (event) => {
      setReducedMotion(event.matches)
      if (event.matches) setAutoplayEnabled(false)
    }

    preference.addEventListener('change', updatePreference)
    return () => preference.removeEventListener('change', updatePreference)
  }, [])

  const moveSlide = (direction) => {
    setActiveSlide((current) => (current + direction + heroSlides.length) % heroSlides.length)
  }

  return (
    <div
      className="hero-visual"
      aria-label="Five photo and quote slides about exam preparation"
      onMouseEnter={() => setInteractionPaused(true)}
      onMouseLeave={() => setInteractionPaused(false)}
      onFocusCapture={() => setInteractionPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setInteractionPaused(false)
      }}
    >
      <div className="visual-orbit orbit-one" />
      <div className="visual-orbit orbit-two" />
      <div className="photo-carousel" role="region" aria-roledescription="carousel" aria-label="Exam Portal inspiration">
        <div className="photo-carousel-heading">
          <span>EXAM PORTAL <i>/</i> THE JOURNEY</span>
          <span className="photo-slide-count">{String(activeSlide + 1).padStart(2, '0')} <i>/</i> 05</span>
        </div>
        <div className="photo-slide-stage" aria-live={interactionPaused ? 'polite' : 'off'}>
          {heroSlides.map((slide, index) => (
            <figure
              className={`photo-slide${activeSlide === index ? ' photo-slide-active' : ''}`}
              key={slide.category}
              aria-hidden={activeSlide !== index}
              aria-label={`${index + 1} of ${heroSlides.length}`}
              aria-roledescription="slide"
            >
              <img src={slide.image} alt={slide.imageAlt} loading={index === 0 ? 'eager' : 'lazy'} />
              <div className="photo-slide-shade" />
              <figcaption className="photo-slide-caption">
                <span className="photo-slide-category">{slide.category}</span>
                <blockquote>{slide.quote}</blockquote>
                <span className="photo-slide-message">{slide.message}</span>
              </figcaption>
            </figure>
          ))}
          <span className="photo-slide-watermark">PRACTICE WITH PURPOSE</span>
        </div>
        <div className="photo-carousel-controls">
          <button type="button" className="preview-arrow-button" aria-label="Previous preview slide" onClick={() => moveSlide(-1)}>
            <Icon name="arrow" size={15} />
          </button>
          <div className="preview-pagination" aria-label="Choose a quote slide">
            {heroSlides.map((slide, index) => (
              <button
                type="button"
                key={slide.category}
                aria-label={`Show slide ${index + 1}`}
                aria-current={activeSlide === index ? 'true' : undefined}
                className={activeSlide === index ? 'preview-dot preview-dot-active' : 'preview-dot'}
                onClick={() => setActiveSlide(index)}
              />
            ))}
          </div>
          <button
            type="button"
            className="preview-play-button"
            aria-label={reducedMotion
              ? 'Automatic slides disabled by reduced-motion preference'
              : autoplayEnabled
                ? 'Pause automatic slides'
                : 'Play automatic slides'}
            disabled={reducedMotion}
            onClick={() => setAutoplayEnabled((enabled) => !enabled)}
          >
            {autoplayEnabled ? 'Ⅱ' : '▶'}
          </button>
          <button type="button" className="preview-arrow-button preview-arrow-next" aria-label="Next preview slide" onClick={() => moveSlide(1)}>
            <Icon name="arrow" size={15} />
          </button>
        </div>
        <div className="photo-carousel-caption">REAL STUDY MOMENTS <span>·</span> YOUR NEXT MOVE</div>
      </div>
    </div>
  )
}

function Hero() {
  return (
    <section className="hero-section" id="home">
      <div className="container hero-grid">
        <div className="hero-copy">
          <div className="eyebrow"><span className="eyebrow-line" /> YOUR NEXT EXAM STARTS HERE</div>
          <h1>One platform.<br />Every exam. <span>Your pace.</span></h1>
          <p className="hero-description">
            Focused JEE, aptitude, reasoning and competitive exam practice—built
            to make preparation feel clear, confident and your own.
          </p>
          <div className="hero-actions">
            <a className="button button-primary" href="#categories">Explore categories <Icon name="arrow" size={18} /></a>
            <a className="text-link" href="#about">Our approach <Icon name="arrow" size={15} /></a>
          </div>
          <div className="hero-footnote"><span className="footnote-star">✳</span> Free practice · Pro paper previews · Clear results</div>
        </div>
        <HeroPreview />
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

function SectionHeading({ eyebrow, title, highlight, description, align = 'left' }) {
  return (
    <div className={`section-heading${align === 'center' ? ' section-heading-center' : ''}`}>
      <div className="eyebrow"><span className="eyebrow-line" /> {eyebrow}</div>
      <h2>{title} {highlight && <span>{highlight}</span>}</h2>
      {description && <p>{description}</p>}
    </div>
  )
}

function Categories() {
  return (
    <section className="categories-section section-space" id="categories">
      <div className="container">
        <SectionHeading
          eyebrow="FIND YOUR FOCUS"
          title="Main examination"
          highlight="categories."
          description="Choose a direction across JEE, aptitude, reasoning and competitive exams."
        />
        <div className="category-grid">
          {categories.map((category, index) => (
            <a className="category-card" href="#exams" key={category.short} style={{ '--card-index': index }}>
              <span className="category-photo">
                <img src={category.image} alt={category.imageAlt} loading="lazy" />
                <span className="category-number">0{index + 1}</span>
              </span>
              <span className="category-card-copy">
                <span className="category-card-meta">
                  <span className={`category-icon ${category.tone}`}>{category.icon}</span>
                  <span>{category.short}</span>
                </span>
                <h3>{category.name}</h3>
                <p>{category.detail}</p>
                <span className="category-arrow"><Icon name="arrowUp" size={17} /></span>
              </span>
            </a>
          ))}
        </div>
      </div>
    </section>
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
              <div className="exam-card-footer">
                <span><Icon name="clock" size={15} /> Self-paced format</span>
                <button
                  className="exam-arrow"
                  type="button"
                  aria-label={exam.accessType === 'free' ? `Start free paper: ${exam.title}` : `View price and payment: ${exam.title}`}
                  onClick={() => onOpenExam(exam)}
                >
                  <span>{exam.accessType === 'free' ? 'Start free paper' : 'View price'}</span>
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
        <p className="catalog-note">Pro prices are shown for reference only. Weekly publishing and checkout are not available in this browser-only version.</p>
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
          <p>Practice free in your browser. Pro prices are illustrative; payment and paid-paper access are not available in this version.</p>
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
            <div className="access-price"><strong>Under ₹100</strong><span>illustrative price</span></div>
            <p>Indicative pricing for a future paid-paper service. Weekly publishing and checkout are not connected in this edition.</p>
            <div className="access-card-rule" />
            <div className="access-benefit"><Icon name="check" size={16} /> No payment is accepted here</div>
            <div className="access-benefit"><Icon name="check" size={16} /> Paid papers stay locked</div>
            <a href="#exams" className="access-card-link">View practice formats <Icon name="arrow" size={16} /></a>
          </article>
        </div>
      </div>
    </section>
  )
}

function DashboardPreview() {
  return (
    <section className="dashboard-section section-space" id="results">
      <div className="container">
        <SectionHeading
          eyebrow="A SPACE FOR EVERY STEP"
          title="The right view for"
          highlight="every role."
          description="A thoughtful product foundation for students and the teams who support them."
          align="center"
        />
        <div className="dashboard-grid">
          <article className="dashboard-card student-card">
            <div className="dashboard-card-copy">
              <span className="dashboard-role">01 / FOR STUDENTS</span>
              <h3>Your preparation,<br />all in one place.</h3>
              <p>A student dashboard designed to make practice and progress easier to follow.</p>
              <span className="dashboard-preview-label"><i /> Dashboard preview</span>
            </div>
            <div className="mini-dashboard student-mini" aria-label="Student dashboard preview with no performance data">
              <div className="mini-dash-top"><span>STUDENT SPACE</span><span className="mini-dash-avatar">S</span></div>
              <div className="mini-dash-welcome">Your learning space</div>
              <div className="mini-dash-cards">
                <div><span>RECENT PRACTICE</span><b>—</b><small>Nothing here yet</small></div>
                <div><span>YOUR PROGRESS</span><b>—</b><small>Ready when you are</small></div>
              </div>
              <div className="mini-dash-empty"><span className="empty-spark"><Icon name="spark" size={17} /></span><span>Results will appear here<br />after a practice session.</span></div>
            </div>
          </article>
          <article className="dashboard-card admin-card">
            <div className="dashboard-card-copy">
              <span className="dashboard-role">02 / FOR EDUCATORS</span>
              <h3>Support your learners<br />with clarity.</h3>
              <p>An admin dashboard foundation for organizing exams and understanding learner activity.</p>
              <span className="dashboard-preview-label"><i /> Dashboard preview</span>
            </div>
            <div className="mini-dashboard admin-mini" aria-label="Admin dashboard preview with no learner data">
              <div className="mini-dash-top"><span>ADMIN WORKSPACE</span><span className="admin-menu">•••</span></div>
              <div className="admin-summary"><span>OVERVIEW</span><strong>Welcome to your workspace</strong></div>
              <div className="admin-stats">
                <div><span>EXAMS</span><b>—</b></div>
                <div><span>LEARNERS</span><b>—</b></div>
                <div><span>ACTIVITY</span><b>—</b></div>
              </div>
              <div className="admin-empty"><span className="empty-chart">↗</span><span>Connect your exam data<br />to see activity here.</span></div>
            </div>
          </article>
        </div>
        <p className="dashboard-disclaimer">Illustrative interface previews only. Live dashboards require an account and connected platform data.</p>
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
        <a href="#home">India <span>↗</span></a>
      </div>
    </footer>
  )
}

function App() {
  const [portalOpen, setPortalOpen] = useState(false)
  const [examIntent, setExamIntent] = useState(null)

  if (portalOpen) {
    return (
      <Suspense fallback={<BrandedLoader />}>
        <Portal
          examIntent={examIntent}
          onExamIntentHandled={() => setExamIntent(null)}
          onClose={() => { setPortalOpen(false); setExamIntent(null) }}
        />
      </Suspense>
    )
  }

  function openExam(exam) {
    setExamIntent({ slug: exam.examSlug, accessType: exam.accessType, title: exam.title })
    setPortalOpen(true)
  }

  return (
    <div className="marketing-site">
      <Header onOpenPortal={() => setPortalOpen(true)} />
      <main>
        <Hero />
        <Categories />
        <ExamCatalog onOpenExam={openExam} />
        <AccessSection />
        <DashboardPreview />
        <AboutSection />
      </main>
      <Footer />
    </div>
  )
}

export default App
