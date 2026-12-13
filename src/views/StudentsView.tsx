import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, CheckCircle2, CreditCard, Eye, Plus, Printer, Search, Trash2 } from 'lucide-react';
import { uid, useDatabase } from '../context/DatabaseContext';
import { useI18n } from '../context/I18nContext';
import { Field, inputClassName, selectClassName, selectInlineClassName } from '../components/common/FormField';
import { ShamsiDateInput } from '../components/common/ShamsiDateInput';
import { Modal } from '../components/common/Modal';
import { BulkDeleteModal } from '../components/common/BulkDeleteModal';
import { ConfirmModal, EmptyState, StatusText } from '../components/common/StatusText';
import { ExportButtons } from '../components/common/ExportButtons';
import { ExcelImportButton } from '../components/common/ExcelImportModal';
import { AvatarThumb } from '../components/common/AvatarThumb';
import { PhotoUploadField } from '../components/common/PhotoUploadField';
import { PrintableSheetPortal, ProfileSheetCard } from '../components/common/PrintableProfileSheet';
import { StudentAcademicRecordTab } from '../components/students/StudentAcademicRecordTab';
import { StudentReportCardPrintPortal } from '../components/students/StudentReportCardPrintPortal';
import { usePrintRecord } from '../hooks/usePrintRecord';
import { formatShamsiDate, todayShamsiDateTimeISO, todayShamsiISO } from '../utils/date';
import {
  getDistributionStatusLabel,
  getEnrollmentStatusLabel,
  getFinalVerdictLabel,
  getInventoryConditionLabel,
  getLibraryLoanStatusLabel,
  getStudentStatusLabel,
  getWorkShiftLabel,
} from '../utils/labels';
import { buildStudentProfileFields } from '../utils/profileSheet';
import {
  applyDistributionStockDelta,
  computeEffectiveLibraryLoanStatus,
  computeStationeryRemaining,
} from '../logic/inventoryLibrary';
import { formatClassSectionLabel } from '../logic/classLabels';
import { buildStudentAcademicDossier } from '../logic/grades';
import { countClassSectionStudents, getClassEnrollmentSummary } from '../logic/promotion';
import { canAccessModule, canMutateModule } from '../logic/permissions';
import type { Student, StudentExitHistory } from '../types/schema';

type RegistrationType = 'new' | 'transfer';

interface StudentsViewProps {
  onOpenIdCard?: (studentId: string) => void;
}

