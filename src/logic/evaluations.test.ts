import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedDatabase } from '../db/seedData';
import { resolveEffectiveUserAccess } from './permissions';
import {
  applyEvaluationChecklistBatch,
  applyStudentEvaluationsBatch,
  buildEvaluationChecklistReport,
  buildStudentEvaluationSummary,
  canUserModifyEvaluationRecord,
  computeEvaluationTotals,
  deleteStudentEvaluationByManager,
  getEvaluationChecklistCounts,
  updateStudentEvaluationByManager,
} from './evaluations';

test('getEvaluationChecklistCounts translates tick-marks and legacy positive scores cleanly', () => {
  const counts = getEvaluationChecklistCounts({
    AssessmentScore: 1,
    ClassActivityScore: 0,
    HomeworkScore: 1,
  });
  assert.equal(counts.assessmentDone, true);
  assert.equal(counts.classActivityDone, false);
  assert.equal(counts.homeworkDone, true);
  assert.equal(counts.checksDone, 2);
  assert.equal(counts.maxChecks, 3);
  assert.equal(counts.percentage, 66.7);

  const totals = computeEvaluationTotals({
    assessmentScore: 1,
    classActivityScore: 1,
    homeworkScore: 0,
  });
  assert.equal(totals.totalScore, 2);
  assert.equal(totals.maxTotalScore, 3);
});

test('teachers submit checklist ticks which lock immediately; only manager can edit or delete locked checklist records', () => {
  const baseDb = createSeedDatabase();
  const teacher = {
    Id: 'usr-teacher',
    Username: 'teacher_ali',
    PasswordHash: '1234',
    RoleId: 'role-teacher',
    PersonnelId: 'per-1',
    IsActive: true,
    LastLogin: '1405-01-01T08:00:00',
  };
  const admin = baseDb.users[0];

  const teacherAccess = resolveEffectiveUserAccess(teacher, baseDb.roles);
  const adminAccess = resolveEffectiveUserAccess(admin, baseDb.roles);
  assert.equal(teacherAccess.isFullAdmin, false);
  assert.equal(adminAccess.isFullAdmin, true);

  let seq = 1;
  const idFactory = (p: string) => `${p}-${seq++}`;

  const batch1 = applyEvaluationChecklistBatch(baseDb, {
    schoolYearId: 'sy-1405',
    classSectionId: 'cs-7a',
    subjectId: 'sub-math',
    date: '1405-03-10',
    title: 'لومړۍ اونیزه ارزونه',
    studentDrafts: {
      'stu-1': {
        assessmentDone: true,
        classActivityDone: true,
        homeworkDone: false,
        notes: 'فعاله ونډه',
      },
      'stu-2': {
        assessmentDone: false,
        classActivityDone: false,
        homeworkDone: true,
      },
    },
    recordedByUserId: teacher.Id,
    recordedByName: teacher.Username,
    submittedAt: '1405-03-10T10:00:00',
    isManager: teacherAccess.isFullAdmin,
    idFactory,
  });

  assert.equal(batch1.createdCount, 2);
  assert.equal(batch1.skippedLockedCount, 0);

  const savedStu1 = (batch1.nextDb.studentEvaluations || []).find((r) => r.StudentId === 'stu-1');
  assert.ok(savedStu1);
  assert.equal(savedStu1.IsLocked, true);
  assert.equal(savedStu1.TotalScore, 2);
  assert.equal(savedStu1.MaxTotalScore, 3);
  assert.equal(canUserModifyEvaluationRecord(teacherAccess, savedStu1), false);
  assert.equal(canUserModifyEvaluationRecord(adminAccess, savedStu1), true);

  // Teacher cannot overwrite locked row
  const batch2ByTeacher = applyEvaluationChecklistBatch(batch1.nextDb, {
    schoolYearId: 'sy-1405',
    classSectionId: 'cs-7a',
    subjectId: 'sub-math',
    date: '1405-03-10',
    title: 'لومړۍ اونیزه ارزونه',
    studentDrafts: {
      'stu-1': { assessmentDone: false, classActivityDone: false, homeworkDone: false },
    },
    recordedByUserId: teacher.Id,
    recordedByName: teacher.Username,
    submittedAt: '1405-03-10T10:05:00',
    isManager: teacherAccess.isFullAdmin,
    idFactory,
  });
  assert.equal(batch2ByTeacher.skippedLockedCount, 1);
  assert.equal(
    (batch2ByTeacher.nextDb.studentEvaluations || []).find((r) => r.Id === savedStu1.Id)?.TotalScore,
    2,
  );

  // Teacher edit/delete rejected
  assert.deepEqual(
    updateStudentEvaluationByManager(batch1.nextDb, {
      recordId: savedStu1.Id,
      isManager: teacherAccess.isFullAdmin,
      managerName: teacher.Username,
      updatedAt: '1405-03-10T10:06:00',
      patch: { assessmentDone: true, classActivityDone: true, homeworkDone: true },
    }),
    { ok: false, reason: 'managerOnly' },
  );
  assert.deepEqual(
    deleteStudentEvaluationByManager(batch1.nextDb, {
      recordId: savedStu1.Id,
      isManager: teacherAccess.isFullAdmin,
    }),
    { ok: false, reason: 'managerOnly' },
  );

  // Manager CAN toggle ticks and delete
  const managerEdit = updateStudentEvaluationByManager(batch1.nextDb, {
    recordId: savedStu1.Id,
    isManager: adminAccess.isFullAdmin,
    managerName: admin.Username,
    updatedAt: '1405-03-10T11:00:00',
    patch: {
      assessmentDone: true,
      classActivityDone: true,
      homeworkDone: true,
      notes: 'تصحیح د مدیر لخوا',
    },
  });
  assert.equal(managerEdit.ok, true);
  if (managerEdit.ok) {
    assert.equal(managerEdit.updated.TotalScore, 3);
    assert.equal(managerEdit.updated.MaxTotalScore, 3);
    assert.equal(managerEdit.updated.UpdatedByManagerName, admin.Username);

    const delRes = deleteStudentEvaluationByManager(managerEdit.nextDb, {
      recordId: savedStu1.Id,
      isManager: adminAccess.isFullAdmin,
    });
    assert.equal(delRes.ok, true);
    if (delRes.ok) {
      assert.equal(
        (delRes.nextDb.studentEvaluations || []).some((r) => r.Id === savedStu1.Id),
        false,
      );
    }
  }
});

