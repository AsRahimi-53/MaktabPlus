import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditFullTimetable,
  checkTimetableConflicts,
  checkTimetableFeasibility,
  computePeriodScheduleTimes,
  computeTeacherScheduleStats,
  countWeeklySubjectPeriods,
  generateTimetableSchedule,
  getDayPeriodsCount,
} from './timetable';
import type {
  ClassSection,
  ClassSubject,
  Personnel,
  TimetableEntry,
  TimetableSetting,
} from '../types/schema';

const baseSettings: TimetableSetting = {
  Id: 'ts1',
  SchoolYearId: 'sy1',
  DaysPerWeek: 6,
  PeriodsPerDay: 6,
  MaxClassDailyPeriods: 6,
  MaxTeacherDailyPeriods: 5,
  StartTime: '08:00',
  PeriodDuration: 45,
  BreakAfterPeriod: 3,
  BreakDuration: 15,
  PeriodsPerDayMap: { 0: 6, 1: 6, 2: 6, 3: 6, 4: 6, 5: 4 },
  Notes: '',
};

const existing: TimetableEntry[] = [
  {
    Id: 't1',
    SchoolYearId: 'sy1',
    ClassSectionId: 'cs1',
    SubjectId: 'sub1',
    PersonnelId: 'p1',
    Day: 0,
    PeriodNumber: 1,
    Status: 'Active',
  },
  {
    Id: 't2',
    SchoolYearId: 'sy1',
    ClassSectionId: 'cs2',
    SubjectId: 'sub2',
    PersonnelId: 'p2',
    Day: 0,
    PeriodNumber: 2,
    Status: 'Active',
  },
];

test('detects teacher double-booking and class double-booking', () => {
  const conflicts = checkTimetableConflicts(
    {
      SchoolYearId: 'sy1',
      ClassSectionId: 'cs1',
      SubjectId: 'sub2',
      PersonnelId: 'p1',
      Day: 0,
      PeriodNumber: 1,
      Status: 'Active',
    },
    existing,
    {},
  );
  assert.ok(conflicts.some((c) => c.type === 'TEACHER_DOUBLE_BOOKED'));
  assert.ok(conflicts.some((c) => c.type === 'CLASS_DOUBLE_BOOKED'));
});

test('detects teacher unavailable and max daily limits', () => {
  const conflicts = checkTimetableConflicts(
    {
      SchoolYearId: 'sy1',
      ClassSectionId: 'cs3',
      SubjectId: 'sub1',
      PersonnelId: 'p1',
      Day: 0,
      PeriodNumber: 3,
      Status: 'Active',
    },
    existing,
    {
      settings: {
        ...baseSettings,
        MaxTeacherDailyPeriods: 1,
      },
      teacherUnavailable: [
        {
          Id: 'tu1',
          PersonnelId: 'p1',
          SchoolYearId: 'sy1',
          Day: 0,
          PeriodNumber: 3,
          Reason: 'Committee meeting',
        },
      ],
    },
  );
  assert.ok(conflicts.some((c) => c.type === 'TEACHER_UNAVAILABLE'));
  assert.ok(conflicts.some((c) => c.type === 'EXCEEDS_TEACHER_DAILY_MAX'));
});

test('counts weekly subject periods accurately', () => {
  assert.equal(countWeeklySubjectPeriods(existing, 'sy1', 'cs1', 'sub1'), 1);
  assert.equal(countWeeklySubjectPeriods(existing, 'sy1', 'cs1', 'sub2'), 0);
});

test('computes period start/end times with break insertion', () => {
  const periods = computePeriodScheduleTimes({
    settingsId: 'ts1',
    startTime: '07:30',
    periodDuration: 45,
    count: 5,
    breakAfterPeriod: 3,
    breakDuration: 15,
  });
  assert.equal(periods.length, 5);
  assert.equal(periods[0].StartTime, '07:30');
  assert.equal(periods[0].EndTime, '08:15');
  assert.equal(periods[2].EndTime, '09:45');
  assert.equal(periods[2].BreakAfter, 15);
  assert.equal(periods[3].StartTime, '10:00');
  assert.equal(periods[4].EndTime, '11:30');
  assert.equal(getDayPeriodsCount(baseSettings, 5), 4);
  assert.equal(getDayPeriodsCount(baseSettings, 0), 6);
});

