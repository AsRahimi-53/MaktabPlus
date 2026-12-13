import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canReloadAfterSwUpdate,
  consumeJustUpdatedBuild,
  DEFAULT_RELOAD_COOLDOWN_MS,
  DEFAULT_UPDATE_CHECK_MIN_INTERVAL_MS,
  formatBuildLabel,
  isUiSafeForImmediateReload,
  PWA_UPDATED_FLAG_KEY,
  shouldTriggerUpdateCheck,
} from './pwaUpdate.ts';

test('shouldTriggerUpdateCheck allows initial check and enforces minimum interval', () => {
  assert.equal(shouldTriggerUpdateCheck(null, 10_000), true);
  assert.equal(
    shouldTriggerUpdateCheck(10_000, 10_000 + DEFAULT_UPDATE_CHECK_MIN_INTERVAL_MS - 1),
    false,
  );
  assert.equal(
    shouldTriggerUpdateCheck(10_000, 10_000 + DEFAULT_UPDATE_CHECK_MIN_INTERVAL_MS),
    true,
  );
});

test('canReloadAfterSwUpdate prevents rapid infinite reload loops', () => {
  assert.equal(canReloadAfterSwUpdate(null, 50_000), true);
  assert.equal(
    canReloadAfterSwUpdate(50_000, 50_000 + DEFAULT_RELOAD_COOLDOWN_MS - 100),
    false,
  );
  assert.equal(
    canReloadAfterSwUpdate(50_000, 50_000 + DEFAULT_RELOAD_COOLDOWN_MS),
    true,
  );
});

test('isUiSafeForImmediateReload defers reload when dialog or editable field is active', () => {
  assert.equal(isUiSafeForImmediateReload(false, false), true);
  assert.equal(isUiSafeForImmediateReload(true, false), false);
  assert.equal(isUiSafeForImmediateReload(false, true), false);
  assert.equal(isUiSafeForImmediateReload(true, true), false);
});

test('consumeJustUpdatedBuild reads and clears post-update flag exactly once', () => {
  const store = new Map<string, string>([[PWA_UPDATED_FLAG_KEY, '2026-11-24T10:00:00.000Z']]);
  const get = (k: string) => store.get(k) ?? null;
  const remove = (k: string) => {
    store.delete(k);
  };

  assert.equal(consumeJustUpdatedBuild(get, remove, '2026-11-24T10:00:00.000Z'), true);
  assert.equal(store.has(PWA_UPDATED_FLAG_KEY), false);
  assert.equal(consumeJustUpdatedBuild(get, remove, '2026-11-24T10:00:00.000Z'), false);
});

test('formatBuildLabel formats semantic version and UTC build timestamp cleanly', () => {
  assert.equal(
    formatBuildLabel('1.0.0', '2026-11-24T08:05:12.000Z'),
    'v1.0.0 · 2026-11-24 08:05',
  );
  assert.equal(formatBuildLabel('1.2.3', 'not-a-date'), 'v1.2.3');
});
