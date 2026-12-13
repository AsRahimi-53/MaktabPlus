import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Edit2,
  Eye,
  FileText,
  ImagePlus,
  Inbox,
  Paperclip,
  Plus,
  Printer,
  ScrollText,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import { uid, useDatabase, useModuleSubTab } from '../context/DatabaseContext';
import { useI18n } from '../context/I18nContext';
import { Field, inputClassName, selectClassName, selectInlineClassName } from '../components/common/FormField';
import { ConfirmModal, Modal } from '../components/common/Modal';
import { StatusText } from '../components/common/StatusText';
import { ExportButtons } from '../components/common/ExportButtons';
import { ShamsiDateInput } from '../components/common/ShamsiDateInput';
import { PrintableSheetPortal, ProfileSheetCard } from '../components/common/PrintableProfileSheet';
import { usePrintRecord } from '../hooks/usePrintRecord';
import {
  buildCorrespondenceProfileFields,
  computeCorrespondenceStats,
  filterCorrespondenceRecords,
  generateNextCorrespondenceNumber,
  validateCorrespondenceInput,
} from '../logic/correspondence';
import { getSubMenuLabel, getVisibleModuleSubMenus } from '../logic/navigation';
import { resizeImageFileToDataUrl, validatePhotoFile } from '../utils/photo';
import { formatShamsiDate, todayShamsiDateTimeISO, todayShamsiISO } from '../utils/date';
import type {
  CorrespondencePriority,
  CorrespondenceRecord,
  CorrespondenceStatus,
  CorrespondenceType,
} from '../types/schema';

type CorrespondenceTab = 'incoming' | 'outgoing' | 'documents' | 'reports';

interface CorrespondenceFormState {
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
  AttachmentDataUrl: string;
  Notes: string;
  SchoolYearId: string;
}

