import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'wouter';
import { useAuth } from '../../contexts/AuthContext';
import { CenteredLoader } from './Feedback';

const ROUTE_TRANSITION_KEY = 'trackly.route-transition-seen.v2';
const ROUTE_TRANSITION_DURATION_MS = 1000;
const seenInMemory = new Set<string>();

function storageKey(path: string): string {
  return `${ROUTE_TRANSITION_KEY}:${encodeURIComponent(path)}`;
}

function hasSeenTransition(path: string): boolean {
  if (seenInMemory.has(path)) return true;
  try {
    const seen = sessionStorage.getItem(storageKey(path)) === 'seen';
    if (seen) seenInMemory.add(path);
    return seen;
  } catch {
    return false;
  }
}

function markSeen(path: string) {
  seenInMemory.add(path);
  try {
    sessionStorage.setItem(storageKey(path), 'seen');
  } catch {
    // The in-memory set still prevents repeats during this application session.
  }
}

/**
 * Give each destination one short first-visit visual treatment in a session.
 * The route remains mounted underneath it, so available content is never held
 * back by the animation timer.
 */
export function RouteTransition() {
  const [location] = useLocation();
  const { loading, sessionError } = useAuth();
  const pagePath = location.split(/[?#]/, 1)[0] || '/';
  const [visiblePath, setVisiblePath] = useState<string | null>(null);
  const visiblePathRef = useRef<string | null>(null);
  const activePath = useRef<string | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const hide = () => {
      visiblePathRef.current = null;
      setVisiblePath(null);
    };

    if (loading || sessionError) {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = null;
      activePath.current = null;
      hide();
      return;
    }

    const path = pagePath;
    // StrictMode replays effects on mount. Keep the active path across that
    // cleanup and resume its timer instead of marking/skipping the visit twice.
    const restarting = activePath.current === path && visiblePathRef.current === path;
    if (!restarting) {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = null;
      activePath.current = null;
      if (hasSeenTransition(path)) {
        hide();
        return;
      }
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        markSeen(path);
        hide();
        return;
      }
      markSeen(path);
      activePath.current = path;
      visiblePathRef.current = path;
      setVisiblePath(path);
    }

    if (timerRef.current !== null) return;
    const timerId = window.setTimeout(() => {
      if (timerRef.current !== timerId) return;
      timerRef.current = null;
      if (activePath.current === path) {
        activePath.current = null;
        hide();
      }
    }, ROUTE_TRANSITION_DURATION_MS);
    timerRef.current = timerId;

    return () => {
      if (timerRef.current === timerId) {
        window.clearTimeout(timerId);
        timerRef.current = null;
      }
    };
  }, [pagePath, loading, sessionError]);

  if (!visiblePath) return null;
  return (
    <CenteredLoader
      key={visiblePath}
      className="route-transition"
      label="Opening your page"
    />
  );
}
