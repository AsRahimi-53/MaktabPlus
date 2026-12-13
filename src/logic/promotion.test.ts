import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedDatabase } from '../db/seedData';
import {
  applyYearPromotion,
  computeProjectedClassStats,
  countClassSectionStudents,
  evaluateYearPromotionCandidates,
  findNextHigherClass,
  formatClassSectionLabel,
  repairClassSectionsData,
  suggestNextShamsiYearName,
} from './promotion';

test('formatClassSectionLabel never returns empty parentheses " ()" and falls back cleanly', () => {
  const classes = [{ Id: 'cls-1', Name: 'اوم' }];
  const sections = [{ Id: 'sec-1', Name: 'الف' }];

  assert.equal(formatClassSectionLabel({ ClassId: 'cls-1', SectionId: 'sec-1' }, classes, sections), 'اوم (الف)');
  assert.equal(formatClassSectionLabel({ ClassId: 'cls-1', SectionId: '' }, classes, sections), 'اوم');
  assert.equal(formatClassSectionLabel({ ClassId: '', SectionId: 'sec-1' }, classes, sections), 'الف');
  assert.equal(formatClassSectionLabel({ ClassId: '', SectionId: '' }, classes, sections), '—');
  assert.equal(formatClassSectionLabel(undefined, classes, sections), '—');
});

test('repairClassSectionsData heals empty or dangling ClassId/SectionId when unambiguous', () => {
  const repaired = repairClassSectionsData({
    classes: [{ Id: 'cls-1', Name: 'اوم', Level: 7, IsActive: true }],
    sections: [{ Id: 'sec-1', Name: 'الف', IsActive: true }],
    classSections: [
      {
        Id: 'cs-1',
        SchoolYearId: 'sy-1405',
        ClassId: '',
        SectionId: '',
        Shift: 'Morning',
        SupervisorPersonnelId: '',
        SupervisorStartDate: '1405-01-01',
        Status: 'Active',
        Notes: '',
      },
    ],
  });

  assert.equal(repaired.classSections[0].ClassId, 'cls-1');
  assert.equal(repaired.classSections[0].SectionId, 'sec-1');
  assert.equal(formatClassSectionLabel(repaired.classSections[0], repaired.classes, repaired.sections), 'اوم (الف)');
});

test('suggestNextShamsiYearName handles Eastern and ASCII numerals', () => {
  assert.equal(suggestNextShamsiYearName('۱۴۰۵'), '۱۴۰۶');
  assert.equal(suggestNextShamsiYearName('1405'), '1406');
});

test('countClassSectionStudents counts only valid non-withdrawn enrollments', () => {
  const db = createSeedDatabase();
  assert.equal(countClassSectionStudents(db, 'cs-7a', 'sy-1405'), 3);
  assert.equal(countClassSectionStudents(db, 'cs-8a', 'sy-1405'), 1);

  db.studentEnrollments[0].Status = 'Withdrawn';
  assert.equal(countClassSectionStudents(db, 'cs-7a', 'sy-1405'), 2);
});

test('findNextHigherClass promotes sequential school grades without jumping Hifz Level 1 into Grade 7', () => {
  const db = createSeedDatabase();
  const cls7 = db.classes.find((c) => c.Id === 'cls-7');
  const clsHifz = db.classes.find((c) => c.Id === 'cls-hifz');
  const cls10 = db.classes.find((c) => c.Id === 'cls-10');

  assert.equal(findNextHigherClass(cls7, db.classes)?.Id, 'cls-8');
  assert.equal(findNextHigherClass(clsHifz, db.classes), null);
  assert.equal(findNextHigherClass(cls10, db.classes), null);
});

