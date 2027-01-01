import type { AppDatabase, AppModuleKey, School, UserAccessRestrictions } from '../types/schema';

export const ALL_MODULE_KEYS: AppModuleKey[] = [
  'dashboard',
  'reports',
  'school',
  'personnel',
  'students',
  'idcards',
  'classes',
  'timetable',
  'attendance',
  'exams',
  'finance',
  'inventory',
  'library',
  'textbooks',
  'plans',
  'correspondence',
  'lessons',
  'security',
  'backup',
  'about',
];

export const FULL_RESTRICTIONS: UserAccessRestrictions = {
  canCreate: true,
  canEdit: true,
  canDelete: true,
  canExport: true,
};

export function createEmptyDatabase(): AppDatabase {
  const now = '1405-01-01T08:00:00';

  return {
    schools: [],
    schoolYears: [],
    systemSettings: [
      { Id: 'set-1', Key: 'DefaultLanguage', Value: 'ps', Category: 'General', UpdatedAt: now },
      { Id: 'set-2', Key: 'Currency', Value: 'AFN', Category: 'Finance', UpdatedAt: now },
      { Id: 'set-3', Key: 'CalendarType', Value: 'SolarHijri', Category: 'General', UpdatedAt: now },
      { Id: 'set-4', Key: 'AutoBackupReminderDays', Value: '7', Category: 'Backup', UpdatedAt: now },
    ],
    positions: [],
    personnel: [],
    personnelEducation: [],
    personnelWorkHistory: [],
    personnelStatusHistory: [],
    personnelSubjects: [],
    students: [],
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
    subjectUnavailablePeriods: [],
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
    studentEvaluations: [],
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
    stationeryItems: [],
    stationeryDistribution: [],
    stationeryReturns: [],
    plans: [],
    planProgress: [],
    tasks: [],
    taskFollowUps: [],
    correspondence: [],
    roles: [
      {
        Id: 'role-admin',
        Name: 'مدیر / سرپرست (Admin)',
        AllowedModules: [...ALL_MODULE_KEYS],
        Restrictions: { ...FULL_RESTRICTIONS },
      },
      {
        Id: 'role-teacher',
        Name: 'استاد / مدرس (Teacher)',
        AllowedModules: ['dashboard', 'students', 'idcards', 'classes', 'timetable', 'attendance', 'exams', 'library', 'textbooks', 'plans'],
        Restrictions: { canCreate: true, canEdit: true, canDelete: false, canExport: true },
      },
      {
        Id: 'role-finance',
        Name: 'مالي او تحویلدار (Finance)',
        AllowedModules: ['dashboard', 'reports', 'finance', 'inventory', 'textbooks', 'plans'],
        Restrictions: { canCreate: true, canEdit: true, canDelete: false, canExport: true },
      },
      {
        Id: 'role-viewer',
        Name: 'کتونکی / محدود کاروونکی (Viewer)',
        AllowedModules: ['dashboard', 'reports'],
        Restrictions: { canCreate: false, canEdit: false, canDelete: false, canExport: true },
      },
    ],
    permissions: [
      { Id: 'perm-all', Code: 'SYSTEM_ALL', Name: 'بشپړ مدیریت' },
      { Id: 'perm-students', Code: 'STUDENTS_WRITE', Name: 'د شاګردانو ثبت او سمون' },
      { Id: 'perm-grades', Code: 'GRADES_WRITE', Name: 'د نمرو ثبت' },
      { Id: 'perm-finance', Code: 'FINANCE_WRITE', Name: 'مالي او ګدام چارې' },
      { Id: 'perm-readonly', Code: 'READ_ONLY', Name: 'یوازې کتل (محدود)' },
    ],
    rolePermissions: [
      { Id: 'rp-1', RoleId: 'role-admin', PermissionId: 'perm-all' },
      { Id: 'rp-2', RoleId: 'role-teacher', PermissionId: 'perm-grades' },
      { Id: 'rp-3', RoleId: 'role-finance', PermissionId: 'perm-finance' },
      { Id: 'rp-4', RoleId: 'role-viewer', PermissionId: 'perm-readonly' },
    ],
    users: [],
    activityLogs: [],
    backups: [],
    attachments: [],
  };
}

export interface InstitutionOnboardingInput {
  code: string;
  name: string;
  institutionType: 'School' | 'Madrasa';
  levelType: School['LevelType'];
  ownershipType: School['OwnershipType'];
  genderType: School['GenderType'];
  establishmentYear: number;
  province: string;
  district: string;
  address: string;
  academicYearName: string;
  yearStartDate: string;
  yearEndDate: string;
  referredByCode?: string;
  adminUsername?: string;
  adminPassword?: string;
  todayIso: string;
  nowIso: string;
}

