import {
  hasPersistedSession,
  loadPersistedSession,
  enableTabScopedSessionStorage,
} from './sessionPersistence';
import { isNativeAndroidRuntime } from './nativeAndroid';

let ownsSession = false;
let releaseLock: (() => void) | undefined;
let pendingClaim: Promise<boolean> | undefined;

export function ownsTimerSession(): boolean {
  return ownsSession;
}

export function claimTimerSession(): Promise<boolean> {
  if (ownsSession) return Promise.resolve(true);
  if (pendingClaim) return pendingClaim;

  if (isNativeAndroidRuntime() || !navigator.locks) {
    // Older browsers can keep reloading their own session without sharing a slot.
    if (!isNativeAndroidRuntime()) enableTabScopedSessionStorage();
    ownsSession = true;
    return Promise.resolve(true);
  }

  const claim = new Promise<boolean>((resolve) => {
    void navigator.locks.request('dojo-timer-active-session', { ifAvailable: true }, (lock) => {
      if (!lock) {
        resolve(false);
        return;
      }
      ownsSession = true;
      return new Promise<void>((release) => {
        releaseLock = release;
        resolve(true);
      });
    }).catch(() => resolve(false));
  });
  pendingClaim = claim.finally(() => { pendingClaim = undefined; });
  return pendingClaim;
}

export function releaseTimerSession(): void {
  ownsSession = false;
  releaseLock?.();
  releaseLock = undefined;
}

export async function restoreOwnedTimerSession() {
  if (!isNativeAndroidRuntime() && !navigator.locks) enableTabScopedSessionStorage();
  if (!hasPersistedSession() || !(await claimTimerSession())) return null;
  const restored = loadPersistedSession();
  if (!restored) releaseTimerSession();
  return restored;
}

