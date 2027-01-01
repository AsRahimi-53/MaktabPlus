export type Language = 'ps' | 'fa' | 'en';

export type AppModuleKey =
  | 'dashboard'
  | 'reports'
  | 'school'
  | 'personnel'
  | 'students'
  | 'idcards'
  | 'classes'
  | 'timetable'
  | 'attendance'
  | 'exams'
  | 'finance'
  | 'inventory'
  | 'library'
  | 'textbooks'
  | 'plans'
  | 'correspondence'
  | 'lessons'
  | 'security'
  | 'backup'
  | 'about';

// 1. School & System
export interface School {
  Id: string;
  Code: string;
  Name: string;
  InstitutionType?: 'School' | 'Madrasa';
  LevelType: 'Primary' | 'Secondary' | 'HighSchool' | 'Madrasa' | 'DarulUloom';
  OwnershipType: 'Public' | 'Private' | 'Community' | 'Waqf';
  GenderType: 'Boys' | 'Girls' | 'Mixed';
  EstablishmentYear: number;
  Province: string;
  District: string;
  Village: string;
  Address: string;
  Latitude: number;
  Longitude: number;
  LandLength: number;
  LandWidth: number;
  AdminRoomsTotal: number;
  AdminRoomsActive: number;
  AdminRoomsInactive: number;
  TeachingRoomsTotal: number;
  TeachingRoomsActive: number;
  TeachingRoomsInactive: number;
  BuildingCondition: 'Good' | 'Fair' | 'NeedsRepair' | 'Rented';
  ToiletsCount: number;
  ElectricityAvailable: boolean;
  ElectricitySource: string;
  BoundaryWall: boolean;
  WaterSourceType: string;
  WaterSourceCount: number;
  OtherDescription: string;
  CreatedDate: string;
  UpdatedDate: string;
}

export interface SchoolYear {
  Id: string;
  YearName: string;
  StartDate: string;
  EndDate: string;
  IsCurrent: boolean;
  Status: 'Active' | 'Closed' | 'Planned';
}

export interface SystemSetting {
  Id: string;
  Key: string;
  Value: string;
  Category: string;
  UpdatedAt: string;
}

// 2. Personnel
export interface Position {
  Id: string;
  Name: string;
  PersonnelType: 'Teacher' | 'Admin' | 'Support' | 'Mudarris';
  IsActive: boolean;
}

export interface Personnel {
  Id: string;
  PersonnelCode: string;
  FirstName: string;
  FatherName: string;
  GrandfatherName: string;
  Gender: 'Male' | 'Female';
  TazkiraType: 'Electronic' | 'Paper';
  TazkiraNumber: string;
  PhotoPath: string;
  PersonnelType: 'Teacher' | 'Admin' | 'Support' | 'Mudarris';
  EducationLevel: string;
  FieldOfStudy: string;
  Specialization: string;
  PositionId: string;
  BastCode: string;
  Qadam: string;
  AppointmentDate: string;
  CurrentWorkplace: string;
  WeeklyTeachingHours: number;
  WorkShift: 'Morning' | 'Afternoon' | 'FullDay';
  Status: 'Active' | 'OnLeave' | 'Transferred' | 'Retired';
  CreatedAt: string;
  UpdatedAt: string;
}

export interface PersonnelEducation {
  Id: string;
  PersonnelId: string;
  EducationLevel: string;
  Field: string;
  Institution: string;
  GraduationYear: number;
  CertificateNumber: string;
  Notes: string;
}

export interface PersonnelWorkHistory {
  Id: string;
  PersonnelId: string;
  Organization: string;
  Position: string;
  StartDate: string;
  EndDate: string;
  Notes: string;
}

export interface PersonnelStatusHistory {
  Id: string;
  PersonnelId: string;
  Status: string;
  Date: string;
  DocumentNumber: string;
  FromPlace: string;
  ToPlace: string;
  Reason: string;
  Notes: string;
}

export interface PersonnelSubject {
  Id: string;
  PersonnelId: string;
  SubjectId: string;
  SchoolYearId: string;
}

