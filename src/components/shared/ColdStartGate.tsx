import { useEffect, useRef } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { CenteredLoader, StartupScreen } from './Feedback';

const STARTUP_STORAGE_KEY = 'trackly.startup-seen.v1';
const BOOT_CLASS = 'trackly-booting';

function markStartupSeen() {
  try {
    sessionStorage.setItem(STARTUP_STORAGE_KEY, 'seen');
  } catch {
    // The transition is an enhancement; storage restrictions must not block it.
  }
}

/** Reveal the already-rendered route without a white or blank WebView frame. */
function revealApp() {
  const root = document.documentElement;
  root.classList.remove(BOOT_CLASS);
  const background = getComputedStyle(root).getPropertyValue('--t-bg').trim();
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', background || '#000000');
}

/**
 * Auth restoration owns the real loading state. The visual treatment is only a
 * centered accent indicator for two seconds, followed by reassurance text; it
 * never adds a timer after the session or route is ready.
 */
export function ColdStartGate() {
  const { loading, sessionError, retrySession } = useAuth();
  const completed = useRef(false);

  useEffect(() => {
    window.dispatchEvent(new Event('trackly:cold-start-ready'));
    if (loading || sessionError || completed.current) return;
    completed.current = true;
    markStartupSeen();
    revealApp();
    window.dispatchEvent(new Event('trackly:cold-start-complete'));
  }, [loading, sessionError]);

  if (sessionError) {
    return (
      <StartupScreen
        stage="Session restoration failed"
        error={sessionError}
        onRetry={retrySession}
      />
    );
  }

  // Do not hold an available route for a cold-start animation. RouteTransition
  // handles the optional first-visit visual without blocking the mounted page.
  if (!loading) return null;
  return <CenteredLoader className="cold-start-gate" label="Opening your Trackly workspace" />;
}
