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
];

export function Landing() {
  return (
    <div
      className="landing-page"
      style={{
        background: 'var(--t-bg)',
        color: 'var(--t-ink)',
        minHeight: '100vh',
      }}
    >
      {/* Header */}
      <header
        className="landing-header"
        style={{
          maxWidth: 1160,
          margin: 'auto',
          padding: '22px 26px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <div
          style={{
            display: 'flex',
            gap: 9,
            alignItems: 'center',
            fontWeight: 700,
            color: 'var(--t-ink)',
          }}
        >
          <img src={logo} className="brand-logo" alt="Trackly logo" />
          Trackly
        </div>

        <div
          className="hide-mobile"
          style={{
            display: 'flex',
            gap: 26,
            fontSize: 14,
            color: 'var(--t-muted)',
          }}
        >
          <a
            href="#how"
            style={{
              color: 'inherit',
              textDecoration: 'none',
            }}
          >
            How it works
          </a>

          <a
            href="#features"
            style={{
              color: 'inherit',
              textDecoration: 'none',
            }}
          >
            Features
          </a>

          <a
            href="#faq"
            style={{
              color: 'inherit',
              textDecoration: 'none',
            }}
          >
            FAQ
          </a>
        </div>

        <Link href="/sign-in">
          <button className="btn btn-primary">
            Sign in{' '}
            <ArrowUpRight
              size={15}
              style={{
                verticalAlign: 'middle',
                marginLeft: 4,
              }}
            />
          </button>
        </Link>
      </header>

      {/* Hero */}
      <section
        className="landing-hero"
        style={{
          maxWidth: 900,
          margin: '78px auto 88px',
          padding: '0 24px',
          textAlign: 'center',
        }}
      >
        <div
          className="pill"
          style={{
            display: 'inline-block',
            background: 'color-mix(in srgb, var(--t-primary) 8%, var(--t-surface))',
            color: 'var(--t-ink)',
            marginBottom: 20,
          }}
        >
          Made for academic life
        </div>

        <h1
          className="serif"
          style={{
            fontSize: 'clamp(43px,7vw,76px)',
            lineHeight: 1.04,
            letterSpacing: '-2.4px',
            margin: '0 auto 22px',
            maxWidth: 820,
            color: 'var(--t-ink)',
          }}
        >
          A quieter way to keep up.
        </h1>

        <p
          style={{
            fontSize: 18,
            lineHeight: 1.6,
            color: 'var(--t-muted)',
            maxWidth: 580,
            margin: 'auto',
          }}
        >
          Trackly brings your schedule, coursework, habits, and progress into one considered
          space—so your attention can stay on learning.
        </p>

        <div
          className="landing-hero-actions"
          style={{
            display: 'flex',
            justifyContent: 'center',
            gap: 10,
            marginTop: 30,
          }}
        >
          <Link href="/sign-up">
            <button className="btn btn-primary">
              Start planning{' '}
              <ChevronRight
                size={16}
                style={{
                  verticalAlign: 'middle',
                }}
              />
            </button>
          </Link>

          <a href="#features">
            <button className="btn btn-soft">See how it works</button>
          </a>
        </div>
      </section>

      {/* How It Works */}
      <section
        id="how"
        className="landing-how"
        style={{
          maxWidth: 1030,
          margin: '0 auto 100px',
          padding: '0 24px',
        }}
      >
        <div
          className="card"
          style={{
            padding: 22,
            background: 'color-mix(in srgb, var(--t-primary) 5%, var(--t-surface))',
          }}
        >
          <div
            className="grid-collapse"
            style={{
              background: 'var(--t-surface)',
              borderRadius: 11,
              border: '1px solid var(--t-border)',
              padding: 22,
              display: 'grid',
              gridTemplateColumns: '1.1fr .9fr',
              gap: 18,
            }}
          >
            <div>
              <div
                className="muted"
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '.08em',
                }}
              >
                Tuesday, October 14
              </div>

              <h2
                className="serif"
                style={{
                  fontSize: 29,
                  margin: '10px 0 22px',
                  color: '#1c1c1a',
                }}
              >
                Good morning, Maya.
              </h2>

              {[
                '9:00  Calculus II · Hall B',
                '13:00  Psychology seminar · Room 204',
                '15:00  Library study session',
              ].map((x, i) => (
                <div
                  key={x}
                  style={{
                    borderTop: '1px solid var(--t-border)',
                    padding: '12px 0',
                    fontSize: 14,
                  }}
                >
                  <span
                    style={{
                      display: 'inline-block',
                      width: 8,
                      height: 8,
                      background: ['#6366f1', '#df7c62', '#54a580'][i],
                      borderRadius: 99,
                      marginRight: 10,
                    }}
                  />

                  {x}
                </div>
              ))}
            </div>

            <div
              style={{
                background: 'color-mix(in srgb, var(--t-bg) 60%, var(--t-surface))',
                borderRadius: 10,
                padding: 17,
              }}
            >
              <b style={{ fontSize: 13 }}>In focus</b>

              <div
                style={{
                  marginTop: 16,
                  padding: 13,
                  background: 'var(--t-surface)',
                  border: '1px solid var(--t-border)',
                  borderRadius: 10,
                }}
              >
                <span
                  className="pill"
                  style={{
                    background: 'color-mix(in srgb, var(--t-accent) 14%, var(--t-surface))',
                    color: 'var(--t-ink)',
                  }}
                >
                  High priority
                </span>

                <div
                  style={{
                    fontWeight: 600,
                    marginTop: 8,
                    color: 'var(--t-ink)',
                  }}
                >
                  Finish cognitive science reading
                </div>

                <div
                  className="muted"
                  style={{
                    fontSize: 12,
                    marginTop: 5,
                  }}
                >
                  Due today · Psychology
                </div>
              </div>

              <div
                style={{
                  marginTop: 18,
                  fontSize: 13,
                  color: 'var(--t-muted)',
                }}
              >
                Today’s habits
                <b
                  style={{
                    float: 'right',
                    color: 'var(--t-ink)',
                  }}
                >
                  2 / 3
                </b>
              </div>

              <div
                style={{
                  height: 6,
                  borderRadius: 9,
                  background: 'var(--t-border)',
                  marginTop: 8,
                }}
              >
                <div
                  style={{
                    width: '66%',
                    height: '100%',
                    background: '#54a580',
                    borderRadius: 9,
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section
        id="features"
        className="landing-features"
        style={{
          maxWidth: 1030,
          margin: 'auto',
          padding: '0 24px 100px',
        }}
      >
        <div
          style={{
            maxWidth: 510,
            marginBottom: 34,
          }}
        >
          <div
            className="muted"
            style={{
              fontSize: 12,
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '.08em',
            }}
          >
            A calmer system
          </div>

          <h2
            className="serif"
            style={{
              fontSize: 38,
              letterSpacing: '-1px',
              margin: '10px 0',
              color: 'var(--t-ink)',
            }}
          >
            Everything you need. Nothing shouting for attention.
          </h2>
        </div>

        <div
          className="grid-collapse"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3,1fr)',
            gap: 14,
          }}
        >
          {features.map(([title, desc, Icon]) => {
            const I = Icon as typeof CalendarDays;

            return (
              <article
                className="card"
                style={{
                  padding: 22,
                }}
                key={title as string}
              >
                <span
                  style={{
                    width: 38,
                    height: 38,
                    display: 'grid',
                    placeItems: 'center',
                    background: '#f1f1ed',
                    borderRadius: 11,
                  }}
                >
                  <I size={19} />
                </span>

                <h3
                  style={{
                    fontSize: 16,
                    margin: '18px 0 8px',
                  }}
                >
                  {title as string}
                </h3>

                <p
                  className="muted"
                  style={{
                    fontSize: 14,
                    lineHeight: 1.55,
                    margin: 0,
                  }}
                >
                  {desc as string}
                </p>
              </article>
            );
          })}
        </div>
      </section>

      {/* FAQ / CTA */}
      <section
        id="faq"
        className="landing-faq"
        style={{
          borderTop: '1px solid var(--t-border)',
          padding: '64px 24px',
          textAlign: 'center',
        }}
      >
        <h2
          className="serif"
          style={{
            fontSize: 33,
            margin: 0,
            color: 'var(--t-ink)',
          }}
        >
          Start with a clearer week.
        </h2>

        <p className="muted">A single place for the plans you want to keep.</p>

        <Link href="/sign-up">
          <button className="btn btn-primary">Create your workspace</button>
        </Link>
      </section>

      {/* Footer */}
      <footer
        className="landing-footer"
        style={{
          maxWidth: 1160,
          margin: 'auto',
          padding: '22px 26px',
          borderTop: '1px solid var(--t-border)',
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: 13,
          color: 'var(--t-muted)',
        }}
      >
        <span>© 2026 Trackly</span>
        <span>Plan • Track • Achieve</span>
      </footer>
    </div>
  );
}
