import { useEffect, useState } from 'react';
import { Link } from 'wouter';
import { useAuth } from '../contexts/AuthContext';

export function ResetPassword() {
  const { sendPasswordReset, updatePassword, configured } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [reset, setReset] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const showRecovery = () => setReset(true);
    const checkWebRecovery = () => {
      if (window.location.hash.includes('type=recovery')) showRecovery();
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
    try {
      const error = reset ? await updatePassword(password) : await sendPasswordReset(email);
      if (error) setMessage(error);
      else {
        setMessage(
          reset
            ? 'Password updated. You can now sign in with your new password.'
            : 'Check your email for a password reset link.',
        );
        if (reset) setPassword('');
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Password reset could not be completed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-page">
      <section className="auth-panel">
        <h1 className="serif">Reset password</h1>
        <p className="muted tiny">
          {reset
            ? 'Choose a new password for your Trackly account.'
            : 'We will email you a secure reset link.'}
        </p>
        <form className="auth-form" onSubmit={(event) => void submit(event)}>
          {reset ? (
            <label htmlFor="new-password">
              New password
              <input
                id="new-password"
                className="input"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="At least 6 characters"
                minLength={6}
                required
              />
            </label>
          ) : (
            <label htmlFor="reset-email">
              Email address
              <input
                id="reset-email"
                className="input"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                required
              />
            </label>
          )}
          <button disabled={!configured || busy} className="btn btn-primary" type="submit">
            {busy ? 'Just a moment…' : reset ? 'Save password' : 'Send reset link'}
          </button>
        </form>
        {message && (
          <p className="form-message" role="status">
            {message}
          </p>
        )}
        <button
          type="button"
          className="btn btn-soft"
          onClick={() => {
            setReset((value) => !value);
            setMessage('');
          }}
        >
          {reset ? 'Use email instead' : 'I opened the reset link'}
        </button>
        <p>
          <Link href="/sign-in">Back to sign in</Link>
        </p>
      </section>
    </main>
  );
}
