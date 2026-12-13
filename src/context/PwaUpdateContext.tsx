import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import {
  canReloadAfterSwUpdate,
  consumeJustUpdatedBuild,
  DEFAULT_UPDATE_POLL_INTERVAL_MS,
  formatBuildLabel,
  isUiSafeForImmediateReload,
  PWA_RELOAD_GUARD_KEY,
  PWA_UPDATED_FLAG_KEY,
  type PwaUpdateStatus,
  shouldTriggerUpdateCheck,
} from '../logic/pwaUpdate';

export type ManualUpdateCheckResult = 'upToDate' | 'updateFound' | 'offline' | 'unsupported' | 'error';

interface PwaUpdateContextValue {
  appVersion: string;
  buildId: string;
  buildLabel: string;
  updateAvailable: boolean;
  justUpdated: boolean;
  isChecking: boolean;
  status: PwaUpdateStatus;
  lastCheckedAt: string | null;
  checkForUpdates: (force?: boolean) => Promise<ManualUpdateCheckResult>;
  applyUpdate: () => void;
  dismissJustUpdated: () => void;
}

const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0';
const APP_BUILD_ID = typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : '';

const PwaUpdateContext = createContext<PwaUpdateContextValue | null>(null);

function detectUiSafeForReload(): boolean {
  if (typeof document === 'undefined') return true;
  const hasOpenDialog = Boolean(document.querySelector('[role="dialog"], [aria-modal="true"]'));
  const active = document.activeElement as HTMLElement | null;
  const hasFocusedEditableInput = Boolean(
    active &&
      (active.tagName === 'INPUT' ||
        active.tagName === 'TEXTAREA' ||
        active.tagName === 'SELECT' ||
        active.isContentEditable),
  );
  return isUiSafeForImmediateReload(hasOpenDialog, hasFocusedEditableInput);
}

function safeReadSessionNumber(key: string): number | null {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function safeWriteSessionString(key: string, value: string): void {
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or private mode failures
  }
}

