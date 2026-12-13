import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyDatabase } from '../db/emptyDatabase';
import {
  buildContinuousEvalBatch,
  buildDailyBatchId,
  buildPersonnelAttendanceBatch,
  buildStudentAttendanceBatch,
  groupAllStudentAttendanceBatches,
  mergeDailyBatchIntoDatabase,
  mergeDailyBatchesIntoDatabase,
} from './attendanceBatches';

const LICENSE_ID = 'b'.repeat(64);

test('buildDailyBatchId produces deterministic rules-compliant IDs under 128 chars', () => {
  const id1 = buildDailyBatchId(LICENSE_ID, 'student_attendance', 'cs-5-a', '1405-03-10');
  const id2 = buildDailyBatchId(LICENSE_ID, 'student_attendance', 'cs-5-a', '1405-03-10');
  const idOtherClass = buildDailyBatchId(LICENSE_ID, 'student_attendance', 'cs-6-a', '1405-03-10');

  assert.equal(id1, id2);
  assert.notEqual(id1, idOtherClass);
  assert.ok(id1.length <= 128);
  assert.match(id1, /^(sa|pa|ce|bd)_[a-f0-9]{16}_[a-zA-Z0-9_-]+$/);
});

test('buildStudentAttendanceBatch collapses all students in one class/date into 1 grouped document', () => {
  const db = createEmptyDatabase();
  db.studentAttendance = [
    {
      Id: 'satt-1',
      StudentId: 'stu-1',
      SchoolYearId: 'yr-1',
      ClassSectionId: 'cs-1',
      Date: '1405-03-10',
      Status: 'Present',
      Notes: '',
    },
    {
      Id: 'satt-2',
      StudentId: 'stu-2',
      SchoolYearId: 'yr-1',
      ClassSectionId: 'cs-1',
      Date: '1405-03-10',
      Status: 'Absent',
      Notes: 'Sick leave not submitted',
    },
    {
      Id: 'satt-3',
      StudentId: 'stu-3',
      SchoolYearId: 'yr-1',
      ClassSectionId: 'cs-2',
      Date: '1405-03-10',
      Status: 'Present',
      Notes: '',
    },
  ];

  const batch = buildStudentAttendanceBatch({
    db,
    licenseId: LICENSE_ID,
    schoolYearId: 'yr-1',
    classSectionId: 'cs-1',
    date: '1405-03-10',
    updatedBy: 'teacher-ahmad',
    clientUpdatedAt: '2026-11-30T10:00:00.000Z',
  });

  assert.equal(batch.kind, 'student_attendance');
  assert.equal(batch.recordCount, 2);
  assert.deepEqual(Object.keys(batch.entries).sort(), ['stu-1', 'stu-2']);
  assert.equal(batch.entries['stu-2'].status, 'Absent');

  const allBatches = groupAllStudentAttendanceBatches({
    db,
    licenseId: LICENSE_ID,
    updatedBy: 'admin',
    clientUpdatedAt: '2026-11-30T10:00:00.000Z',
  });
  assert.equal(allBatches.length, 2);
});

test('mergeDailyBatchIntoDatabase cleanly merges remote student, personnel, and evaluation batches', () => {
  const db = createEmptyDatabase();
  db.studentAttendance = [
    {
      Id: 'satt-1',
      StudentId: 'stu-1',
      SchoolYearId: 'yr-1',
      ClassSectionId: 'cs-1',
      Date: '1405-03-10',
      Status: 'Present',
      Notes: '',
    },
  ];

  const sourceDb = createEmptyDatabase();
  sourceDb.studentAttendance = [
    {
      Id: 'satt-1',
      StudentId: 'stu-1',
      SchoolYearId: 'yr-1',
      ClassSectionId: 'cs-1',
      Date: '1405-03-10',
      Status: 'Late',
      Notes: 'Arrived 10m late',
    },
    {
      Id: 'satt-2',
      StudentId: 'stu-2',
      SchoolYearId: 'yr-1',
      ClassSectionId: 'cs-1',
      Date: '1405-03-10',
      Status: 'Present',
      Notes: '',
    },
  ];
  sourceDb.personnelAttendance = [
    {
      Id: 'patt-1',
      PersonnelId: 'per-1',
      Date: '1405-03-10',
      Status: 'Present',
      Notes: '',
    },
  ];
  sourceDb.studentEvaluations = [
    {
      Id: 'ev-1',
      SchoolYearId: 'yr-1',
      ClassSectionId: 'cs-1',
      SubjectId: 'sub-1',
      StudentId: 'stu-1',
      Date: '1405-03-10',
      Title: 'Weekly Quiz',
      AssessmentScore: 18,
      AssessmentMax: 20,
      ClassActivityScore: 5,
      ClassActivityMax: 5,
      HomeworkScore: 4,
      HomeworkMax: 5,
      TotalScore: 27,
      MaxTotalScore: 30,
      Notes: 'Great',
      RecordedByUserId: 'usr-1',
      RecordedByName: 'teacher1',
      SubmittedAt: '1405-03-10T09:00:00',
      IsLocked: true,
    },
  ];

  const stuBatch = buildStudentAttendanceBatch({
    db: sourceDb,
    licenseId: LICENSE_ID,
    schoolYearId: 'yr-1',
    classSectionId: 'cs-1',
    date: '1405-03-10',
    updatedBy: 'teacher1',
    clientUpdatedAt: '2026-11-30T10:01:00.000Z',
  });
  const perBatch = buildPersonnelAttendanceBatch({
    db: sourceDb,
    licenseId: LICENSE_ID,
    schoolYearId: 'yr-1',
    date: '1405-03-10',
    updatedBy: 'admin',
    clientUpdatedAt: '2026-11-30T10:02:00.000Z',
  });
  const evalBatch = buildContinuousEvalBatch({
    db: sourceDb,
    licenseId: LICENSE_ID,
    schoolYearId: 'yr-1',
    classSectionId: 'cs-1',
    date: '1405-03-10',
    updatedBy: 'teacher1',
    clientUpdatedAt: '2026-11-30T10:03:00.000Z',
  });

  const merged = mergeDailyBatchesIntoDatabase(db, [evalBatch, perBatch, stuBatch]);
  assert.equal(merged.studentAttendance.length, 2);
  assert.equal(
    merged.studentAttendance.find((a) => a.StudentId === 'stu-1')?.Status,
    'Late',
  );
  assert.equal(merged.personnelAttendance.length, 1);
  assert.equal(merged.studentEvaluations?.length, 1);
  assert.equal(merged.studentEvaluations?.[0].TotalScore, 27);

  // Idempotent re-merge
  const remerged = mergeDailyBatchIntoDatabase(merged, stuBatch);
  assert.equal(remerged.studentAttendance.length, 2);
});
