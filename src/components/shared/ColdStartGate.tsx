import { useEffect, useRef, useState } from 'react';
import logo from '../../assets/trackly-logo.png';
import { useAuth } from '../../contexts/AuthContext';

const STARTUP_STORAGE_KEY = 'trackly.startup-seen.v1';
const SETTLE_AT_MS = 820;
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

/**
 * One logo-led cold-start transition. It lives outside the router, so route
 * changes never restart it and an already-initialized app is not delayed again.
 */
export function ColdStartGate() {
  const { loading } = useAuth();
  const [visible, setVisible] = useState(() => !hasSeenStartup());
  const [settling, setSettling] = useState(false);
  const startedAt = useRef(Date.now());
  const completed = useRef(false);

  useEffect(() => {
    if (!visible) {
      if (!completed.current) {
        completed.current = true;
        window.dispatchEvent(new Event('trackly:cold-start-complete'));
      }
      return;
    }

    let disposed = false;
    let settleTimer = 0;
    let finishTimer = 0;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const finish = () => {
      if (disposed || completed.current) return;
      completed.current = true;
      markStartupSeen();
      setVisible(false);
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

    if (!loading) {
      const elapsed = Date.now() - startedAt.current;
      settleTimer = window.setTimeout(
        beginSettle,
        reduced ? 0 : Math.max(0, SETTLE_AT_MS - elapsed),
      );
    }

    return () => {
      disposed = true;
      window.clearTimeout(settleTimer);
      window.clearTimeout(finishTimer);
    };
  }, [loading, visible]);

  if (!visible) return null;
  return (
    <div
      className={`cold-start-gate${settling ? ' is-settling' : ''}`}
      role="status"
      aria-label="Opening Trackly"
    >
      <div className="cold-start-brand">
        <img src={logo} alt="Trackly logo" />
        <span>Trackly</span>
      </div>
      <span className="sr-only">Opening your Trackly workspace</span>
    </div>
  );
}
