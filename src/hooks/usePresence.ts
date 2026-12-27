import { useEffect, useMemo, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { useMarketplace } from '../app/MarketplaceContext';
import { db, firebaseConfigured } from '../lib/firebase';
import { UserPresence } from '../types/marketplace';
import { toIsoString } from '../utils/time';

/**
 * Subscribes to non-PII userPresence/{uid} docs for a bounded list of user IDs (max 20).
 * Reuses local presence for the currently signed-in user to avoid redundant reads.
 */
export function usePresenceMap(rawUids: Array<string | undefined | null>): {
  presenceMap: Record<string, UserPresence>;
  nowMs: number;
} {
  const { firebaseUser, profile, isDemoMode, myPresence } = useMarketplace();
  const currentUid = firebaseUser && !isDemoMode ? firebaseUser.uid : profile?.uid || '';

  const uidKey = useMemo(() => {
    const unique = Array.from(
      new Set(
        rawUids
          .filter((u): u is string => typeof u === 'string' && u.trim().length > 0 && u.length <= 128)
          .filter((u) => u !== currentUid)
      )
    )
      .sort()
      .slice(0, 20);
    return unique.join('|');
  }, [rawUids, currentUid]);

  const [remoteMap, setRemoteMap] = useState<Record<string, UserPresence>>({});
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!uidKey || !firebaseConfigured || isDemoMode) {
      setRemoteMap({});
      return;
    }
    const uids = uidKey.split('|').filter(Boolean);
    const unsubs = uids.map((uid) =>
      onSnapshot(
        doc(db, 'userPresence', uid),
        (snap) => {
          if (!snap.exists()) {
            setRemoteMap((prev) => {
              if (!(uid in prev)) return prev;
              const next = { ...prev };
              delete next[uid];
              return next;
            });
            return;
          }
          const data = snap.data() as Record<string, unknown>;
          const record: UserPresence = {
            uid: String(data.uid || uid),
            isOnline: Boolean(data.isOnline),
            lastActiveAt: toIsoString(data.lastActiveAt),
          };
          setRemoteMap((prev) => ({ ...prev, [uid]: record }));
        },
        () => {
          // silently fall back to offline when doc is unavailable
        }
      )
    );
    return () => {
      unsubs.forEach((unsub) => unsub());
    };
  }, [uidKey, isDemoMode]);

  const presenceMap = useMemo(() => {
    if (!currentUid || !myPresence) return remoteMap;
    return { ...remoteMap, [currentUid]: myPresence };
  }, [currentUid, myPresence, remoteMap]);

  return { presenceMap, nowMs };
}
