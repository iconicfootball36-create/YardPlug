import { UserPresence } from '../types/marketplace';

export const ACTIVE_NOW_WINDOW_MS = 5 * 60 * 1000;
export const RECENT_WINDOW_MS = 60 * 60 * 1000;
export const DAY_WINDOW_MS = 24 * 60 * 60 * 1000;

export interface PresenceDisplay {
  state: 'active' | 'recent' | 'away' | 'offline';
  label: string;
  shortLabel: string;
  isActiveNow: boolean;
  dotClass: string;
  textClass: string;
}

export function getPresenceDisplay(
  presence: UserPresence | null | undefined,
  nowMs: number = Date.now()
): PresenceDisplay {
  if (!presence || !presence.lastActiveAt) {
    return {
      state: 'offline',
      label: 'Offline',
      shortLabel: 'Offline',
      isActiveNow: false,
      dotClass: 'bg-slate-300',
      textClass: 'text-slate-500',
    };
  }

  const ts = new Date(presence.lastActiveAt).getTime();
  if (Number.isNaN(ts)) {
    return {
      state: 'offline',
      label: 'Offline',
      shortLabel: 'Offline',
      isActiveNow: false,
      dotClass: 'bg-slate-300',
      textClass: 'text-slate-500',
    };
  }

  const diffMs = Math.max(0, nowMs - ts);

  if (presence.isOnline && diffMs <= ACTIVE_NOW_WINDOW_MS) {
    return {
      state: 'active',
      label: 'Active now',
      shortLabel: 'Active',
      isActiveNow: true,
      dotClass: 'bg-emerald-500',
      textClass: 'text-emerald-700',
    };
  }

  if (diffMs < RECENT_WINDOW_MS) {
    const mins = Math.max(1, Math.floor(diffMs / 60000));
    return {
      state: 'recent',
      label: `Active ${mins}m ago`,
      shortLabel: `${mins}m ago`,
      isActiveNow: false,
      dotClass: 'bg-amber-400',
      textClass: 'text-amber-700',
    };
  }

  if (diffMs < DAY_WINDOW_MS) {
    const hrs = Math.max(1, Math.floor(diffMs / (60 * 60000)));
    return {
      state: 'away',
      label: `Active ${hrs}h ago`,
      shortLabel: `${hrs}h ago`,
      isActiveNow: false,
      dotClass: 'bg-slate-400',
      textClass: 'text-slate-500',
    };
  }

  return {
    state: 'offline',
    label: 'Offline',
    shortLabel: 'Offline',
    isActiveNow: false,
    dotClass: 'bg-slate-300',
    textClass: 'text-slate-500',
  };
}