test('evaluateYearPromotionCandidates recommends promotion for passing/conditional students and computes next-year stats', () => {
  const db = createSeedDatabase();
  // Seed has stu-1 (Pass all 4), stu-2 (Pass all 4), stu-3 (Conditional: 2 failed subjects)
  // Set all 4 subjects of stu-3 to low scores (< 40 combined -> > 3 failed subjects => Fail/Repeat)
  db.grades = db.grades.map((g) =>
    g.StudentId === 'stu-3' ? { ...g, Written: 8, Oral: 0, ClassActivity: 1, Homework: 1, Total: 10, Percentage: 20, Result: 'Fail' } : g,
  );

  const candidates = evaluateYearPromotionCandidates(db, 'sy-1405');
  const stu1 = candidates.find((c) => c.studentId === 'stu-1');
  const stu2 = candidates.find((c) => c.studentId === 'stu-2');
  const stu3 = candidates.find((c) => c.studentId === 'stu-3');
  const stu4 = candidates.find((c) => c.studentId === 'stu-4');

  assert.equal(stu1?.overallResult, 'Pass');
  assert.equal(stu1?.recommendedAction, 'Promote');
  assert.equal(stu1?.targetClassId, 'cls-8');

  assert.equal(stu2?.overallResult, 'Pass');
  assert.equal(stu2?.recommendedAction, 'Promote');
  assert.equal(stu2?.targetClassId, 'cls-8');

  assert.equal(stu3?.overallResult, 'Fail');
  assert.equal(stu3?.recommendedAction, 'Repeat');
  assert.equal(stu3?.targetClassId, 'cls-7');

  assert.equal(stu4?.overallResult, 'Pending');
  assert.equal(stu4?.recommendedAction, 'Pending');

  const decisions = candidates.map((c) => ({
    studentId: c.studentId,
    sourceClassSectionId: c.currentClassSectionId,
    sourceSectionId: c.currentSectionId,
    action: c.recommendedAction,
    targetClassId: c.targetClassId,
    targetSectionId: c.targetSectionId,
  }));

  const stats = computeProjectedClassStats(decisions, db);
  const grade8A = stats.find((s) => s.classId === 'cls-8' && s.sectionId === 'sec-a');
  const grade7A = stats.find((s) => s.classId === 'cls-7' && s.sectionId === 'sec-a');
  assert.equal(grade8A?.promotedInCount, 2);
  assert.equal(grade8A?.totalCount, 2);
  assert.equal(grade7A?.repeatedCount, 1);
  assert.equal(grade7A?.totalCount, 1);
});

test('applyYearPromotion creates next school year 1406, target ClassSections, and automatic student counts', () => {
  const db = createSeedDatabase();
  db.grades = db.grades.map((g) =>
    g.StudentId === 'stu-3' ? { ...g, Written: 8, Oral: 0, ClassActivity: 1, Homework: 1, Total: 10, Percentage: 20, Result: 'Fail' } : g,
  );
  const candidates = evaluateYearPromotionCandidates(db, 'sy-1405');
  const decisions = candidates.map((c) => ({
    studentId: c.studentId,
    sourceClassSectionId: c.currentClassSectionId,
    sourceSectionId: c.currentSectionId,
    action: c.recommendedAction,
    targetClassId: c.targetClassId,
    targetSectionId: c.targetSectionId,
  }));

  let seq = 1;
  const result = applyYearPromotion(db, {
    sourceYearId: 'sy-1405',
    decisions,
    promotionDate: '1405-12-20',
    activateTargetYear: false,
    idFactory: (p) => `${p}-test-${seq++}`,
  });

  assert.equal(result.targetYear.YearName, '۱۴۰۶');
  assert.equal(result.promotedCount, 2);
  assert.equal(result.repeatedCount, 1);
  assert.ok(result.nextDb.schoolYears.some((y) => y.Id === result.targetYear.Id));

  const nextGrade8Cs = result.nextDb.classSections.find(
    (cs) => cs.SchoolYearId === result.targetYear.Id && cs.ClassId === 'cls-8' && cs.SectionId === 'sec-a',
  );
  assert.ok(nextGrade8Cs);
  assert.equal(countClassSectionStudents(result.nextDb, nextGrade8Cs.Id, result.targetYear.Id), 2);

  const nextGrade7Cs = result.nextDb.classSections.find(
    (cs) => cs.SchoolYearId === result.targetYear.Id && cs.ClassId === 'cls-7' && cs.SectionId === 'sec-a',
  );
  assert.ok(nextGrade7Cs);
  assert.equal(countClassSectionStudents(result.nextDb, nextGrade7Cs.Id, result.targetYear.Id), 1);

  // Source enrollments marked Promoted / Repeated
  const stu1SrcEnr = result.nextDb.studentEnrollments.find(
    (e) => e.StudentId === 'stu-1' && e.SchoolYearId === 'sy-1405',
  );
  assert.equal(stu1SrcEnr?.Status, 'Promoted');
  const stu3SrcEnr = result.nextDb.studentEnrollments.find(
    (e) => e.StudentId === 'stu-3' && e.SchoolYearId === 'sy-1405',
  );
  assert.equal(stu3SrcEnr?.Status, 'Repeated');
});
