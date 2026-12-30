import logo from '../assets/trackly-logo.png';
import { Link } from 'wouter';
import { useAuth } from '../contexts/AuthContext';
import { useGoogleAuth } from '../hooks/useGoogleAuth';
import { ChevronLeft, ChevronRight } from '../components/shared/Icons';

/** The single in-app entry point for email and Google authentication. */
export function AuthChoice() {
  const auth = useAuth();
  const google = useGoogleAuth();

  return (
    <main className="auth-choice-page">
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

      <section className="auth-choice-content" aria-labelledby="auth-choice-title">
        <div className="auth-choice-mark">
          <img src={logo} alt="Trackly logo" />
        </div>
        <span className="eyebrow">YOUR SPACE, YOUR PACE</span>
        <h1 id="auth-choice-title" className="serif">
          Welcome to Trackly
        </h1>
        <p className="auth-choice-copy">
          Bring your classes, coursework, habits, and progress together in one calmer place.
        </p>

        <div className="auth-choice-actions">
          <Link href="/sign-in" className="btn btn-primary">
            Log in <ChevronRight size={18} aria-hidden="true" />
          </Link>
          <Link href="/sign-up" className="btn btn-soft">
            Create an account
          </Link>
          <button
            type="button"
            className="btn btn-google"
            disabled={!auth.configured || google.busy}
            onClick={() => void google.signIn()}
          >
            <span className="google-dot" aria-hidden="true">
              G
            </span>
            {google.busy ? 'Opening Google…' : 'Continue with Google'}
          </button>
        </div>

        {google.error && (
          <p className="form-message" data-tone="error" role="alert">
            {google.error}
          </p>
        )}
        {!auth.configured && (
          <p className="muted tiny auth-config-note">
            Add Supabase environment variables to enable secure authentication.
          </p>
        )}
        <p className="auth-choice-footnote">Plan • Track • Achieve</p>
      </section>
    </main>
  );
}
