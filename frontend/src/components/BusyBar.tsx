'use client';

import { useSyncExternalStore } from 'react';
import { isBusy, subscribeBusy } from '@/lib/api';

/** A thin bar at the top of the screen whenever the app is loading or saving. */
export function BusyBar() {
  const busy = useSyncExternalStore(subscribeBusy, isBusy, () => false);
  return busy ? <div role="progressbar" aria-label="Working" className="busybar fixed inset-x-0 top-0 z-[300] h-0.5 bg-primary" /> : null;
}