export const CorrespondenceView: React.FC = () => {
  const { db, activeYearId, currentUser, userAccess, canMutateNow, updateDb } = useDatabase();
  const { lang, t, tri } = useI18n();
  const [tab, setTab] = useModuleSubTab<CorrespondenceTab>('correspondence', 'incoming');

  const visibleTabs = useMemo(
    () => getVisibleModuleSubMenus('correspondence', userAccess),
    [userAccess],
  );

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | CorrespondenceStatus>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | CorrespondencePriority>('ALL');
  const [reportTypeFilter, setReportTypeFilter] = useState<'ALL' | CorrespondenceType>('ALL');
  const [yearScope, setYearScope] = useState<'current' | 'all'>('current');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<CorrespondenceRecord | null>(null);
  const [viewingRecord, setViewingRecord] = useState<CorrespondenceRecord | null>(null);
  const { printItem: printingRecord, requestPrint: triggerSingleLetterPrint } =
    usePrintRecord<CorrespondenceRecord>();

  const schoolName = db?.schools[0]?.Name || t.appName;
  const activeYearName =
    db?.schoolYears.find((y) => y.Id === activeYearId)?.YearName || '1405';

  const createDefaultForm = (type: CorrespondenceType): CorrespondenceFormState => {
    const today = todayShamsiISO();
    const records = db?.correspondence || [];
    return {
      RecordNumber: generateNextCorrespondenceNumber(records, type, today),
      LetterNumber: '',
      Type: type,
      Date: today,
      ReferenceNumber: '',
      ReferenceDate: '',
      Sender: type === 'Outgoing' ? schoolName : '',
      Recipient: type === 'Incoming' ? schoolName : '',
      Department: '',
      Subject: '',
      Summary: '',
      Priority: 'Normal',
      Status: type === 'Outgoing' ? 'Archived' : 'Pending',
      AttachmentName: '',
      AttachmentDataUrl: '',
      Notes: '',
      SchoolYearId: activeYearId || db?.schoolYears[0]?.Id || '',
    };
  };

  const [form, setForm] = useState<CorrespondenceFormState>(() => createDefaultForm('Incoming'));

  const allRecords = db?.correspondence || [];

  const stats = useMemo(
    () =>
      computeCorrespondenceStats(
        allRecords,
        yearScope === 'current' ? activeYearId : undefined,
      ),
    [allRecords, yearScope, activeYearId],
  );

  const activeTypeFilter: 'ALL' | CorrespondenceType =
    tab === 'incoming'
      ? 'Incoming'
      : tab === 'outgoing'
        ? 'Outgoing'
        : tab === 'documents'
          ? 'Document'
          : reportTypeFilter;

  const filteredRecords = useMemo(
    () =>
      filterCorrespondenceRecords(allRecords, {
        type: activeTypeFilter,
        status: statusFilter,
        priority: priorityFilter,
        schoolYearId: yearScope === 'current' ? activeYearId : undefined,
        query: search,
      }),
    [allRecords, activeTypeFilter, statusFilter, priorityFilter, yearScope, activeYearId, search],
  );

  if (!db) return null;

  const canCreate = canMutateNow('correspondence', 'create');
  const canEdit = canMutateNow('correspondence', 'edit');
  const canDelete = canMutateNow('correspondence', 'delete');

  const typeLabel = (type: CorrespondenceType) => {
    if (type === 'Incoming') return tri('وارده مکتوب', 'مکتوب وارده', 'Incoming');
    if (type === 'Outgoing') return tri('صادره مکتوب', 'مکتوب صادره', 'Outgoing');
    return tri('رسمي سند / مصوبه', 'سند / مصوبه', 'Document');
  };

  const priorityLabel = (p: CorrespondencePriority) => {
    if (p === 'Urgent') return tri('عاجل', 'عاجل', 'Urgent');
    if (p === 'Confidential') return tri('محرم', 'محرمانه', 'Confidential');
    return tri('عادي', 'عادی', 'Normal');
  };

  const priorityTone = (p: CorrespondencePriority): 'danger' | 'warning' | 'neutral' => {
    if (p === 'Urgent') return 'danger';
    if (p === 'Confidential') return 'warning';
    return 'neutral';
  };

  const statusLabel = (s: CorrespondenceStatus) => {
    if (s === 'Pending') return tri('په تمه / تعقیب', 'در انتظار', 'Pending');
    if (s === 'InProgress') return tri('تر کار لاندې', 'در حال اجرا', 'In Progress');
    if (s === 'Replied') return tri('ځواب شوی', 'پاسخ داده شده', 'Replied');
    return tri('ارشیف / بشپړ', 'آرشیف / تکمیل', 'Archived');
  };

  const statusTone = (
    s: CorrespondenceStatus,
  ): 'warning' | 'success' | 'neutral' => {
    if (s === 'Pending' || s === 'InProgress') return 'warning';
    if (s === 'Replied') return 'success';
    return 'neutral';
  };

  const openCreateModal = () => {
    const defaultType: CorrespondenceType =
      tab === 'outgoing' ? 'Outgoing' : tab === 'documents' ? 'Document' : 'Incoming';
    setEditingId(null);
    setFormError('');
    setPhotoError('');
    setForm(createDefaultForm(defaultType));
    setModalOpen(true);
  };

  const openEditModal = (rec: CorrespondenceRecord) => {
    setEditingId(rec.Id);
    setFormError('');
    setPhotoError('');
    setForm({
      RecordNumber: rec.RecordNumber,
      LetterNumber: rec.LetterNumber,
      Type: rec.Type,
      Date: rec.Date,
      ReferenceNumber: rec.ReferenceNumber || '',
      ReferenceDate: rec.ReferenceDate || '',
      Sender: rec.Sender,
      Recipient: rec.Recipient,
      Department: rec.Department || '',
      Subject: rec.Subject,
      Summary: rec.Summary || '',
      Priority: rec.Priority,
      Status: rec.Status,
      AttachmentName: rec.AttachmentName || '',
      AttachmentDataUrl: rec.AttachmentDataUrl || '',
      Notes: rec.Notes || '',
      SchoolYearId: rec.SchoolYearId || activeYearId || '',
    });
    setModalOpen(true);
  };

  const handleTypeChange = (nextType: CorrespondenceType) => {
    setForm((prev) => {
      const nextNum = !editingId
        ? generateNextCorrespondenceNumber(allRecords, nextType, prev.Date || todayShamsiISO())
        : prev.RecordNumber;
      const nextSender =
        nextType === 'Outgoing' && (!prev.Sender || prev.Sender === schoolName)
          ? schoolName
          : prev.Type === 'Outgoing' && prev.Sender === schoolName
            ? ''
            : prev.Sender;
      const nextRecipient =
        nextType === 'Incoming' && (!prev.Recipient || prev.Recipient === schoolName)
          ? schoolName
          : prev.Type === 'Incoming' && prev.Recipient === schoolName
            ? ''
            : prev.Recipient;
      return {
        ...prev,
        Type: nextType,
        RecordNumber: nextNum,
        Sender: nextSender,
        Recipient: nextRecipient,
      };
    });
  };

  const handleScanUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoError('');
    const check = validatePhotoFile(file);
    if (!check.valid) {
      setForm((prev) => ({ ...prev, AttachmentName: file.name, AttachmentDataUrl: '' }));
      setPhotoError(
        tri(
          'یوازې د فایل نوم ثبت شو (د انځور مخکتنې لپاره JPG/PNG/WebP انتخاب کړئ).',
          'فقط نام فایل ثبت شد (برای پیش‌نمایش تصویر JPG/PNG/WebP انتخاب کنید).',
          'Filename saved (select JPG/PNG/WebP for compressed image preview).',
        ),
      );
      return;
    }
    try {
      const compressed = await resizeImageFileToDataUrl(file);
      setForm((prev) => ({
        ...prev,
        AttachmentName: file.name,
        AttachmentDataUrl: compressed,
      }));
    } catch {
      setPhotoError(
        tri(
          'د انځور پروسس ناکام شو.',
          'پردازش تصویر ناموفق بود.',
          'Failed to process attachment image.',
        ),
      );
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const validation = validateCorrespondenceInput({
      type: form.Type,
      date: form.Date,
      subject: form.Subject,
      sender: form.Sender,
      recipient: form.Recipient,
      letterNumber: form.LetterNumber,
    });
    if (!validation.ok) {
      if (validation.errorKey === 'emptyLetterNumber') {
        setFormError(tri('د مکتوب رسمي شمېره اړینه ده.', 'شماره مکتوب ضروری است.', 'Official letter number is required.'));
      } else if (validation.errorKey === 'emptyDate') {
        setFormError(tri('نېټه اړینه ده.', 'تاریخ ضروری است.', 'Date is required.'));
      } else if (validation.errorKey === 'emptySubject') {
        setFormError(tri('د مکتوب موضوع اړینه ده.', 'موضوع مکتوب ضروری است.', 'Subject is required.'));
      } else if (validation.errorKey === 'emptySender') {
        setFormError(tri('د لېږونکي اداره / نوم اړین دی.', 'نام مرجع ارسال‌کننده ضروری است.', 'Sender is required.'));
      } else if (validation.errorKey === 'emptyRecipient') {
        setFormError(tri('د ترلاسه کوونکي اداره / نوم اړین دی.', 'نام مرجع دریافت‌کننده ضروری است.', 'Recipient is required.'));
      }
      return;
    }

    const now = todayShamsiDateTimeISO();
    const recNum =
      form.RecordNumber.trim() ||
      generateNextCorrespondenceNumber(allRecords, form.Type, form.Date);

    if (editingId) {
      const ok = updateDb(
        (prev) => ({
          ...prev,
          correspondence: (prev.correspondence || []).map((r) =>
            r.Id === editingId
              ? {
                  ...r,
                  RecordNumber: recNum,
                  LetterNumber: form.LetterNumber.trim(),
                  Type: form.Type,
                  Date: form.Date.trim(),
                  ReferenceNumber: form.ReferenceNumber.trim(),
                  ReferenceDate: form.ReferenceDate.trim(),
                  Sender: form.Sender.trim(),
                  Recipient: form.Recipient.trim(),
                  Department: form.Department.trim(),
                  Subject: form.Subject.trim(),
                  Summary: form.Summary.trim(),
                  Priority: form.Priority,
                  Status: form.Status,
                  AttachmentName: form.AttachmentName.trim(),
                  AttachmentDataUrl: form.AttachmentDataUrl || '',
                  Notes: form.Notes.trim(),
                  SchoolYearId: form.SchoolYearId || activeYearId || '',
                  UpdatedAt: now,
                }
              : r,
          ),
        }),
        {
          action: 'CORRESPONDENCE_UPDATE',
          module: 'Correspondence',
          recordId: editingId,
          details: `Updated ${form.Type} letter ${recNum}: ${form.Subject.trim()}`,
        },
      );
      if (ok) {
        setModalOpen(false);
      }
    } else {
      const newId = uid('cor');
      const newRec: CorrespondenceRecord = {
        Id: newId,
        RecordNumber: recNum,
        LetterNumber: form.LetterNumber.trim(),
        Type: form.Type,
        Date: form.Date.trim(),
        ReferenceNumber: form.ReferenceNumber.trim(),
        ReferenceDate: form.ReferenceDate.trim(),
        Sender: form.Sender.trim(),
        Recipient: form.Recipient.trim(),
        Department: form.Department.trim(),
        Subject: form.Subject.trim(),
        Summary: form.Summary.trim(),
        Priority: form.Priority,
        Status: form.Status,
        AttachmentName: form.AttachmentName.trim(),
        AttachmentDataUrl: form.AttachmentDataUrl || '',
        Notes: form.Notes.trim(),
        SchoolYearId: form.SchoolYearId || activeYearId || '',
        RecordedBy: currentUser?.Username || 'admin',
        CreatedAt: now,
        UpdatedAt: now,
      };
      const ok = updateDb(
        (prev) => ({
          ...prev,
          correspondence: [newRec, ...(prev.correspondence || [])],
        }),
        {
          action: 'CORRESPONDENCE_CREATE',
          module: 'Correspondence',
          recordId: newId,
          details: `Registered ${form.Type} letter ${recNum}: ${form.Subject.trim()}`,
        },
      );
      if (ok) {
        setModalOpen(false);
      }
    }
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    updateDb(
      (prev) => ({
        ...prev,
        correspondence: (prev.correspondence || []).filter((r) => r.Id !== target.Id),
      }),
      {
        action: 'CORRESPONDENCE_DELETE',
        module: 'Correspondence',
        recordId: target.Id,
        details: `Deleted letter ${target.RecordNumber}`,
      },
    );
    setDeleteTarget(null);
  };

  const buildSheetProps = (rec: CorrespondenceRecord) => ({
    sheetTitle: tri(
      'د رسمي مکتوب / سند د ثبت پاڼه',
      'برگه ثبت مکتوب / سند رسمی',
      'Official Letter / Document Sheet',
    ),
    schoolName,
    yearName:
      db.schoolYears.find((y) => y.Id === rec.SchoolYearId)?.YearName || activeYearName,
    firstName: rec.Subject,
    fatherName: '',
    code: `${rec.RecordNumber} · ${rec.LetterNumber}`,
    subtitle: `${typeLabel(rec.Type)} · ${formatShamsiDate(rec.Date, lang)}`,
    statusLabel: statusLabel(rec.Status),
    photoSrc: rec.AttachmentDataUrl || undefined,
    pdfFilename: `letter-${rec.RecordNumber}`,
    fields: buildCorrespondenceProfileFields(rec, {
      recordNumber: tri('د ثبت مسلسل کوډ', 'کود مسلسل ثبت', 'Serial Code'),
      letterNumber: tri('د مکتوب رسمي شمېره', 'شماره مکتوب', 'Letter No.'),
      typeLabel: tri('ډول', 'نوعیت', 'Type'),
      typeValue: typeLabel(rec.Type),
      date: t.date,
      sender: tri('لېږونکی', 'ارسال‌کننده', 'Sender'),
      recipient: tri('ترلاسه کوونکی', 'گیرنده', 'Recipient'),
      department: tri('مربوطه شعبه', 'بخش مربوطه', 'Department'),
      referenceNumber: tri('حواله / عطف شمېره', 'شماره عطف / حواله', 'Reference No.'),
      referenceDate: tri('د عطف نېټه', 'تاریخ عطف', 'Reference Date'),
      priorityLabel: tri('لومړیتوب', 'اولویت', 'Priority'),
      priorityValue: priorityLabel(rec.Priority),
      statusLabel: t.status,
      statusValue: statusLabel(rec.Status),
      subject: tri('موضوع', 'موضوع', 'Subject'),
      summary: tri('لنډیز / متن', 'خلاصه / متن', 'Summary'),
      attachment: tri('ضمیمه فایل', 'فایل ضمیمه', 'Attachment'),
      recordedBy: tri('ثبت کوونکی', 'ثبت‌کننده', 'Recorded By'),
      notes: t.notes,
    }),
  });

  const exportHeaders = [
    tri('مسلسل کوډ', 'کود مسلسل', 'Serial'),
    tri('مکتوب شمېره', 'شماره مکتوب', 'Letter #'),
    tri('ډول', 'نوع', 'Type'),
    t.date,
    tri('لېږونکی', 'فرستنده', 'Sender'),
    tri('ترلاسه کوونکی', 'گیرنده', 'Recipient'),
    tri('موضوع', 'موضوع', 'Subject'),
    tri('لومړیتوب', 'اولویت', 'Priority'),
    t.status,
    t.notes,
  ];

  const exportRows = filteredRecords.map((r) => [
    r.RecordNumber,
    r.LetterNumber,
    typeLabel(r.Type),
    r.Date,
    r.Sender,
    r.Recipient,
    r.Subject,
    priorityLabel(r.Priority),
    statusLabel(r.Status),
    r.Notes || '',
  ]);

  return (
    <div className="space-y-5" data-testid="correspondence-view">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 no-print">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{tri('ټول مکتوبونه او اسناد', 'کل مکتوب‌ها و اسناد', 'Total Records')}</span>
            <ScrollText className="w-4 h-4 text-teal-700" />
          </div>
          <div className="mt-1.5 text-xl font-bold text-slate-900 tabular-nums">{stats.total}</div>
        </div>
        <div className="rounded-xl border border-sky-200/80 bg-sky-50/50 p-4">
          <div className="flex items-center justify-between text-xs text-sky-800">
            <span>{tri('وارده مکتوبونه', 'مکتوب‌های وارده', 'Incoming')}</span>
            <Inbox className="w-4 h-4 text-sky-700" />
          </div>
          <div className="mt-1.5 text-xl font-bold text-sky-900 tabular-nums">{stats.incoming}</div>
        </div>
        <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-4">
          <div className="flex items-center justify-between text-xs text-emerald-800">
            <span>{tri('صادره مکتوبونه', 'مکتوب‌های صادره', 'Outgoing')}</span>
            <Send className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="mt-1.5 text-xl font-bold text-emerald-900 tabular-nums">{stats.outgoing}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>{tri('نور اسناد / مصوبې', 'سایر اسناد / مصوبات', 'Documents')}</span>
            <FileText className="w-4 h-4 text-slate-600" />
          </div>
          <div className="mt-1.5 text-xl font-bold text-slate-900 tabular-nums">{stats.documents}</div>
        </div>
        <div className="rounded-xl border border-amber-200/80 bg-amber-50/60 p-4">
          <div className="flex items-center justify-between text-xs text-amber-800">
            <span>{tri('تر تعقیب لاندې', 'نیازمند تعقیب', 'Pending Follow-up')}</span>
            <Clock className="w-4 h-4 text-amber-700" />
          </div>
          <div className="mt-1.5 text-xl font-bold text-amber-900 tabular-nums">{stats.pending}</div>
        </div>
      </div>

      {/* Sub-Tabs & Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white p-1">
          {visibleTabs.map((item) => (
            <button
              key={item.id}
              type="button"
              data-testid={`correspondence-tab-${item.id}`}
              onClick={() => setTab(item.id as CorrespondenceTab)}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                tab === item.id
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {getSubMenuLabel(item, lang)}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExportButtons
            title={`${t.modules.correspondence} — ${
              visibleTabs.find((x) => x.id === tab)
                ? getSubMenuLabel(visibleTabs.find((x) => x.id === tab)!, lang)
                : ''
            }`}
            filename={`correspondence-${tab}`}
            headers={exportHeaders}
            rows={exportRows}
          />
          {canCreate && (
            <button
              type="button"
              data-testid="add-correspondence-btn"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>
                {tab === 'outgoing'
                  ? tri('صادره مکتوب ثبتول', 'ثبت مکتوب صادره', 'New Outgoing Letter')
                  : tab === 'documents'
                    ? tri('نوی سند / مصوبه ثبتول', 'ثبت سند جدید', 'New Document')
                    : tri('نوی مکتوب / سند ثبتول', 'ثبت مکتوب جدید', 'Register Letter')}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3.5 no-print">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
          <input
            type="text"
            data-testid="correspondence-search-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tri(
              'د مکتوب شمېره، موضوع، لېږونکی، ترلاسه کوونکی یا عطف لټون...',
              'جستجوی شماره مکتوب، موضوع، فرستنده یا گیرنده...',
              'Search letter #, subject, sender, recipient...',
            )}
            className="w-full rounded-lg border border-slate-200 bg-slate-50/70 ps-8 pe-3 py-1.5 text-xs focus:border-teal-600 focus:bg-white focus:outline-none"
          />
        </div>

        {tab === 'reports' && (
          <select
            aria-label={tri('ډول', 'نوعیت', 'Type')}
            value={reportTypeFilter}
            onChange={(e) => setReportTypeFilter(e.target.value as 'ALL' | CorrespondenceType)}
            className={selectInlineClassName}
          >
            <option value="ALL">{tri('ټول ډولونه', 'همه انواع', 'All Types')}</option>
            <option value="Incoming">{tri('وارده مکتوبونه', 'وارده', 'Incoming')}</option>
            <option value="Outgoing">{tri('صادره مکتوبونه', 'صادره', 'Outgoing')}</option>
            <option value="Document">{tri('اسناد / مصوبې', 'اسناد / مصوبات', 'Documents')}</option>
          </select>
        )}

        <select
          aria-label={t.status}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'ALL' | CorrespondenceStatus)}
          className={selectInlineClassName}
        >
          <option value="ALL">{tri('ټول حالتونه', 'همه وضعیت‌ها', 'All Statuses')}</option>
          <option value="Pending">{statusLabel('Pending')}</option>
          <option value="InProgress">{statusLabel('InProgress')}</option>
          <option value="Replied">{statusLabel('Replied')}</option>
          <option value="Archived">{statusLabel('Archived')}</option>
        </select>

        <select
          aria-label={tri('لومړیتوب', 'اولویت', 'Priority')}
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value as 'ALL' | CorrespondencePriority)}
          className={selectInlineClassName}
        >
          <option value="ALL">{tri('ټول لومړیتوبونه', 'همه اولویت‌ها', 'All Priorities')}</option>
          <option value="Normal">{priorityLabel('Normal')}</option>
          <option value="Urgent">{priorityLabel('Urgent')}</option>
          <option value="Confidential">{priorityLabel('Confidential')}</option>
        </select>

        <select
          aria-label={t.activeYear}
          value={yearScope}
          onChange={(e) => setYearScope(e.target.value as 'current' | 'all')}
          className={selectInlineClassName}
        >
          <option value="current">
            {t.activeYear}: {activeYearName}
          </option>
          <option value="all">{tri('ټول کلونه', 'همه سال‌ها', 'All Years')}</option>
        </select>
      </div>

      {/* Reports Summary Strip */}
      {tab === 'reports' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 no-print">
          <div className="rounded-xl border border-slate-200 bg-white p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-500">
                {tri('عاجل مکتوبونه', 'مکتوب‌های عاجل', 'Urgent Letters')}
              </div>
              <div className="text-lg font-bold text-rose-700 mt-0.5 tabular-nums">
                {stats.urgent}
              </div>
            </div>
            <Clock className="w-5 h-5 text-rose-600" />
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-500">
                {tri('ځواب شوي مکتوبونه', 'مکتوب‌های پاسخ داده‌شده', 'Replied')}
              </div>
              <div className="text-lg font-bold text-emerald-700 mt-0.5 tabular-nums">
                {stats.replied}
              </div>
            </div>
            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-500">
                {tri('ارشیف شوي ریکارډونه', 'ریکارْدهای آرشیف‌شده', 'Archived')}
              </div>
              <div className="text-lg font-bold text-slate-800 mt-0.5 tabular-nums">
                {stats.archived}
              </div>
            </div>
            <FileText className="w-5 h-5 text-slate-600" />
          </div>
        </div>
      )}

      {/* Correspondence Records Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto no-print">
        <table className="w-full text-start text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="px-4 py-3 text-start font-semibold">
                {tri('کوډ / مکتوب شمېره', 'کود / شماره مکتوب', 'Code & Letter #')}
              </th>
              <th className="px-4 py-3 text-start font-semibold">{t.date}</th>
              {tab === 'reports' && (
                <th className="px-4 py-3 text-start font-semibold">{tri('ډول', 'نوعیت', 'Type')}</th>
              )}
              <th className="px-4 py-3 text-start font-semibold">
                {tri('لېږونکی او ترلاسه کوونکی', 'فرستنده و گیرنده', 'Sender / Recipient')}
              </th>
              <th className="px-4 py-3 text-start font-semibold">
                {tri('موضوع او شعبه', 'موضوع و بخش', 'Subject & Dept')}
              </th>
              <th className="px-4 py-3 text-start font-semibold">
                {tri('لومړیتوب', 'اولویت', 'Priority')}
              </th>
              <th className="px-4 py-3 text-start font-semibold">{t.status}</th>
              <th className="px-4 py-3 text-end font-semibold">{t.actions}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredRecords.length === 0 ? (
              <tr>
                <td
                  colSpan={tab === 'reports' ? 8 : 7}
                  className="px-4 py-10 text-center text-slate-500"
                >
                  {t.noRecords}
                </td>
              </tr>
            ) : (
              filteredRecords.map((rec) => (
                <tr
                  key={rec.Id}
                  data-testid={`correspondence-row-${rec.RecordNumber}`}
                  className="hover:bg-slate-50/70"
                >
                  <td className="px-4 py-3 whitespace-nowrap">
                    <div className="font-mono-num font-bold text-teal-900">{rec.RecordNumber}</div>
                    <div className="font-mono-num text-[11px] text-slate-500 mt-0.5">
                      {rec.LetterNumber}
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono-num text-slate-700 whitespace-nowrap">
                    {formatShamsiDate(rec.Date, lang)}
                    {rec.ReferenceNumber && (
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        {tri('عطف:', 'عطف:', 'Ref:')} {rec.ReferenceNumber}
                      </div>
                    )}
                  </td>
                  {tab === 'reports' && (
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium ${
                          rec.Type === 'Incoming'
                            ? 'bg-sky-50 text-sky-800 border border-sky-200'
                            : rec.Type === 'Outgoing'
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : 'bg-slate-100 text-slate-700 border border-slate-200'
                        }`}
                      >
                        {typeLabel(rec.Type)}
                      </span>
                    </td>
                  )}
                  <td className="px-4 py-3 min-w-[180px]">
                    <div className="font-medium text-slate-800">
                      <span className="text-slate-400 text-[10px]">
                        {tri('له:', 'از:', 'From:')}{' '}
                      </span>
                      {rec.Sender || '—'}
                    </div>
                    <div className="text-slate-600 mt-0.5">
                      <span className="text-slate-400 text-[10px]">
                        {tri('ته:', 'به:', 'To:')}{' '}
                      </span>
                      {rec.Recipient || '—'}
                    </div>
                  </td>
                  <td className="px-4 py-3 max-w-xs">
                    <div className="font-semibold text-slate-900 line-clamp-2">{rec.Subject}</div>
                    <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-slate-500">
                      {rec.Department && <span>{rec.Department}</span>}
                      {(rec.AttachmentName || rec.AttachmentDataUrl) && (
                        <span className="inline-flex items-center gap-1 text-teal-700 font-medium">
                          <Paperclip className="w-3 h-3" />
                          <span>{rec.AttachmentName || tri('سکن شوی عکس', 'اسکن', 'Scan')}</span>
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <StatusText label={priorityLabel(rec.Priority)} tone={priorityTone(rec.Priority)} />
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <StatusText label={statusLabel(rec.Status)} tone={statusTone(rec.Status)} />
                  </td>
                  <td className="px-4 py-3 text-end whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setViewingRecord(rec)}
                        data-testid={`view-correspondence-${rec.RecordNumber}`}
                        aria-label={`${t.view} ${rec.RecordNumber}`}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-teal-50 hover:text-teal-900 cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        <span>{t.view}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => triggerSingleLetterPrint(rec)}
                        data-testid={`print-correspondence-${rec.RecordNumber}`}
                        aria-label={`${t.print} ${rec.RecordNumber}`}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        <Printer className="w-3 h-3" />
                      </button>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => openEditModal(rec)}
                          data-testid={`edit-correspondence-${rec.RecordNumber}`}
                          aria-label={`${t.edit} ${rec.RecordNumber}`}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <Edit2 className="w-3 h-3" />
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(rec)}
                          data-testid={`delete-correspondence-${rec.RecordNumber}`}
                          aria-label={`${t.delete} ${rec.RecordNumber}`}
                          className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* CREATE / EDIT MODAL */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editingId
            ? tri('د مکتوب / سند معلومات سمول', 'ویرایش مکتوب / سند', 'Edit Letter / Document')
            : tri('نوی مکتوب / سند ثبتول', 'ثبت مکتوب / سند جدید', 'Register Letter / Document')
        }
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label={tri('د مکتوب ډول', 'نوعیت مکتوب', 'Record Type')} required>
              {(id) => (
                <select
                  id={id}
                  data-testid="correspondence-form-type"
                  className={selectClassName}
                  value={form.Type}
                  onChange={(e) => handleTypeChange(e.target.value as CorrespondenceType)}
                >
                  <option value="Incoming">{tri('وارده مکتوب', 'مکتوب وارده', 'Incoming Letter')}</option>
                  <option value="Outgoing">{tri('صادره مکتوب', 'مکتوب صادره', 'Outgoing Letter')}</option>
                  <option value="Document">{tri('رسمي سند / مصوبه', 'سند / مصوبه داخلی', 'Document / Circular')}</option>
                </select>
              )}
            </Field>

            <Field label={tri('مسلسل کوډ', 'کود مسلسل ثبت', 'Serial Code')} required>
              {(id) => (
                <input
                  id={id}
                  data-testid="correspondence-form-record-number"
                  className={`${inputClassName} font-mono-num`}
                  value={form.RecordNumber}
                  onChange={(e) => setForm({ ...form, RecordNumber: e.target.value })}
                  required
                />
              )}
            </Field>

            <Field label={tri('د مکتوب رسمي شمېره', 'شماره مکتوب', 'Official Letter No.')} required>
              {(id) => (
                <input
                  id={id}
                  data-testid="correspondence-form-letter-number"
                  className={inputClassName}
                  value={form.LetterNumber}
                  onChange={(e) => setForm({ ...form, LetterNumber: e.target.value })}
                  placeholder={tri('لکه: ۶۱۲/ص-۱۴۰۵', 'مثلاً: ۶۱۲/ص-۱۴۰۵', 'e.g. 612/S-1405')}
                  required
                />
              )}
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label={t.date} required>
              {(id) => (
                <ShamsiDateInput
                  id={id}
                  value={form.Date}
                  onChange={(val) => setForm({ ...form, Date: val })}
                  required
                />
              )}
            </Field>

            <Field label={tri('د حوالې / عطف شمېره', 'شماره عطف / حواله', 'Reference Letter No.')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={form.ReferenceNumber}
                  onChange={(e) => setForm({ ...form, ReferenceNumber: e.target.value })}
                  placeholder={tri('اختیاري', 'اختیاری', 'Optional')}
                />
              )}
            </Field>

            <Field label={tri('د عطف نېټه', 'تاریخ عطف', 'Reference Date')}>
              {(id) => (
                <ShamsiDateInput
                  id={id}
                  value={form.ReferenceDate}
                  onChange={(val) => setForm({ ...form, ReferenceDate: val })}
                />
              )}
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field
              label={tri('لېږونکی (مرجع / شخص)', 'ارسال‌کننده (مرجع / شخص)', 'Sender')}
              required={form.Type === 'Incoming'}
            >
              {(id) => (
                <input
                  id={id}
                  data-testid="correspondence-form-sender"
                  className={inputClassName}
                  value={form.Sender}
                  onChange={(e) => setForm({ ...form, Sender: e.target.value })}
                  required={form.Type === 'Incoming'}
                />
              )}
            </Field>

            <Field
              label={tri('ترلاسه کوونکی (مرجع / شخص)', 'گیرنده (مرجع / شخص)', 'Recipient')}
              required={form.Type === 'Outgoing'}
            >
              {(id) => (
                <input
                  id={id}
                  data-testid="correspondence-form-recipient"
                  className={inputClassName}
                  value={form.Recipient}
                  onChange={(e) => setForm({ ...form, Recipient: e.target.value })}
                  required={form.Type === 'Outgoing'}
                />
              )}
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label={tri('مربوطه شعبه / برخه', 'شعبه / بخش مربوطه', 'Department')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={form.Department}
                  onChange={(e) => setForm({ ...form, Department: e.target.value })}
                  placeholder={tri('اداري، تدريسي، مالي...', 'اداری، تدریسی، مالی...', 'Admin, Academic, Finance...')}
                />
              )}
            </Field>

            <Field label={tri('لومړیتوب', 'اولویت', 'Priority')}>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={form.Priority}
                  onChange={(e) =>
                    setForm({ ...form, Priority: e.target.value as CorrespondencePriority })
                  }
                >
                  <option value="Normal">{priorityLabel('Normal')}</option>
                  <option value="Urgent">{priorityLabel('Urgent')}</option>
                  <option value="Confidential">{priorityLabel('Confidential')}</option>
                </select>
              )}
            </Field>

            <Field label={t.status}>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={form.Status}
                  onChange={(e) =>
                    setForm({ ...form, Status: e.target.value as CorrespondenceStatus })
                  }
                >
                  <option value="Pending">{statusLabel('Pending')}</option>
                  <option value="InProgress">{statusLabel('InProgress')}</option>
                  <option value="Replied">{statusLabel('Replied')}</option>
                  <option value="Archived">{statusLabel('Archived')}</option>
                </select>
              )}
            </Field>
          </div>

          <Field label={tri('د مکتوب موضوع / عنوان', 'موضوع / عنوان مکتوب', 'Subject')} required>
            {(id) => (
              <input
                id={id}
                data-testid="correspondence-form-subject"
                className={inputClassName}
                value={form.Subject}
                onChange={(e) => setForm({ ...form, Subject: e.target.value })}
                required
              />
            )}
          </Field>

          <Field label={tri('لنډیز او تفصیل', 'خلاصه و شرح مکتوب', 'Summary / Content')}>
            {(id) => (
              <textarea
                id={id}
                rows={3}
                className={inputClassName}
                value={form.Summary}
                onChange={(e) => setForm({ ...form, Summary: e.target.value })}
              />
            )}
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
            <Field label={tri('د مکتوب سکن یا ضمیمه (اختیاري)', 'اسکن یا ضمیمه مکتوب (اختیاری)', 'Attachment / Scan (Optional)')}>
              {(id) => (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <input
                      id={id}
                      className={inputClassName}
                      value={form.AttachmentName}
                      onChange={(e) => setForm({ ...form, AttachmentName: e.target.value })}
                      placeholder={tri('د فایل نوم...', 'نام فایل...', 'File reference...')}
                    />
                    <label className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-teal-50 cursor-pointer shrink-0">
                      <ImagePlus className="w-3.5 h-3.5 text-teal-700" />
                      <span>{tri('سکن', 'اسکن', 'Upload')}</span>
                      <input type="file" accept="image/*" className="hidden" onChange={handleScanUpload} />
                    </label>
                  </div>
                  {photoError && <p className="text-[11px] text-amber-700">{photoError}</p>}
                  {form.AttachmentDataUrl && (
                    <div className="flex items-center gap-2">
                      <img
                        src={form.AttachmentDataUrl}
                        alt={form.AttachmentName || 'scan'}
                        className="w-12 h-12 rounded border border-slate-200 object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, AttachmentDataUrl: '', AttachmentName: '' })}
                        className="text-[11px] text-rose-700 hover:underline cursor-pointer"
                      >
                        {tri('لرې کول', 'حذف ضمیمه', 'Remove')}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </Field>

            <Field label={t.notes}>
              {(id) => (
                <textarea
                  id={id}
                  rows={2}
                  className={inputClassName}
                  value={form.Notes}
                  onChange={(e) => setForm({ ...form, Notes: e.target.value })}
                />
              )}
            </Field>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              data-testid="save-correspondence-btn"
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer"
            >
              {t.save}
            </button>
          </div>
        </form>
      </Modal>

      {/* VIEW DETAILS + SINGLE-PAGE A4 PRINT TRIGGER MODAL */}
      <Modal
        open={Boolean(viewingRecord)}
        onClose={() => setViewingRecord(null)}
        title={
          viewingRecord
            ? `${typeLabel(viewingRecord.Type)} — ${viewingRecord.RecordNumber}`
            : ''
        }
        size="lg"
      >
        {viewingRecord && (
          <div className="space-y-4">
            <ProfileSheetCard
              {...buildSheetProps(viewingRecord)}
              showPrintActions
              onPrint={() => triggerSingleLetterPrint(viewingRecord)}
            />
            {viewingRecord.AttachmentDataUrl && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-center gap-3">
                <img
                  src={viewingRecord.AttachmentDataUrl}
                  alt={viewingRecord.AttachmentName || viewingRecord.RecordNumber}
                  className="w-20 h-20 rounded-lg border border-slate-200 object-cover bg-white"
                />
                <div className="text-xs text-slate-700">
                  <div className="font-semibold">
                    {tri('ضمیمه شوی سکن / انځور', 'تصویر / اسکن ضمیمه', 'Attached Scan')}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {viewingRecord.AttachmentName}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* DELETE CONFIRM MODAL */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title={tri('د مکتوب ریکارډ ړنګول', 'حذف مکتوب / سند', 'Delete Record')}
        tone="danger"
        confirmLabel={tri('هو، ړنګ یې کړه', 'بله، حذف شود', 'Delete')}
        cancelLabel={t.cancel}
        message={
          deleteTarget
            ? tri(
                `آیا ډاډه یاست چې مکتوب "${deleteTarget.RecordNumber} — ${deleteTarget.Subject}" حذف کړئ؟`,
                `آیا مطمئن هستید مکتوب "${deleteTarget.RecordNumber} — ${deleteTarget.Subject}" حذف شود؟`,
                `Delete record "${deleteTarget.RecordNumber} — ${deleteTarget.Subject}"?`,
              )
            : ''
        }
      />

      {/* SINGLE-PAGE A4 OFFICIAL PRINT PORTAL */}
      {printingRecord && (
        <PrintableSheetPortal
          open={Boolean(printingRecord)}
          {...buildSheetProps(printingRecord)}
        />
      )}
    </div>
  );
};
