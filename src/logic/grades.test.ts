import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedDatabase } from '../db/seedData';
import {
  applySubjectGradesBatch,
  buildClassFinalResults,
  buildStudentAcademicDossier,
  calculateGradeMetrics,
  computeExamAnalytics,
  createGradeChangeRecord,
  evaluateCombinedStudentVerdict,
  evaluateCombinedSubject,
  evaluateStudentOverallResult,
  getExamComponentRule,
} from './grades';

test('Midterm written-only rule enforces 36/0/2/2 = 40 max and >=16 Pass / <16 Fail', () => {
  const rule = getExamComponentRule('Midterm', false);
  assert.equal(rule.WrittenMax, 36);
  assert.equal(rule.OralMax, 0);
  assert.equal(rule.ActivityMax, 2);
  assert.equal(rule.HomeworkMax, 2);
  assert.equal(rule.TotalMax, 40);

  // Exceeding values are clamped and oral is forced to 0
  const maxRes = calculateGradeMetrics(
    { written: 45, oral: 12, classActivity: 5, homework: 5 },
    rule,
  );
  assert.equal(maxRes.total, 40);
  assert.equal(maxRes.percentage, 100);
  assert.equal(maxRes.result, 'Pass');

  // Exact boundary 16 -> Pass
  const passBoundary = calculateGradeMetrics(
    { written: 14, oral: 0, classActivity: 1, homework: 1 },
    rule,
  );
  assert.equal(passBoundary.total, 16);
  assert.equal(passBoundary.result, 'Pass');

  // Below 16 -> Fail (never Conditional in Midterm)
  const failBelow = calculateGradeMetrics(
    { written: 13.5, oral: 0, classActivity: 1, homework: 1 },
    rule,
  );
  assert.equal(failBelow.total, 15.5);
  assert.equal(failBelow.result, 'Fail');
});

test('Midterm with-oral rule enforces 24/12/2/2 = 40 max', () => {
  const rule = getExamComponentRule('Midterm', true);
  assert.equal(rule.WrittenMax, 24);
  assert.equal(rule.OralMax, 12);
  assert.equal(rule.ActivityMax, 2);
  assert.equal(rule.HomeworkMax, 2);
  assert.equal(rule.TotalMax, 40);

  const res = calculateGradeMetrics(
    { written: 24, oral: 12, classActivity: 2, homework: 2 },
    rule,
  );
  assert.equal(res.total, 40);
  assert.equal(res.result, 'Pass');
});

test('Final rules enforce 54/0/3/3 = 60 (written-only) and 36/18/3/3 = 60 (with oral)', () => {
  const writtenOnly = getExamComponentRule('Final', false);
  assert.equal(writtenOnly.WrittenMax, 54);
  assert.equal(writtenOnly.OralMax, 0);
  assert.equal(writtenOnly.ActivityMax, 3);
  assert.equal(writtenOnly.HomeworkMax, 3);
  assert.equal(writtenOnly.TotalMax, 60);

  const clampedWritten = calculateGradeMetrics(
    { written: 70, oral: 10, classActivity: 5, homework: 5 },
    writtenOnly,
  );
  assert.equal(clampedWritten.total, 60);

  const withOral = getExamComponentRule('Final', true);
  assert.equal(withOral.WrittenMax, 36);
  assert.equal(withOral.OralMax, 18);
  assert.equal(withOral.ActivityMax, 3);
  assert.equal(withOral.HomeworkMax, 3);
  assert.equal(withOral.TotalMax, 60);

  const clampedOral = calculateGradeMetrics(
    { written: 40, oral: 20, classActivity: 4, homework: 4 },
    withOral,
  );
  assert.equal(clampedOral.total, 60);
});

test('Combined subject evaluation sums Midterm (40) + Final (60) = 100 and passes at >= 40', () => {
  assert.deepEqual(evaluateCombinedSubject(16, 24, true, true), {
    combinedTotal: 40,
    status: 'Pass',
  });
  assert.deepEqual(evaluateCombinedSubject(15, 24, true, true), {
    combinedTotal: 39,
    status: 'Fail',
  });
  assert.deepEqual(evaluateCombinedSubject(0, 0, false, false), {
    combinedTotal: 0,
    status: 'Pending',
  });
});

test('Combined student verdict applies 0=Pass, 1-3=Conditional, >3=Repeat rules', () => {
  const makeSub = (combinedTotal: number) => ({
    combinedTotal,
    hasMidterm: true,
    hasFinal: true,
  });

  // 0 subjects < 40 -> Pass
  assert.equal(
    evaluateCombinedStudentVerdict([makeSub(40), makeSub(85), makeSub(72), makeSub(60)]).verdict,
    'Pass',
  );

  // 1 subject < 40 -> Conditional
  assert.equal(
    evaluateCombinedStudentVerdict([makeSub(39), makeSub(85), makeSub(72), makeSub(60)]).verdict,
    'Conditional',
  );

  // 3 subjects < 40 -> Conditional
  assert.equal(
    evaluateCombinedStudentVerdict([makeSub(35), makeSub(25), makeSub(39), makeSub(60)]).verdict,
    'Conditional',
  );

  // 4 subjects (> 3) < 40 -> Repeat
  assert.equal(
    evaluateCombinedStudentVerdict([makeSub(35), makeSub(25), makeSub(39), makeSub(30)]).verdict,
    'Repeat',
  );

  // No graded subjects -> Pending
  assert.equal(evaluateCombinedStudentVerdict([]).verdict, 'Pending');
});

