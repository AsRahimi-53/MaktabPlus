import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createEmptyDatabase, initializeInstitutionDatabase } from '../db/emptyDatabase';
import {
  decideBootSyncAction,
  FIRESTORE_SAFE_BYTE_LIMIT,
  hasMeaningfulLocalRecords,
  normalizeRemoteWorkspace,
  prepareWorkspacePayload,
  sanitizeForFirestore,
  WORKSPACE_COLLECTION_KEYS,
} from './cloudSync';

const TEST_CERT = {
  licenseId: 'a'.repeat(64),
  province: 'Kabul',
  district: 'District 4',
  schoolName: 'Ariana High School',
  uniqueCode: 'MK-TEST-1234',
};

test('sanitizeForFirestore strips undefined values and non-finite numbers cleanly', () => {
  const dirty = {
    a: 'ok',
    b: undefined,
    c: Number.NaN,
    nested: [{ x: 1, y: undefined }],
  };
  const clean = sanitizeForFirestore(dirty) as Record<string, unknown>;
  assert.equal('b' in clean, false);
  assert.equal(clean.c, 0);
  const nested = clean.nested as Array<Record<string, unknown>>;
  assert.equal('y' in nested[0], false);
  assert.equal(nested[0].x, 1);
});

test('prepareWorkspacePayload rejects empty school and keeps synced document under Firestore 1 MiB limit', () => {
  const empty = createEmptyDatabase();
  const emptyRes = prepareWorkspacePayload(empty, TEST_CERT, '2026-11-21T00:00:00.000Z');
  assert.equal(emptyRes.ok, false);

  const { nextDb } = initializeInstitutionDatabase(empty, {
    code: 'MK-TEST-1234',
    name: 'Ariana High School',
    institutionType: 'School',
    levelType: 'HighSchool',
    ownershipType: 'Public',
    genderType: 'Boys',
    establishmentYear: 1405,
    province: 'Kabul',
    district: 'District 4',
    address: 'Street 1',
    academicYearName: '1405',
    yearStartDate: '1405-01-01',
    yearEndDate: '1405-12-29',
    adminUsername: 'mudir',
    adminPassword: 'secret',
    todayIso: '1405-01-01',
    nowIso: '1405-01-01T08:00:00',
  });

  nextDb.attachments = [
    {
      Id: 'att-1',
      FileName: 'big.pdf',
      FilePath: 'offline://big.pdf',
      FileType: 'application/pdf',
      Module: 'School',
      RecordId: 'sch-1',
      UploadedBy: 'mudir',
      UploadedAt: '1405-01-01T08:00:00',
      DataUrl: `data:application/pdf;base64,${'A'.repeat(1_200_000)}`,
    },
  ];

  const prepared = prepareWorkspacePayload(nextDb, TEST_CERT, '2026-11-21T10:00:00.000Z');
  assert.equal(prepared.ok, true);
  if (prepared.ok) {
    assert.equal(prepared.fitsFirestoreLimit, true);
    assert.ok(prepared.serializedBytes < FIRESTORE_SAFE_BYTE_LIMIT);
    assert.equal(prepared.document.id, TEST_CERT.licenseId);
    assert.equal(prepared.document.workspace.users[0].Username, 'mudir');
    assert.equal(prepared.document.workspace.attachments[0].DataUrl, '');
  }
});

test('normalizeRemoteWorkspace preserves local attachment DataUrls when syncing down', () => {
  const local = createEmptyDatabase();
  local.attachments = [
    {
      Id: 'att-1',
      FileName: 'doc.png',
      FilePath: 'offline://doc.png',
      FileType: 'image/png',
      Module: 'School',
      RecordId: 'sch-1',
      UploadedBy: 'mudir',
      UploadedAt: '1405-01-01T08:00:00',
      DataUrl: 'data:image/png;base64,LOCALBLOB',
    },
  ];

  const remote = createEmptyDatabase();
  remote.attachments = [
    {
      Id: 'att-1',
      FileName: 'doc.png',
      FilePath: 'offline://doc.png',
      FileType: 'image/png',
      Module: 'School',
      RecordId: 'sch-1',
      UploadedBy: 'mudir',
      UploadedAt: '1405-01-01T08:00:00',
      DataUrl: '',
    },
  ];

  const merged = normalizeRemoteWorkspace(remote, local);
  assert.equal(merged.attachments[0].DataUrl, 'data:image/png;base64,LOCALBLOB');
  assert.equal(hasMeaningfulLocalRecords(merged), false);
});

test('decideBootSyncAction prioritizes pulling on fresh device and pushing on first device', () => {
  // Fresh computer activating an existing cloud school -> pull
  assert.equal(
    decideBootSyncAction({
      hasSchoolsLocal: false,
      hasUsersLocal: false,
      localHasMeaningfulData: false,
      hasPendingPush: false,
      lastSyncedCloudUpdatedAt: '',
      remoteHasSchools: true,
      remoteHasUsers: true,
      remoteClientUpdatedAt: '2026-11-21T10:00:00.000Z',
    }),
    'pull',
  );

  // Mobile with existing school that never pushed to cloud yet -> push
  assert.equal(
    decideBootSyncAction({
      hasSchoolsLocal: true,
      hasUsersLocal: true,
      localHasMeaningfulData: true,
      hasPendingPush: false,
      lastSyncedCloudUpdatedAt: '',
      remoteHasSchools: false,
      remoteHasUsers: false,
      remoteClientUpdatedAt: null,
    }),
    'push',
  );

  // Previously synced computer, mobile pushed newer update -> pull
  assert.equal(
    decideBootSyncAction({
      hasSchoolsLocal: true,
      hasUsersLocal: true,
      localHasMeaningfulData: true,
      hasPendingPush: false,
      lastSyncedCloudUpdatedAt: '2026-11-21T09:00:00.000Z',
      remoteHasSchools: true,
      remoteHasUsers: true,
      remoteClientUpdatedAt: '2026-11-21T10:00:00.000Z',
    }),
    'pull',
  );

  // Computer made offline edits after last sync -> push
  assert.equal(
    decideBootSyncAction({
      hasSchoolsLocal: true,
      hasUsersLocal: true,
      localHasMeaningfulData: true,
      hasPendingPush: true,
      lastSyncedCloudUpdatedAt: '2026-11-21T09:00:00.000Z',
      remoteHasSchools: true,
      remoteHasUsers: true,
      remoteClientUpdatedAt: '2026-11-21T09:00:00.000Z',
    }),
    'push',
  );
});

test('every WORKSPACE_COLLECTION_KEYS entry is permitted by firestore.rules isValidWorkspaceMap', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');
  const fnMatch = rules.match(/function isValidWorkspaceMap\(ws\)\s*\{[\s\S]*?hasOnly\(\[([\s\S]*?)\]\)/);
  assert.ok(fnMatch, 'Expected isValidWorkspaceMap hasOnly list in firestore.rules');
  const allowedKeys = new Set(
    Array.from(fnMatch[1].matchAll(/'([^']+)'/g)).map((m) => m[1]),
  );
  const missingInRules = WORKSPACE_COLLECTION_KEYS.filter((k) => !allowedKeys.has(k));
  const extraInRules = Array.from(allowedKeys).filter(
    (k) => !(WORKSPACE_COLLECTION_KEYS as string[]).includes(k),
  );
  assert.deepEqual(missingInRules, [], `Missing keys in firestore.rules: ${missingInRules.join(', ')}`);
  assert.deepEqual(extraInRules, [], `Unexpected extra keys in firestore.rules: ${extraInRules.join(', ')}`);
});