test('checkTimetableFeasibility detects teacher and class overload', () => {
  const classSections: ClassSection[] = [
    {
      Id: 'cs1',
      SchoolYearId: 'sy1',
      ClassId: 'c1',
      SectionId: 's1',
      Shift: 'Morning',
      SupervisorPersonnelId: 'p1',
      SupervisorStartDate: '1405-01-01',
      Status: 'Active',
      Notes: '',
    },
  ];
  const personnel: Personnel[] = [
    {
      Id: 'p1',
      PersonnelCode: 'E1',
      FirstName: 'Teacher 1',
      FatherName: 'F',
      GrandfatherName: 'G',
      Gender: 'Male',
      TazkiraType: 'Electronic',
      TazkiraNumber: '1',
      PhotoPath: '',
      PersonnelType: 'Teacher',
      EducationLevel: 'Bachelor',
      FieldOfStudy: 'Math',
      Specialization: 'Math',
      PositionId: 'pos1',
      BastCode: '4',
      Qadam: '1',
      AppointmentDate: '1400-01-01',
      CurrentWorkplace: 'Main',
      WeeklyTeachingHours: 10,
      WorkShift: 'Morning',
      Status: 'Active',
      CreatedAt: '',
      UpdatedAt: '',
    },
  ];
  const classSubjects: ClassSubject[] = [
    {
      Id: 'sub-req-1',
      ClassSectionId: 'cs1',
      SubjectId: 'sub1',
      PersonnelId: 'p1',
      WeeklyPeriods: 15,
      MaxDailyPeriods: 3,
      IsRequired: true,
    },
  ];

  const issues = checkTimetableFeasibility({
    schoolYearId: 'sy1',
    settings: { ...baseSettings, DaysPerWeek: 2, PeriodsPerDay: 4, PeriodsPerDayMap: { 0: 4, 1: 4 } },
    classSections,
    classSubjects,
    personnel,
    personnelSubjects: [],
    teacherUnavailable: [],
    classUnavailable: [],
  });

  assert.ok(issues.some((i) => i.kind === 'TEACHER_OVERLOAD' && i.required === 15 && i.capacity === 8));
  assert.ok(issues.some((i) => i.kind === 'CLASS_OVERLOAD' && i.required === 15 && i.capacity === 8));
});

