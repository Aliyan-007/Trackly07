import { useEffect, useState } from 'react';

function mediaFor(query: string): MediaQueryList | null {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return null;
  return window.matchMedia(query);
}

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => mediaFor(query)?.matches ?? false);

  useEffect(() => {
    const media = mediaFor(query);
    if (!media) {
      setMatches(false);
      return;
    }
    const update = () => setMatches(media.matches);
    update();
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', update);
      return () => media.removeEventListener('change', update);
    }
    // Older Android WebViews expose the deprecated listener API instead.
    if (typeof media.addListener === 'function') {
      media.addListener(update);
      return () => media.removeListener(update);
    }
  }, [query]);

  return matches;
}
