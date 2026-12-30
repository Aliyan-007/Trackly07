import { useEffect, useRef, useState } from 'react';
import logo from '../../assets/trackly-logo.png';
import { useAuth } from '../../contexts/AuthContext';
import { CircularIndicator } from './CircularIndicator';
import { StartupScreen } from './Feedback';

const STARTUP_STORAGE_KEY = 'trackly.startup-seen.v1';
const ENTRANCE_DURATION_MS = 900;
const SETTLE_DURATION_MS = 240;

function hasSeenStartup(): boolean {
  try {
    return sessionStorage.getItem(STARTUP_STORAGE_KEY) === 'seen';
  } catch {
    return false;
  }
}

function markStartupSeen() {
  try {
    sessionStorage.setItem(STARTUP_STORAGE_KEY, 'seen');
  } catch {
    // The transition is an enhancement; storage restrictions must not block it.
  }
}

/** One auth-aware logo transition, shared by web and the native splash lifecycle. */
export function ColdStartGate() {
  const { loading, sessionError, retrySession } = useAuth();
  const [coldVisible, setColdVisible] = useState(() => !hasSeenStartup());
  const [warmLoadingVisible, setWarmLoadingVisible] = useState(false);
  const [settling, setSettling] = useState(false);
  const startedAt = useRef(Date.now());
  const completed = useRef(false);

  useEffect(() => {
    if ((sessionError || (!loading && !coldVisible)) && !completed.current) {
      completed.current = true;
      window.dispatchEvent(new Event('trackly:cold-start-complete'));
    }
  }, [loading, sessionError, coldVisible]);

  useEffect(() => {
    if (coldVisible || !loading || sessionError) {
      setWarmLoadingVisible(false);
      return;
    }
    // Avoid flashing a loading card when a persisted session restores quickly.
    const timer = window.setTimeout(() => setWarmLoadingVisible(true), 250);
    return () => window.clearTimeout(timer);
  }, [coldVisible, loading, sessionError]);

  useEffect(() => {
    if (loading || sessionError || !coldVisible) return;
    let disposed = false;
    let settleTimer = 0;
    let finishTimer = 0;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const finish = () => {
      if (disposed || completed.current) return;
      completed.current = true;
      markStartupSeen();
      setColdVisible(false);
      setSettling(false);
      window.dispatchEvent(new Event('trackly:cold-start-complete'));
    };

    const beginSettle = () => {
      if (disposed || completed.current) return;
      if (reduced) {
        finish();
        return;
      }
      setSettling(true);
      finishTimer = window.setTimeout(finish, SETTLE_DURATION_MS);
    };

    // The entrance is bounded by its own animation, not an extra loading delay.
    // If session restoration takes longer, the overlay settles immediately.
    const elapsed = Date.now() - startedAt.current;
    settleTimer = window.setTimeout(
      beginSettle,
      reduced ? 0 : Math.max(0, ENTRANCE_DURATION_MS - elapsed),
    );
    return () => {
      disposed = true;
      window.clearTimeout(settleTimer);
      window.clearTimeout(finishTimer);
    };
  }, [loading, sessionError, coldVisible]);

  if (sessionError) {
    return (
      <StartupScreen
        stage="Session restoration failed"
        error={sessionError}
        onRetry={retrySession}
      />
    );
  }

  if (!coldVisible) {
    if (!loading || !warmLoadingVisible) return null;
    return <StartupScreen stage="Restoring your session securely…" />;
  }

  return (
    <div
      className={`cold-start-gate${settling && coldVisible && !loading ? ' is-settling' : ''}`}
      role="status"
      aria-label="Opening Trackly"
    >
      <div className="cold-start-brand">
        <img src={logo} alt="Trackly logo" />
        <span className="cold-start-word">Trackly</span>
        {loading && <CircularIndicator className="startup-spinner" />}
      </div>
      <span className="sr-only">Opening your Trackly workspace</span>
    </div>
  );
}
