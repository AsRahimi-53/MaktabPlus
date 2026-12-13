import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeScaledDimensions,
  estimateDataUrlBytes,
  PHOTO_COMPRESSION_QUALITY,
  PHOTO_MAX_COMPRESSED_BYTES,
  PHOTO_MAX_DIMENSION,
  pickBestCompressedDataUrl,
  validatePhotoFile,
} from '../utils/photo';
import { createEmptyDatabase, initializeInstitutionDatabase } from '../db/emptyDatabase';
import { prepareWorkspacePayload, shouldFetchRemoteWorkspaceOnBoot } from './cloudSync';

test('photo defaults strictly enforce 200x200 max dimension, 0.6 quality, and 25KB limit', () => {
  assert.equal(PHOTO_MAX_DIMENSION, 200);
  assert.equal(PHOTO_COMPRESSION_QUALITY, 0.6);
  assert.equal(PHOTO_MAX_COMPRESSED_BYTES, 25 * 1024);
});

test('computeScaledDimensions scales images to fit inside 200x200 while preserving aspect ratio', () => {
  assert.deepEqual(computeScaledDimensions(4000, 3000), { width: 200, height: 150 });
  assert.deepEqual(computeScaledDimensions(1200, 2400), { width: 100, height: 200 });
  assert.deepEqual(computeScaledDimensions(180, 120), { width: 180, height: 120 });
});

test('estimateDataUrlBytes accurately computes base64 payload byte size', () => {
  const bytes = 18 * 1024;
  const b64Len = Math.ceil(bytes / 3) * 4;
  const fakeWebp = `data:image/webp;base64,${'A'.repeat(b64Len)}`;
  assert.equal(estimateDataUrlBytes(fakeWebp), bytes);
});

test('pickBestCompressedDataUrl chooses smallest WebP/JPEG strictly under 25KB', () => {
  const smallWebp = `data:image/webp;base64,${'A'.repeat(8_000)}`; // ~6 KB
  const midJpeg = `data:image/jpeg;base64,${'B'.repeat(16_000)}`; // ~12 KB
  const oversized = `data:image/jpeg;base64,${'C'.repeat(40_000)}`; // ~30 KB
  const ignoredPng = `data:image/png;base64,${'D'.repeat(4_000)}`;

  assert.equal(pickBestCompressedDataUrl([midJpeg, smallWebp, oversized, ignoredPng]), smallWebp);
});

test('validatePhotoFile checks image mime and 10MB cap', () => {
  assert.equal(validatePhotoFile({ type: 'image/png', size: 1024 }).valid, true);
  assert.equal(validatePhotoFile({ type: 'application/pdf', size: 1024 }).reason, 'invalid_type');
  assert.equal(validatePhotoFile({ type: 'image/jpeg', size: 12 * 1024 * 1024 }).reason, 'too_large');
});

test('prepareWorkspacePayload preserves compressed <25KB student and personnel photos for cloud sync', () => {
  const empty = createEmptyDatabase();
  const { nextDb } = initializeInstitutionDatabase(empty, {
    code: 'MK-PHOTO-1',
    name: 'Test School',
    institutionType: 'School',
    levelType: 'Primary',
    ownershipType: 'Public',
    genderType: 'Boys',
    establishmentYear: 1405,
    province: 'Kabul',
    district: 'District 1',
    address: 'Main Rd',
    academicYearName: '1405',
    yearStartDate: '1405-01-01',
    yearEndDate: '1405-12-29',
    adminUsername: 'admin',
    adminPassword: 'secret',
    todayIso: '1405-01-01',
    nowIso: '1405-01-01T08:00:00',
  });

  // ~22 KB compressed image (Base64 ~30,000 chars)
  const compressedPhoto = `data:image/webp;base64,${'A'.repeat(29_000)}`;
  nextDb.students.push({
    Id: 'st-1',
    StudentCode: '1001',
    FirstName: 'Ahmad',
    FatherName: 'Karim',
    GrandfatherName: 'Jan',
    Gender: 'Male',
    BirthDate: '1395-01-01',
    Province: 'Kabul',
    District: 'District 1',
    Village: '',
    TazkiraType: 'Electronic',
    TazkiraNumber: '',
    PhotoPath: compressedPhoto,
    ContactPhone: '',
    Status: 'Active',
    CreatedAt: '1405-01-01',
    UpdatedAt: '1405-01-01',
  });

  const prepared = prepareWorkspacePayload(
    nextDb,
    {
      licenseId: 'a'.repeat(64),
      province: 'Kabul',
      district: 'District 1',
      schoolName: 'Test School',
      uniqueCode: 'MK-PHOTO-1',
    },
    '2026-11-30T10:00:00.000Z',
  );
  assert.equal(prepared.ok, true);
  if (prepared.ok) {
    assert.equal(prepared.document.workspace.students[0].PhotoPath, compressedPhoto);
  }
});

test('shouldFetchRemoteWorkspaceOnBoot respects 15-minute server-check cooldown when local data exists', () => {
  const now = Date.parse('2026-11-30T10:00:00.000Z');
  assert.equal(
    shouldFetchRemoteWorkspaceOnBoot({
      localHasSchools: true,
      hasPendingPush: false,
      lastServerCheckAt: '2026-11-30T09:55:00.000Z',
      nowMs: now,
    }),
    false,
  );
  assert.equal(
    shouldFetchRemoteWorkspaceOnBoot({
      localHasSchools: true,
      hasPendingPush: false,
      lastServerCheckAt: '2026-11-30T09:30:00.000Z',
      nowMs: now,
    }),
    true,
  );
  assert.equal(
    shouldFetchRemoteWorkspaceOnBoot({
      localHasSchools: false,
      hasPendingPush: false,
      lastServerCheckAt: '2026-11-30T09:59:00.000Z',
      nowMs: now,
    }),
    true,
  );
});