// 3. Students
export interface Student {
  Id: string;
  StudentCode: string;
  FirstName: string;
  FatherName: string;
  GrandfatherName: string;
  Gender: 'Male' | 'Female';
  BirthDate: string;
  Province: string;
  District: string;
  Village: string;
  TazkiraType: 'Electronic' | 'Paper';
  TazkiraNumber: string;
  PhotoPath: string;
  ContactPhone: string;
  Status: 'Active' | 'Suspended' | 'Graduated' | 'Transferred' | 'Dropped';
  CreatedAt: string;
  UpdatedAt: string;
}

export interface StudentGuardian {
  Id: string;
  StudentId: string;
  Name: string;
  Relation: string;
  Phone: string;
  Address: string;
  IsEmergencyContact: boolean;
}

export interface StudentRelative {
  Id: string;
  StudentId: string;
  Name: string;
  Relation: string;
  Phone: string;
  Notes: string;
}

export interface StudentAdmission {
  Id: string;
  StudentId: string;
  AdmissionYearId: string;
  FirstClassId: string;
  FirstSectionId: string;
  AdmissionLetterNumber: string;
  AdmissionDate: string;
  PreviousSchool: string;
  TransferLetterNumber: string;
  Notes: string;
}

export interface StudentEnrollment {
  Id: string;
  StudentId: string;
  SchoolYearId: string;
  ClassSectionId: string;
  EnrollmentDate: string;
  Status: 'Active' | 'Promoted' | 'Repeated' | 'Withdrawn';
  Notes: string;
}

export interface StudentStatusHistory {
  Id: string;
  StudentId: string;
  Status: string;
  Date: string;
  Reason: string;
  DocumentNumber: string;
  Notes: string;
}

export interface StudentExitHistory {
  Id: string;
  StudentId: string;
  ExitStatus: 'Graduated' | 'Transferred' | 'Dropped';
  ExitDate: string;
  Reason: string;
  LetterNumber: string;
  NewSchool: string;
  Notes: string;
}

// 4. Classes & Subjects
export interface SchoolClass {
  Id: string;
  Name: string;
  Level: number;
  IsActive: boolean;
}

export interface Section {
  Id: string;
  Name: string;
  IsActive: boolean;
}

export interface ClassSection {
  Id: string;
  SchoolYearId: string;
  ClassId: string;
  SectionId: string;
  Shift: 'Morning' | 'Afternoon';
  SupervisorPersonnelId: string;
  SupervisorStartDate: string;
  Status: 'Active' | 'Inactive';
  Notes: string;
}

export interface Subject {
  Id: string;
  Code: string;
  Name: string;
  IsActive: boolean;
  HasOral?: boolean;
  Notes: string;
}

export interface ClassSubject {
  Id: string;
  ClassSectionId: string;
  SubjectId: string;
  PersonnelId?: string;
  WeeklyPeriods: number;
  MaxDailyPeriods: number;
  IsRequired: boolean;
}

// 5. Timetable
export interface TimetableSetting {
  Id: string;
  SchoolYearId: string;
  DaysPerWeek: number;
  PeriodsPerDay: number;
  MaxClassDailyPeriods: number;
  MaxTeacherDailyPeriods: number;
  StartTime?: string;
  PeriodDuration?: number;
  BreakAfterPeriod?: number;
  BreakDuration?: number;
  PeriodsPerDayMap?: Record<number, number>;
  Notes: string;
}

export interface TimetablePeriod {
  Id: string;
  TimetableSettingsId: string;
  PeriodNumber: number;
  StartTime: string;
  EndTime: string;
  BreakAfter: number;
}

export interface TeacherUnavailablePeriod {
  Id: string;
  PersonnelId: string;
  SchoolYearId: string;
  Day: number; // 0 = Saturday .. 5 = Thursday
  PeriodNumber: number;
  Reason: string;
}

export interface ClassUnavailablePeriod {
  Id: string;
  ClassSectionId: string;
  Day: number;
  PeriodNumber: number;
  Reason: string;
}

export interface SubjectUnavailablePeriod {
  Id: string;
  SubjectId: string;
  SchoolYearId: string;
  Day: number;
  PeriodNumber: number;
  Reason: string;
}

