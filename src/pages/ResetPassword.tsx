import { useEffect, useState } from 'react';
import { Link } from 'wouter';
import { useAuth } from '../contexts/AuthContext';
import { PasswordInput } from '../components/shared/PasswordInput';
import { consumeAuthCallbackError } from '../utils/authCallbackError';

export function ResetPassword() {
  const { sendPasswordReset, updatePassword, configured } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [reset, setReset] = useState(false);
  const [callbackError] = useState(consumeAuthCallbackError);
  const [message, setMessage] = useState(callbackError);
  const [messageError, setMessageError] = useState(Boolean(callbackError));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const showRecovery = () => setReset(true);
    const checkWebRecovery = () => {
      const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      if (
        params.get('type') === 'recovery' ||
        new URLSearchParams(window.location.search).get('type') === 'recovery'
      )
        showRecovery();
    };
    checkWebRecovery();
    window.addEventListener('hashchange', checkWebRecovery);
    window.addEventListener('trackly:password-recovery', showRecovery);
    return () => {
      window.removeEventListener('hashchange', checkWebRecovery);
      window.removeEventListener('trackly:password-recovery', showRecovery);
    };
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage('');
    setMessageError(false);
    try {
      const error = reset ? await updatePassword(password) : await sendPasswordReset(email);
      if (error) {
        setMessage(error);
        setMessageError(true);
      } else {
        setMessage(
          reset
            ? 'Password updated. You can now sign in with your new password.'
            : 'Check your email for a password reset link.',
        );
        if (reset) setPassword('');
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Password reset could not be completed.');
      setMessageError(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-page">
      <section className="auth-panel reset-panel">
        <Link href="/" className="brand">
          <b>Trackly</b>
        </Link>
        <span className="eyebrow">ACCOUNT RECOVERY</span>
        <h1 className="serif">Reset password</h1>
        <p className="muted">
          {reset
            ? 'Choose a new password for your Trackly account.'
            : 'We will email you a secure reset link. No reset email is sent until you tap the button.'}
        </p>
        <form className="auth-form" onSubmit={(event) => void submit(event)}>
          {reset ? (
            <PasswordInput
              id="new-password"
              label="New password"
              autoComplete="new-password"
              value={password}
              onChange={setPassword}
              placeholder="At least 6 characters"
            />
          ) : (
            <label htmlFor="reset-email">
              Email address
              <input
                id="reset-email"
                className="input"
                type="email"
                inputMode="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                required
              />
            </label>
          )}
          <button disabled={!configured || busy} className="btn btn-primary" type="submit">
            {busy ? 'Working…' : reset ? 'Save password' : 'Send reset link'}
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
        <button
          type="button"
          className="btn btn-soft"
          onClick={() => {
            setReset((value) => !value);
            setMessage('');
            setMessageError(false);
          }}
        >
          {reset ? 'Use email instead' : 'I opened the reset link'}
        </button>
        <p className="auth-switch">
          <Link href="/sign-in">Back to sign in</Link>
        </p>
      </section>
    </main>
  );
}