export const StudentsView: React.FC<StudentsViewProps> = ({ onOpenIdCard }) => {
  const {
    db,
    activeYearId,
    updateDb,
    userAccess,
    pendingEntitySelection,
    clearPendingEntitySelection,
  } = useDatabase();
  const canCreateStudents = canMutateModule(userAccess, 'students', 'create');
  const canEditStudents = canMutateModule(userAccess, 'students', 'edit');
  const canDeleteStudents = canMutateModule(userAccess, 'students', 'delete');
  const canAccessIdCards = canAccessModule(userAccess, 'idcards');
  const { lang, dir, t, tri } = useI18n();
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Student | null>(null);
  const [regType, setRegType] = useState<RegistrationType>('new');
  const [regStep, setRegStep] = useState<1 | 2>(1);

  const [detailId, setDetailId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<
    | 'overview'
    | 'grades'
    | 'books_stationery'
    | 'guardians'
    | 'relatives'
    | 'admission'
    | 'enrollment'
    | 'status'
    | 'exit'
  >('overview');
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const { printItem: printStudent, requestPrint } = usePrintRecord<Student>();
  const [printReportCardStudent, setPrintReportCardStudent] = useState<Student | null>(null);

  useEffect(() => {
    if (
      pendingEntitySelection?.kind === 'student' &&
      db?.students.some((s) => s.Id === pendingEntitySelection.id)
    ) {
      setDetailId(pendingEntitySelection.id);
      setDetailTab('overview');
      clearPendingEntitySelection();
    }
  }, [pendingEntitySelection, db?.students, clearPendingEntitySelection]);

  useEffect(() => {
    if (!printReportCardStudent || typeof window === 'undefined') return;
    document.body.dataset.printReportCard = 'true';
    const clear = () => {
      delete document.body.dataset.printReportCard;
      setPrintReportCardStudent(null);
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const raf = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        if (typeof window.print === 'function') window.print();
        timer = setTimeout(clear, 1400);
      });
    });
    window.addEventListener('afterprint', clear);
    return () => {
      window.cancelAnimationFrame(raf);
      if (timer) clearTimeout(timer);
      window.removeEventListener('afterprint', clear);
      delete document.body.dataset.printReportCard;
    };
  }, [printReportCardStudent]);

  const emptyStudentForm = () => ({
    StudentCode: `STU-1405-${Math.floor(100 + Math.random() * 900)}`,
    FirstName: '',
    FatherName: '',
    GrandfatherName: '',
    Gender: 'Male' as 'Male' | 'Female',
    BirthDate: '1392-01-01',
    Province: 'کابل',
    District: '',
    Village: '',
    TazkiraType: 'Electronic' as 'Electronic' | 'Paper',
    TazkiraNumber: '',
    PhotoPath: '',
    ContactPhone: '',
    Status: 'Active' as Student['Status'],
    initialClassSectionId: '',
    guardianName: '',
    guardianRelation: 'پلار',
    guardianPhone: '',
    admissionLetterNumber: '',
    admissionDate: todayShamsiISO(),
    previousSchool: '',
    transferLetterNumber: '',
    admissionNotes: '',
  });

  const [form, setForm] = useState(emptyStudentForm);

  // Child form states
  const [guardianForm, setGuardianForm] = useState({
    Name: '',
    Relation: 'پلار',
    Phone: '',
    Address: '',
    IsEmergencyContact: true,
  });
  const [relativeForm, setRelativeForm] = useState({
    Name: '',
    Relation: '',
    Phone: '',
    Notes: '',
  });
  const [admissionForm, setAdmissionForm] = useState({
    AdmissionYearId: activeYearId,
    FirstClassId: db?.classes[0]?.Id || '',
    FirstSectionId: db?.sections[0]?.Id || '',
    AdmissionLetterNumber: '',
    AdmissionDate: todayShamsiISO(),
    PreviousSchool: '',
    TransferLetterNumber: '',
    Notes: '',
  });
  const [enrollClassSectionId, setEnrollClassSectionId] = useState('');
  const [statusForm, setStatusForm] = useState({
    Status: 'Active',
    Date: todayShamsiISO(),
    Reason: '',
    DocumentNumber: '',
    Notes: '',
  });
  const [exitForm, setExitForm] = useState({
    ExitStatus: 'Transferred' as StudentExitHistory['ExitStatus'],
    ExitDate: todayShamsiISO(),
    Reason: '',
    LetterNumber: '',
    NewSchool: '',
    Notes: '',
  });
  const [stationeryForm, setStationeryForm] = useState({
    StationeryItemId: '',
    ItemName: '',
    Quantity: 1,
    UnitPrice: 0,
    Date: todayShamsiISO(),
    Notes: '',
  });
  const [stationeryError, setStationeryError] = useState('');

  if (!db) return null;

  const classSummaries = getClassEnrollmentSummary(db, activeYearId);
  const activeClassSections = classSummaries.map((item) => item.classSection);

  const getClassSectionLabel = (csId?: string) => {
    if (!csId) return '—';
    const cs = db.classSections.find((c) => c.Id === csId);
    return formatClassSectionLabel(cs, db.classes, db.sections);
  };

  const filtered = db.students.filter((st) => {
    const enrollment = db.studentEnrollments.find(
      (e) => e.StudentId === st.Id && e.SchoolYearId === activeYearId && e.Status !== 'Withdrawn',
    );
    const matchClass = classFilter === 'ALL' || enrollment?.ClassSectionId === classFilter;
    const matchStatus = statusFilter === 'ALL' || st.Status === statusFilter;
    const q = search.trim().toLowerCase();
    const matchQ =
      !q ||
      st.FirstName.toLowerCase().includes(q) ||
      st.FatherName.toLowerCase().includes(q) ||
      st.StudentCode.toLowerCase().includes(q) ||
      st.ContactPhone.toLowerCase().includes(q);
    return matchClass && matchStatus && matchQ;
  });

  const openAdd = (initialType: RegistrationType = 'new') => {
    setEditing(null);
    setRegType(initialType);
    setRegStep(1);
    setForm(emptyStudentForm());
    setFormOpen(true);
  };

  const openEdit = (st: Student) => {
    setEditing(st);
    setRegStep(2);
    const enrollment = db.studentEnrollments.find(
      (e) => e.StudentId === st.Id && e.SchoolYearId === activeYearId && e.Status !== 'Withdrawn',
    );
    setForm({
      ...emptyStudentForm(),
      StudentCode: st.StudentCode,
      FirstName: st.FirstName,
      FatherName: st.FatherName,
      GrandfatherName: st.GrandfatherName,
      Gender: st.Gender,
      BirthDate: st.BirthDate,
      Province: st.Province,
      District: st.District,
      Village: st.Village,
      TazkiraType: st.TazkiraType,
      TazkiraNumber: st.TazkiraNumber,
      PhotoPath: st.PhotoPath,
      ContactPhone: st.ContactPhone,
      Status: st.Status,
      initialClassSectionId: enrollment?.ClassSectionId || '',
    });
    setFormOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.FirstName.trim() || !form.FatherName.trim() || !form.StudentCode.trim()) return;
    if (!editing && !form.initialClassSectionId) return;

    const now = todayShamsiDateTimeISO();
    const {
      initialClassSectionId,
      guardianName,
      guardianRelation,
      guardianPhone,
      admissionLetterNumber,
      admissionDate,
      previousSchool,
      transferLetterNumber,
      admissionNotes,
      ...studentFields
    } = form;

    if (editing) {
      updateDb(
        (prev) => ({
          ...prev,
          students: prev.students.map((s) =>
            s.Id === editing.Id ? { ...s, ...studentFields, UpdatedAt: now } : s,
          ),
        }),
        {
          action: 'UPDATE',
          module: 'Students',
          recordId: editing.Id,
          details: `Updated student ${studentFields.FirstName}`,
        },
      );
    } else {
      const id = uid('stu');
      const newStudent: Student = {
        Id: id,
        ...studentFields,
        CreatedAt: now,
        UpdatedAt: now,
      };
      const chosenCs = db.classSections.find((cs) => cs.Id === initialClassSectionId);
      const regNote =
        regType === 'transfer'
          ? tri('تبدیلي / کلنی ثبت', 'انتقالی / ثبت سالانه', 'Transfer / Annual Registration')
          : tri('نوی شمولیت', 'شمولیت جدید', 'New Admission');

      updateDb(
        (prev) => ({
          ...prev,
          students: [newStudent, ...prev.students],
          studentEnrollments: [
            {
              Id: uid('se'),
              StudentId: id,
              SchoolYearId: activeYearId,
              ClassSectionId: initialClassSectionId,
              EnrollmentDate: admissionDate || now.slice(0, 10),
              Status: 'Active',
              Notes: regNote,
            },
            ...prev.studentEnrollments,
          ],
          studentAdmissions: [
            {
              Id: uid('sa'),
              StudentId: id,
              AdmissionYearId: activeYearId,
              FirstClassId: chosenCs?.ClassId || '',
              FirstSectionId: chosenCs?.SectionId || '',
              AdmissionLetterNumber:
                admissionLetterNumber.trim() ||
                (regType === 'transfer' ? transferLetterNumber.trim() : `ADM-${newStudent.StudentCode}`),
              AdmissionDate: admissionDate || now.slice(0, 10),
              PreviousSchool: regType === 'transfer' ? previousSchool.trim() : '',
              TransferLetterNumber: regType === 'transfer' ? transferLetterNumber.trim() : '',
              Notes: admissionNotes.trim() || regNote,
            },
            ...prev.studentAdmissions,
          ],
          studentStatusHistory: [
            {
              Id: uid('ssh'),
              StudentId: id,
              Status: newStudent.Status,
              Date: admissionDate || now.slice(0, 10),
              Reason: regNote,
              DocumentNumber: admissionLetterNumber.trim() || transferLetterNumber.trim() || '',
              Notes: '',
            },
            ...prev.studentStatusHistory,
          ],
          studentGuardians: guardianName.trim()
            ? [
                {
                  Id: uid('sg'),
                  StudentId: id,
                  Name: guardianName.trim(),
                  Relation: guardianRelation || 'پلار',
                  Phone: guardianPhone.trim() || newStudent.ContactPhone,
                  Address: `${newStudent.Province}${newStudent.District ? `، ${newStudent.District}` : ''}`,
                  IsEmergencyContact: true,
                },
                ...prev.studentGuardians,
              ]
            : prev.studentGuardians,
        }),
        {
          action: 'CREATE',
          module: 'Students',
          recordId: id,
          details: `Registered student (${regType}) ${newStudent.FirstName} (${newStudent.StudentCode})`,
        },
      );
    }
    setFormOpen(false);
  };

  const detailStudent = db.students.find((s) => s.Id === detailId) || null;
  const schoolName = db.schools[0]?.Name || t.appName;
  const activeYearName = db.schoolYears.find((y) => y.Id === activeYearId)?.YearName || '';

  const getStudentAcademicProfileData = (studentId: string) => {
    const dossier = buildStudentAcademicDossier(db, studentId, activeYearId);
    const textbooks = db.textbookDistribution
      .filter((d) => d.StudentId === studentId)
      .map((d) => ({
        dist: d,
        book: db.textbooks.find((tb) => tb.Id === d.TextbookId),
      }));
    const loans = db.libraryTransactions
      .filter((tr) => tr.StudentId === studentId)
      .map((tr) => ({
        loan: tr,
        book: db.libraryBooks.find((b) => b.Id === tr.BookId),
      }));
    const stationery = db.stationeryDistribution.filter((sd) => sd.StudentId === studentId);
    return {
      dossier,
      grades: dossier.allGrades,
      avgPct: dossier.averagePercentage,
      textbooks,
      loans,
      stationery,
    };
  };

  const getStudentSheetProps = (student: Student) => {
    const enrollment = db.studentEnrollments.find(
      (e) => e.StudentId === student.Id && e.SchoolYearId === activeYearId && e.Status !== 'Withdrawn',
    );
    const csLabel = getClassSectionLabel(enrollment?.ClassSectionId);
    const guardian = db.studentGuardians.find((g) => g.StudentId === student.Id);
    const guardianSummary = guardian
      ? `${guardian.Name} (${guardian.Relation})${guardian.Phone ? ` · ${guardian.Phone}` : ''}`
      : '—';
    const acad = getStudentAcademicProfileData(student.Id);
    const rc = acad.dossier.reportCard;
    const gradesSummary =
      rc && rc.gradedSubjectCount > 0
        ? `${acad.avgPct}% · ${rc.grandTotal}/${rc.maxGrandTotal} · ${getFinalVerdictLabel(rc.verdict, lang)}`
        : acad.grades.length > 0
          ? `${acad.avgPct}% (${acad.grades.length} ${tri('مضامین', 'مضمون', 'subjects')})`
          : tri('لا نمرې نه دي ثبت شوې', 'هنوز نمره ثبت نشده', 'No grades recorded');
    const booksStationerySummary = `${tri('درسي کتابونه', 'کتب درسی', 'Textbooks')}: ${acad.textbooks.length} · ${tri('کتابتون', 'کتابخانه', 'Library')}: ${acad.loans.length} · ${tri('قرطاسیه', 'قرطاسیه', 'Stationery')}: ${acad.stationery.reduce((s, x) => s + x.Quantity, 0)}`;

    return {
      sheetTitle: tri('د شاګرد پېژندپاڼه / فورم', 'مشخصات کامل شاگرد', 'Student Profile Sheet'),
      schoolName,
      yearName: activeYearName,
      firstName: student.FirstName,
      fatherName: student.FatherName,
      code: student.StudentCode,
      subtitle: `${csLabel} · ${student.Province}`,
      statusLabel: getStudentStatusLabel(student.Status, lang),
      photoSrc: student.PhotoPath,
      pdfFilename: `student-${student.StudentCode}`,
      fields: buildStudentProfileFields(student, {
        lang,
        classSectionLabel: csLabel,
        guardianSummary,
        gradesSummary,
        booksStationerySummary,
      }),
    };
  };

  const detailAcad = detailStudent ? getStudentAcademicProfileData(detailStudent.Id) : null;
  const detailEnrollment = detailStudent
    ? db.studentEnrollments.find(
        (e) => e.StudentId === detailStudent.Id && e.SchoolYearId === activeYearId && e.Status !== 'Withdrawn',
      )
    : undefined;

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute top-2.5 start-3 pointer-events-none" />
            <input
              type="search"
              aria-label={t.searchPlaceholder}
              placeholder={t.searchPlaceholder}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={`${inputClassName} ps-9`}
            />
          </div>
          <select
            aria-label={tri('ټولګی', 'صنف', 'Class Section')}
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className={`${selectInlineClassName} min-w-[170px]`}
          >
            <option value="ALL">
              {tri('ټول ټولګي', 'همه صنوف', 'All Classes')} ({db.students.length})
            </option>
            {classSummaries.map((item) => (
              <option key={item.classSection.Id} value={item.classSection.Id}>
                {item.label} ({item.studentCount})
              </option>
            ))}
          </select>
          <select
            aria-label={t.status}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className={`${selectInlineClassName} min-w-[120px]`}
          >
            <option value="ALL">{t.all}</option>
            <option value="Active">{getStudentStatusLabel('Active', lang)}</option>
            <option value="Suspended">{getStudentStatusLabel('Suspended', lang)}</option>
            <option value="Graduated">{getStudentStatusLabel('Graduated', lang)}</option>
            <option value="Transferred">{getStudentStatusLabel('Transferred', lang)}</option>
            <option value="Dropped">{getStudentStatusLabel('Dropped', lang)}</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExportButtons
            title={t.modules.students}
            filename="students"
            headers={[
              t.code,
              t.common.firstName,
              t.common.fatherName,
              tri('ټولګی', 'صنف', 'Class'),
              t.common.phone,
              t.common.province,
              t.status,
            ]}
            rows={filtered.map((s) => {
              const enrollment = db.studentEnrollments.find(
                (e) => e.StudentId === s.Id && e.SchoolYearId === activeYearId && e.Status !== 'Withdrawn',
              );
              return [
                s.StudentCode,
                s.FirstName,
                s.FatherName,
                getClassSectionLabel(enrollment?.ClassSectionId),
                s.ContactPhone || '—',
                s.Province,
                getStudentStatusLabel(s.Status, lang),
              ];
            })}
          />
          <ExcelImportButton kind="students" />
          {canCreateStudents && (
            <>
              <button
                type="button"
                data-testid="students-new-admission-btn"
                onClick={() => openAdd('new')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{tri('نوی شمولیت', 'شمولیت جدید', 'New Admission')}</span>
              </button>
              <button
                type="button"
                data-testid="students-transfer-btn"
                onClick={() => openAdd('transfer')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-teal-700 bg-white px-3.5 py-2 text-xs font-medium text-teal-800 hover:bg-teal-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{tri('تبدیلي / کلنی ثبت', 'انتقالی / ثبت سالانه', 'Transfer Registration')}</span>
              </button>
            </>
          )}
          {canDeleteStudents && (
            <button
              type="button"
              data-testid="students-bulk-delete-btn"
              onClick={() => setBulkDeleteOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 hover:bg-rose-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{tri('ډله‌ییز حذف', 'حذف گروهی', 'Bulk Delete')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Automatic Per-Class Student Count Summary */}
      {classSummaries.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <button
            type="button"
            onClick={() => setClassFilter('ALL')}
            className={`text-start rounded-xl border p-3 transition-colors cursor-pointer ${
              classFilter === 'ALL'
                ? 'border-teal-700 bg-teal-50/70'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <div className="text-[11px] text-slate-500">
              {tri('ټول شامل شاګردان', 'مجموع شاگردان صنوف', 'All Enrolled')} ({activeYearName})
            </div>
            <div className="mt-1 text-lg font-bold font-mono-num text-slate-900">
              {classSummaries.reduce((sum, item) => sum + item.studentCount, 0)}
            </div>
          </button>
          {classSummaries.map((item) => (
            <button
              key={item.classSection.Id}
              type="button"
              onClick={() =>
                setClassFilter(
                  classFilter === item.classSection.Id ? 'ALL' : item.classSection.Id,
                )
              }
              className={`text-start rounded-xl border p-3 transition-colors cursor-pointer ${
                classFilter === item.classSection.Id
                  ? 'border-teal-700 bg-teal-50/70'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="text-[11px] font-medium text-slate-600 truncate">{item.label}</div>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span className="text-lg font-bold font-mono-num text-teal-800">
                  {item.studentCount}
                </span>
                <span className="text-[11px] text-slate-500">
                  {tri('شاګردان', 'شاگرد', 'students')}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Students Table */}
      {filtered.length === 0 ? (
        <EmptyState
          title={t.noRecords}
          actionLabel={canCreateStudents ? t.add : undefined}
          onAction={canCreateStudents ? () => openAdd('new') : undefined}
        />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">{t.code}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.common.firstName}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.common.fatherName}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('ټولګی', 'صنف', 'Class')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.common.phone}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.common.province}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.status}</th>
                  <th className="px-4 py-3 text-end font-semibold">{t.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((st) => {
                  const enrollment = db.studentEnrollments.find(
                    (e) => e.StudentId === st.Id && e.SchoolYearId === activeYearId && e.Status !== 'Withdrawn',
                  );
                  return (
                    <tr key={st.Id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono-num font-medium text-slate-700">{st.StudentCode}</td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        <div className="flex items-center gap-2.5">
                          <AvatarThumb
                            src={st.PhotoPath}
                            firstName={st.FirstName}
                            fatherName={st.FatherName}
                            size="sm"
                          />
                          <span>{st.FirstName}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{st.FatherName}</td>
                      <td className="px-4 py-3 text-slate-700">
                        {getClassSectionLabel(enrollment?.ClassSectionId)}
                      </td>
                      <td className="px-4 py-3 font-mono-num text-slate-600">{st.ContactPhone || '—'}</td>
                      <td className="px-4 py-3 text-slate-600">{st.Province}</td>
                      <td className="px-4 py-3">
                        <StatusText
                          label={getStudentStatusLabel(st.Status, lang)}
                          tone={
                            st.Status === 'Active'
                              ? 'success'
                              : st.Status === 'Graduated'
                                ? 'neutral'
                                : 'warning'
                          }
                        />
                      </td>
                      <td className="px-4 py-3 text-end whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2.5">
                          <button
                            type="button"
                            aria-label={`${t.view} ${st.FirstName}`}
                            onClick={() => {
                              setDetailId(st.Id);
                              setDetailTab('overview');
                            }}
                            className="inline-flex items-center gap-1 text-slate-700 hover:text-teal-700 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>{t.view}</span>
                          </button>
                          <button
                            type="button"
                            aria-label={`${t.print} ${st.FirstName}`}
                            onClick={() => requestPrint(st)}
                            className="inline-flex items-center gap-1 text-slate-700 hover:text-teal-700 cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>{t.print}</span>
                          </button>
                          {onOpenIdCard && canAccessIdCards && (
                            <button
                              type="button"
                              aria-label={`${tri('هویت کارت', 'کارت هویت', 'ID Card')} ${st.FirstName}`}
                              onClick={() => onOpenIdCard(st.Id)}
                              className="inline-flex items-center gap-1 text-teal-800 hover:underline cursor-pointer"
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                              <span>{tri('هویت کارت', 'کارت هویت', 'ID Card')}</span>
                            </button>
                          )}
                          {canEditStudents && (
                            <button
                              type="button"
                              aria-label={`${t.edit} ${st.FirstName}`}
                              onClick={() => openEdit(st)}
                              className="text-teal-700 hover:underline cursor-pointer"
                            >
                              {t.edit}
                            </button>
                          )}
                          {canDeleteStudents && (
                            <button
                              type="button"
                              aria-label={`${t.delete} ${st.FirstName}`}
                              onClick={() => setDeleteId(st.Id)}
                              className="text-red-600 hover:underline cursor-pointer"
                            >
                              {t.delete}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Two-Type, Two-Step Class-First Registration / Edit Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={
          editing
            ? `${t.edit}: ${editing.FirstName}`
            : tri('د شاګرد ثبت — دوه پړاوونه', 'ثبت شاگرد — دو مرحله', 'Student Registration — 2 Steps')
        }
        size="xl"
      >
        {!editing && regStep === 1 ? (
          <div className="space-y-5">
            {/* Registration Type Selector */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-800">
                {tri('۱. د ثبت ډول انتخاب کړئ', '۱. نوع ثبت را انتخاب کنید', '1. Select Registration Type')}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setRegType('new')}
                  className={`text-start rounded-xl border p-4 transition-colors cursor-pointer ${
                    regType === 'new'
                      ? 'border-teal-700 bg-teal-50/70'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">
                      {tri('نوی شمولیت', 'شمولیت جدید', 'New Admission')}
                    </span>
                    {regType === 'new' && <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-600">
                    {tri(
                      'د لومړي ځل لپاره د نوي شاګرد رسمي داخله او په ټاکل شوي ټولګي کې ثبت',
                      'ثبت نام رسمی شاگرد جدید برای اولین بار در صنف انتخاب‌شده',
                      'First-time official enrollment of a new student into the selected class',
                    )}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setRegType('transfer')}
                  className={`text-start rounded-xl border p-4 transition-colors cursor-pointer ${
                    regType === 'transfer'
                      ? 'border-teal-700 bg-teal-50/70'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">
                      {tri('تبدیلي / کلنی ثبت', 'انتقالی / ثبت سالانه', 'Transfer / Annual Registration')}
                    </span>
                    {regType === 'transfer' && <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-600">
                    {tri(
                      'له بل ښوونځي څخه تبدیلي (د پخواني ښوونځي او مکتوب په ثبت سره) یا کلنی تجدید',
                      'انتقال از مکتب دیگر (با نمبر مکتوب) یا ثبت سالانه در صنف مشخص',
                      'Transfer from another school (with previous school & letter) or annual enrollment',
                    )}
                  </p>
                </button>
              </div>
            </div>

            {/* Step 1 Mandatory Class Selection */}
            <div className="space-y-3">
              <div className="text-xs font-semibold text-slate-800">
                {tri(
                  '۲. لومړی ټولګی او شعبه انتخاب کړئ (اړین)',
                  '۲. ابتدا صنف و شعبه را انتخاب کنید (الزامی)',
                  '2. Select Class & Section First (Required)',
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {classSummaries.map((item) => {
                  const selected = form.initialClassSectionId === item.classSection.Id;
                  return (
                    <button
                      key={item.classSection.Id}
                      type="button"
                      onClick={() =>
                        setForm({ ...form, initialClassSectionId: item.classSection.Id })
                      }
                      className={`text-start rounded-xl border p-3.5 transition-colors cursor-pointer ${
                        selected
                          ? 'border-teal-700 bg-teal-50/80 ring-1 ring-teal-700'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900">{item.label}</span>
                        <span className="text-[11px] text-slate-500">
                          {getWorkShiftLabel(item.classSection.Shift, lang)}
                        </span>
                      </div>
                      <div className="mt-2 flex items-center justify-between text-[11px] text-slate-600">
                        <span>{tri('اوسني شاګردان', 'شاگردان فعلی', 'Current Students')}</span>
                        <span className="font-mono-num font-bold text-teal-800">
                          {item.studentCount}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <Field label={tri('یا له لیست څخه ټولګی غوره کړئ', 'یا از لیست انتخاب کنید', 'Or pick class section')} required>
                {(id) => (
                  <select
                    id={id}
                    className={selectClassName}
                    value={form.initialClassSectionId}
                    onChange={(e) => setForm({ ...form, initialClassSectionId: e.target.value })}
                  >
                    <option value="">
                      {tri('— ټولګی انتخاب کړئ —', '— صنف را انتخاب کنید —', '— Select Class Section —')}
                    </option>
                    {classSummaries.map((item) => (
                      <option key={item.classSection.Id} value={item.classSection.Id}>
                        {item.label} ({tri('اوسني شاګردان', 'شاگردان فعلی', 'Current')}: {item.studentCount})
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                disabled={!form.initialClassSectionId}
                onClick={() => setRegStep(2)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                <span>{tri('ادامه — د شاګرد معلومات', 'ادامه — مشخصات شاگرد', 'Next — Student Details')}</span>
                {dir === 'rtl' ? <ArrowLeft className="w-3.5 h-3.5" /> : <ArrowRight className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSave} className="space-y-4">
            {!editing && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-semibold text-teal-900">
                    {regType === 'new'
                      ? tri('د ثبت ډول: نوی شمولیت', 'نوع: شمولیت جدید', 'Type: New Admission')
                      : tri('د ثبت ډول: تبدیلي / کلنی ثبت', 'نوع: انتقالی / ثبت سالانه', 'Type: Transfer Registration')}
                  </span>
                  <span className="text-slate-400">|</span>
                  <span className="font-medium text-slate-800">
                    {tri('انتخاب شوی ټولګی', 'صنف انتخاب‌شده', 'Selected Class')}:{' '}
                    <strong>{getClassSectionLabel(form.initialClassSectionId)}</strong>{' '}
                    ({tri('اوسني شاګردان', 'شاگردان فعلی', 'Current')}:{' '}
                    <span className="font-mono-num">
                      {countClassSectionStudents(db, form.initialClassSectionId, activeYearId)}
                    </span>
                    )
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setRegStep(1)}
                  className="text-xs font-medium text-teal-800 hover:underline cursor-pointer"
                >
                  {tri('د ټولګي / ډول بدلول', 'تغییر صنف / نوعیت', 'Change Class / Type')}
                </button>
              </div>
            )}

            <PhotoUploadField
              value={form.PhotoPath}
              onChange={(url) => setForm({ ...form, PhotoPath: url })}
              previewName={form.FirstName}
            />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Field label={t.code} required>
                {(id) => (
                  <input
                    id={id}
                    className={inputClassName}
                    value={form.StudentCode}
                    onChange={(e) => setForm({ ...form, StudentCode: e.target.value })}
                    required
                  />
                )}
              </Field>
              <Field label={t.common.firstName} required>
                {(id) => (
                  <input
                    id={id}
                    className={inputClassName}
                    value={form.FirstName}
                    onChange={(e) => setForm({ ...form, FirstName: e.target.value })}
                    required
                  />
                )}
              </Field>
              <Field label={t.common.fatherName} required>
                {(id) => (
                  <input
                    id={id}
                    className={inputClassName}
                    value={form.FatherName}
                    onChange={(e) => setForm({ ...form, FatherName: e.target.value })}
                    required
                  />
                )}
              </Field>
              <Field label={t.common.grandfatherName}>
                {(id) => (
                  <input
                    id={id}
                    className={inputClassName}
                    value={form.GrandfatherName}
                    onChange={(e) => setForm({ ...form, GrandfatherName: e.target.value })}
                  />
                )}
              </Field>
              <Field label={t.common.gender}>
                {(id) => (
                  <select
                    id={id}
                    className={selectClassName}
                    value={form.Gender}
                    onChange={(e) => setForm({ ...form, Gender: e.target.value as 'Male' | 'Female' })}
                  >
                    <option value="Male">{t.common.male}</option>
                    <option value="Female">{t.common.female}</option>
                  </select>
                )}
              </Field>
              <Field label={tri('زیږون نېټه', 'تاریخ تولد', 'Birth Date')}>
                {(id) => (
                  <ShamsiDateInput
                    id={id}
                    value={form.BirthDate}
                    onChange={(val) => setForm({ ...form, BirthDate: val })}
                  />
                )}
              </Field>
              <Field label={t.common.province}>
                {(id) => (
                  <input
                    id={id}
                    className={inputClassName}
                    value={form.Province}
                    onChange={(e) => setForm({ ...form, Province: e.target.value })}
                  />
                )}
              </Field>
              <Field label={t.common.district}>
                {(id) => (
                  <input
                    id={id}
                    className={inputClassName}
                    value={form.District}
                    onChange={(e) => setForm({ ...form, District: e.target.value })}
                  />
                )}
              </Field>
              <Field label={t.common.village}>
                {(id) => (
                  <input
                    id={id}
                    className={inputClassName}
                    value={form.Village}
                    onChange={(e) => setForm({ ...form, Village: e.target.value })}
                  />
                )}
              </Field>
              <Field label={t.common.tazkiraType}>
                {(id) => (
                  <select
                    id={id}
                    className={selectClassName}
                    value={form.TazkiraType}
                    onChange={(e) =>
                      setForm({ ...form, TazkiraType: e.target.value as 'Electronic' | 'Paper' })
                    }
                  >
                    <option value="Electronic">{t.common.electronic}</option>
                    <option value="Paper">{t.common.paper}</option>
                  </select>
                )}
              </Field>
              <Field label={t.common.tazkiraNumber}>
                {(id) => (
                  <input
                    id={id}
                    className={inputClassName}
                    value={form.TazkiraNumber}
                    onChange={(e) => setForm({ ...form, TazkiraNumber: e.target.value })}
                  />
                )}
              </Field>
              <Field label={t.common.phone}>
                {(id) => (
                  <input
                    id={id}
                    className={inputClassName}
                    value={form.ContactPhone}
                    onChange={(e) => setForm({ ...form, ContactPhone: e.target.value })}
                  />
                )}
              </Field>
              <Field label={t.status}>
                {(id) => (
                  <select
                    id={id}
                    className={selectClassName}
                    value={form.Status}
                    onChange={(e) => setForm({ ...form, Status: e.target.value as Student['Status'] })}
                  >
                    <option value="Active">{getStudentStatusLabel('Active', lang)}</option>
                    <option value="Suspended">{getStudentStatusLabel('Suspended', lang)}</option>
                    <option value="Graduated">{getStudentStatusLabel('Graduated', lang)}</option>
                    <option value="Transferred">{getStudentStatusLabel('Transferred', lang)}</option>
                    <option value="Dropped">{getStudentStatusLabel('Dropped', lang)}</option>
                  </select>
                )}
              </Field>

              {!editing && (
                <>
                  <Field label={tri('سرپرست / ولي نوم', 'نام ولی / سرپرست', 'Guardian Name')}>
                    {(id) => (
                      <input
                        id={id}
                        className={inputClassName}
                        value={form.guardianName}
                        onChange={(e) => setForm({ ...form, guardianName: e.target.value })}
                      />
                    )}
                  </Field>
                  <Field label={tri('د سرپرست تلیفون', 'تلیفون ولی', 'Guardian Phone')}>
                    {(id) => (
                      <input
                        id={id}
                        className={inputClassName}
                        value={form.guardianPhone}
                        onChange={(e) => setForm({ ...form, guardianPhone: e.target.value })}
                      />
                    )}
                  </Field>
                  <Field label={tri('د شمولیت مکتوب شمېره', 'شماره مکتوب شمولیت', 'Admission Letter No.')}>
                    {(id) => (
                      <input
                        id={id}
                        className={inputClassName}
                        value={form.admissionLetterNumber}
                        onChange={(e) => setForm({ ...form, admissionLetterNumber: e.target.value })}
                      />
                    )}
                  </Field>
                  <Field label={tri('د شمولیت نېټه', 'تاریخ شمولیت', 'Admission Date')}>
                    {(id) => (
                      <ShamsiDateInput
                        id={id}
                        value={form.admissionDate}
                        onChange={(val) => setForm({ ...form, admissionDate: val })}
                      />
                    )}
                  </Field>
                  {regType === 'transfer' && (
                    <>
                      <Field label={tri('مخکینی ښوونځی / مدرسه', 'مکتب / مدرسه قبلی', 'Previous School')} required>
                        {(id) => (
                          <input
                            id={id}
                            className={inputClassName}
                            value={form.previousSchool}
                            onChange={(e) => setForm({ ...form, previousSchool: e.target.value })}
                            required
                          />
                        )}
                      </Field>
                      <Field label={tri('د تبدیلي مکتوب شمېره', 'شماره مکتوب تبدیلی', 'Transfer Letter No.')} required>
                        {(id) => (
                          <input
                            id={id}
                            className={inputClassName}
                            value={form.transferLetterNumber}
                            onChange={(e) => setForm({ ...form, transferLetterNumber: e.target.value })}
                            required
                          />
                        )}
                      </Field>
                    </>
                  )}
                </>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              {!editing && (
                <button
                  type="button"
                  onClick={() => setRegStep(1)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer"
                >
                  {tri('شاته — ټولګی', 'بازگشت — صنف', 'Back — Class')}
                </button>
              )}
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer"
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer"
              >
                {t.save}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Student Comprehensive Detail Modal */}
      <Modal
        open={!!detailStudent}
        onClose={() => setDetailId(null)}
        title={
          detailStudent
            ? `${detailStudent.FirstName} ${detailStudent.FatherName} (${detailStudent.StudentCode})`
            : ''
        }
        size="xl"
      >
        {detailStudent && detailAcad && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <AvatarThumb
                src={detailStudent.PhotoPath}
                firstName={detailStudent.FirstName}
                fatherName={detailStudent.FatherName}
                size="lg"
              />
              <div className="flex-1 min-w-[200px] space-y-1 text-xs">
                <div className="font-semibold text-slate-900">
                  {detailStudent.FirstName} {detailStudent.FatherName}
                </div>
                <div className="text-slate-600">
                  {detailStudent.StudentCode} · {getClassSectionLabel(detailEnrollment?.ClassSectionId)} ·{' '}
                  {detailStudent.Province}
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
                  <span>
                    {tri('د نمرو اوسط', 'اوسط نمرات', 'Avg Score')}:{' '}
                    <strong className="font-mono-num text-teal-800">
                      {detailAcad.grades.length > 0 ? `${detailAcad.avgPct}%` : '—'}
                    </strong>
                  </span>
                  <span>
                    {tri('درسي کتابونه', 'کتب درسی', 'Textbooks')}:{' '}
                    <strong className="font-mono-num">{detailAcad.textbooks.length}</strong>
                  </span>
                  <span>
                    {tri('قرطاسیه', 'قرطاسیه', 'Stationery')}:{' '}
                    <strong className="font-mono-num">
                      {detailAcad.stationery.reduce((s, x) => s + x.Quantity, 0)}
                    </strong>
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {onOpenIdCard && canAccessIdCards && (
                  <button
                    type="button"
                    data-testid="student-detail-idcard-btn"
                    onClick={() => {
                      const targetId = detailStudent.Id;
                      setDetailId(null);
                      onOpenIdCard(targetId);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-white px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-50 cursor-pointer"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>{tri('هویت کارت جوړول', 'ساخت کارت هویت', 'Generate ID Card')}</span>
                  </button>
                )}
                <StatusText
                  label={getStudentStatusLabel(detailStudent.Status, lang)}
                  tone={
                    detailStudent.Status === 'Active'
                      ? 'success'
                      : detailStudent.Status === 'Graduated'
                        ? 'neutral'
                        : 'warning'
                  }
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1 border-b border-slate-200 pb-3">
              {(
                [
                  { id: 'overview', label: tri('پېژندپاڼه / کتنه', 'مشخصات کامل', 'Profile') },
                  {
                    id: 'grades',
                    label: tri(
                      'ازموینې، اطلاع‌نامه او نمرې',
                      'امتحانات، اطلاع‌نامه و نمرات',
                      'Exams, Report Card & Grades',
                    ),
                  },
                  {
                    id: 'books_stationery',
                    label: tri('کتابونه او قرطاسیه', 'کتاب‌ها و قرطاسیه', 'Books & Stationery'),
                  },
                  { id: 'guardians', label: tri('سرپرست / ولي', 'ولی / سرپرست', 'Guardians') },
                  { id: 'relatives', label: tri('خپلوان', 'اقارب', 'Relatives') },
                  { id: 'admission', label: tri('لومړی شمولیت', 'شمولیت اولیه', 'Admissions') },
                  { id: 'enrollment', label: tri('کلنی ثبت', 'ثبت سالانه', 'Enrollment') },
                  { id: 'status', label: tri('حالت سابقه', 'تاریخچه وضعیت', 'Status History') },
                  { id: 'exit', label: tri('تبدیلي / فراغت', 'انفکاک / فراغت', 'Exit History') },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`student-tab-${item.id}`}
                  onClick={() => setDetailTab(item.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                    detailTab === item.id
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {detailTab === 'overview' && (
              <ProfileSheetCard
                {...getStudentSheetProps(detailStudent)}
                showPrintActions
                onPrint={() => requestPrint(detailStudent)}
              />
            )}

            {detailTab === 'grades' && (
              <StudentAcademicRecordTab
                student={detailStudent}
                schoolName={schoolName}
                yearName={activeYearName}
                dossier={detailAcad.dossier}
                onPrintReportCard={() => setPrintReportCardStudent(detailStudent)}
              />
            )}

            {detailTab === 'books_stationery' && (
              <div className="space-y-5">
                {/* Summary Strip inside Student Profile */}
                {(() => {
                  const tbValue = detailAcad.textbooks.reduce(
                    (s, { dist, book }) =>
                      s + dist.Quantity * (dist.UnitPrice ?? book?.UnitPrice ?? 0),
                    0,
                  );
                  const stValue = detailAcad.stationery.reduce(
                    (s, sd) => {
                      const linkedItem = sd.StationeryItemId
                        ? (db.stationeryItems || []).find((x) => x.Id === sd.StationeryItemId)
                        : undefined;
                      return s + sd.Quantity * (sd.UnitPrice ?? linkedItem?.UnitPrice ?? 0);
                    },
                    0,
                  );
                  return (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="rounded-lg border border-teal-200/80 bg-teal-50/40 p-3 text-xs">
                        <div className="text-teal-800">{tri('درسي کتابونه', 'کتب درسی', 'Textbooks')}</div>
                        <div className="mt-1 font-bold text-slate-900 font-mono-num tabular-nums">
                          {detailAcad.textbooks.reduce((s, x) => s + x.dist.Quantity, 0)} {tri('جلده', 'جلد', 'books')} · {tbValue.toLocaleString()} {t.currency}
                        </div>
                      </div>
                      <div className="rounded-lg border border-sky-200/80 bg-sky-50/40 p-3 text-xs">
                        <div className="text-sky-800">{tri('قرطاسیه', 'قرطاسیه', 'Stationery')}</div>
                        <div className="mt-1 font-bold text-slate-900 font-mono-num tabular-nums">
                          {detailAcad.stationery.reduce((s, x) => s + x.Quantity, 0)} {tri('قلمه', 'قلم', 'items')} · {stValue.toLocaleString()} {t.currency}
                        </div>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs">
                        <div className="text-slate-600">{tri('د عمومي کتابتون امانتونه', 'امانات کتابخانه عمومی', 'Library Loans')}</div>
                        <div className="mt-1 font-bold text-slate-900 font-mono-num tabular-nums">
                          {detailAcad.loans.reduce((s, x) => s + (x.loan.Quantity ?? 1), 0)} {tri('جلده', 'جلد', 'copies')}
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Issued Textbooks */}
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                    <BookOpen className="w-4 h-4 text-teal-700" />
                    <span>{tri('ورکړل شوي درسي کتابونه', 'کتب درسی توزیع‌شده', 'Issued Textbooks')}</span>
                  </div>
                  {detailAcad.textbooks.length === 0 ? (
                    <div className="rounded-lg border border-slate-200 p-3 text-xs text-slate-500">
                      {tri('درسي کتاب نه دی ثبت شوی.', 'کتاب درسی ثبت نشده است.', 'No textbooks issued.')}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                      {detailAcad.textbooks.map(({ dist, book }) => {
                        const unitPrice = dist.UnitPrice ?? book?.UnitPrice ?? 0;
                        const totalVal = dist.Quantity * unitPrice;
                        const returnedQty = dist.ReturnedQuantity ?? 0;
                        return (
                          <div key={dist.Id} className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div>
                              <div className="font-medium text-slate-900">{book?.BookName || dist.TextbookId}</div>
                              <div className="text-slate-500">
                                {tri('تعداد', 'تعداد', 'Qty')}: <span className="font-mono-num">{dist.Quantity}</span>
                                {returnedQty > 0 && (
                                  <>
                                    {' · '}
                                    {tri('راټول شوي', 'برگشت‌شده', 'Returned')}:{' '}
                                    <span className="font-mono-num">{returnedQty}</span>
                                  </>
                                )}
                                {' · '}
                                {formatShamsiDate(dist.IssueDate, lang)} ·{' '}
                                {getInventoryConditionLabel(dist.Condition, lang)}
                                {totalVal > 0 && (
                                  <>
                                    {' · '}
                                    <span className="font-mono-num text-teal-800">
                                      {totalVal.toLocaleString()} {t.currency}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                            <StatusText
                              label={getDistributionStatusLabel(dist.Status, lang)}
                              tone={
                                dist.Status === 'Returned'
                                  ? 'neutral'
                                  : dist.Status === 'Partial'
                                    ? 'warning'
                                    : 'success'
                              }
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Library Books */}
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-800">
                    {tri('د کتابتون مستعار کتابونه', 'کتاب‌های امانت کتابخانه', 'Library Loans')}
                  </div>
                  {detailAcad.loans.length === 0 ? (
                    <div className="rounded-lg border border-slate-200 p-3 text-xs text-slate-500">
                      {tri('له کتابتون څخه کوم کتاب نه دی وړل شوی.', 'کتابی از کتابخانه امانت گرفته نشده است.', 'No library book loans.')}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                      {detailAcad.loans.map(({ loan, book }) => {
                        const effStatus = computeEffectiveLibraryLoanStatus(loan, todayShamsiISO());
                        return (
                          <div key={loan.Id} className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div>
                              <div className="font-medium text-slate-900">
                                {book?.Title || loan.BookId}{' '}
                                {(loan.Quantity ?? 1) > 1 && (
                                  <span className="font-mono-num text-slate-600">×{loan.Quantity}</span>
                                )}
                              </div>
                              <div className="text-slate-500 font-mono-num">
                                {formatShamsiDate(loan.IssueDate, lang)} → {formatShamsiDate(loan.DueDate, lang)}
                              </div>
                            </div>
                            <StatusText
                              label={getLibraryLoanStatusLabel(effStatus, lang)}
                              tone={
                                effStatus === 'Returned'
                                  ? 'success'
                                  : effStatus === 'Overdue' || effStatus === 'Lost'
                                    ? 'danger'
                                    : 'warning'
                              }
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Stationery Issued + Warehouse/Stock Synced Quick Add */}
                <div className="space-y-2.5">
                  <div className="text-xs font-semibold text-slate-800">
                    {tri('ورکړل شوې قرطاسیه', 'قرطاسیه توزیع‌شده', 'Issued Stationery')}
                  </div>
                  {detailAcad.stationery.length === 0 ? (
                    <div className="rounded-lg border border-slate-200 p-3 text-xs text-slate-500">
                      {tri('قرطاسیه نه ده ثبت شوې.', 'قرطاسیه ثبت نشده است.', 'No stationery issued yet.')}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                      {detailAcad.stationery.map((sd) => {
                        const linkedItem = sd.StationeryItemId
                          ? (db.stationeryItems || []).find((x) => x.Id === sd.StationeryItemId)
                          : undefined;
                        const unitPrice = sd.UnitPrice ?? linkedItem?.UnitPrice ?? 0;
                        const totalVal = sd.Quantity * unitPrice;
                        const settled = (sd.ReturnedQuantity || 0) + (sd.LostDamagedQuantity || 0);
                        const unsettledQty = Math.max(0, sd.Quantity - settled);
                        return (
                          <div key={sd.Id} className="p-3 flex items-center justify-between gap-2 text-xs">
                            <div>
                              <div className="font-medium text-slate-900 flex flex-wrap items-center gap-2">
                                <span>
                                  {sd.ItemName} × <span className="font-mono-num">{sd.Quantity}</span>
                                </span>
                                <StatusText
                                  label={getDistributionStatusLabel(sd.Status || 'Distributed', lang)}
                                  tone={sd.Status === 'Returned' ? 'neutral' : sd.Status === 'Partial' ? 'warning' : 'success'}
                                />
                              </div>
                              <div className="text-slate-500">
                                {formatShamsiDate(sd.Date, lang)}
                                {totalVal > 0 && (
                                  <>
                                    {' · '}
                                    <span className="font-mono-num text-teal-800">
                                      {totalVal.toLocaleString()} {t.currency}
                                    </span>
                                  </>
                                )}
                                {sd.Notes ? ` · ${sd.Notes}` : ''}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                updateDb(
                                  (prev) => {
                                    let nextStationeryItems = prev.stationeryItems || [];
                                    let nextInventoryItems = prev.inventoryItems;
                                    if (sd.StationeryItemId && unsettledQty > 0) {
                                      const target = nextStationeryItems.find(
                                        (x) => x.Id === sd.StationeryItemId,
                                      );
                                      if (target) {
                                        nextStationeryItems = nextStationeryItems.map((x) =>
                                          x.Id === sd.StationeryItemId
                                            ? {
                                                ...x,
                                                DistributedCount: Math.max(
                                                  0,
                                                  x.DistributedCount - unsettledQty,
                                                ),
                                              }
                                            : x,
                                        );
                                        if (target.InventoryItemId) {
                                          nextInventoryItems = nextInventoryItems.map((inv) =>
                                            inv.Id === target.InventoryItemId
                                              ? {
                                                  ...inv,
                                                  CurrentQuantity: inv.CurrentQuantity + unsettledQty,
                                                }
                                              : inv,
                                          );
                                        }
                                      }
                                    }
                                    return {
                                      ...prev,
                                      stationeryItems: nextStationeryItems,
                                      inventoryItems: nextInventoryItems,
                                      stationeryDistribution: prev.stationeryDistribution.filter(
                                        (x) => x.Id !== sd.Id,
                                      ),
                                    };
                                  },
                                  {
                                    action: 'DELETE_STUDENT_STATIONERY',
                                    module: 'Students',
                                    recordId: sd.Id,
                                    details: `Removed stationery ${sd.ItemName} from ${detailStudent.FirstName}`,
                                  },
                                )
                              }
                              className="text-red-600 hover:underline cursor-pointer"
                            >
                              {t.delete}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {stationeryError && (
                    <div className="rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-700">
                      {stationeryError}
                    </div>
                  )}

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      setStationeryError('');
                      if (stationeryForm.Quantity <= 0) return;

                      const linkedItem = stationeryForm.StationeryItemId
                        ? (db.stationeryItems || []).find(
                            (x) => x.Id === stationeryForm.StationeryItemId,
                          )
                        : undefined;
                      const finalName = linkedItem
                        ? linkedItem.ItemName
                        : stationeryForm.ItemName.trim();
                      if (!finalName) return;

                      if (linkedItem) {
                        const check = applyDistributionStockDelta({
                          receivedCount: linkedItem.ReceivedCount,
                          distributedCount: linkedItem.DistributedCount,
                          lostDamagedCount: linkedItem.LostDamagedCount,
                          oldQty: 0,
                          newQty: stationeryForm.Quantity,
                        });
                        if (!check.ok) {
                          setStationeryError(
                            tri(
                              'د دې قرطاسیې موجودي کافي نه ده!',
                              'موجودی این قلم قرطاسیه کافی نیست!',
                              'Insufficient stationery stock!',
                            ),
                          );
                          return;
                        }
                      }

                      const recId = uid('sd');
                      const effectivePrice = linkedItem
                        ? linkedItem.UnitPrice || stationeryForm.UnitPrice || 0
                        : stationeryForm.UnitPrice || 0;

                      updateDb(
                        (prev) => {
                          let nextStationeryItems = prev.stationeryItems || [];
                          let nextInventoryItems = prev.inventoryItems;

                          if (linkedItem) {
                            nextStationeryItems = nextStationeryItems.map((st) =>
                              st.Id === linkedItem.Id
                                ? { ...st, DistributedCount: st.DistributedCount + stationeryForm.Quantity }
                                : st,
                            );
                            if (linkedItem.InventoryItemId) {
                              nextInventoryItems = nextInventoryItems.map((inv) =>
                                inv.Id === linkedItem.InventoryItemId
                                  ? {
                                      ...inv,
                                      CurrentQuantity: Math.max(
                                        0,
                                        inv.CurrentQuantity - stationeryForm.Quantity,
                                      ),
                                    }
                                  : inv,
                              );
                            }
                          }

                          return {
                            ...prev,
                            stationeryItems: nextStationeryItems,
                            inventoryItems: nextInventoryItems,
                            stationeryDistribution: [
                              {
                                Id: recId,
                                StationeryItemId: linkedItem?.Id,
                                StudentId: detailStudent.Id,
                                ItemName: finalName,
                                Quantity: stationeryForm.Quantity,
                                ReturnedQuantity: 0,
                                LostDamagedQuantity: 0,
                                UnitPrice: effectivePrice,
                                Date: stationeryForm.Date || todayShamsiISO(),
                                SchoolYearId: activeYearId,
                                Condition: 'New',
                                Status: 'Distributed',
                                Notes: stationeryForm.Notes.trim(),
                              },
                              ...prev.stationeryDistribution,
                            ],
                          };
                        },
                        {
                          action: 'ISSUE_STATIONERY',
                          module: 'Students',
                          recordId: recId,
                          details: `Issued ${finalName} (${stationeryForm.Quantity}) to ${detailStudent.FirstName}`,
                        },
                      );
                      setStationeryForm({
                        StationeryItemId: '',
                        ItemName: '',
                        Quantity: 1,
                        UnitPrice: 0,
                        Date: todayShamsiISO(),
                        Notes: '',
                      });
                    }}
                    className="space-y-2 pt-2"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-6 gap-2">
                      <select
                        aria-label={tri('د قرطاسیې انتخاب', 'انتخاب قرطاسیه', 'Select Stationery')}
                        className={`${selectClassName} sm:col-span-2`}
                        value={stationeryForm.StationeryItemId}
                        onChange={(e) => {
                          const selectedId = e.target.value;
                          const matched = (db.stationeryItems || []).find((x) => x.Id === selectedId);
                          setStationeryError('');
                          setStationeryForm({
                            ...stationeryForm,
                            StationeryItemId: selectedId,
                            ItemName: matched ? matched.ItemName : '',
                            UnitPrice: matched ? matched.UnitPrice || 0 : stationeryForm.UnitPrice,
                          });
                        }}
                      >
                        <option value="">
                          {tri('ازاد / دستی ثبت', 'ثبت دستی آزاد', 'Custom / Free Entry')}
                        </option>
                        {(db.stationeryItems || []).map((st) => (
                          <option key={st.Id} value={st.Id}>
                            {st.ItemName} ({tri('پاتې', 'باقی', 'Rem')}: {computeStationeryRemaining(st)} · {(st.UnitPrice || 0).toLocaleString()} {t.currency})
                          </option>
                        ))}
                      </select>
                      {!stationeryForm.StationeryItemId ? (
                        <input
                          placeholder={tri('د قرطاسیې نوم (لکه کتابچه، قلم)', 'نام قلم قرطاسیه', 'Stationery item')}
                          className={`${inputClassName} sm:col-span-2`}
                          value={stationeryForm.ItemName}
                          onChange={(e) => setStationeryForm({ ...stationeryForm, ItemName: e.target.value })}
                          required
                        />
                      ) : (
                        <input
                          readOnly
                          className={`${inputClassName} sm:col-span-2 bg-slate-50`}
                          value={stationeryForm.ItemName}
                        />
                      )}
                      <input
                        type="number"
                        min={1}
                        aria-label={tri('تعداد', 'تعداد', 'Quantity')}
                        placeholder={tri('تعداد', 'تعداد', 'Qty')}
                        className={inputClassName}
                        value={stationeryForm.Quantity}
                        onChange={(e) =>
                          setStationeryForm({ ...stationeryForm, Quantity: Number(e.target.value) })
                        }
                        required
                      />
                      <input
                        type="number"
                        min={0}
                        aria-label={tri('فی قیمت', 'قیمت فی واحد', 'Unit Price')}
                        placeholder={tri('فی قیمت', 'قیمت فی واحد', 'Unit Price')}
                        className={inputClassName}
                        value={stationeryForm.UnitPrice}
                        onChange={(e) =>
                          setStationeryForm({ ...stationeryForm, UnitPrice: Number(e.target.value) })
                        }
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        placeholder={t.notes}
                        className={`${inputClassName} flex-1 min-w-[180px]`}
                        value={stationeryForm.Notes}
                        onChange={(e) => setStationeryForm({ ...stationeryForm, Notes: e.target.value })}
                      />
                      <button
                        type="submit"
                        className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer whitespace-nowrap"
                      >
                        {tri('قرطاسیه ثبتول', 'ثبت قرطاسیه', 'Add Stationery')}
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}

            {detailTab === 'guardians' && (
              <div className="space-y-4">
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {db.studentGuardians
                    .filter((g) => g.StudentId === detailStudent.Id)
                    .map((g) => (
                      <div key={g.Id} className="p-3 flex items-center justify-between text-xs">
                        <div>
                          <div className="font-medium text-slate-900">
                            {g.Name} ({g.Relation}) {g.IsEmergencyContact ? `· ${tri('بیړنۍ اړیکه', 'تماس عاجل', 'Emergency')}` : ''}
                          </div>
                          <div className="text-slate-500">
                            {g.Phone} · {g.Address}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            updateDb((prev) => ({
                              ...prev,
                              studentGuardians: prev.studentGuardians.filter((x) => x.Id !== g.Id),
                            }))
                          }
                          className="text-red-600 hover:underline cursor-pointer"
                        >
                          {t.delete}
                        </button>
                      </div>
                    ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!guardianForm.Name.trim() || !guardianForm.Phone.trim()) return;
                    updateDb((prev) => ({
                      ...prev,
                      studentGuardians: [
                        ...prev.studentGuardians,
                        { Id: uid('sg'), StudentId: detailStudent.Id, ...guardianForm },
                      ],
                    }));
                    setGuardianForm({
                      Name: '',
                      Relation: 'پلار',
                      Phone: '',
                      Address: '',
                      IsEmergencyContact: true,
                    });
                  }}
                  className="grid grid-cols-1 sm:grid-cols-4 gap-2"
                >
                  <input
                    placeholder={t.name}
                    className={inputClassName}
                    value={guardianForm.Name}
                    onChange={(e) => setGuardianForm({ ...guardianForm, Name: e.target.value })}
                    required
                  />
                  <input
                    placeholder={tri('اړیکه', 'نسبت', 'Relation')}
                    className={inputClassName}
                    value={guardianForm.Relation}
                    onChange={(e) => setGuardianForm({ ...guardianForm, Relation: e.target.value })}
                  />
                  <input
                    placeholder={t.common.phone}
                    className={inputClassName}
                    value={guardianForm.Phone}
                    onChange={(e) => setGuardianForm({ ...guardianForm, Phone: e.target.value })}
                    required
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-teal-700 px-3 py-2 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer"
                  >
                    {t.add}
                  </button>
                </form>
              </div>
            )}

            {detailTab === 'relatives' && (
              <div className="space-y-4">
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {db.studentRelatives
                    .filter((r) => r.StudentId === detailStudent.Id)
                    .map((r) => (
                      <div key={r.Id} className="p-3 flex items-center justify-between text-xs">
                        <span>
                          {r.Name} ({r.Relation}) · {r.Phone}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateDb((prev) => ({
                              ...prev,
                              studentRelatives: prev.studentRelatives.filter((x) => x.Id !== r.Id),
                            }))
                          }
                          className="text-red-600 hover:underline cursor-pointer"
                        >
                          {t.delete}
                        </button>
                      </div>
                    ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!relativeForm.Name.trim()) return;
                    updateDb((prev) => ({
                      ...prev,
                      studentRelatives: [
                        ...prev.studentRelatives,
                        { Id: uid('sr'), StudentId: detailStudent.Id, ...relativeForm },
                      ],
                    }));
                    setRelativeForm({ Name: '', Relation: '', Phone: '', Notes: '' });
                  }}
                  className="grid grid-cols-1 sm:grid-cols-4 gap-2"
                >
                  <input
                    placeholder={t.name}
                    className={inputClassName}
                    value={relativeForm.Name}
                    onChange={(e) => setRelativeForm({ ...relativeForm, Name: e.target.value })}
                    required
                  />
                  <input
                    placeholder={tri('اړیکه', 'نسبت', 'Relation')}
                    className={inputClassName}
                    value={relativeForm.Relation}
                    onChange={(e) => setRelativeForm({ ...relativeForm, Relation: e.target.value })}
                  />
                  <input
                    placeholder={t.common.phone}
                    className={inputClassName}
                    value={relativeForm.Phone}
                    onChange={(e) => setRelativeForm({ ...relativeForm, Phone: e.target.value })}
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-teal-700 px-3 py-2 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer"
                  >
                    {t.add}
                  </button>
                </form>
              </div>
            )}

            {detailTab === 'admission' && (
              <div className="space-y-4">
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {db.studentAdmissions
                    .filter((a) => a.StudentId === detailStudent.Id)
                    .map((a) => (
                      <div key={a.Id} className="p-3 text-xs flex justify-between">
                        <div>
                          <div className="font-medium text-slate-900">
                            {a.AdmissionLetterNumber} · {formatShamsiDate(a.AdmissionDate, lang)}
                          </div>
                          <div className="text-slate-500">
                            {a.PreviousSchool} · {a.TransferLetterNumber}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            updateDb((prev) => ({
                              ...prev,
                              studentAdmissions: prev.studentAdmissions.filter((x) => x.Id !== a.Id),
                            }))
                          }
                          className="text-red-600 hover:underline cursor-pointer"
                        >
                          {t.delete}
                        </button>
                      </div>
                    ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    updateDb((prev) => ({
                      ...prev,
                      studentAdmissions: [
                        ...prev.studentAdmissions,
                        { Id: uid('sa'), StudentId: detailStudent.Id, ...admissionForm },
                      ],
                    }));
                    setAdmissionForm({ ...admissionForm, AdmissionLetterNumber: '', PreviousSchool: '' });
                  }}
                  className="grid grid-cols-1 sm:grid-cols-3 gap-2"
                >
                  <input
                    placeholder={tri('مکتوب شمېره', 'شماره مکتوب', 'Admission Letter No.')}
                    className={inputClassName}
                    value={admissionForm.AdmissionLetterNumber}
                    onChange={(e) =>
                      setAdmissionForm({ ...admissionForm, AdmissionLetterNumber: e.target.value })
                    }
                    required
                  />
                  <input
                    placeholder={tri('مخکینی ښوونځی', 'مکتب قبلی', 'Previous School')}
                    className={inputClassName}
                    value={admissionForm.PreviousSchool}
                    onChange={(e) =>
                      setAdmissionForm({ ...admissionForm, PreviousSchool: e.target.value })
                    }
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-teal-700 px-3 py-2 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer"
                  >
                    {t.add}
                  </button>
                </form>
              </div>
            )}

            {detailTab === 'enrollment' && (
              <div className="space-y-4">
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {db.studentEnrollments
                    .filter((en) => en.StudentId === detailStudent.Id)
                    .map((en) => (
                      <div key={en.Id} className="p-3 flex items-center justify-between text-xs">
                        <span>
                          {db.schoolYears.find((y) => y.Id === en.SchoolYearId)?.YearName} ·{' '}
                          {getClassSectionLabel(en.ClassSectionId)} ·{' '}
                          {getEnrollmentStatusLabel(en.Status, lang)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateDb((prev) => ({
                              ...prev,
                              studentEnrollments: prev.studentEnrollments.filter((x) => x.Id !== en.Id),
                            }))
                          }
                          className="text-red-600 hover:underline cursor-pointer"
                        >
                          {t.delete}
                        </button>
                      </div>
                    ))}
                </div>
                <div className="flex gap-2">
                  <select
                    className={selectClassName}
                    value={enrollClassSectionId}
                    onChange={(e) => setEnrollClassSectionId(e.target.value)}
                  >
                    <option value="">{tri('ټولګی انتخاب کړئ...', 'انتخاب صنف...', 'Select class section...')}</option>
                    {activeClassSections.map((cs) => (
                      <option key={cs.Id} value={cs.Id}>
                        {getClassSectionLabel(cs.Id)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      if (!enrollClassSectionId) return;
                      updateDb((prev) => ({
                        ...prev,
                        studentEnrollments: [
                          ...prev.studentEnrollments.filter(
                            (e) => !(e.StudentId === detailStudent.Id && e.SchoolYearId === activeYearId),
                          ),
                          {
                            Id: uid('se'),
                            StudentId: detailStudent.Id,
                            SchoolYearId: activeYearId,
                            ClassSectionId: enrollClassSectionId,
                            EnrollmentDate: todayShamsiISO(),
                            Status: 'Active',
                            Notes: '',
                          },
                        ],
                      }));
                      setEnrollClassSectionId('');
                    }}
                    className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap cursor-pointer"
                  >
                    {t.save}
                  </button>
                </div>
              </div>
            )}

            {detailTab === 'status' && (
              <div className="space-y-4">
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {db.studentStatusHistory
                    .filter((sh) => sh.StudentId === detailStudent.Id)
                    .map((sh) => (
                      <div key={sh.Id} className="p-3 flex items-center justify-between text-xs">
                        <span>
                          {getStudentStatusLabel(sh.Status, lang)} · {formatShamsiDate(sh.Date, lang)} ·{' '}
                          {sh.Reason} (#{sh.DocumentNumber})
                        </span>
                      </div>
                    ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    updateDb((prev) => ({
                      ...prev,
                      studentStatusHistory: [
                        ...prev.studentStatusHistory,
                        { Id: uid('ssh'), StudentId: detailStudent.Id, ...statusForm },
                      ],
                    }));
                    setStatusForm({ ...statusForm, Reason: '', DocumentNumber: '' });
                  }}
                  className="grid grid-cols-1 sm:grid-cols-4 gap-2"
                >
                  <input
                    placeholder={t.status}
                    className={inputClassName}
                    value={statusForm.Status}
                    onChange={(e) => setStatusForm({ ...statusForm, Status: e.target.value })}
                    required
                  />
                  <input
                    placeholder={tri('علت', 'دلیل', 'Reason')}
                    className={inputClassName}
                    value={statusForm.Reason}
                    onChange={(e) => setStatusForm({ ...statusForm, Reason: e.target.value })}
                  />
                  <input
                    placeholder={tri('سند شمېره', 'شماره سند', 'Doc No.')}
                    className={inputClassName}
                    value={statusForm.DocumentNumber}
                    onChange={(e) => setStatusForm({ ...statusForm, DocumentNumber: e.target.value })}
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-teal-700 px-3 py-2 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer"
                  >
                    {t.add}
                  </button>
                </form>
              </div>
            )}

            {detailTab === 'exit' && (
              <div className="space-y-4">
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {db.studentExitHistory
                    .filter((ex) => ex.StudentId === detailStudent.Id)
                    .map((ex) => (
                      <div key={ex.Id} className="p-3 flex items-center justify-between text-xs">
                        <span>
                          {getStudentStatusLabel(ex.ExitStatus, lang)} ·{' '}
                          {formatShamsiDate(ex.ExitDate, lang)} · {ex.NewSchool} (#{ex.LetterNumber})
                        </span>
                      </div>
                    ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    updateDb((prev) => ({
                      ...prev,
                      studentExitHistory: [
                        ...prev.studentExitHistory,
                        { Id: uid('sex'), StudentId: detailStudent.Id, ...exitForm },
                      ],
                      students: prev.students.map((s) =>
                        s.Id === detailStudent.Id ? { ...s, Status: exitForm.ExitStatus } : s,
                      ),
                    }));
                  }}
                  className="grid grid-cols-1 sm:grid-cols-4 gap-2"
                >
                  <select
                    className={selectClassName}
                    value={exitForm.ExitStatus}
                    onChange={(e) =>
                      setExitForm({
                        ...exitForm,
                        ExitStatus: e.target.value as StudentExitHistory['ExitStatus'],
                      })
                    }
                  >
                    <option value="Transferred">{getStudentStatusLabel('Transferred', lang)}</option>
                    <option value="Graduated">{getStudentStatusLabel('Graduated', lang)}</option>
                    <option value="Dropped">{getStudentStatusLabel('Dropped', lang)}</option>
                  </select>
                  <input
                    placeholder={tri('نوی ښوونځی', 'مکتب جدید', 'New School')}
                    className={inputClassName}
                    value={exitForm.NewSchool}
                    onChange={(e) => setExitForm({ ...exitForm, NewSchool: e.target.value })}
                  />
                  <input
                    placeholder={tri('مکتوب شمېره', 'شماره مکتوب', 'Letter No.')}
                    className={inputClassName}
                    value={exitForm.LetterNumber}
                    onChange={(e) => setExitForm({ ...exitForm, LetterNumber: e.target.value })}
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-teal-700 px-3 py-2 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer"
                  >
                    {t.save}
                  </button>
                </form>
              </div>
            )}
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={!!deleteId}
        message={t.confirmDelete}
        confirmLabel={t.delete}
        cancelLabel={t.cancel}
        onCancel={() => setDeleteId(null)}
        onConfirm={() => {
          if (deleteId) {
            updateDb(
              (prev) => ({
                ...prev,
                students: prev.students.filter((s) => s.Id !== deleteId),
                studentEnrollments: prev.studentEnrollments.filter((e) => e.StudentId !== deleteId),
                studentAttendance: prev.studentAttendance.filter((a) => a.StudentId !== deleteId),
                studentGuardians: prev.studentGuardians.filter((g) => g.StudentId !== deleteId),
                studentRelatives: prev.studentRelatives.filter((r) => r.StudentId !== deleteId),
                studentAdmissions: prev.studentAdmissions.filter((a) => a.StudentId !== deleteId),
                studentStatusHistory: prev.studentStatusHistory.filter((h) => h.StudentId !== deleteId),
                studentExitHistory: prev.studentExitHistory.filter((x) => x.StudentId !== deleteId),
                grades: prev.grades.filter((gr) => gr.StudentId !== deleteId),
                libraryTransactions: prev.libraryTransactions.filter((lt) => lt.StudentId !== deleteId),
                textbookDistribution: prev.textbookDistribution.filter((td) => td.StudentId !== deleteId),
                textbookReturns: prev.textbookReturns.filter((tr) => tr.StudentId !== deleteId),
                stationeryDistribution: prev.stationeryDistribution.filter((sd) => sd.StudentId !== deleteId),
                stationeryReturns: (prev.stationeryReturns || []).filter((sr) => sr.StudentId !== deleteId),
              }),
              {
                action: 'DELETE',
                module: 'Students',
                recordId: deleteId,
                details: 'Deleted student and cascaded linked records',
              },
            );
          }
          setDeleteId(null);
        }}
      />

      {printStudent && (
        <PrintableSheetPortal
          open={Boolean(printStudent)}
          {...getStudentSheetProps(printStudent)}
        />
      )}

      {printReportCardStudent && (
        <StudentReportCardPrintPortal
          open={Boolean(printReportCardStudent)}
          student={printReportCardStudent}
          schoolName={schoolName}
          yearName={activeYearName}
          dossier={buildStudentAcademicDossier(db, printReportCardStudent.Id, activeYearId)}
        />
      )}

      <BulkDeleteModal
        open={bulkDeleteOpen}
        onClose={() => setBulkDeleteOpen(false)}
        lockedDomain="students"
        initialClassSectionId={classFilter !== 'ALL' ? classFilter : undefined}
        title={tri('د زده‌کوونکو ډله‌ییز حذف (د ټولګي يا ټولو په اساس)', 'حذف گروهی شاگردان (بر اساس صنف یا همه)', 'Bulk Delete Students')}
      />
    </div>
  );
};