export interface TimetableEntry {
  Id: string;
  SchoolYearId: string;
  ClassSectionId: string;
  SubjectId: string;
  PersonnelId: string;
  Day: number;
  PeriodNumber: number;
  Status: 'Active' | 'Draft';
}

export interface TimetableVersion {
  Id: string;
  SchoolYearId: string;
  VersionName: string;
  CreatedAt: string;
  CreatedBy: string;
  IsCurrent: boolean;
}

// 6. Attendance
export type AttendanceStatus = 'Present' | 'Absent' | 'Sick' | 'Excused' | 'Late';

export interface StudentAttendance {
  Id: string;
  StudentId: string;
  SchoolYearId: string;
  ClassSectionId: string;
  Date: string;
  Status: AttendanceStatus;
  Notes: string;
}

export interface PersonnelAttendance {
  Id: string;
  PersonnelId: string;
  Date: string;
  Status: AttendanceStatus;
  Notes: string;
}

export interface AttendanceRule {
  Id: string;
  SchoolYearId: string;
  ExamAbsenceLimit: number;
  LowAttendancePercentage: number;
  Notes: string;
}

// 7. Exams & Grades
export type ExamType = 'Midterm' | 'Final' | 'Monthly' | 'Entrance';

export interface Exam {
  Id: string;
  SchoolYearId: string;
  ExamType: ExamType;
  Name: string;
  StartDate: string;
  EndDate: string;
  Status: 'Scheduled' | 'InProgress' | 'Completed';
}

export interface ExamSubject {
  Id: string;
  ExamId: string;
  ClassSectionId: string;
  SubjectId: string;
  ExamDate: string;
  TeacherId: string;
  MaxMarks: number;
  HasOral?: boolean;
}

export type GradeResult = 'Pass' | 'Conditional' | 'Fail';

export interface Grade {
  Id: string;
  ExamSubjectId: string;
  StudentId: string;
  Written: number;
  Oral: number;
  ClassActivity: number;
  Homework: number;
  Total: number;
  Percentage: number;
  Result: GradeResult;
  RecordedAt: string;
  UpdatedAt: string;
}

export interface GradeChange {
  Id: string;
  GradeId: string;
  OldValue: number;
  NewValue: number;
  Reason: string;
  ChangedBy: string;
  ChangedAt: string;
}

export interface GradeRule {
  Id: string;
  SchoolYearId: string;
  ExamType: ExamType;
  WrittenMax: number;
  OralMax: number;
  ActivityMax: number;
  HomeworkMax: number;
  TotalMax: number;
  PassMark: number;
  PassPercentage: number;
  AllowedFailedSubjects: number;
  ConditionalPassEnabled: boolean;
}

export interface StudentEvaluationRecord {
  Id: string;
  SchoolYearId: string;
  ClassSectionId: string;
  SubjectId: string;
  StudentId: string;
  Date: string;
  Title: string;
  AssessmentScore: number;
  AssessmentMax: number;
  ClassActivityScore: number;
  ClassActivityMax: number;
  HomeworkScore: number;
  HomeworkMax: number;
  TotalScore: number;
  MaxTotalScore: number;
  Notes: string;
  RecordedByUserId: string;
  RecordedByName: string;
  SubmittedAt: string;
  IsLocked: boolean;
  UpdatedByManagerName?: string;
  UpdatedAt?: string;
}

// 8. Finance
export interface FinanceCategory {
  Id: string;
  Name: string;
  Type: 'Income' | 'Expense';
  IsActive: boolean;
}

export interface IncomeRecord {
  Id: string;
  RecordNumber: string;
  DonorName: string;
  FatherName: string;
  Date: string;
  Amount: number;
  CategoryId: string;
  Purpose: string;
  DocumentNumber: string;
  Description: string;
}

export interface ExpenseRecord {
  Id: string;
  RecordNumber: string;
  Date: string;
  Amount: number;
  CategoryId: string;
  Purpose: string;
  DocumentNumber: string;
  Description: string;
}

