import React, { useEffect, useState } from 'react';
import { Eye, Plus, Printer, Search, Trash2 } from 'lucide-react';
import { uid, useDatabase, useModuleSubTab } from '../context/DatabaseContext';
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
import { usePrintRecord } from '../hooks/usePrintRecord';
import { formatShamsiDate, todayShamsiDateTimeISO, todayShamsiISO } from '../utils/date';
import {
  getPersonnelStatusLabel,
  getPersonnelTypeLabel,
  getWorkShiftLabel,
} from '../utils/labels';
import { buildPersonnelProfileFields } from '../utils/profileSheet';
import { canAccessSubTab } from '../logic/permissions';
import type { Personnel, Position } from '../types/schema';

export const PersonnelView: React.FC = () => {
  const {
    db,
    activeYearId,
    updateDb,
    canMutateNow,
    userAccess,
    pendingEntitySelection,
    clearPendingEntitySelection,
  } = useDatabase();
  const canCreatePersonnel = canMutateNow('personnel', 'create');
  const canEditPersonnel = canMutateNow('personnel', 'edit');
  const canDeletePersonnel = canMutateNow('personnel', 'delete');
  const { lang, t, tri } = useI18n();
  const [tab, setTab] = useModuleSubTab<'directory' | 'positions'>('personnel', 'directory');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Personnel | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'overview' | 'edu' | 'work' | 'status' | 'subjects'>('overview');
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const { printItem: printPerson, requestPrint } = usePrintRecord<Personnel>();

  useEffect(() => {
    if (
      pendingEntitySelection?.kind === 'personnel' &&
      db?.personnel.some((p) => p.Id === pendingEntitySelection.id)
    ) {
      setTab('directory');
      setDetailId(pendingEntitySelection.id);
      setDetailTab('overview');
      clearPendingEntitySelection();
    }
  }, [pendingEntitySelection, db?.personnel, setTab, clearPendingEntitySelection]);

  const emptyForm = (): Omit<Personnel, 'Id' | 'CreatedAt' | 'UpdatedAt'> => ({
    PersonnelCode: `EMP-${Math.floor(1000 + Math.random() * 9000)}`,
    FirstName: '',
    FatherName: '',
    GrandfatherName: '',
    Gender: 'Male',
    TazkiraType: 'Electronic',
    TazkiraNumber: '',
    PhotoPath: '',
    PersonnelType: 'Teacher',
    EducationLevel: 'لیسانس',
    FieldOfStudy: '',
    Specialization: '',
    PositionId: db?.positions[0]?.Id || '',
    BastCode: 'بست ۴',
    Qadam: 'قدم ۱',
    AppointmentDate: todayShamsiISO(),
    CurrentWorkplace: db?.schools[0]?.Name || '',
    WeeklyTeachingHours: 18,
    WorkShift: 'Morning',
    Status: 'Active',
  });

  const [form, setForm] = useState(emptyForm);

  // Sub-record states
  const [eduForm, setEduForm] = useState({
    EducationLevel: '',
    Field: '',
    Institution: '',
    GraduationYear: 1400,
    CertificateNumber: '',
    Notes: '',
  });
  const [workForm, setWorkForm] = useState({
    Organization: '',
    Position: '',
    StartDate: '',
    EndDate: '',
    Notes: '',
  });
  const [statusHistForm, setStatusHistForm] = useState({
    Status: '',
    Date: todayShamsiISO(),
    DocumentNumber: '',
    FromPlace: '',
    ToPlace: '',
    Reason: '',
    Notes: '',
  });
  const [assignSubId, setAssignSubId] = useState('');

  // Position modal
  const [posOpen, setPosOpen] = useState(false);
  const [posForm, setPosForm] = useState<Omit<Position, 'Id'>>({
    Name: '',
    PersonnelType: 'Teacher',
    IsActive: true,
  });

  if (!db) return null;

  const filtered = db.personnel.filter((p) => {
    const matchType = typeFilter === 'ALL' || p.PersonnelType === typeFilter;
    const q = search.trim().toLowerCase();
    const matchQuery =
      !q ||
      p.FirstName.toLowerCase().includes(q) ||
      p.FatherName.toLowerCase().includes(q) ||
      p.PersonnelCode.toLowerCase().includes(q) ||
      p.TazkiraNumber.toLowerCase().includes(q);
    return matchType && matchQuery;
  });

  const openAdd = () => {
    setEditing(null);
    setForm(emptyForm());
    setFormOpen(true);
  };

  const openEdit = (p: Personnel) => {
    setEditing(p);
    setForm({
      PersonnelCode: p.PersonnelCode,
      FirstName: p.FirstName,
      FatherName: p.FatherName,
      GrandfatherName: p.GrandfatherName,
      Gender: p.Gender,
      TazkiraType: p.TazkiraType,
      TazkiraNumber: p.TazkiraNumber,
      PhotoPath: p.PhotoPath,
      PersonnelType: p.PersonnelType,
      EducationLevel: p.EducationLevel,
      FieldOfStudy: p.FieldOfStudy,
      Specialization: p.Specialization,
      PositionId: p.PositionId,
      BastCode: p.BastCode,
      Qadam: p.Qadam,
      AppointmentDate: p.AppointmentDate,
      CurrentWorkplace: p.CurrentWorkplace,
      WeeklyTeachingHours: p.WeeklyTeachingHours,
      WorkShift: p.WorkShift,
      Status: p.Status,
    });
    setFormOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.FirstName.trim() || !form.FatherName.trim() || !form.PersonnelCode.trim()) return;
    const now = todayShamsiDateTimeISO();
    if (editing) {
      updateDb(
        (prev) => ({
          ...prev,
          personnel: prev.personnel.map((p) =>
            p.Id === editing.Id ? { ...p, ...form, UpdatedAt: now } : p,
          ),
        }),
        {
          action: 'UPDATE',
          module: 'Personnel',
          recordId: editing.Id,
          details: `Updated personnel ${form.FirstName}`,
        },
      );
    } else {
      const id = uid('per');
      updateDb(
        (prev) => ({
          ...prev,
          personnel: [{ Id: id, ...form, CreatedAt: now, UpdatedAt: now }, ...prev.personnel],
        }),
        {
          action: 'CREATE',
          module: 'Personnel',
          recordId: id,
          details: `Registered personnel ${form.FirstName} (${form.PersonnelCode})`,
        },
      );
    }
    setFormOpen(false);
  };

  const detailPerson = db.personnel.find((p) => p.Id === detailId) || null;
  const schoolName = db.schools[0]?.Name || t.appName;
  const activeYearName = db.schoolYears.find((y) => y.Id === activeYearId)?.YearName || '';

  const getPersonnelSheetProps = (person: Personnel) => {
    const posName = db.positions.find((x) => x.Id === person.PositionId)?.Name;
    const subNames = db.personnelSubjects
      .filter((ps) => ps.PersonnelId === person.Id && ps.SchoolYearId === activeYearId)
      .map((ps) => db.subjects.find((s) => s.Id === ps.SubjectId)?.Name)
      .filter((n): n is string => Boolean(n));

    return {
      sheetTitle: tri('د کارکوونکي / استاد پېژندپاڼه', 'مشخصات پرسونل / استاد', 'Personnel Profile Sheet'),
      schoolName,
      yearName: activeYearName,
      firstName: person.FirstName,
      fatherName: person.FatherName,
      code: person.PersonnelCode,
      subtitle: `${posName || getPersonnelTypeLabel(person.PersonnelType, lang)} · ${getWorkShiftLabel(person.WorkShift, lang)}`,
      statusLabel: getPersonnelStatusLabel(person.Status, lang),
      photoSrc: person.PhotoPath,
      pdfFilename: `personnel-${person.PersonnelCode}`,
      fields: buildPersonnelProfileFields(person, {
        lang,
        positionName: posName,
        subjectNames: subNames,
      }),
    };
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1">
          {canAccessSubTab(userAccess, 'personnel', 'directory') && (
            <button
              type="button"
              onClick={() => setTab('directory')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer ${
                tab === 'directory' ? 'bg-teal-700 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tri('د کارکوونکو لست', 'لیست پرسونل', 'Personnel Directory')}
            </button>
          )}
          {canAccessSubTab(userAccess, 'personnel', 'positions') && (
            <button
              type="button"
              onClick={() => setTab('positions')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer ${
                tab === 'positions' ? 'bg-teal-700 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tri('بستونه او دندې', 'بست‌ها و وظایف', 'Positions')}
            </button>
          )}
        </div>

        {tab === 'directory' ? (
          <div className="flex flex-wrap items-center gap-2">
            <ExportButtons
              title={t.modules.personnel}
              filename="personnel"
              headers={[
                t.code,
                t.common.firstName,
                t.common.fatherName,
                tri('دنده / بست', 'وظیفه / بست', 'Position'),
                tri('کاري شفت', 'شفت کاری', 'Work Shift'),
                tri('تحصیلات', 'تحصیلات', 'Education'),
                tri('هفته وار ساعتونه', 'ساعات هفته‌وار', 'Weekly Hrs'),
                t.status,
              ]}
              rows={filtered.map((p) => {
                const pos = db.positions.find((x) => x.Id === p.PositionId);
                return [
                  p.PersonnelCode,
                  p.FirstName,
                  p.FatherName,
                  `${pos?.Name || getPersonnelTypeLabel(p.PersonnelType, lang)} · ${p.BastCode}`,
                  getWorkShiftLabel(p.WorkShift, lang),
                  `${p.EducationLevel}${p.FieldOfStudy ? ` · ${p.FieldOfStudy}` : ''}`,
                  p.WeeklyTeachingHours,
                  getPersonnelStatusLabel(p.Status, lang),
                ];
              })}
            />
            <ExcelImportButton kind="personnel" />
            {canDeletePersonnel && (
              <button
                type="button"
                data-testid="personnel-bulk-delete-btn"
                onClick={() => setBulkDeleteOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 hover:bg-rose-100 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{tri('ډله‌ییز حذف', 'حذف گروهی', 'Bulk Delete')}</span>
              </button>
            )}
            {canCreatePersonnel && (
              <button
                type="button"
                onClick={openAdd}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t.add}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <ExportButtons
              title={tri('بستونه او دندې', 'بست‌ها و وظایف', 'Positions')}
              filename="positions"
              headers={[t.name, tri('دنده ډول', 'نوعیت', 'Type'), t.status]}
              rows={db.positions.map((pos) => [
                pos.Name,
                getPersonnelTypeLabel(pos.PersonnelType, lang),
                pos.IsActive ? t.common.active : t.common.inactive,
              ])}
            />
            {canCreatePersonnel && (
              <button
                type="button"
                onClick={() => setPosOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t.add}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {tab === 'directory' && (
        <>
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="relative flex-1 min-w-[220px]">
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
              aria-label={tri('دنده ډول', 'نوعیت وظیفه', 'Personnel Type')}
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className={`${selectInlineClassName} min-w-[160px]`}
            >
              <option value="ALL">{t.all}</option>
              <option value="Teacher">{tri('ښوونکی', 'معلم', 'Teacher')}</option>
              <option value="Mudarris">{tri('مدرس', 'مدرس', 'Mudarris')}</option>
              <option value="Admin">{tri('اداري', 'اداری', 'Admin')}</option>
              <option value="Support">{tri('خدماتي / تحویلدار', 'خدماتی', 'Support')}</option>
            </select>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              title={t.noRecords}
              actionLabel={canCreatePersonnel ? t.add : undefined}
              onAction={canCreatePersonnel ? openAdd : undefined}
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
                      <th className="px-4 py-3 text-start font-semibold">{tri('دنده / بست', 'وظیفه / بست', 'Position')}</th>
                      <th className="px-4 py-3 text-start font-semibold">{tri('کاري شفت', 'شفت کاری', 'Work Shift')}</th>
                      <th className="px-4 py-3 text-start font-semibold">{tri('تحصیلات', 'تحصیلات', 'Education')}</th>
                      <th className="px-4 py-3 text-start font-semibold">{tri('هفته وار ساعتونه', 'ساعات هفته‌وار', 'Weekly Hrs')}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t.status}</th>
                      <th className="px-4 py-3 text-end font-semibold">{t.actions}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filtered.map((p) => {
                      const pos = db.positions.find((x) => x.Id === p.PositionId);
                      return (
                        <tr key={p.Id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 font-mono-num font-medium text-slate-700">{p.PersonnelCode}</td>
                          <td className="px-4 py-3 font-medium text-slate-900">
                            <div className="flex items-center gap-2.5">
                              <AvatarThumb
                                src={p.PhotoPath}
                                firstName={p.FirstName}
                                fatherName={p.FatherName}
                                size="sm"
                              />
                              <span>{p.FirstName}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-slate-600">{p.FatherName}</td>
                          <td className="px-4 py-3 text-slate-700">
                            {pos?.Name || getPersonnelTypeLabel(p.PersonnelType, lang)} · {p.BastCode}
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            {getWorkShiftLabel(p.WorkShift, lang)}
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            {p.EducationLevel} {p.FieldOfStudy ? `· ${p.FieldOfStudy}` : ''}
                          </td>
                          <td className="px-4 py-3 font-mono-num text-slate-700">{p.WeeklyTeachingHours}</td>
                          <td className="px-4 py-3">
                            <StatusText
                              label={getPersonnelStatusLabel(p.Status, lang)}
                              tone={p.Status === 'Active' ? 'success' : 'warning'}
                            />
                          </td>
                          <td className="px-4 py-3 text-end whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-2.5">
                              <button
                                type="button"
                                aria-label={`${t.view} ${p.FirstName}`}
                                onClick={() => {
                                  setDetailId(p.Id);
                                  setDetailTab('overview');
                                }}
                                className="inline-flex items-center gap-1 text-slate-700 hover:text-teal-700 cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>{t.view}</span>
                              </button>
                              <button
                                type="button"
                                aria-label={`${t.print} ${p.FirstName}`}
                                onClick={() => requestPrint(p)}
                                className="inline-flex items-center gap-1 text-slate-700 hover:text-teal-700 cursor-pointer"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span>{t.print}</span>
                              </button>
                              {canEditPersonnel && (
                                <button
                                  type="button"
                                  aria-label={`${t.edit} ${p.FirstName}`}
                                  onClick={() => openEdit(p)}
                                  className="text-teal-700 hover:underline cursor-pointer"
                                >
                                  {t.edit}
                                </button>
                              )}
                              {canDeletePersonnel && (
                                <button
                                  type="button"
                                  aria-label={`${t.delete} ${p.FirstName}`}
                                  onClick={() => setDeleteId(p.Id)}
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
        </>
      )}

      {tab === 'positions' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">{t.name}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('دنده ډول', 'نوعیت', 'Type')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.status}</th>
                    {canDeletePersonnel && <th className="px-4 py-3 text-end font-semibold">{t.actions}</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {db.positions.map((pos) => (
                    <tr key={pos.Id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-slate-900">{pos.Name}</td>
                      <td className="px-4 py-3 text-slate-600">
                        {getPersonnelTypeLabel(pos.PersonnelType, lang)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusText
                          label={pos.IsActive ? t.common.active : t.common.inactive}
                          tone={pos.IsActive ? 'success' : 'neutral'}
                        />
                      </td>
                      {canDeletePersonnel && (
                        <td className="px-4 py-3 text-end">
                          <button
                            type="button"
                            aria-label={`${t.delete} ${pos.Name}`}
                            onClick={() =>
                              updateDb((prev) => ({
                                ...prev,
                                positions: prev.positions.filter((x) => x.Id !== pos.Id),
                              }))
                            }
                            className="text-red-600 hover:text-red-800 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5 inline" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Personnel Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `${t.edit}: ${editing.FirstName}` : tri('د نوي کارکوونکي ثبت', 'ثبت کارمند جدید', 'Add Personnel')}
        size="xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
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
                  value={form.PersonnelCode}
                  onChange={(e) => setForm({ ...form, PersonnelCode: e.target.value })}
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
            <Field label={tri('دنده ډول', 'نوع کارمند', 'Personnel Type')}>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={form.PersonnelType}
                  onChange={(e) =>
                    setForm({ ...form, PersonnelType: e.target.value as Personnel['PersonnelType'] })
                  }
                >
                  <option value="Teacher">{getPersonnelTypeLabel('Teacher', lang)}</option>
                  <option value="Mudarris">{getPersonnelTypeLabel('Mudarris', lang)}</option>
                  <option value="Admin">{getPersonnelTypeLabel('Admin', lang)}</option>
                  <option value="Support">{getPersonnelTypeLabel('Support', lang)}</option>
                </select>
              )}
            </Field>
            <Field label={tri('بست / وظیفه', 'بست / وظیفه', 'Position')}>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={form.PositionId}
                  onChange={(e) => setForm({ ...form, PositionId: e.target.value })}
                >
                  {db.positions.map((pos) => (
                    <option key={pos.Id} value={pos.Id}>
                      {pos.Name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label={tri('تحصیلي سطحه', 'سطح تحصیلات', 'Education Level')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={form.EducationLevel}
                  onChange={(e) => setForm({ ...form, EducationLevel: e.target.value })}
                />
              )}
            </Field>
            <Field label={tri('رشته', 'رشته تحصیلی', 'Field of Study')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={form.FieldOfStudy}
                  onChange={(e) => setForm({ ...form, FieldOfStudy: e.target.value })}
                />
              )}
            </Field>
            <Field label={tri('تخصص', 'تخصص', 'Specialization')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={form.Specialization}
                  onChange={(e) => setForm({ ...form, Specialization: e.target.value })}
                />
              )}
            </Field>
            <Field label={tri('بست کوډ', 'کد بست', 'Bast Code')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={form.BastCode}
                  onChange={(e) => setForm({ ...form, BastCode: e.target.value })}
                />
              )}
            </Field>
            <Field label={tri('قدم', 'قدم', 'Qadam')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={form.Qadam}
                  onChange={(e) => setForm({ ...form, Qadam: e.target.value })}
                />
              )}
            </Field>
            <Field label={tri('تقرر نېټه', 'تاریخ تقرر', 'Appointment Date')}>
              {(id) => (
                <ShamsiDateInput
                  id={id}
                  value={form.AppointmentDate}
                  onChange={(val) => setForm({ ...form, AppointmentDate: val })}
                />
              )}
            </Field>
            <Field label={tri('هفته وار تدريسي ساعتونه', 'ساعات تدریس هفته‌وار', 'Weekly Hours')}>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  className={inputClassName}
                  value={form.WeeklyTeachingHours}
                  onChange={(e) =>
                    setForm({ ...form, WeeklyTeachingHours: Number(e.target.value) })
                  }
                />
              )}
            </Field>
            <Field label={tri('کاري شفت', 'شفت کاری', 'Work Shift')}>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={form.WorkShift}
                  onChange={(e) =>
                    setForm({ ...form, WorkShift: e.target.value as Personnel['WorkShift'] })
                  }
                >
                  <option value="Morning">{getWorkShiftLabel('Morning', lang)}</option>
                  <option value="Afternoon">{getWorkShiftLabel('Afternoon', lang)}</option>
                  <option value="FullDay">{getWorkShiftLabel('FullDay', lang)}</option>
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
                    setForm({ ...form, Status: e.target.value as Personnel['Status'] })
                  }
                >
                  <option value="Active">{getPersonnelStatusLabel('Active', lang)}</option>
                  <option value="OnLeave">{getPersonnelStatusLabel('OnLeave', lang)}</option>
                  <option value="Transferred">{getPersonnelStatusLabel('Transferred', lang)}</option>
                  <option value="Retired">{getPersonnelStatusLabel('Retired', lang)}</option>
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
              type="submit"
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer"
            >
              {t.save}
            </button>
          </div>
        </form>
      </Modal>

      {/* Personnel Details Modal (Education, WorkHistory, StatusHistory, Subjects) */}
      <Modal
        open={!!detailPerson}
        onClose={() => setDetailId(null)}
        title={detailPerson ? `${detailPerson.FirstName} ${detailPerson.FatherName} (${detailPerson.PersonnelCode})` : ''}
        size="xl"
      >
        {detailPerson && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <AvatarThumb
                src={detailPerson.PhotoPath}
                firstName={detailPerson.FirstName}
                fatherName={detailPerson.FatherName}
                size="lg"
              />
              <div className="flex-1 min-w-[180px] space-y-1 text-xs">
                <div className="font-semibold text-slate-900">
                  {detailPerson.FirstName} {detailPerson.FatherName}
                </div>
                <div className="text-slate-600">
                  {getPersonnelTypeLabel(detailPerson.PersonnelType, lang)} ·{' '}
                  {getWorkShiftLabel(detailPerson.WorkShift, lang)} · {detailPerson.BastCode}
                </div>
              </div>
              <StatusText
                label={getPersonnelStatusLabel(detailPerson.Status, lang)}
                tone={detailPerson.Status === 'Active' ? 'success' : 'warning'}
              />
            </div>
            <div className="flex flex-wrap gap-1 border-b border-slate-200 pb-3">
              {(
                [
                  { id: 'overview', label: tri('پېژندپاڼه / کتنه', 'مشخصات کامل', 'Profile') },
                  { id: 'edu', label: tri('تحصیلي اسناد', 'اسناد تحصیلی', 'Education') },
                  { id: 'work', label: tri('کاري سابقه', 'سابقه کاری', 'Work History') },
                  { id: 'status', label: tri('حالت او تبدیلي', 'تاریخچه وضعیت', 'Status History') },
                  { id: 'subjects', label: tri('تدريسي مضامین', 'مضامین تدریسی', 'Subjects') },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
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
                {...getPersonnelSheetProps(detailPerson)}
                showPrintActions
                onPrint={() => requestPrint(detailPerson)}
              />
            )}

            {detailTab === 'edu' && (
              <div className="space-y-4">
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {db.personnelEducation
                    .filter((e) => e.PersonnelId === detailPerson.Id)
                    .map((edu) => (
                      <div key={edu.Id} className="p-3 flex items-center justify-between text-xs">
                        <div>
                          <div className="font-medium text-slate-900">
                            {edu.EducationLevel} — {edu.Field}
                          </div>
                          <div className="text-slate-500">
                            {edu.Institution} · {edu.GraduationYear} · #{edu.CertificateNumber}
                          </div>
                        </div>
                        {canDeletePersonnel && (
                          <button
                            type="button"
                            onClick={() =>
                              updateDb((prev) => ({
                                ...prev,
                                personnelEducation: prev.personnelEducation.filter((x) => x.Id !== edu.Id),
                              }))
                            }
                            className="text-red-600 hover:underline cursor-pointer"
                          >
                            {t.delete}
                          </button>
                        )}
                      </div>
                    ))}
                </div>
                {canCreatePersonnel && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!eduForm.EducationLevel || !eduForm.Institution) return;
                    updateDb((prev) => ({
                      ...prev,
                      personnelEducation: [
                        ...prev.personnelEducation,
                        { Id: uid('pe'), PersonnelId: detailPerson.Id, ...eduForm },
                      ],
                    }));
                    setEduForm({
                      EducationLevel: '',
                      Field: '',
                      Institution: '',
                      GraduationYear: 1400,
                      CertificateNumber: '',
                      Notes: '',
                    });
                  }}
                  className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-slate-100 pt-3"
                >
                  <input
                    placeholder={tri('تحصیلي سطحه', 'سطح', 'Level')}
                    className={inputClassName}
                    value={eduForm.EducationLevel}
                    onChange={(e) => setEduForm({ ...eduForm, EducationLevel: e.target.value })}
                    required
                  />
                  <input
                    placeholder={tri('رشته', 'رشته', 'Field')}
                    className={inputClassName}
                    value={eduForm.Field}
                    onChange={(e) => setEduForm({ ...eduForm, Field: e.target.value })}
                  />
                  <input
                    placeholder={tri('پوهنتون / دارالعلوم', 'موسسه تعلیمی', 'Institution')}
                    className={inputClassName}
                    value={eduForm.Institution}
                    onChange={(e) => setEduForm({ ...eduForm, Institution: e.target.value })}
                    required
                  />
                  <input
                    type="number"
                    placeholder={tri('فراغت کال', 'سال فراغت', 'Year')}
                    className={inputClassName}
                    value={eduForm.GraduationYear}
                    onChange={(e) => setEduForm({ ...eduForm, GraduationYear: Number(e.target.value) })}
                  />
                  <input
                    placeholder={tri('سند شمېره', 'شماره سند', 'Certificate No.')}
                    className={inputClassName}
                    value={eduForm.CertificateNumber}
                    onChange={(e) => setEduForm({ ...eduForm, CertificateNumber: e.target.value })}
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-teal-700 px-3 py-2 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer"
                  >
                    {t.add}
                  </button>
                </form>
                )}
              </div>
            )}

            {detailTab === 'work' && (
              <div className="space-y-4">
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {db.personnelWorkHistory
                    .filter((w) => w.PersonnelId === detailPerson.Id)
                    .map((w) => (
                      <div key={w.Id} className="p-3 flex items-center justify-between text-xs">
                        <div>
                          <div className="font-medium text-slate-900">
                            {w.Organization} — {w.Position}
                          </div>
                          <div className="text-slate-500">
                            {formatShamsiDate(w.StartDate, lang)} → {formatShamsiDate(w.EndDate, lang)}
                          </div>
                        </div>
                        {canDeletePersonnel && (
                          <button
                            type="button"
                            onClick={() =>
                              updateDb((prev) => ({
                                ...prev,
                                personnelWorkHistory: prev.personnelWorkHistory.filter((x) => x.Id !== w.Id),
                              }))
                            }
                            className="text-red-600 hover:underline cursor-pointer"
                          >
                            {t.delete}
                          </button>
                        )}
                      </div>
                    ))}
                </div>
                {canCreatePersonnel && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!workForm.Organization || !workForm.Position) return;
                    updateDb((prev) => ({
                      ...prev,
                      personnelWorkHistory: [
                        ...prev.personnelWorkHistory,
                        { Id: uid('pwh'), PersonnelId: detailPerson.Id, ...workForm },
                      ],
                    }));
                    setWorkForm({ Organization: '', Position: '', StartDate: '', EndDate: '', Notes: '' });
                  }}
                  className="grid grid-cols-1 sm:grid-cols-4 gap-3 border-t border-slate-100 pt-3"
                >
                  <input
                    placeholder={tri('اداره / مکتب', 'اداره', 'Organization')}
                    className={inputClassName}
                    value={workForm.Organization}
                    onChange={(e) => setWorkForm({ ...workForm, Organization: e.target.value })}
                    required
                  />
                  <input
                    placeholder={tri('دنده', 'وظیفه', 'Position')}
                    className={inputClassName}
                    value={workForm.Position}
                    onChange={(e) => setWorkForm({ ...workForm, Position: e.target.value })}
                    required
                  />
                  <ShamsiDateInput
                    value={workForm.StartDate}
                    onChange={(val) => setWorkForm({ ...workForm, StartDate: val })}
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-teal-700 px-3 py-2 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer"
                  >
                    {t.add}
                  </button>
                </form>
                )}
              </div>
            )}

            {detailTab === 'status' && (
              <div className="space-y-4">
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {db.personnelStatusHistory
                    .filter((s) => s.PersonnelId === detailPerson.Id)
                    .map((s) => (
                      <div key={s.Id} className="p-3 flex items-center justify-between text-xs">
                        <div>
                          <div className="font-medium text-slate-900">
                            {s.Status} · {formatShamsiDate(s.Date, lang)} · #{s.DocumentNumber}
                          </div>
                          <div className="text-slate-500">
                            {s.FromPlace} → {s.ToPlace} ({s.Reason})
                          </div>
                        </div>
                        {canDeletePersonnel && (
                          <button
                            type="button"
                            onClick={() =>
                              updateDb((prev) => ({
                                ...prev,
                                personnelStatusHistory: prev.personnelStatusHistory.filter((x) => x.Id !== s.Id),
                              }))
                            }
                            className="text-red-600 hover:underline cursor-pointer"
                          >
                            {t.delete}
                          </button>
                        )}
                      </div>
                    ))}
                </div>
                {canCreatePersonnel && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!statusHistForm.Status) return;
                    updateDb((prev) => ({
                      ...prev,
                      personnelStatusHistory: [
                        ...prev.personnelStatusHistory,
                        { Id: uid('psh'), PersonnelId: detailPerson.Id, ...statusHistForm },
                      ],
                    }));
                    setStatusHistForm({
                      Status: '',
                      Date: todayShamsiISO(),
                      DocumentNumber: '',
                      FromPlace: '',
                      ToPlace: '',
                      Reason: '',
                      Notes: '',
                    });
                  }}
                  className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-slate-100 pt-3"
                >
                  <input
                    placeholder={t.status}
                    className={inputClassName}
                    value={statusHistForm.Status}
                    onChange={(e) => setStatusHistForm({ ...statusHistForm, Status: e.target.value })}
                    required
                  />
                  <input
                    placeholder={tri('مکتوب شمېره', 'شماره مکتوب', 'Doc No.')}
                    className={inputClassName}
                    value={statusHistForm.DocumentNumber}
                    onChange={(e) =>
                      setStatusHistForm({ ...statusHistForm, DocumentNumber: e.target.value })
                    }
                  />
                  <input
                    placeholder={tri('علت', 'دلیل', 'Reason')}
                    className={inputClassName}
                    value={statusHistForm.Reason}
                    onChange={(e) => setStatusHistForm({ ...statusHistForm, Reason: e.target.value })}
                  />
                  <input
                    placeholder={tri('له ځایه', 'از مکان', 'From')}
                    className={inputClassName}
                    value={statusHistForm.FromPlace}
                    onChange={(e) => setStatusHistForm({ ...statusHistForm, FromPlace: e.target.value })}
                  />
                  <input
                    placeholder={tri('تر ځایه', 'به مکان', 'To')}
                    className={inputClassName}
                    value={statusHistForm.ToPlace}
                    onChange={(e) => setStatusHistForm({ ...statusHistForm, ToPlace: e.target.value })}
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-teal-700 px-3 py-2 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer"
                  >
                    {t.add}
                  </button>
                </form>
                )}
              </div>
            )}

            {detailTab === 'subjects' && (
              <div className="space-y-4">
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {db.personnelSubjects
                    .filter((ps) => ps.PersonnelId === detailPerson.Id && ps.SchoolYearId === activeYearId)
                    .map((ps) => {
                      const sub = db.subjects.find((s) => s.Id === ps.SubjectId);
                      return (
                        <div key={ps.Id} className="p-3 flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-900">
                            {sub?.Code} — {sub?.Name}
                          </span>
                          {canDeletePersonnel && (
                            <button
                              type="button"
                              onClick={() =>
                                updateDb((prev) => ({
                                  ...prev,
                                  personnelSubjects: prev.personnelSubjects.filter((x) => x.Id !== ps.Id),
                                }))
                              }
                              className="text-red-600 hover:underline cursor-pointer"
                            >
                              {t.delete}
                            </button>
                          )}
                        </div>
                      );
                    })}
                </div>
                {canCreatePersonnel && (
                  <div className="flex gap-2">
                    <select
                      className={selectClassName}
                      value={assignSubId}
                      onChange={(e) => setAssignSubId(e.target.value)}
                    >
                      <option value="">{tri('مضمون انتخاب کړئ...', 'انتخاب مضمون...', 'Select subject...')}</option>
                      {db.subjects.map((s) => (
                        <option key={s.Id} value={s.Id}>
                          {s.Code} — {s.Name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        if (!assignSubId) return;
                        updateDb((prev) => ({
                          ...prev,
                          personnelSubjects: [
                            ...prev.personnelSubjects,
                            {
                              Id: uid('psub'),
                              PersonnelId: detailPerson.Id,
                              SubjectId: assignSubId,
                              SchoolYearId: activeYearId,
                            },
                          ],
                        }));
                        setAssignSubId('');
                      }}
                      className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap cursor-pointer"
                    >
                      {t.add}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Add Position Modal */}
      <Modal open={posOpen} onClose={() => setPosOpen(false)} title={t.add} size="md">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!posForm.Name.trim()) return;
            updateDb((prev) => ({
              ...prev,
              positions: [...prev.positions, { Id: uid('pos'), ...posForm }],
            }));
            setPosOpen(false);
            setPosForm({ Name: '', PersonnelType: 'Teacher', IsActive: true });
          }}
          className="space-y-4"
        >
          <Field label={t.name} required>
            {(id) => (
              <input
                id={id}
                className={inputClassName}
                value={posForm.Name}
                onChange={(e) => setPosForm({ ...posForm, Name: e.target.value })}
                required
              />
            )}
          </Field>
          <Field label={tri('دنده ډول', 'نوعیت', 'Personnel Type')}>
            {(id) => (
              <select
                id={id}
                className={selectClassName}
                value={posForm.PersonnelType}
                onChange={(e) =>
                  setPosForm({ ...posForm, PersonnelType: e.target.value as Position['PersonnelType'] })
                }
              >
                <option value="Teacher">{getPersonnelTypeLabel('Teacher', lang)}</option>
                <option value="Mudarris">{getPersonnelTypeLabel('Mudarris', lang)}</option>
                <option value="Admin">{getPersonnelTypeLabel('Admin', lang)}</option>
                <option value="Support">{getPersonnelTypeLabel('Support', lang)}</option>
              </select>
            )}
          </Field>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPosOpen(false)}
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
                personnel: prev.personnel.filter((p) => p.Id !== deleteId),
              }),
              {
                action: 'DELETE',
                module: 'Personnel',
                recordId: deleteId,
                details: 'Removed personnel record',
              },
            );
          }
          setDeleteId(null);
        }}
      />

      {printPerson && (
        <PrintableSheetPortal
          open={Boolean(printPerson)}
          {...getPersonnelSheetProps(printPerson)}
        />
      )}

      <BulkDeleteModal
        open={bulkDeleteOpen}
        onClose={() => setBulkDeleteOpen(false)}
        lockedDomain="personnel"
        title={tri('د کارکوونکو او ښوونکو ډله‌ییز حذف', 'حذف گروهی کارمندان و معلمین', 'Bulk Delete Personnel & Teachers')}
      />
    </div>
  );
};
