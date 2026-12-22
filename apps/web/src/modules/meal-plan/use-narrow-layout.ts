'use client';

import { useEffect, useState } from 'react';
import { NARROW_LAYOUT_QUERY } from './meal-plan-display';

/**
 * True when the viewport is a phone-width layout.
 * Starts false so the first paint matches the weekly grid used in tests
 * until `matchMedia` reports the current width.
 */
export function useNarrowLayout(): boolean {
  const [narrow, setNarrow] = useState(false);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') {
      return;
    }
    const media = window.matchMedia(NARROW_LAYOUT_QUERY);
    const update = (): void => {
      setNarrow(media.matches);
    };
    update();
    media.addEventListener('change', update);
    return () => {
      media.removeEventListener('change', update);
    };
  }, []);

  return narrow;
}