// 9. Inventory
export interface InventoryItem {
  Id: string;
  Code: string;
  Name: string;
  Category: string;
  Unit: string;
  CurrentQuantity: number;
  UnitPrice: number;
  Condition: 'New' | 'Good' | 'Fair' | 'Damaged';
  Notes: string;
}

export interface InventoryReceipt {
  Id: string;
  ItemId: string;
  Quantity: number;
  UnitPrice: number;
  Date: string;
  Source: string;
  DocumentNumber: string;
  ReceiverId: string;
}

export interface InventoryIssue {
  Id: string;
  ItemId: string;
  Quantity: number;
  RecipientPersonnelId: string;
  Date: string;
  DocumentNumber: string;
  Condition: string;
  Notes: string;
}

export interface InventoryConsumption {
  Id: string;
  ItemId: string;
  Quantity: number;
  Date: string;
  Reason: string;
  Notes: string;
}

export interface InventoryDepreciation {
  Id: string;
  ItemId: string;
  Quantity: number;
  Date: string;
  Reason: string;
  Condition: string;
  DocumentNumber: string;
  Notes: string;
}

// 10. Library & Textbooks & Stationery
export interface LibraryBook {
  Id: string;
  Code: string;
  Title: string;
  Author: string;
  Category: string;
  Language?: string;
  PublishYear?: string;
  Copies: number;
  AvailableCopies: number;
  UnitPrice?: number;
  Source: string;
  Condition: 'New' | 'Good' | 'Worn' | 'Damaged';
  Shelf: string;
  Location: string;
  Notes: string;
}

export interface LibraryTransaction {
  Id: string;
  BookId: string;
  BorrowerType?: 'Student' | 'Personnel';
  StudentId: string;
  PersonnelId?: string;
  Quantity?: number;
  IssueDate: string;
  DueDate: string;
  ReturnDate: string;
  ReturnCondition?: 'New' | 'Good' | 'Worn' | 'Damaged' | 'Lost';
  Status: 'Borrowed' | 'Returned' | 'Overdue' | 'Lost';
  Notes: string;
}

export interface Textbook {
  Id: string;
  SchoolYearId: string;
  ClassId: string;
  SubjectId: string;
  BookName: string;
  ReceivedCount: number;
  DistributedCount: number;
  ReturnedCount?: number;
  LostDamagedCount: number;
  RemainingCount: number;
  UnitPrice?: number;
  InventoryItemId?: string;
  Source: string;
  ReceiptDate: string;
  DocumentNumber: string;
  Notes?: string;
}

export interface TextbookDistribution {
  Id: string;
  StudentId: string;
  TextbookId: string;
  SchoolYearId?: string;
  Quantity: number;
  ReturnedQuantity?: number;
  LostDamagedQuantity?: number;
  UnitPrice?: number;
  IssueDate: string;
  Condition: string;
  Status: 'Distributed' | 'Returned' | 'Partial';
  Notes: string;
}

export interface TextbookReturn {
  Id: string;
  DistributionId: string;
  TextbookId?: string;
  StudentId?: string;
  ReturnDate: string;
  ReturnedQuantity: number;
  LostQuantity: number;
  DamagedQuantity: number;
  Condition?: string;
  Notes: string;
}

export interface StationeryItem {
  Id: string;
  Code: string;
  SchoolYearId: string;
  ItemName: string;
  Category: string;
  Unit: string;
  ReceivedCount: number;
  DistributedCount: number;
  ReturnedCount: number;
  LostDamagedCount: number;
  RemainingCount: number;
  UnitPrice: number;
  InventoryItemId?: string;
  Source: string;
  ReceiptDate: string;
  DocumentNumber: string;
  Notes: string;
}

export interface StationeryDistribution {
  Id: string;
  StudentId: string;
  StationeryItemId?: string;
  ItemName: string;
  Quantity: number;
  ReturnedQuantity?: number;
  LostDamagedQuantity?: number;
  UnitPrice?: number;
  Date: string;
  Condition?: string;
  Status?: 'Distributed' | 'Returned' | 'Partial';
  SchoolYearId: string;
  Notes: string;
}

export interface StationeryReturn {
  Id: string;
  DistributionId: string;
  StationeryItemId?: string;
  StudentId: string;
  ReturnDate: string;
  ReturnedQuantity: number;
  LostDamagedQuantity: number;
  Condition: string;
  Notes: string;
}