test('buildStudentEvaluationSummary counts tick marks per subject and overall percentage', () => {
  const baseDb = createSeedDatabase();
  let seq = 1;
  const idFactory = (p: string) => `${p}-sum-${seq++}`;

  const b1 = applyStudentEvaluationsBatch(baseDb, {
    schoolYearId: 'sy-1405',
    classSectionId: 'cs-7a',
    subjectId: 'sub-math',
    date: '1405-03-01',
    title: 'ورځنۍ ارزونه ۱',
    studentDrafts: {
      'stu-1': { assessmentDone: true, classActivityDone: true, homeworkDone: false },
    },
    recordedByUserId: 'usr-1',
    recordedByName: 'admin',
    submittedAt: '1405-03-01T09:00:00',
    isManager: true,
    idFactory,
  });

  const b2 = applyStudentEvaluationsBatch(b1.nextDb, {
    schoolYearId: 'sy-1405',
    classSectionId: 'cs-7a',
    subjectId: 'sub-pashto',
    date: '1405-03-05',
    title: 'ورځنۍ ارزونه ۲',
    studentDrafts: {
      'stu-1': { assessmentDone: true, classActivityDone: true, homeworkDone: true },
    },
    recordedByUserId: 'usr-1',
    recordedByName: 'admin',
    submittedAt: '1405-03-05T09:00:00',
    isManager: true,
    idFactory,
  });

  const summary = buildStudentEvaluationSummary(b2.nextDb, 'stu-1', 'sy-1405');
  assert.equal(summary.totalRecords, 2);
  assert.equal(summary.assessmentSum, 2);
  assert.equal(summary.classActivitySum, 2);
  assert.equal(summary.homeworkSum, 1);
  assert.equal(summary.grandTotal, 5);
  assert.equal(summary.grandMax, 6);
  assert.equal(summary.averagePercentage, 83.3);
  assert.equal(summary.bySubject.length, 2);
});

