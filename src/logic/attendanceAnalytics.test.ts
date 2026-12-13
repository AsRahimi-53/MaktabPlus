import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedDatabase } from '../db/seedData';
import {
  computePersonnelAttendanceOverview,
  computeStudentAttendanceOverview,
} from './attendanceAnalytics';

test('computeStudentAttendanceOverview summarizes all 5 statuses, identifies Mahroom students, and ranks Top 5 Most Absent & Most Present', () => {
  const db = createSeedDatabase();
  const overview = computeStudentAttendanceOverview(db, 'sy-1405', {
    selectedDate: '1405-08-15',
  });

  // Overall 5-status breakdown from seedData (75 records)
  assert.equal(overview.overall.totalEntities, 5);
  assert.equal(overview.overall.totalRecords, 75);
  assert.equal(overview.overall.present, 46);
  assert.equal(overview.overall.absent, 21);
  assert.equal(overview.overall.sick, 3);
  assert.equal(overview.overall.excused, 3);
  assert.equal(overview.overall.late, 2);

  // Absent & Mahroom counts
  assert.equal(overview.overall.mahroomCount, 1);
  assert.equal(overview.overall.absentPeopleCount, 4);
  assert.equal(overview.mahroomStudents[0].studentId, 'stu-3');
  assert.equal(overview.mahroomStudents[0].absentDays, 13);
  assert.equal(overview.mahroomStudents[0].isMahroom, true);

  // Top Most Absent order: stu-3 (13) -> stu-5 (5) -> stu-2 (2) -> stu-4 (1)
  assert.deepEqual(
    overview.topMostAbsent.map((s) => s.studentId),
    ['stu-3', 'stu-5', 'stu-2', 'stu-4'],
  );

  // Top 5 Most Present order: stu-1 (14) -> stu-4 (12) -> stu-2 (10) -> stu-5 (8) -> stu-3 (2)
  assert.deepEqual(
    overview.topMostPresent.map((s) => s.studentId),
    ['stu-1', 'stu-4', 'stu-2', 'stu-5', 'stu-3'],
  );

  // Selected day breakdown (1405-08-15)
  assert.equal(overview.dayStats.date, '1405-08-15');
  assert.equal(overview.dayStats.marked, 5);
  assert.equal(overview.dayStats.unmarked, 0);
  assert.equal(overview.dayStats.late, 1);
  assert.equal(overview.dayStats.absent, 4);
});

test('computeStudentAttendanceOverview enforces top-5 cap even with 8+ students and filters by classSectionId', () => {
  const db = createSeedDatabase();
  // Add 3 extra students with varying attendance to cs-7a so total enrolled = 8
  for (let i = 6; i <= 8; i++) {
    const stuId = `stu-${i}`;
    db.students.push({
      ...db.students[0],
      Id: stuId,
      StudentCode: `STU-1405-00${i}`,
      FirstName: `Student ${i}`,
    });
    db.studentEnrollments.push({
      Id: `se-${i}`,
      StudentId: stuId,
      SchoolYearId: 'sy-1405',
      ClassSectionId: 'cs-7a',
      EnrollmentDate: '1405-01-01',
      Status: 'Active',
      Notes: '',
    });
    for (let d = 1; d <= i; d++) {
      db.studentAttendance.push({
        Id: `extra-abs-${i}-${d}`,
        StudentId: stuId,
        SchoolYearId: 'sy-1405',
        ClassSectionId: 'cs-7a',
        Date: `1405-09-${String(d).padStart(2, '0')}`,
        Status: 'Absent',
        Notes: '',
      });
    }
    db.studentAttendance.push({
      Id: `extra-pre-${i}`,
      StudentId: stuId,
      SchoolYearId: 'sy-1405',
      ClassSectionId: 'cs-7a',
      Date: '1405-09-20',
      Status: 'Present',
      Notes: '',
    });
  }

  const schoolWide = computeStudentAttendanceOverview(db, 'sy-1405');
  assert.equal(schoolWide.topMostAbsent.length, 5);
  assert.equal(schoolWide.topMostPresent.length, 5);
  assert.deepEqual(
    schoolWide.topMostAbsent.map((s) => s.studentId),
    ['stu-3', 'stu-8', 'stu-7', 'stu-6', 'stu-5'],
  );

  const only7a = computeStudentAttendanceOverview(db, 'sy-1405', {
    classSectionId: 'cs-7a',
  });
  assert.equal(only7a.overall.totalEntities, 6);
  assert.ok(only7a.allRankings.every((r) => r.classSectionId === 'cs-7a'));
});

test('computePersonnelAttendanceOverview summarizes all 5 statuses and ranks staff attendance', () => {
  const db = createSeedDatabase();
  const overview = computePersonnelAttendanceOverview(db, {
    selectedDate: '1405-08-15',
  });

  assert.equal(overview.overall.totalEntities, 5);
  assert.equal(overview.overall.totalRecords, 25);
  assert.equal(overview.overall.present, 17);
  assert.equal(overview.overall.absent, 3);
  assert.equal(overview.overall.sick, 2);
  assert.equal(overview.overall.excused, 1);
  assert.equal(overview.overall.late, 2);
  assert.equal(overview.topMostAbsent[0].personnelId, 'per-5');
  assert.equal(overview.topMostAbsent[1].personnelId, 'per-4');
  assert.equal(overview.topMostPresent[0].personnelId, 'per-1');
});

test('computeStudentAttendanceOverview ignores orphaned attendance after all students are deleted and starts unmarked days empty', () => {
  const db = createSeedDatabase();

  // New day with no attendance marked must have zero marked/present/absent counts
  const unmarkedDayOverview = computeStudentAttendanceOverview(db, 'sy-1405', {
    selectedDate: '1405-12-25',
  });
  assert.equal(unmarkedDayOverview.dayStats.marked, 0);
  assert.equal(unmarkedDayOverview.dayStats.unmarked, 5);
  assert.equal(unmarkedDayOverview.dayStats.present, 0);
  assert.equal(unmarkedDayOverview.dayStats.absent, 0);
  assert.equal(unmarkedDayOverview.dayStats.sick, 0);
  assert.equal(unmarkedDayOverview.dayStats.excused, 0);
  assert.equal(unmarkedDayOverview.dayStats.late, 0);

  // Simulate deleting all students while stale studentAttendance / enrollments might exist
  db.students = [];
  const afterDeleteAll = computeStudentAttendanceOverview(db, 'sy-1405', {
    selectedDate: '1405-08-15',
  });
  assert.equal(afterDeleteAll.overall.totalEntities, 0);
  assert.equal(afterDeleteAll.overall.totalRecords, 0);
  assert.equal(afterDeleteAll.overall.present, 0);
  assert.equal(afterDeleteAll.overall.absent, 0);
  assert.equal(afterDeleteAll.overall.mahroomCount, 0);
  assert.equal(afterDeleteAll.dayStats.marked, 0);
  assert.equal(afterDeleteAll.dayStats.present, 0);
  assert.equal(afterDeleteAll.dayStats.absent, 0);
  assert.equal(afterDeleteAll.topMostAbsent.length, 0);
  assert.equal(afterDeleteAll.topMostPresent.length, 0);
});

