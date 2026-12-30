import logo from '../assets/trackly-logo.png';
import { Link } from 'wouter';
import {
  CalendarDays,
  CheckSquare,
  ChartNoAxesCombined,
  ChevronLeft,
  ChevronRight,
} from '../components/shared/Icons';

const steps = [
  {
    Icon: CalendarDays,
    title: 'Make room for your week',
    copy: 'See classes, study sessions, and deadlines together in your timetable.',
  },
  {
    Icon: CheckSquare,
    title: 'Choose what matters next',
    copy: 'Keep tasks and small daily habits visible without adding pressure.',
  },
  {
    Icon: ChartNoAxesCombined,
    title: 'Notice your progress',
    copy: 'Use gentle insights to understand your rhythm and keep moving.',
  },
] as const;

export function HowItWorks() {
  return (
    <main className="how-it-works-page">
      <header className="app-screen-topbar">
        <Link href="/" className="screen-back" aria-label="Back to Trackly introduction">
          <ChevronLeft size={22} aria-hidden="true" />
          <span>Back</span>
        </Link>
        <Link href="/" className="screen-brand" aria-label="Trackly home">
          <img src={logo} className="brand-logo" alt="" />
          <b>Trackly</b>
        </Link>
        <span className="topbar-spacer" aria-hidden="true" />
      </header>

      <section className="how-it-works-content" aria-labelledby="how-it-works-title">
        <span className="eyebrow">A CALMER SYSTEM</span>
        <h1 id="how-it-works-title" className="serif">
          Keep up, without the noise.
        </h1>
        <p className="how-it-works-lead">
          Trackly brings the parts of academic life that need attention into one considered space.
        </p>
        <ol className="how-it-works-steps">
          {steps.map(({ Icon, title, copy }, index) => (
            <li className="card how-it-works-step" key={title}>
              <span className="how-step-number" aria-hidden="true">
                {index + 1}
              </span>
              <span className="feature-icon">
                <Icon size={22} aria-hidden="true" />
              </span>
              <div>
                <h2>{title}</h2>
                <p>{copy}</p>
              </div>
            </li>
          ))}
        </ol>
        <Link href="/auth-choice" className="btn btn-primary how-it-works-cta">
          Start planning <ChevronRight size={18} aria-hidden="true" />
        </Link>
        <Link href="/" className="screen-text-link">
          <ChevronLeft size={17} aria-hidden="true" /> Back to introduction
        </Link>
      </section>
    </main>
  );
}