// 11. Plans & Tasks
export interface Plan {
  Id: string;
  PlanCode?: string;
  PlanPeriod?: 'Annual' | 'Monthly';
  SchoolYearId?: string;
  ShamsiMonth?: number;
  Title: string;
  Goal: string;
  Description: string;
  Indicators?: string;
  RequiredResources?: string;
  Collaborators?: string;
  ApprovedBy?: string;
  ApprovalDate?: string;
  StartDate: string;
  EndDate: string;
  ResponsibleId: string;
  Department: string;
  Priority: 'High' | 'Medium' | 'Low';
  Status: 'Planned' | 'InProgress' | 'Completed' | 'OnHold';
  Budget: number;
  ExpectedOutcome: string;
  Notes: string;
}

export interface PlanProgress {
  Id: string;
  PlanId: string;
  Date: string;
  ProgressPercent: number;
  Status: string;
  Actions: string;
  Issues: string;
  NextAction: string;
  ResponsibleId: string;
  Notes: string;
}

export interface TaskItem {
  Id: string;
  TaskCode?: string;
  PlanId?: string;
  SchoolYearId?: string;
  Category?: string;
  AssignedBy?: string;
  Title: string;
  Description: string;
  AssignedTo: string;
  AssignmentDate: string;
  StartDate: string;
  DueDate: string;
  Priority: 'High' | 'Medium' | 'Low';
  Status: 'Pending' | 'InProgress' | 'Completed' | 'Overdue';
  ProgressPercent: number;
  CompletionDate: string;
  CompletionReport: string;
  Notes: string;
}

export interface TaskFollowUp {
  Id: string;
  TaskId: string;
  Date: string;
  ProgressPercent: number;
  Status: 'Pending' | 'InProgress' | 'Completed' | 'Overdue';
  Actions: string;
  Obstacles: string;
  NextAction: string;
  FollowedBy: string;
  Notes: string;
}

export type CorrespondenceType = 'Incoming' | 'Outgoing' | 'Document';
export type CorrespondencePriority = 'Normal' | 'Urgent' | 'Confidential';
export type CorrespondenceStatus = 'Pending' | 'InProgress' | 'Replied' | 'Archived';

export interface CorrespondenceRecord {
  Id: string;
  RecordNumber: string;
  LetterNumber: string;
  Type: CorrespondenceType;
  Date: string;
  ReferenceNumber: string;
  ReferenceDate: string;
  Sender: string;
  Recipient: string;
  Department: string;
  Subject: string;
  Summary: string;
  Priority: CorrespondencePriority;
  Status: CorrespondenceStatus;
  AttachmentName: string;
  AttachmentDataUrl?: string;
  Notes: string;
  SchoolYearId: string;
  RecordedBy: string;
  CreatedAt: string;
  UpdatedAt: string;
}

// 12. Users & Security
export interface UserAccessRestrictions {
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canExport: boolean;
}

export interface Role {
  Id: string;
  Name: string;
  AllowedModules?: AppModuleKey[];
  AllowedSubTabs?: Partial<Record<AppModuleKey, string[]>>;
  ReadOnlyModules?: AppModuleKey[];
  Restrictions?: UserAccessRestrictions;
}

export interface Permission {
  Id: string;
  Code: string;
  Name: string;
}

export interface RolePermission {
  Id: string;
  RoleId: string;
  PermissionId: string;
}

export interface UserAccount {
  Id: string;
  Username: string;
  PasswordHash: string;
  RoleId: string;
  PersonnelId: string;
  IsActive: boolean;
  LastLogin: string;
  LicenseId?: string;
  AllowedModules?: AppModuleKey[];
  AllowedSubTabs?: Partial<Record<AppModuleKey, string[]>>;
  ReadOnlyModules?: AppModuleKey[];
  Restrictions?: UserAccessRestrictions;
  AssignedClassSectionIds?: string[];
  AttendanceStudentsOnly?: boolean;
}

export interface ActivityLog {
  Id: string;
  UserId: string;
  Action: string;
  Module: string;
  RecordId: string;
  Timestamp: string;
  Details: string;
}