export function initializeInstitutionDatabase(
  prev: AppDatabase,
  input: InstitutionOnboardingInput,
): { nextDb: AppDatabase; yearId: string; schoolId: string } {
  const schoolId = 'sch-1';
  const yearId = `sy-${input.academicYearName.replace(/[^\dA-Za-z]/g, '') || '1405'}`;

  const school: School = {
    Id: schoolId,
    Code: input.code.trim() || 'SCH-001',
    Name: input.name.trim(),
    InstitutionType: input.institutionType,
    LevelType: input.levelType,
    OwnershipType: input.ownershipType,
    GenderType: input.genderType,
    EstablishmentYear: input.establishmentYear || 1405,
    Province: input.province.trim(),
    District: input.district.trim(),
    Village: '',
    Address: input.address.trim(),
    Latitude: 0,
    Longitude: 0,
    LandLength: 0,
    LandWidth: 0,
    AdminRoomsTotal: 0,
    AdminRoomsActive: 0,
    AdminRoomsInactive: 0,
    TeachingRoomsTotal: 0,
    TeachingRoomsActive: 0,
    TeachingRoomsInactive: 0,
    BuildingCondition: 'Good',
    ToiletsCount: 0,
    ElectricityAvailable: true,
    ElectricitySource: '',
    BoundaryWall: true,
    WaterSourceType: '',
    WaterSourceCount: 0,
    OtherDescription: '',
    CreatedDate: input.todayIso,
    UpdatedDate: input.todayIso,
  };

  const nextUsers =
    input.adminUsername?.trim() && input.adminPassword?.trim() && prev.users.length === 0
      ? [
          {
            Id: 'usr-1',
            Username: input.adminUsername.trim(),
            PasswordHash: input.adminPassword.trim(),
            RoleId: 'role-admin',
            PersonnelId: '',
            IsActive: true,
            LastLogin: input.nowIso,
            AllowedModules: [...ALL_MODULE_KEYS],
            Restrictions: { ...FULL_RESTRICTIONS },
          },
        ]
      : prev.users;

  const cleanReferredBy = (input.referredByCode || '').trim().toUpperCase();
  const nextSystemSettings = cleanReferredBy
    ? [
        ...prev.systemSettings.filter((s) => s.Key !== 'SchoolReferredByCode'),
        {
          Id: 'set-ref-by',
          Key: 'SchoolReferredByCode',
          Value: cleanReferredBy,
          Category: 'License',
          UpdatedAt: input.nowIso,
        },
      ]
    : prev.systemSettings;

  const ttsId = `tts-${yearId}`;
  const defaultPeriods = [
    { PeriodNumber: 1, StartTime: '08:00', EndTime: '08:45', BreakAfter: 0 },
    { PeriodNumber: 2, StartTime: '08:45', EndTime: '09:30', BreakAfter: 0 },
    { PeriodNumber: 3, StartTime: '09:30', EndTime: '10:15', BreakAfter: 15 },
    { PeriodNumber: 4, StartTime: '10:30', EndTime: '11:15', BreakAfter: 0 },
    { PeriodNumber: 5, StartTime: '11:15', EndTime: '12:00', BreakAfter: 0 },
    { PeriodNumber: 6, StartTime: '12:00', EndTime: '12:45', BreakAfter: 0 },
  ].map((p) => ({
    Id: `ttp-${yearId}-${p.PeriodNumber}`,
    TimetableSettingsId: ttsId,
    ...p,
  }));

  const nextDb: AppDatabase = {
    ...prev,
    schools: [school],
    systemSettings: nextSystemSettings,
    schoolYears: [
      {
        Id: yearId,
        YearName: input.academicYearName.trim() || '۱۴۰۵',
        StartDate: input.yearStartDate,
        EndDate: input.yearEndDate,
        IsCurrent: true,
        Status: 'Active',
      },
    ],
    attendanceRules: [
      {
        Id: `ar-${yearId}`,
        SchoolYearId: yearId,
        ExamAbsenceLimit: 12,
        LowAttendancePercentage: 75,
        Notes: 'معیاري قانون',
      },
    ],
    gradeRules: [
      {
        Id: `grul-mid-${yearId}`,
        SchoolYearId: yearId,
        ExamType: 'Midterm',
        WrittenMax: 36,
        OralMax: 0,
        ActivityMax: 2,
        HomeworkMax: 2,
        TotalMax: 40,
        PassMark: 16,
        PassPercentage: 40,
        AllowedFailedSubjects: 3,
        ConditionalPassEnabled: false,
      },
      {
        Id: `grul-fin-${yearId}`,
        SchoolYearId: yearId,
        ExamType: 'Final',
        WrittenMax: 54,
        OralMax: 0,
        ActivityMax: 3,
        HomeworkMax: 3,
        TotalMax: 60,
        PassMark: 24,
        PassPercentage: 40,
        AllowedFailedSubjects: 3,
        ConditionalPassEnabled: true,
      },
    ],
    timetableSettings: [
      {
        Id: ttsId,
        SchoolYearId: yearId,
        DaysPerWeek: 6,
        PeriodsPerDay: 6,
        MaxClassDailyPeriods: 6,
        MaxTeacherDailyPeriods: 5,
        StartTime: '08:00',
        PeriodDuration: 45,
        BreakAfterPeriod: 3,
        BreakDuration: 15,
        PeriodsPerDayMap: { 0: 6, 1: 6, 2: 6, 3: 6, 4: 6, 5: 6 },
        Notes: '',
      },
    ],
    timetablePeriods: defaultPeriods,
    users: nextUsers,
    activityLogs: [
      {
        Id: `log-init-${Date.now()}`,
        UserId: nextUsers[0]?.Id || 'system',
        Action: 'INSTITUTION_SETUP',
        Module: 'School',
        RecordId: schoolId,
        Timestamp: input.nowIso,
        Details: `Initialized ${input.institutionType}: ${school.Name}`,
      },
      ...prev.activityLogs,
    ],
  };

  return { nextDb, yearId, schoolId };
}
