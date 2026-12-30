import logo from '../assets/trackly-logo.png';
import { useState } from 'react';
import { Link, useLocation } from 'wouter';
import { useAuth } from '../contexts/AuthContext';
import { requestWelcome } from '../services/welcome';
import { PasswordInput } from '../components/shared/PasswordInput';
import { ChevronLeft } from '../components/shared/Icons';
import { useGoogleAuth } from '../hooks/useGoogleAuth';
import { consumeAuthCallbackError } from '../utils/authCallbackError';

const withTimeout = <T,>(promise: Promise<T>, ms = 15000) =>
  Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      window.setTimeout(
        () =>
          reject(
            new Error('The request took too long. Check your internet connection and try again.'),
          ),
        ms,
      ),
    ),
  ]);

export function AuthPage({ mode }: { mode: 'sign-in' | 'sign-up' }) {
  const auth = useAuth();
  const [, navigate] = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState('Student');
  const [callbackError] = useState(consumeAuthCallbackError);
  const [message, setMessage] = useState(callbackError);
  const [messageError, setMessageError] = useState(Boolean(callbackError));
  const [busy, setBusy] = useState<'email' | null>(null);
  const googleAuth = useGoogleAuth();
  const isSignUp = mode === 'sign-up';

  const showMessage = (value: string, error = true) => {
    setMessage(value);
    setMessageError(error);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    showMessage('');
    if (isSignUp && password !== confirm) {
      showMessage('Passwords do not match. Please try again.');
      return;
    }
    setBusy('email');
    try {
      if (isSignUp) {
        const result = await withTimeout(auth.signUp(email, password, fullName, role));
        if (result.error) {
          showMessage(result.error);
          return;
        }
        if (result.confirmationRequired) {
          showMessage('Check your email to confirm your account, then sign in.', false);
          setPassword('');
          setConfirm('');
          return;
        }
        void requestWelcome().catch(() => undefined);
        navigate('/app');
        return;
      }

      const error = await withTimeout(auth.signIn(email, password));
      if (error) {
        showMessage(error);
        return;
      }
      navigate('/app');
    } catch (error) {
      showMessage(error instanceof Error ? error.message : 'Unable to sign in. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <main className="auth-page">
      <section className="auth-panel">
        <div className="auth-topbar">
          <Link href="/auth-choice" className="auth-back">
            <ChevronLeft size={20} aria-hidden="true" /> Back
          </Link>
          <Link href="/" className="brand auth-brand" aria-label="Trackly home">
            <img src={logo} className="brand-logo" alt="" />
            <b>Trackly</b>
          </Link>
        </div>
        <div className="auth-copy">
          <span className="eyebrow">PLAN · TRACK · ACHIEVE</span>
          <h1 className="serif">
            {isSignUp ? 'A clearer semester starts here.' : 'Welcome back.'}
          </h1>
          <p>
            {isSignUp
              ? 'Create a personal space for your classes, work, and small daily wins.'
              : 'Sign in and pick up exactly where you left off.'}
          </p>
        </div>
        <button
          className="btn btn-google"
          type="button"
          disabled={!auth.configured || busy !== null || googleAuth.busy}
          onClick={() => void googleAuth.signIn()}
        >
          <span className="google-dot" aria-hidden="true">
            G
          </span>
          {googleAuth.busy ? 'Opening Google…' : 'Continue with Google'}
        </button>
        {googleAuth.error && (
          <p className="form-message" data-tone="error" role="alert">
            {googleAuth.error}
          </p>
        )}
        <div className="auth-divider">
          <span />
          or continue with email
          <span />
        </div>
        <form onSubmit={(event) => void submit(event)} className="auth-form">
          {isSignUp && (
            <>
              <label htmlFor="full-name">
                Full name
                <input
                  id="full-name"
                  name="fullName"
                  autoComplete="name"
                  className="input"
                  placeholder="How should we call you?"
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  required
                />
              </label>
              <label htmlFor="role">
                Role
                <select
                  id="role"
                  name="role"
                  className="input"
                  value={role}
                  onChange={(event) => setRole(event.target.value)}
                >
                  <option>Student</option>
                  <option>Self-learner</option>
                  <option>Teacher</option>
                  <option>Parent</option>
                </select>
              </label>
            </>
          )}
          <label htmlFor="email">
            Email address
            <input
              id="email"
              name="email"
              autoComplete="email"
              className="input"
              type="email"
              inputMode="email"
              placeholder="you@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </label>
          <PasswordInput
            id={isSignUp ? 'new-password' : 'password'}
            label={isSignUp ? 'New password' : 'Password'}
            autoComplete={isSignUp ? 'new-password' : 'current-password'}
            placeholder="At least 6 characters"
            value={password}
            onChange={setPassword}
          />
          {isSignUp && (
            <PasswordInput
              id="confirm-password"
              label="Confirm password"
              autoComplete="new-password"
              placeholder="Repeat your password"
              value={confirm}
              onChange={setConfirm}
            />
          )}
          {!isSignUp && (
            <div className="form-help-row">
              <Link href="/reset-password">Forgot password?</Link>
            </div>
          )}
          <button
            disabled={!auth.configured || busy !== null}
            className="btn btn-primary auth-submit"
            type="submit"
          >
            {busy === 'email'
              ? isSignUp
                ? 'Creating your workspace…'
                : 'Signing in…'
              : isSignUp
                ? 'Create my workspace'
                : 'Sign in to Trackly'}
          </button>
        </form>
        {message && (
          <p
            className="form-message"
            data-tone={messageError ? 'error' : 'success'}
            role={messageError ? 'alert' : 'status'}
          >
            {message}
          </p>
        )}
        {!auth.configured && (
          <p className="muted tiny">
            Add Supabase environment variables to enable secure authentication.
          </p>
        )}
        <p className="auth-switch">
          {isSignUp ? 'Already have an account?' : 'New to Trackly?'}{' '}
          <Link href={isSignUp ? '/sign-in' : '/sign-up'}>
            {isSignUp ? 'Sign in' : 'Create an account'}
          </Link>
        </p>
      </section>
    </main>
  );
}
