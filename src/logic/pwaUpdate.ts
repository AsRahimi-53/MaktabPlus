export const PWA_RELOAD_GUARD_KEY = 'maktabpro_sw_reload_at';
export const PWA_UPDATED_FLAG_KEY = 'maktabpro_sw_updated_build';

export const DEFAULT_UPDATE_CHECK_MIN_INTERVAL_MS = 30_000;
export const DEFAULT_UPDATE_POLL_INTERVAL_MS = 5 * 60_000;
export const DEFAULT_RELOAD_COOLDOWN_MS = 15_000;

export type PwaUpdateStatus =
  | 'idle'
  | 'checking'
  | 'upToDate'
  | 'updateReady'
  | 'updating'
  | 'offline'
  | 'unsupported';

export function shouldTriggerUpdateCheck(
  lastCheckMs: number | null,
  nowMs: number,
  minIntervalMs = DEFAULT_UPDATE_CHECK_MIN_INTERVAL_MS,
): boolean {
  if (lastCheckMs === null || !Number.isFinite(lastCheckMs)) {
    return true;
  }
  return nowMs - lastCheckMs >= minIntervalMs;
}

export function canReloadAfterSwUpdate(
  lastReloadMs: number | null,
  nowMs: number,
  cooldownMs = DEFAULT_RELOAD_COOLDOWN_MS,
): boolean {
  if (lastReloadMs === null || !Number.isFinite(lastReloadMs)) {
    return true;
  }
  return nowMs - lastReloadMs >= cooldownMs;
}

export function isUiSafeForImmediateReload(
  hasOpenDialog: boolean,
  hasFocusedEditableInput: boolean,
): boolean {
  return !hasOpenDialog && !hasFocusedEditableInput;
}

export function consumeJustUpdatedBuild(
  storageGet: (key: string) => string | null,
  storageRemove: (key: string) => void,
  currentBuildId: string,
): boolean {
  const flaggedBuild = storageGet(PWA_UPDATED_FLAG_KEY);
  if (!flaggedBuild) {
    return false;
  }
  storageRemove(PWA_UPDATED_FLAG_KEY);
  return flaggedBuild === currentBuildId || flaggedBuild.length > 0;
}

export function formatBuildLabel(version: string, buildIso: string): string {
  const cleanVersion = version.trim() || '1.0.0';
  const parsed = new Date(buildIso);
  if (Number.isNaN(parsed.getTime())) {
    return `v${cleanVersion}`;
  }
  const yyyy = parsed.getUTCFullYear();
  const mm = String(parsed.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(parsed.getUTCDate()).padStart(2, '0');
  const hh = String(parsed.getUTCHours()).padStart(2, '0');
  const min = String(parsed.getUTCMinutes()).padStart(2, '0');
  return `v${cleanVersion} · ${yyyy}-${mm}-${dd} ${hh}:${min}`;
}