test('buildEvaluationChecklistReport aggregates Monthly & Annual sessions, tick counts, and averages by class and subject', () => {
  const baseDb = createSeedDatabase();
  let seq = 1;
  const idFactory = (p: string) => `${p}-rep-${seq++}`;

  // Month 1405-03, Session 1 (cs-7a, sub-math)
  const s1 = applyEvaluationChecklistBatch(baseDb, {
    schoolYearId: 'sy-1405',
    classSectionId: 'cs-7a',
    subjectId: 'sub-math',
    date: '1405-03-05',
    title: 'چک‌لیست ۱',
    studentDrafts: {
      'stu-1': { assessmentDone: true, classActivityDone: true, homeworkDone: true }, // 3/3
      'stu-2': { assessmentDone: true, classActivityDone: false, homeworkDone: false }, // 1/3
    },
    recordedByUserId: 'usr-1',
    recordedByName: 'admin',
    submittedAt: '1405-03-05T08:00:00',
    isManager: true,
    idFactory,
  });

  // Month 1405-03, Session 2 (cs-7a, sub-math)
  const s2 = applyEvaluationChecklistBatch(s1.nextDb, {
    schoolYearId: 'sy-1405',
    classSectionId: 'cs-7a',
    subjectId: 'sub-math',
    date: '1405-03-12',
    title: 'چک‌لیست ۲',
    studentDrafts: {
      'stu-1': { assessmentDone: true, classActivityDone: false, homeworkDone: true }, // 2/3
      'stu-2': { assessmentDone: false, classActivityDone: true, homeworkDone: false }, // 1/3
    },
    recordedByUserId: 'usr-1',
    recordedByName: 'admin',
    submittedAt: '1405-03-12T08:00:00',
    isManager: true,
    idFactory,
  });

  // Month 1405-04, Session 3 (cs-7a, sub-math)
  const s3 = applyEvaluationChecklistBatch(s2.nextDb, {
    schoolYearId: 'sy-1405',
    classSectionId: 'cs-7a',
    subjectId: 'sub-math',
    date: '1405-04-02',
    title: 'چک‌لیست ۳',
    studentDrafts: {
      'stu-1': { assessmentDone: true, classActivityDone: true, homeworkDone: true }, // 3/3
      'stu-2': { assessmentDone: false, classActivityDone: false, homeworkDone: false }, // 0/3
    },
    recordedByUserId: 'usr-1',
    recordedByName: 'admin',
    submittedAt: '1405-04-02T08:00:00',
    isManager: true,
    idFactory,
  });

  // Monthly report for 1405-03 (cs-7a, sub-math) -> 2 sessions
  const monthly = buildEvaluationChecklistReport(s3.nextDb, 'sy-1405', {
    period: 'month',
    monthPrefix: '1405-03',
    classSectionId: 'cs-7a',
    subjectId: 'sub-math',
  });
  assert.equal(monthly.sessionsSelected, 2);
  assert.equal(monthly.totalAssessmentsDone, 3);
  assert.equal(monthly.totalActivitiesDone, 2);
  assert.equal(monthly.totalHomeworkDone, 2);
  assert.equal(monthly.totalTicks, 7);

  const mStu1 = monthly.studentRows.find((r) => r.studentId === 'stu-1');
  assert.ok(mStu1);
  assert.equal(mStu1.sessionsCount, 2);
  assert.equal(mStu1.assessmentsDone, 2);
  assert.equal(mStu1.activitiesDone, 1);
  assert.equal(mStu1.homeworkDone, 2);
  assert.equal(mStu1.totalTicks, 5);
  assert.equal(mStu1.maxPossibleTicks, 6);
  assert.equal(mStu1.averagePercentage, 83.3);

  const mStu2 = monthly.studentRows.find((r) => r.studentId === 'stu-2');
  assert.ok(mStu2);
  assert.equal(mStu2.sessionsCount, 2);
  assert.equal(mStu2.totalTicks, 2);
  assert.equal(mStu2.averagePercentage, 33.3);

  // Annual report (cs-7a, sub-math) -> 3 sessions across 1405-03 and 1405-04
  const annual = buildEvaluationChecklistReport(s3.nextDb, 'sy-1405', {
    period: 'year',
    classSectionId: 'cs-7a',
    subjectId: 'sub-math',
  });
  assert.equal(annual.sessionsSelected, 3);
  assert.equal(annual.totalAssessmentsDone, 4);
  assert.equal(annual.totalActivitiesDone, 3);
  assert.equal(annual.totalHomeworkDone, 3);
  assert.equal(annual.totalTicks, 10);
  assert.equal(annual.subjectBreakdown.length, 1);
  assert.equal(annual.subjectBreakdown[0].sessionsSelected, 3);
});
