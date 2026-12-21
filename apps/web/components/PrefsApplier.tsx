'use client';

import { useEffect } from 'react';
import { applyPrefs, type Prefs } from './AppearanceForm';

/** Applies the account's saved look on a device that has no cookie yet, and follows the system theme when that is the choice. */
export function PrefsApplier({ prefs }: { prefs: Prefs }) {
  useEffect(() => {
    applyPrefs(prefs);
    if (prefs.theme !== 'system') return;
    const mq = matchMedia('(prefers-color-scheme: dark)'); const on = () => applyPrefs({ theme: 'system' });
    mq.addEventListener('change', on); return () => mq.removeEventListener('change', on);
  }, [prefs]);
  return null;
}