// 12b. Licensing & Super Admin Activation
export type LicenseStatus = 'Active' | 'Suspended' | 'Expired';

export interface SchoolLicenseRecord {
  id: string;
  province: string;
  district: string;
  schoolName: string;
  institutionType: 'School' | 'Madrasa';
  levelType: School['LevelType'];
  uniqueCode: string;
  adminUsername: string;
  adminPassword: string;
  status: LicenseStatus;
  planName: string;
  feeAmount: number;
  baseFeeAmount?: number;
  discountPercent?: number;
  discountAmount?: number;
  referralCode?: string;
  referredByCode?: string;
  referredByLicenseId?: string;
  referrerRewardPercent?: number;
  referrerRewardAmount?: number;
  referralRewardSettled?: boolean;
  expiresAt: string;
  notes: string;
  ownerUid: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ReferralCodeRecord {
  code: string;
  licenseId: string;
  schoolName: string;
  province: string;
  isActive: boolean;
  invitedCount: number;
  totalEarnedDiscount: number;
  settledDiscount: number;
  ownerUid?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ReferralSettingsRecord {
  id: 'global';
  defaultBaseFee: number;
  buyerDiscountPercent: number;
  referrerDiscountPercent: number;
  currencyLabel: string;
  ownerUid?: string;
  updatedAt?: string;
}

export interface SchoolRegistrationRequestRecord {
  id: string;
  province: string;
  district: string;
  schoolName: string;
  institutionType: 'School' | 'Madrasa';
  contactPhone: string;
  referralCode: string;
  baseFeeAmount: number;
  discountPercent: number;
  netFeeAmount: number;
  status: 'Pending' | 'Approved' | 'Rejected';
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface LocalActivationCertificate {
  version: 1;
  licenseId: string;
  province: string;
  district: string;
  schoolName: string;
  institutionType: 'School' | 'Madrasa';
  levelType: School['LevelType'];
  uniqueCode: string;
  adminUsername: string;
  adminPassword: string;
  planName: string;
  expiresAt: string;
  status: LicenseStatus;
  activatedAt: string;
  verificationMode: 'online' | 'offline-token';
  signature: string;
  referralCode?: string;
  referredByCode?: string;
  baseFeeAmount?: number;
  discountPercent?: number;
  feeAmount?: number;
}

// 13. Backup & Attachments
export interface BackupRecord {
  Id: string;
  FileName: string;
  CreatedAt: string;
  CreatedBy: string;
  FileSize: number;
  IsEncrypted: boolean;
  Notes: string;
}

export interface AttachmentRecord {
  Id: string;
  FileName: string;
  FilePath: string;
  FileType: string;
  Module: string;
  RecordId: string;
  UploadedBy: string;
  UploadedAt: string;
  DataUrl?: string;
}

// Unified Offline Database Container
export interface AppDatabase {
  schools: School[];
  schoolYears: SchoolYear[];
  systemSettings: SystemSetting[];
  positions: Position[];
  personnel: Personnel[];
  personnelEducation: PersonnelEducation[];
  personnelWorkHistory: PersonnelWorkHistory[];
  personnelStatusHistory: PersonnelStatusHistory[];
  personnelSubjects: PersonnelSubject[];
  students: Student[];
  studentGuardians: StudentGuardian[];
  studentRelatives: StudentRelative[];
  studentAdmissions: StudentAdmission[];
  studentEnrollments: StudentEnrollment[];
  studentStatusHistory: StudentStatusHistory[];
  studentExitHistory: StudentExitHistory[];
  classes: SchoolClass[];
  sections: Section[];
  classSections: ClassSection[];
  subjects: Subject[];
  classSubjects: ClassSubject[];
  timetableSettings: TimetableSetting[];
  timetablePeriods: TimetablePeriod[];
  teacherUnavailablePeriods: TeacherUnavailablePeriod[];
  classUnavailablePeriods: ClassUnavailablePeriod[];
  subjectUnavailablePeriods?: SubjectUnavailablePeriod[];
  timetable: TimetableEntry[];
  timetableVersions: TimetableVersion[];
  studentAttendance: StudentAttendance[];
  personnelAttendance: PersonnelAttendance[];
  attendanceRules: AttendanceRule[];
  exams: Exam[];
  examSubjects: ExamSubject[];
  grades: Grade[];
  gradeChanges: GradeChange[];
  gradeRules: GradeRule[];
  studentEvaluations?: StudentEvaluationRecord[];
  financeCategories: FinanceCategory[];
  income: IncomeRecord[];
  expenses: ExpenseRecord[];
  inventoryItems: InventoryItem[];
  inventoryReceipts: InventoryReceiptsList;
  inventoryIssues: InventoryIssue[];
  inventoryConsumption: InventoryConsumption[];
  inventoryDepreciation: InventoryDepreciation[];
  libraryBooks: LibraryBook[];
  libraryTransactions: LibraryTransaction[];
  textbooks: Textbook[];
  textbookDistribution: TextbookDistribution[];
  textbookReturns: TextbookReturn[];
  stationeryItems?: StationeryItem[];
  stationeryDistribution: StationeryDistribution[];
  stationeryReturns?: StationeryReturn[];
  plans: Plan[];
  planProgress: PlanProgress[];
  tasks: TaskItem[];
  taskFollowUps?: TaskFollowUp[];
  correspondence?: CorrespondenceRecord[];
  roles: Role[];
  permissions: Permission[];
  rolePermissions: RolePermission[];
  users: UserAccount[];
  activityLogs: ActivityLog[];
  backups: BackupRecord[];
  attachments: AttachmentRecord[];
}

export type InventoryReceiptsList = InventoryReceipt[];

// 19. AI Lesson Plan & Question Generator (Stored per Firebase UID, separate from offline school workspace)
export type QuestionType =
  | 'mcq'
  | 'true_false'
  | 'descriptive'
  | 'short_answer'
  | 'fill_blank'
  | 'applied';

export interface LessonPlanPeriod {
  periodNumber: number;
  durationMinutes: number;
  title: string;
  objectives: string[];
  previousLessonReview: string;
  newLessonPresentation: string;
  teacherActivities: string[];
  studentActivities: string[];
  assessment: string;
  homework: string;
  notes?: string;
}

export interface LessonPlanInput {
  className: string;
  subjectName: string;
  topic: string;
  teachingDate: string;
  periodCount: number;
  periodDurationMinutes: number;
  objectives?: string;
  teachingMethod?: string;
  schoolName?: string;
  teacherName?: string;
}

export interface LessonPlanRecord {
  id: string;
  ownerUid: string;
  schoolId: string;
  schoolName: string;
  teacherName: string;
  className: string;
  subjectName: string;
  topic: string;
  teachingDate: string;
  periodCount: number;
  periodDurationMinutes: number;
  objectives: string;
  teachingMethod: string;
  title: string;
  summary: string;
  teachingAids: string[];
  periods: LessonPlanPeriod[];
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface GeneratedQuestion {
  number: number;
  type: QuestionType;
  prompt: string;
  options: string[];
  correctAnswer: string;
  marks: number;
  explanation?: string;
}

export interface QuestionGenInput {
  className: string;
  subjectName: string;
  chapter: string;
  topic: string;
  questionCount: number;
  questionTypes: QuestionType[];
  teachingDate: string;
  schoolName?: string;
  teacherName?: string;
}

export interface QuestionSetRecord {
  id: string;
  ownerUid: string;
  schoolId: string;
  schoolName: string;
  teacherName: string;
  className: string;
  subjectName: string;
  chapter: string;
  topic: string;
  teachingDate: string;
  questionTypes: QuestionType[];
  title: string;
  instructions: string;
  totalMarks: number;
  questions: GeneratedQuestion[];
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AiQuotaBucketState {
  limit: number;
  used: number;
  remaining: number;
  windowStartedAt: string | null;
  resetAt: string | null;
  resetRemainingMs: number;
}

export interface AiQuotaSnapshot {
  uid: string;
  windowHours: number;
  serverTime: string;
  lessonPlans: AiQuotaBucketState;
  questions: AiQuotaBucketState;
}

