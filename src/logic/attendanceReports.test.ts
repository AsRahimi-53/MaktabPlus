import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedDatabase } from '../db/seedData';
import {
  buildAttendanceQualityReport,
  buildDailyClassAttendanceReport,
} from './attendanceReports';

test('buildDailyClassAttendanceReport separates Present and Absent students per class for single day (school-wide & single-class)', () => {
  const db = createSeedDatabase();

  // School-wide for 1405-08-15 (seed data has 5 students across cs-7a, cs-8a, cs-hifz-a)
  const schoolWideDay = buildDailyClassAttendanceReport(db, 'sy-1405', {
    scope: 'ALL',
    period: 'day',
    selectedDate: '1405-08-15',
  });

  assert.equal(schoolWideDay.daySections.length, 1);
  const day = schoolWideDay.daySections[0];
  assert.equal(day.date, '1405-08-15');
  assert.equal(day.classes.length, 3);
  assert.equal(day.totals.totalEnrolled, 5);
  assert.equal(day.totals.markedCount, 5);
  assert.equal(day.totals.absentCount, 4);
  assert.equal(day.totals.lateCount, 1);

  const cs7a = day.classes.find((c) => c.classSectionId === 'cs-7a')!;
  assert.equal(cs7a.totalEnrolled, 3);
  assert.equal(cs7a.absentStudents.length, 2);
  assert.equal(cs7a.otherStudents.length, 1); // stu-1 is Late on 1405-08-15

  // Single-class filter for cs-8a
  const singleClassDay = buildDailyClassAttendanceReport(db, 'sy-1405', {
    scope: 'CLASS',
    classSectionId: 'cs-8a',
    period: 'day',
    selectedDate: '1405-08-01',
  });
  assert.equal(singleClassDay.daySections[0].classes.length, 1);
  assert.equal(singleClassDay.daySections[0].classes[0].classSectionId, 'cs-8a');
  assert.equal(singleClassDay.daySections[0].classes[0].presentStudents.length, 1);
});

test('buildDailyClassAttendanceReport supports dayByDay (with optional month filter) and cumulative all mode', () => {
  const db = createSeedDatabase();

  // Day-by-day across all recorded days in 1405-08
  const dayByDay = buildDailyClassAttendanceReport(db, 'sy-1405', {
    scope: 'ALL',
    period: 'dayByDay',
    selectedDate: '1405-08-15',
    monthFilter: '1405-08',
  });
  assert.equal(dayByDay.daySections.length, 15);
  assert.equal(dayByDay.daySections[0].date, '1405-08-01');
  assert.equal(dayByDay.daySections[14].date, '1405-08-15');
  assert.equal(dayByDay.totals.daysCount, 15);
  assert.equal(dayByDay.totals.presentCount, 46);
  assert.equal(dayByDay.totals.absentCount, 21);

  // Month filter excluding other months returns 0 daySections
  const emptyMonth = buildDailyClassAttendanceReport(db, 'sy-1405', {
    scope: 'ALL',
    period: 'dayByDay',
    selectedDate: '1405-09-01',
    monthFilter: '1405-09',
  });
  assert.equal(emptyMonth.daySections.length, 0);

  // Cumulative "all" mode groups every student by class with absent/present counts & dates
  const cumulative = buildDailyClassAttendanceReport(db, 'sy-1405', {
    scope: 'ALL',
    period: 'all',
    selectedDate: '1405-08-15',
  });
  assert.equal(cumulative.cumulativeClasses.length, 3);
  const c7a = cumulative.cumulativeClasses.find((c) => c.classSectionId === 'cs-7a')!;
  const stu3 = c7a.rows.find((r) => r.studentId === 'stu-3')!;
  assert.equal(stu3.absentDays, 13);
  assert.equal(stu3.presentDays, 2);
  assert.equal(stu3.isMahroom, true);
  assert.equal(stu3.absentDates.length, 13);
});

test('buildAttendanceQualityReport evaluates students by day, month, and full year with quality tiers & Mahroom limit', () => {
  const db = createSeedDatabase();

  // Full Year report
  const yearReport = buildAttendanceQualityReport(db, 'sy-1405', {
    periodType: 'year',
    scope: 'ALL',
    selectedDate: '1405-08-15',
  });
  assert.equal(yearReport.totals.totalStudents, 5);
  assert.equal(yearReport.totals.mahroomCount, 1); // stu-3 has 13 absences > limit 12
  assert.equal(yearReport.totals.warningCount, 1); // stu-5 has 66.67% < 75%
  assert.equal(yearReport.totals.excellentCount, 2); // stu-1 (100%) and stu-4 (93.33%)
  assert.equal(yearReport.totals.goodCount, 1); // stu-2 (86.67%)

  // Month report (1405-08 has all seed records)
  const monthReport = buildAttendanceQualityReport(db, 'sy-1405', {
    periodType: 'month',
    scope: 'CLASS',
    classSectionId: 'cs-7a',
    selectedDate: '1405-08-15',
    selectedMonth: '1405-08',
  });
  assert.equal(monthReport.classSummaries.length, 1);
  assert.equal(monthReport.classSummaries[0].totalStudents, 3);
  assert.equal(monthReport.classSummaries[0].mahroomCount, 1);
  assert.equal(monthReport.classSummaries[0].excellentCount, 1);
  assert.equal(monthReport.classSummaries[0].goodCount, 1);

  // Day report (1405-08-15): unmarked month vs marked day
  const dayReport = buildAttendanceQualityReport(db, 'sy-1405', {
    periodType: 'day',
    scope: 'ALL',
    selectedDate: '1405-08-15',
  });
  assert.equal(dayReport.totals.totalMarks, 5);
  assert.equal(dayReport.totals.absentMarks, 4);

  // Unmarked future day puts everyone in NoData
  const emptyDay = buildAttendanceQualityReport(db, 'sy-1405', {
    periodType: 'day',
    scope: 'ALL',
    selectedDate: '1405-12-20',
  });
  assert.equal(emptyDay.totals.noDataCount, 5);
  assert.equal(emptyDay.totals.totalMarks, 0);
});

test('attendance reports respect allowedClassSectionIds and ignore withdrawn or deleted students', () => {
  const db = createSeedDatabase();
  db.studentEnrollments[0].Status = 'Withdrawn'; // withdraw stu-1

  const restricted = buildDailyClassAttendanceReport(db, 'sy-1405', {
    scope: 'ALL',
    allowedClassSectionIds: ['cs-8a'],
    period: 'all',
    selectedDate: '1405-08-15',
  });
  assert.equal(restricted.cumulativeClasses.length, 1);
  assert.equal(restricted.cumulativeClasses[0].classSectionId, 'cs-8a');

  const qualityRestricted = buildAttendanceQualityReport(db, 'sy-1405', {
    periodType: 'year',
    scope: 'ALL',
    allowedClassSectionIds: ['cs-7a'],
    selectedDate: '1405-08-15',
  });
  // stu-1 was withdrawn, so cs-7a has 2 active students
  assert.equal(qualityRestricted.totals.totalStudents, 2);
});
