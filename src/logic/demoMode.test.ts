import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_MODULE_KEYS } from '../db/emptyDatabase';
import { canAccessModule, canMutateModule, isModuleReadOnly } from './permissions';
import {
  authenticateDemoCredentials,
  buildDemoReadOnlyUserAccess,
  createReadOnlyDemoDatabase,
  DEMO_CREDENTIALS,
} from './demoMode';

test('authenticateDemoCredentials accepts admin / admin and rejects any other credentials', () => {
  assert.equal(authenticateDemoCredentials('admin', 'admin'), true);
  assert.equal(authenticateDemoCredentials(' ADMIN ', 'admin'), true);
  assert.equal(authenticateDemoCredentials('admin', 'admin123'), false);
  assert.equal(authenticateDemoCredentials('teacher', 'admin'), false);
  assert.equal(authenticateDemoCredentials('', ''), false);
});

test('createReadOnlyDemoDatabase populates realistic sample data with strictly read-only admin / admin user', () => {
  const demoDb = createReadOnlyDemoDatabase();
  assert.ok(demoDb.schools.length > 0);
  assert.ok(demoDb.students.length > 0);
  assert.ok(demoDb.personnel.length > 0);
  assert.ok((demoDb.correspondence?.length ?? 0) > 0);

  const demoAdmin = demoDb.users.find((u) => u.Username === DEMO_CREDENTIALS.username);
  assert.ok(demoAdmin);
  assert.equal(demoAdmin.PasswordHash, DEMO_CREDENTIALS.password);
  assert.equal(demoAdmin.Restrictions?.canCreate, false);
  assert.equal(demoAdmin.Restrictions?.canEdit, false);
  assert.equal(demoAdmin.Restrictions?.canDelete, false);
  assert.deepEqual(demoAdmin.ReadOnlyModules, ALL_MODULE_KEYS);
});

test('buildDemoReadOnlyUserAccess grants read visibility across every module while blocking all mutations', () => {
  const access = buildDemoReadOnlyUserAccess();
  assert.equal(access.isFullAdmin, false);
  assert.equal(access.restrictions.canCreate, false);
  assert.equal(access.restrictions.canEdit, false);
  assert.equal(access.restrictions.canDelete, false);

  for (const mod of ALL_MODULE_KEYS) {
    assert.equal(canAccessModule(access, mod), true);
    assert.equal(isModuleReadOnly(access, mod), true);
    assert.equal(canMutateModule(access, mod, 'create'), false);
    assert.equal(canMutateModule(access, mod, 'edit'), false);
    assert.equal(canMutateModule(access, mod, 'delete'), false);
  }
});