test('generateTimetableSchedule produces conflict-free schedule respecting unavailability', () => {
  const classSections: ClassSection[] = [
    {
      Id: 'cs1',
      SchoolYearId: 'sy1',
      ClassId: 'c1',
      SectionId: 's1',
      Shift: 'Morning',
      SupervisorPersonnelId: 'p1',
      SupervisorStartDate: '1405-01-01',
      Status: 'Active',
      Notes: '',
    },
    {
      Id: 'cs2',
      SchoolYearId: 'sy1',
      ClassId: 'c2',
      SectionId: 's1',
      Shift: 'Morning',
      SupervisorPersonnelId: 'p2',
      SupervisorStartDate: '1405-01-01',
      Status: 'Active',
      Notes: '',
    },
  ];
  const personnel: Personnel[] = [
    {
      Id: 'p1',
      PersonnelCode: 'E1',
      FirstName: 'T1',
      FatherName: 'F',
      GrandfatherName: 'G',
      Gender: 'Male',
      TazkiraType: 'Electronic',
      TazkiraNumber: '1',
      PhotoPath: '',
      PersonnelType: 'Teacher',
      EducationLevel: 'Bachelor',
      FieldOfStudy: 'Math',
      Specialization: 'Math',
      PositionId: 'pos1',
      BastCode: '4',
      Qadam: '1',
      AppointmentDate: '1400-01-01',
      CurrentWorkplace: 'Main',
      WeeklyTeachingHours: 24,
      WorkShift: 'Morning',
      Status: 'Active',
      CreatedAt: '',
      UpdatedAt: '',
    },
    {
      Id: 'p2',
      PersonnelCode: 'E2',
      FirstName: 'T2',
      FatherName: 'F',
      GrandfatherName: 'G',
      Gender: 'Male',
      TazkiraType: 'Electronic',
      TazkiraNumber: '2',
      PhotoPath: '',
      PersonnelType: 'Teacher',
      EducationLevel: 'Bachelor',
      FieldOfStudy: 'Pashto',
      Specialization: 'Pashto',
      PositionId: 'pos1',
      BastCode: '4',
      Qadam: '1',
      AppointmentDate: '1400-01-01',
      CurrentWorkplace: 'Main',
      WeeklyTeachingHours: 24,
      WorkShift: 'Morning',
      Status: 'Active',
      CreatedAt: '',
      UpdatedAt: '',
    },
  ];
  const classSubjects: ClassSubject[] = [
    { Id: 'a1', ClassSectionId: 'cs1', SubjectId: 'sub-math', PersonnelId: 'p1', WeeklyPeriods: 5, MaxDailyPeriods: 2, IsRequired: true },
    { Id: 'a2', ClassSectionId: 'cs1', SubjectId: 'sub-lang', PersonnelId: 'p2', WeeklyPeriods: 5, MaxDailyPeriods: 2, IsRequired: true },
    { Id: 'a3', ClassSectionId: 'cs2', SubjectId: 'sub-math', PersonnelId: 'p1', WeeklyPeriods: 5, MaxDailyPeriods: 2, IsRequired: true },
    { Id: 'a4', ClassSectionId: 'cs2', SubjectId: 'sub-lang', PersonnelId: 'p2', WeeklyPeriods: 5, MaxDailyPeriods: 2, IsRequired: true },
  ];
  const teacherUnavailable = [
    { Id: 'tu1', PersonnelId: 'p1', SchoolYearId: 'sy1', Day: 0, PeriodNumber: 1, Reason: 'Busy' },
  ];
  const classUnavailable = [
    { Id: 'cu1', ClassSectionId: 'cs2', Day: 1, PeriodNumber: 2, Reason: 'Lab' },
  ];
  const subjectUnavailable = [
    { Id: 'su1', SubjectId: 'sub-lang', SchoolYearId: 'sy1', Day: 2, PeriodNumber: 3, Reason: 'Assembly' },
  ];

  const settings: TimetableSetting = {
    ...baseSettings,
    DaysPerWeek: 6,
    PeriodsPerDay: 4,
    PeriodsPerDayMap: { 0: 4, 1: 4, 2: 4, 3: 4, 4: 4, 5: 4 },
  };

  const result = generateTimetableSchedule({
    schoolYearId: 'sy1',
    settings,
    classSections,
    classSubjects,
    personnel,
    personnelSubjects: [],
    teacherUnavailable,
    classUnavailable,
    subjectUnavailable,
  });

  assert.equal(result.totalRequired, 20);
  assert.equal(result.scheduledCount, 20);
  assert.equal(result.unscheduled.length, 0);

  // Verify zero unavailable slots used
  assert.ok(!result.entries.some((e) => e.PersonnelId === 'p1' && e.Day === 0 && e.PeriodNumber === 1));
  assert.ok(!result.entries.some((e) => e.ClassSectionId === 'cs2' && e.Day === 1 && e.PeriodNumber === 2));
  assert.ok(!result.entries.some((e) => e.SubjectId === 'sub-lang' && e.Day === 2 && e.PeriodNumber === 3));

  const audit = auditFullTimetable({
    schoolYearId: 'sy1',
    entries: result.entries,
    settings,
    classSections,
    classSubjects,
    teacherUnavailable,
    classUnavailable,
    subjectUnavailable,
  });
  assert.equal(audit.length, 0);

  const stats = computeTeacherScheduleStats(result.entries, settings, 'sy1', 'p1');
  assert.equal(stats.teachingPeriods, 10);
  assert.equal(stats.totalSlots, 24);
  assert.equal(stats.freePeriods, 14);
});
