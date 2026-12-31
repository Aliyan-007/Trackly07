import logo from '../assets/trackly-logo.png';
import { Link } from 'wouter';
import {
  ArrowUpRight,
  CalendarDays,
  CheckSquare,
  ChartNoAxesCombined,
  ChevronRight,
} from '../components/shared/Icons';

const features = [
  [
    'Plan with intention',
    'A weekly view that makes room for your classes, study time, and actual life.',
    CalendarDays,
  ],
  [
    'Finish what matters',
    'Bring deadlines, priorities, and next steps into one thoughtful task flow.',
    CheckSquare,
  ],
  [
    'See your progress',
    'Small, useful insights that make consistency visible without the pressure.',
    ChartNoAxesCombined,
  ],
] as const;

export function Landing() {
  return (
    <div className="landing-page">
      <section className="mobile-intro" aria-labelledby="mobile-intro-title">
        <div className="mobile-intro-brand">
          <img src={logo} className="mobile-intro-logo" alt="Trackly logo" />
          <span>Trackly</span>
        </div>
        <span className="pill">Made for academic life</span>
        <h1 id="mobile-intro-title" className="serif">
          A quieter way to keep up.
        </h1>
        <p>
          Trackly brings your schedule, coursework, habits, and progress into one considered
          space—so your attention can stay on learning.
        </p>
        <div className="mobile-intro-actions">
          <Link href="/auth-choice" className="btn btn-primary">
            Start planning <ChevronRight size={18} aria-hidden="true" />
          </Link>
          <Link href="/how-it-works" className="btn btn-soft">
            See how it works
          </Link>
        </div>
        <div className="card mobile-intro-preview" aria-label="A calmer study day preview">
          <div className="mobile-intro-preview-heading">
            <span className="eyebrow">TODAY</span>
            <b>One thing at a time.</b>
          </div>
          <div className="mobile-intro-preview-row">
            <span className="preview-dot preview-dot-one" />
            <div>
              <b>Calculus II</b>
              <small>9:00 · Hall B</small>
            </div>
            <span className="pill">Next class</span>
          </div>
          <div className="mobile-intro-preview-row">
            <span className="preview-dot preview-dot-two" />
            <div>
              <b>Finish reading</b>
              <small>Cognitive science · Today</small>
            </div>
            <CheckSquare size={19} aria-hidden="true" />
          </div>
          <div className="mobile-intro-preview-footer">
            <span>Small steps, kept together.</span>
            <ChartNoAxesCombined size={18} aria-hidden="true" />
          </div>
        </div>
      </section>

      <header className="landing-header">
        <Link href="/" className="brand" aria-label="Trackly home">
          <img src={logo} className="brand-logo" alt="" />
          <b>Trackly</b>
        </Link>
        <nav className="landing-nav hide-mobile" aria-label="Landing navigation">
          <Link href="/how-it-works">How it works</Link>
          <a href="#features">Features</a>
          <a href="#faq">FAQ</a>
        </nav>
        <Link href="/sign-in" className="btn btn-primary">
          Sign in <ArrowUpRight size={16} />
        </Link>
      </header>

      <section className="landing-hero">
        <span className="pill">Made for academic life</span>
        <h1 className="serif">A quieter way to keep up.</h1>
        <p>
          Trackly brings your schedule, coursework, habits, and progress into one considered
          space—so your attention can stay on learning.
        </p>
        <div className="landing-hero-actions">
          <Link href="/auth-choice" className="btn btn-primary">
            Start planning <ChevronRight size={17} />
          </Link>
          <Link href="/how-it-works" className="btn btn-soft">
            See how it works
          </Link>
        </div>
      </section>

      <section id="how" className="landing-how" aria-labelledby="how-title">
        <div className="card landing-how-card">
          <div className="landing-preview">
            <div>
              <span className="eyebrow">TUESDAY, OCTOBER 14</span>
              <h2 id="how-title" className="serif">
                Good morning, Maya.
              </h2>
              <div className="landing-schedule">
                {[
                  ['9:00', 'Calculus II · Hall B', 'var(--t-graphic-1)'],
                  ['13:00', 'Psychology seminar · Room 204', 'var(--t-graphic-2)'],
                  ['15:00', 'Library study session', 'var(--t-graphic-5)'],
                ].map(([time, label, color]) => (
                  <div key={label}>
                    <time>{time}</time>
                    <span className="schedule-color" style={{ background: color }} />
                    <span>{label}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="landing-focus-card">
              <b>In focus</b>
              <div className="landing-focus-item">
                <span className="pill">High priority</span>
                <strong>Finish cognitive science reading</strong>
                <small>Due today · Psychology</small>
              </div>
              <div className="landing-habit-label">
                <span>Today’s habits</span>
                <b>2 / 3</b>
              </div>
              <div className="progress-track" aria-label="Two of three habits complete">
                <span style={{ width: '66%' }} />
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="features" className="landing-features" aria-labelledby="features-title">
        <div className="landing-section-heading">
          <span className="eyebrow">A calmer system</span>
          <h2 id="features-title" className="serif">
            Everything you need. Nothing shouting for attention.
          </h2>
        </div>
        <div className="landing-feature-grid">
          {features.map(([title, description, Icon]) => (
            <article className="card landing-feature" key={title}>
              <span className="feature-icon">
                <Icon size={21} aria-hidden="true" />
              </span>
              <h3>{title}</h3>
              <p className="muted">{description}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="faq" className="landing-faq">
        <h2 className="serif">Start with a clearer week.</h2>
        <p className="muted">A single place for the plans you want to keep.</p>
        <Link href="/auth-choice" className="btn btn-primary">
          Create your workspace
        </Link>
      </section>

      <footer className="landing-footer">
        <span>© 2026 Trackly</span>
        <span>Plan • Track • Achieve</span>
      </footer>
    </div>
  );
}
