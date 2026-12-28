import { useEffect, useState } from 'react';

function readAppReducedMotion() {
  if (typeof document === 'undefined') return false;
  return document.documentElement?.dataset?.motion === 'reduced';
}

/**
 * Tracks explicit in-app `data-motion="reduced"` (Settings -> Kurangi Animasi).
 * Avoids freezing purchased/equipped cosmetics due to mobile OS battery saver /
 * Android animator-scale settings reporting `prefers-reduced-motion: reduce`.
 */
export default function useReducedMotionPref() {
  const [reduced, setReduced] = useState(readAppReducedMotion);

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const sync = () => setReduced(readAppReducedMotion());
    sync();

    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] });

    return () => {
      obs.disconnect();
    };
  }, []);

  return reduced;
}
