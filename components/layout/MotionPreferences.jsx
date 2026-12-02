'use client';

import { useEffect } from 'react';
import { useDispatch } from 'react-redux';
import { setReducedMotion } from '@/redux/slices/uiSlice';

/**
 * Syncs the user's motion preference into Redux so animated components can
 * read it once instead of each querying matchMedia.
 */
export default function MotionPreferences() {
  const dispatch = useDispatch();

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => dispatch(setReducedMotion(mq.matches));
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [dispatch]);

  return null;
}