test('buildClassFinalResults computes combined Midterm+Final matrix on seed database', () => {
  const db = createSeedDatabase();
  const res = buildClassFinalResults(db, 'sy-1405', 'cs-7a');
  assert.equal(res.subjects.length, 4);
  assert.equal(res.rows.length, 3);

  const stu1 = res.rows.find((r) => r.studentId === 'stu-1');
  const stu2 = res.rows.find((r) => r.studentId === 'stu-2');
  const stu3 = res.rows.find((r) => r.studentId === 'stu-3');

  assert.equal(stu1?.verdict, 'Pass');
  assert.equal(stu1?.failedSubjectCount, 0);
  assert.equal(stu2?.verdict, 'Pass');
  assert.equal(stu2?.failedSubjectCount, 0);
  assert.equal(stu3?.verdict, 'Conditional');
  assert.equal(stu3?.failedSubjectCount, 2);
});

test('evaluateStudentOverallResult respects AllowedFailedSubjects and createGradeChangeRecord tracks deltas', () => {
  const rule = getExamComponentRule('Final', false);
  assert.equal(
    evaluateStudentOverallResult(
      [{ Result: 'Pass' }, { Result: 'Fail' }, { Result: 'Fail' }, { Result: 'Fail' }],
      rule,
    ),
    'Fail',
  );
  assert.equal(
    createGradeChangeRecord({
      id: 'gc1',
      gradeId: 'g1',
      oldValue: 30,
      newValue: 30,
      reason: 'none',
      changedBy: 'u1',
      changedAt: '1405-01-01',
    }),
    null,
  );
  const rec = createGradeChangeRecord({
    id: 'gc2',
    gradeId: 'g1',
    oldValue: 30,
    newValue: 35,
    reason: 'Recounted',
    changedBy: 'u1',
    changedAt: '1405-01-01',
  });
  assert.ok(rec);
  assert.equal(rec.NewValue, 35);
});

test('applySubjectGradesBatch saves clamped student scores, creates ExamSubject if missing, and logs changes', () => {
  const db = createSeedDatabase();
  let seq = 1;
  const idFactory = (prefix: string) => `${prefix}-test-${seq++}`;

  // Save Midterm scores for Grade 8 (cs-8a) on Math (written-only: 36/0/2/2 = 40)
  const res = applySubjectGradesBatch(db, {
    schoolYearId: 'sy-1405',
    examType: 'Midterm',
    classSectionId: 'cs-8a',
    subjectId: 'sub-math',
    hasOral: false,
    studentDrafts: {
      'stu-4': { Written: 50, Oral: 10, ClassActivity: 2, Homework: 2 }, // Clamped to 36 + 0 + 2 + 2 = 40
    },
    changedBy: 'admin',
    nowIso: '1405-08-26T10:00:00',
    todayIso: '1405-08-26',
    idFactory,
  });

  assert.equal(res.savedCount, 1);
  const savedGrade = res.nextDb.grades.find(
    (g) => g.ExamSubjectId === res.examSubjectId && g.StudentId === 'stu-4',
  );
  assert.ok(savedGrade);
  assert.equal(savedGrade.Written, 36);
  assert.equal(savedGrade.Oral, 0);
  assert.equal(savedGrade.Total, 40);
  assert.equal(savedGrade.Result, 'Pass');

  // Re-save with an updated score -> updates existing Grade and adds GradeChange log
  const res2 = applySubjectGradesBatch(res.nextDb, {
    schoolYearId: 'sy-1405',
    examType: 'Midterm',
    classSectionId: 'cs-8a',
    subjectId: 'sub-math',
    hasOral: false,
    studentDrafts: {
      'stu-4': { Written: 12, Oral: 0, ClassActivity: 1, Homework: 1 }, // Total = 14 < 16 -> Fail
    },
    changedBy: 'admin',
    nowIso: '1405-08-26T10:05:00',
    todayIso: '1405-08-26',
    idFactory,
  });

  const updatedGrade = res2.nextDb.grades.find(
    (g) => g.ExamSubjectId === res2.examSubjectId && g.StudentId === 'stu-4',
  );
  assert.equal(updatedGrade?.Total, 14);
  assert.equal(updatedGrade?.Result, 'Fail');
  assert.equal(res2.nextDb.gradeChanges[0]?.OldValue, 40);
  assert.equal(res2.nextDb.gradeChanges[0]?.NewValue, 14);
});

