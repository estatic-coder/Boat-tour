import { useEffect } from 'react';
import type { BookingResponse, CheckinOutcome } from '@excursions/shared-types';

export interface AppEventMap {
  'booking:confirmed': { booking: BookingResponse };
  'departure:selected': { departureId: string; tourId?: string };
  'guide:arrived': { departureId: string; arrivedAt: string };
  'notification:received': {
    id: string;
    title: string;
    body: string;
    tone?: 'info' | 'warning' | 'success' | 'error';
  };
  'checkin:completed': { departureId: string; outcome: CheckinOutcome };
}

export type AppEventName = keyof AppEventMap;

const BUS_PREFIX = 'kerala-excursions:';

export function emitAppEvent<K extends AppEventName>(name: K, detail: AppEventMap[K]): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(`${BUS_PREFIX}${name}`, { detail }));
}

export function onAppEvent<K extends AppEventName>(
  name: K,
  handler: (detail: AppEventMap[K]) => void,
): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const listener = (ev: Event) => {
    const custom = ev as CustomEvent<AppEventMap[K]>;
    handler(custom.detail);
  };
  window.addEventListener(`${BUS_PREFIX}${name}`, listener);
  return () => window.removeEventListener(`${BUS_PREFIX}${name}`, listener);
}

export function useAppEvent<K extends AppEventName>(
  name: K,
  handler: (detail: AppEventMap[K]) => void,
): void {
  useEffect(() => onAppEvent(name, handler), [name, handler]);
}
