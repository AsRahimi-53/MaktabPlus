import test from 'node:test';
import assert from 'node:assert/strict';
import { deserializeBackup, serializeBackup } from './backup';
import type { AppDatabase } from '../types/schema';

const minimalDb = {
  schools: [{ Id: 's1', Name: 'Test School' }],
  schoolYears: [],
  systemSettings: [],
  positions: [],
  personnel: [],
  personnelEducation: [],
  personnelWorkHistory: [],
  personnelStatusHistory: [],
  personnelSubjects: [],
  students: [{ Id: 'st1', FirstName: 'Ahmad' }],
  studentGuardians: [],
  studentRelatives: [],
  studentAdmissions: [],
  studentEnrollments: [],
  studentStatusHistory: [],
  studentExitHistory: [],
  classes: [],
  sections: [],
  classSections: [],
  subjects: [],
  classSubjects: [],
  timetableSettings: [],
  timetablePeriods: [],
  teacherUnavailablePeriods: [],
  classUnavailablePeriods: [],
  timetable: [],
  timetableVersions: [],
  studentAttendance: [],
  personnelAttendance: [],
  attendanceRules: [],
  exams: [],
  examSubjects: [],
  grades: [],
  gradeChanges: [],
  gradeRules: [],
  financeCategories: [],
  income: [],
  expenses: [],
  inventoryItems: [],
  inventoryReceipts: [],
  inventoryIssues: [],
  inventoryConsumption: [],
  inventoryDepreciation: [],
  libraryBooks: [],
  libraryTransactions: [],
  textbooks: [],
  textbookDistribution: [],
  textbookReturns: [],
  stationeryDistribution: [],
  plans: [],
  planProgress: [],
  tasks: [],
  roles: [],
  permissions: [],
  rolePermissions: [],
  users: [],
  activityLogs: [],
  backups: [],
  attachments: [],
} as unknown as AppDatabase;

test('plain backup round-trips cleanly', () => {
  const { jsonString, byteSize } = serializeBackup(minimalDb, { encrypt: false });
  assert.ok(byteSize > 50);
  const parsed = deserializeBackup(jsonString);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.db.students[0].FirstName, 'Ahmad');
  }
});

test('encrypted backup requires matching passphrase', () => {
  const { jsonString } = serializeBackup(minimalDb, {
    encrypt: true,
    passphrase: 'secret-key-1404',
  });
  const missingPass = deserializeBackup(jsonString);
  assert.equal(missingPass.ok, false);

  const wrongPass = deserializeBackup(jsonString, 'wrong');
  assert.equal(wrongPass.ok, false);

  const rightPass = deserializeBackup(jsonString, 'secret-key-1404');
  assert.equal(rightPass.ok, true);
  if (rightPass.ok) {
    assert.equal(rightPass.db.schools[0].Name, 'Test School');
  }
});

test('emits MaktabPlusBackup format and remains backward-compatible with MaktabProBackup', () => {
  const { jsonString } = serializeBackup(minimalDb, { encrypt: false });
  const parsedEnvelope = JSON.parse(jsonString) as { format: string };
  assert.equal(parsedEnvelope.format, 'MaktabPlusBackup');

  const legacyEnvelope = jsonString.replace('"MaktabPlusBackup"', '"MaktabProBackup"');
  const legacyRes = deserializeBackup(legacyEnvelope);
  assert.equal(legacyRes.ok, true);
  if (legacyRes.ok) {
    assert.equal(legacyRes.db.students[0].FirstName, 'Ahmad');
  }
});