test('computeExamAnalytics separates Midterm (40), Final (60), and Combined (100) accurately on seed DB', () => {
  const db = createSeedDatabase();
  const summary = computeExamAnalytics(db, 'sy-1405');

  assert.equal(summary.totals.enrolledStudents, 5);

  // Midterm (40): 324 / 480 = 67.5%, 10 pass (>=16), 2 fail (<16) across 12 subject entries
  assert.equal(summary.totals.midterm.studentsGraded, 3);
  assert.equal(summary.totals.midterm.studentsPass, 2);
  assert.equal(summary.totals.midterm.studentsFail, 1);
  assert.equal(summary.totals.midterm.subjectEntries, 12);
  assert.equal(summary.totals.midterm.subjectPass, 10);
  assert.equal(summary.totals.midterm.subjectFail, 2);
  assert.equal(summary.totals.midterm.avgPct, 67.5);

  // Final (60): 477 / 720 = 66.3% across 12 subject entries
  assert.equal(summary.totals.final.studentsGraded, 3);
  assert.equal(summary.totals.final.subjectEntries, 12);
  assert.equal(summary.totals.final.avgPct, 66.3);

  // Combined (100): 801 / 1200 = 66.8%, 2 Pass, 1 Conditional, 0 Repeat, 2 Pending (cs-8a & cs-hifz)
  assert.equal(summary.totals.combined.studentsEvaluated, 3);
  assert.equal(summary.totals.combined.pass, 2);
  assert.equal(summary.totals.combined.conditional, 1);
  assert.equal(summary.totals.combined.repeat, 0);
  assert.equal(summary.totals.combined.pending, 2);
  assert.equal(summary.totals.combined.avgPct, 66.8);

  const cs7a = summary.classStats.find((c) => c.classSectionId === 'cs-7a');
  assert.ok(cs7a);
  assert.equal(cs7a.midterm.totalMarks, 324);
  assert.equal(cs7a.midterm.maxMarks, 480);
  assert.equal(cs7a.midterm.avgPct, 67.5);
  assert.equal(cs7a.final.totalMarks, 477);
  assert.equal(cs7a.final.maxMarks, 720);
  assert.equal(cs7a.final.avgPct, 66.3);
  assert.equal(cs7a.combined.avgPct, 66.8);

  const cs8a = summary.classStats.find((c) => c.classSectionId === 'cs-8a');
  assert.equal(cs8a?.midterm.subjectEntries, 0);
  assert.equal(cs8a?.final.subjectEntries, 0);
  assert.equal(cs8a?.combined.pending, 1);

  assert.ok(summary.subjectStats.length >= 4);
});

test('buildStudentAcademicDossier connects student exams, report card, grades, and attendance accurately', () => {
  const db = createSeedDatabase();

  const stu1 = buildStudentAcademicDossier(db, 'stu-1', 'sy-1405');
  assert.equal(stu1.classSectionId, 'cs-7a');
  assert.ok(stu1.className.includes('اووم'));
  assert.ok(stu1.reportCard);
  assert.equal(stu1.reportCard?.verdict, 'Pass');
  assert.equal(stu1.reportCard?.failedSubjectCount, 0);
  assert.equal(stu1.exams.length, 2);
  assert.equal(stu1.allGrades.length, 8);
  assert.ok(stu1.exams.every((e) => e.gradedCount === 4 && e.subjectsCount === 4));
  assert.equal(stu1.attendance.presentDays + stu1.attendance.absentDays + stu1.attendance.lateDays + stu1.attendance.sickDays + stu1.attendance.excusedDays, stu1.attendance.totalDays);

  const stu3 = buildStudentAcademicDossier(db, 'stu-3', 'sy-1405');
  assert.equal(stu3.reportCard?.verdict, 'Conditional');
  assert.equal(stu3.reportCard?.failedSubjectCount, 2);
  assert.equal(stu3.exams.length, 2);
  assert.equal(stu3.allGrades.length, 8);
  assert.equal(stu3.evaluations.totalRecords, 0);

  const dbWithEval = {
    ...db,
    studentEvaluations: [
      {
        Id: 'ev-1',
        SchoolYearId: 'sy-1405',
        ClassSectionId: 'cs-7a',
        SubjectId: 'sub-math',
        StudentId: 'stu-1',
        Date: '1405-03-10',
        Title: 'ورځنۍ ارزونه',
        AssessmentScore: 1,
        AssessmentMax: 1,
        ClassActivityScore: 1,
        ClassActivityMax: 1,
        HomeworkScore: 1,
        HomeworkMax: 1,
        TotalScore: 3,
        MaxTotalScore: 3,
        Notes: '',
        RecordedByUserId: 'usr-1',
        RecordedByName: 'admin',
        SubmittedAt: '1405-03-10T09:00:00',
        IsLocked: true,
      },
    ],
  };
  const stu1WithEval = buildStudentAcademicDossier(dbWithEval, 'stu-1', 'sy-1405');
  assert.equal(stu1WithEval.evaluations.totalRecords, 1);
  assert.equal(stu1WithEval.evaluations.grandTotal, 3);
  assert.equal(stu1WithEval.evaluations.grandMax, 3);
  assert.equal(stu1WithEval.evaluations.averagePercentage, 100);
});