export const PwaUpdateProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [justUpdated, setJustUpdated] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      return consumeJustUpdatedBuild(
        (k) => window.sessionStorage.getItem(k),
        (k) => window.sessionStorage.removeItem(k),
        APP_BUILD_ID,
      );
    } catch {
      return false;
    }
  });
  const [isChecking, setIsChecking] = useState(false);
  const [status, setStatus] = useState<PwaUpdateStatus>('idle');
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);

  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const updateSwFnRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);
  const lastCheckMsRef = useRef<number | null>(null);
  const reloadingRef = useRef(false);
  const hadControllerRef = useRef(
    typeof navigator !== 'undefined' &&
      'serviceWorker' in navigator &&
      Boolean(navigator.serviceWorker.controller),
  );

  const performSafeReload = useCallback(() => {
    if (typeof window === 'undefined' || reloadingRef.current) return;
    const now = Date.now();
    const lastReload = safeReadSessionNumber(PWA_RELOAD_GUARD_KEY);
    if (!canReloadAfterSwUpdate(lastReload, now)) {
      setUpdateAvailable(true);
      setStatus('updateReady');
      return;
    }
    reloadingRef.current = true;
    safeWriteSessionString(PWA_RELOAD_GUARD_KEY, String(now));
    safeWriteSessionString(PWA_UPDATED_FLAG_KEY, APP_BUILD_ID || APP_VERSION);
    setStatus('updating');
    window.location.reload();
  }, []);

  const applyUpdate = useCallback(() => {
    const reg = registrationRef.current;
    if (reg?.waiting) {
      reg.waiting.postMessage({ type: 'SKIP_WAITING' });
    }
    if (updateSwFnRef.current) {
      void updateSwFnRef.current(true);
    }
    performSafeReload();
  }, [performSafeReload]);

  const checkForUpdates = useCallback(
    async (force = false): Promise<ManualUpdateCheckResult> => {
      if (typeof window === 'undefined' || typeof navigator === 'undefined') {
        return 'unsupported';
      }
      if (!navigator.onLine) {
        setStatus('offline');
        return 'offline';
      }
      if (!('serviceWorker' in navigator)) {
        setStatus('unsupported');
        return 'unsupported';
      }
      const now = Date.now();
      if (!force && !shouldTriggerUpdateCheck(lastCheckMsRef.current, now)) {
        return updateAvailable ? 'updateFound' : 'upToDate';
      }

      lastCheckMsRef.current = now;
      setIsChecking(true);
      setStatus('checking');

      try {
        const reg =
          registrationRef.current || (await navigator.serviceWorker.getRegistration()) || null;
        if (!reg) {
          setStatus('unsupported');
          return 'unsupported';
        }
        registrationRef.current = reg;
        await reg.update();
        setLastCheckedAt(new Date().toISOString());

        if (reg.waiting) {
          setUpdateAvailable(true);
          setStatus('updateReady');
          if (force && detectUiSafeForReload()) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          }
          return 'updateFound';
        }

        if (reg.installing) {
          setStatus('updating');
          return 'updateFound';
        }

        setStatus('upToDate');
        return 'upToDate';
      } catch {
        setStatus(navigator.onLine ? 'idle' : 'offline');
        return navigator.onLine ? 'error' : 'offline';
      } finally {
        setIsChecking(false);
      }
    },
    [updateAvailable],
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
    if (!('serviceWorker' in navigator)) {
      setStatus('unsupported');
      return;
    }

    const handleControllerChange = () => {
      if (!hadControllerRef.current) {
        hadControllerRef.current = true;
        return;
      }
      if (detectUiSafeForReload()) {
        performSafeReload();
      } else {
        setUpdateAvailable(true);
        setStatus('updateReady');
      }
    };

    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);

    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        setUpdateAvailable(true);
        setStatus('updateReady');
        if (detectUiSafeForReload()) {
          void updateSW(true);
        }
      },
      onOfflineReady() {
        setStatus((prev) => (prev === 'idle' ? 'upToDate' : prev));
      },
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;
        registrationRef.current = registration;
        lastCheckMsRef.current = Date.now();
        if (navigator.onLine) {
          void registration.update().catch(() => {});
        }
      },
    });

    updateSwFnRef.current = updateSW;

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void checkForUpdates(false);
      }
    };

    const handleOnline = () => {
      void checkForUpdates(false);
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener('online', handleOnline);

    const intervalId = window.setInterval(() => {
      if (navigator.onLine && document.visibilityState === 'visible') {
        void checkForUpdates(false);
      }
    }, DEFAULT_UPDATE_POLL_INTERVAL_MS);

    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('online', handleOnline);
      window.clearInterval(intervalId);
    };
  }, [checkForUpdates, performSafeReload]);

  useEffect(() => {
    if (!justUpdated) return;
    const timer = window.setTimeout(() => setJustUpdated(false), 8000);
    return () => window.clearTimeout(timer);
  }, [justUpdated]);

  const dismissJustUpdated = useCallback(() => setJustUpdated(false), []);

  const value = useMemo<PwaUpdateContextValue>(
    () => ({
      appVersion: APP_VERSION,
      buildId: APP_BUILD_ID,
      buildLabel: formatBuildLabel(APP_VERSION, APP_BUILD_ID),
      updateAvailable,
      justUpdated,
      isChecking,
      status,
      lastCheckedAt,
      checkForUpdates,
      applyUpdate,
      dismissJustUpdated,
    }),
    [
      updateAvailable,
      justUpdated,
      isChecking,
      status,
      lastCheckedAt,
      checkForUpdates,
      applyUpdate,
      dismissJustUpdated,
    ],
  );

  return <PwaUpdateContext.Provider value={value}>{children}</PwaUpdateContext.Provider>;
};

export function usePwaUpdate(): PwaUpdateContextValue {
  const ctx = useContext(PwaUpdateContext);
  if (!ctx) {
    throw new Error('usePwaUpdate must be used inside PwaUpdateProvider');
  }
  return ctx;
}
