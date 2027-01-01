import assert from 'node:assert/strict';
import test from 'node:test';
import { createEmptyDatabase } from '../db/emptyDatabase';
import { deserializeBackup, serializeBackup } from './backup';
import { prepareWorkspacePayload } from './cloudSync';
import {
  constantTimeEqual,
  ensureHashedPassword,
  hashPassword,
  isHashedPassword,
  sanitizeUsersForPersistence,
  verifyPassword,
} from './passwordSecurity';

test('hashPassword generates unique random salted sha256v1 digests', () => {
  const h1 = hashPassword('StrongPass!2026');
  const h2 = hashPassword('StrongPass!2026');

  assert.equal(isHashedPassword(h1), true);
  assert.equal(isHashedPassword(h2), true);
  assert.notEqual(h1, h2, 'each hash should use a unique random salt');
  assert.equal(h1.includes('StrongPass!2026'), false);
});

test('verifyPassword validates hashed passwords without upgrade flag and rejects wrong inputs', () => {
  const hashed = hashPassword('Kabul#School99');
  assert.deepEqual(verifyPassword(hashed, 'Kabul#School99'), {
    ok: true,
    needsUpgrade: false,
  });
  assert.deepEqual(verifyPassword(hashed, 'WrongPassword'), {
    ok: false,
    needsUpgrade: false,
  });
  assert.deepEqual(verifyPassword(hashed, ''), {
    ok: false,
    needsUpgrade: false,
  });
});

test('verifyPassword supports legacy plaintext accounts and flags them for upgrade', () => {
  assert.deepEqual(verifyPassword('legacy-pass', 'legacy-pass'), {
    ok: true,
    needsUpgrade: true,
  });
  assert.deepEqual(verifyPassword('legacy-pass', 'other-pass'), {
    ok: false,
    needsUpgrade: false,
  });
});

test('ensureHashedPassword is idempotent and leaves empty values empty', () => {
  assert.equal(ensureHashedPassword(''), '');
  const first = ensureHashedPassword('MySecret123');
  assert.equal(isHashedPassword(first), true);
  assert.equal(ensureHashedPassword(first), first);
});

test('constantTimeEqual accurately compares matching and differing strings', () => {
  assert.equal(constantTimeEqual('abc123', 'abc123'), true);
  assert.equal(constantTimeEqual('abc123', 'abc124'), false);
  assert.equal(constantTimeEqual('abc', 'abcd'), false);
});

test('prepareWorkspacePayload hashes legacy plaintext passwords before cloud sync', () => {
  const db = createEmptyDatabase();
  db.schools = [
    {
      Id: 'sch-1',
      Code: 'TS-01',
      Name: 'Test School',
      InstitutionType: 'School',
      LevelType: 'HighSchool',
      OwnershipType: 'Private',
      GenderType: 'Boys',
      EstablishmentYear: 1400,
      Province: 'Kabul',
      District: 'D1',
      Village: '',
      Address: '',
      Latitude: 0,
      Longitude: 0,
      LandLength: 0,
      LandWidth: 0,
      AdminRoomsTotal: 1,
      AdminRoomsActive: 1,
      AdminRoomsInactive: 0,
      TeachingRoomsTotal: 1,
      TeachingRoomsActive: 1,
      TeachingRoomsInactive: 0,
      BuildingCondition: 'Good',
      ToiletsCount: 1,
      ElectricityAvailable: true,
      ElectricitySource: 'Grid',
      BoundaryWall: true,
      WaterSourceType: 'Well',
      WaterSourceCount: 1,
      OtherDescription: '',
      CreatedDate: '1405-01-01',
      UpdatedDate: '1405-01-01',
    },
  ];
  db.users = [
    {
      Id: 'usr-1',
      Username: 'mudir',
      PasswordHash: 'PlainSecretPass',
      RoleId: 'role-admin',
      PersonnelId: '',
      IsActive: true,
      LastLogin: '1405-01-01T08:00:00',
    },
  ];

  const payload = prepareWorkspacePayload(
    db,
    {
      licenseId: 'a'.repeat(64),
      province: 'Kabul',
      district: 'D1',
      schoolName: 'Test School',
      uniqueCode: 'TS-01',
    },
    '2026-12-31T00:00:00.000Z',
  );

  assert.equal(payload.ok, true);
  if (payload.ok) {
    const syncedHash = payload.document.workspace.users[0].PasswordHash;
    assert.equal(isHashedPassword(syncedHash), true);
    assert.notEqual(syncedHash, 'PlainSecretPass');
    assert.equal(verifyPassword(syncedHash, 'PlainSecretPass').ok, true);
  }
});

test('serializeBackup and deserializeBackup protect user passwords from plaintext exposure', () => {
  const db = createEmptyDatabase();
  db.users = [
    {
      Id: 'usr-1',
      Username: 'mudir',
      PasswordHash: 'BackupPlainPass',
      RoleId: 'role-admin',
      PersonnelId: '',
      IsActive: true,
      LastLogin: '1405-01-01T08:00:00',
    },
  ];

  const { jsonString } = serializeBackup(db);
  assert.equal(jsonString.includes('BackupPlainPass'), false);

  const restored = deserializeBackup(jsonString);
  assert.equal(restored.ok, true);
  if (restored.ok) {
    const restoredHash = restored.db.users[0].PasswordHash;
    assert.equal(isHashedPassword(restoredHash), true);
    assert.equal(verifyPassword(restoredHash, 'BackupPlainPass').ok, true);
  }

  // sanitizeUsersForPersistence leaves already hashed users intact
  const alreadyHashed = sanitizeUsersForPersistence([
    { ...db.users[0], PasswordHash: hashPassword('KeepMe') },
  ]);
  const secondPass = sanitizeUsersForPersistence(alreadyHashed);
  assert.equal(secondPass[0].PasswordHash, alreadyHashed[0].PasswordHash);
});
