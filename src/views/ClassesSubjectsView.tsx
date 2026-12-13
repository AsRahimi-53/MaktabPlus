import React, { useEffect, useState } from 'react';
import { Check, CheckSquare, Pencil, Plus, Save, Search, Trash2 } from 'lucide-react';
import { uid, useDatabase, useModuleSubTab } from '../context/DatabaseContext';
import { useI18n } from '../context/I18nContext';
import { Field, inputClassName, selectClassName, selectInlineClassName } from '../components/common/FormField';
import { Modal } from '../components/common/Modal';
import { StatusText } from '../components/common/StatusText';
import { ExportButtons } from '../components/common/ExportButtons';
import { todayShamsiISO } from '../utils/date';
import { getWorkShiftLabel } from '../utils/labels';
import { countClassSectionStudents, formatClassSectionLabel } from '../logic/promotion';
import {
  applyClassCurriculumSelection,
  buildCurriculumChecklist,
  type CurriculumChecklistItem,
} from '../logic/curriculum';
import { canAccessSubTab } from '../logic/permissions';
import type { ClassSection } from '../types/schema';

export const ClassesSubjectsView: React.FC = () => {
  const {
    db,
    activeYearId,
    setActiveYearId,
    updateDb,
    userAccess,
    pendingEntitySelection,
    clearPendingEntitySelection,
  } = useDatabase();
  const { lang, t, tri } = useI18n();
  const [tab, setTab] = useModuleSubTab<'classSections' | 'subjects' | 'curriculum' | 'master'>(
    'classes',
    'classSections',
  );
  const [search, setSearch] = useState('');
  const [shiftFilter, setShiftFilter] = useState('ALL');
  const [highlightedCsId, setHighlightedCsId] = useState<string | null>(null);

  const [csModal, setCsModal] = useState(false);
  const [editingCsId, setEditingCsId] = useState<string | null>(null);
  const [csForm, setCsForm] = useState({
    ClassId: db?.classes[0]?.Id || '',
    SectionId: db?.sections[0]?.Id || '',
    Shift: 'Morning' as ClassSection['Shift'],
    SupervisorPersonnelId: db?.personnel[0]?.Id || '',
    SupervisorStartDate: todayShamsiISO(),
    Status: 'Active' as ClassSection['Status'],
    Notes: '',
  });

  const [subModal, setSubModal] = useState(false);
  const [subForm, setSubForm] = useState({ Code: '', Name: '', Notes: '' });

  const [selectedCurrClassId, setSelectedCurrClassId] = useState(
    db?.classSections.find((cs) => cs.SchoolYearId === activeYearId)?.Id || '',
  );
  const [checklist, setChecklist] = useState<CurriculumChecklistItem[]>([]);
  const [currSearch, setCurrSearch] = useState('');
  const [currSavedMsg, setCurrSavedMsg] = useState('');

  const [newClass, setNewClass] = useState({ Name: '', Level: 1 });
  const [newSection, setNewSection] = useState('');

  const activeCurrClassId =
    selectedCurrClassId &&
    db?.classSections.some((cs) => cs.Id === selectedCurrClassId && cs.SchoolYearId === activeYearId)
      ? selectedCurrClassId
      : db?.classSections.find((cs) => cs.SchoolYearId === activeYearId)?.Id || '';

  useEffect(() => {
    if (!db || !activeCurrClassId) {
      setChecklist([]);
      return;
    }
    setChecklist(buildCurriculumChecklist(db.subjects, db.classSubjects, activeCurrClassId));
  }, [db?.subjects, db?.classSubjects, activeCurrClassId]);

  useEffect(() => {
    if (pendingEntitySelection?.kind !== 'classSection' || !db) return;
    const cs = db.classSections.find((item) => item.Id === pendingEntitySelection.id);
    if (!cs) return;
    if (cs.SchoolYearId && cs.SchoolYearId !== activeYearId) {
      setActiveYearId(cs.SchoolYearId);
    }
    setTab('classSections');
    setShiftFilter('ALL');
    setSearch(formatClassSectionLabel(cs, db.classes, db.sections, cs.Id));
    setHighlightedCsId(cs.Id);
    clearPendingEntitySelection();
  }, [
    pendingEntitySelection,
    db,
    activeYearId,
    setActiveYearId,
    setTab,
    clearPendingEntitySelection,
  ]);

  if (!db) return null;

  const yearClassSections = db.classSections.filter((cs) => cs.SchoolYearId === activeYearId);

  const getCsName = (cs: ClassSection) =>
    formatClassSectionLabel(
      cs,
      db.classes,
      db.sections,
      tri('ټولګی ناټاکلی', 'صنف نامشخص', 'Unassigned'),
    );

  const effectiveClassId = db.classes.some((c) => c.Id === csForm.ClassId)
    ? csForm.ClassId
    : db.classes[0]?.Id || '';
  const effectiveSectionId = db.sections.some((s) => s.Id === csForm.SectionId)
    ? csForm.SectionId
    : db.sections[0]?.Id || '';
  const effectiveSupervisorId = db.personnel.some((p) => p.Id === csForm.SupervisorPersonnelId)
    ? csForm.SupervisorPersonnelId
    : db.personnel[0]?.Id || '';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white p-1">
          {(
            [
              { id: 'classSections', label: tri('فعال ټولګي او شعبې', 'صنوف فعال', 'Class Sections') },
              { id: 'subjects', label: tri('مضامین', 'مضامین', 'Subjects') },
              { id: 'curriculum', label: tri('د ټولګي نصاب', 'نصاب صنف', 'Class Subjects') },
              { id: 'master', label: tri('اساسي صنفونه او شعبې', 'صنف‌ها و شعبات', 'Classes & Sections') },
            ] as const
          )
            .filter((item) => canAccessSubTab(userAccess, 'classes', item.id))
            .map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer ${
                tab === item.id ? 'bg-teal-700 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExportButtons
            title={
              tab === 'classSections'
                ? tri('فعال ټولګي او شعبې', 'صنوف فعال', 'Class Sections')
                : tab === 'subjects'
                  ? tri('مضامین', 'مضامین', 'Subjects')
                  : tab === 'curriculum'
                    ? tri('د ټولګي نصاب', 'نصاب صنف', 'Class Subjects')
                    : tri('اساسي صنفونه او شعبې', 'صنف‌ها و شعبات', 'Classes & Sections')
            }
            filename={`classes-${tab}`}
            headers={
              tab === 'classSections'
                ? [tri('ټولګی او شعبه', 'صنف و شعبه', 'Class Section'), tri('شفت', 'شفت', 'Shift'), tri('نګران استاد', 'استاد نگران', 'Supervisor'), tri('شاګردان', 'شاگردان', 'Students'), t.status]
                : tab === 'subjects'
                  ? [t.code, t.name, t.notes, t.status]
                  : tab === 'curriculum'
                    ? [tri('ټولګی', 'صنف', 'Class Section'), tri('مضمون', 'مضمون', 'Subject'), tri('هفته وار', 'هفته‌وار', 'Weekly'), tri('ورځني حد', 'حد روزانه', 'Max Daily')]
                    : [t.name, tri('کچه / ډول', 'سطح / نوعیت', 'Level / Type')]
            }
            rows={
              tab === 'classSections'
                ? yearClassSections
                    .filter((cs) => {
                      const q = search.trim().toLowerCase();
                      const matchShift = shiftFilter === 'ALL' || cs.Shift === shiftFilter;
                      const matchQ =
                        !q ||
                        getCsName(cs).toLowerCase().includes(q) ||
                        cs.Id.toLowerCase().includes(q);
                      return matchShift && matchQ;
                    })
                    .map((cs) => {
                      const sup = db.personnel.find((p) => p.Id === cs.SupervisorPersonnelId);
                      const studentCount = countClassSectionStudents(db, cs.Id, activeYearId);
                      return [
                        getCsName(cs),
                        getWorkShiftLabel(cs.Shift, lang),
                        sup ? `${sup.FirstName} ${sup.FatherName}` : '—',
                        studentCount,
                        cs.Status === 'Active' ? t.common.active : t.common.inactive,
                      ];
                    })
                : tab === 'subjects'
                  ? db.subjects
                      .filter((sub) => {
                        const q = search.trim().toLowerCase();
                        return !q || sub.Name.toLowerCase().includes(q) || sub.Code.toLowerCase().includes(q);
                      })
                      .map((sub) => [sub.Code, sub.Name, sub.Notes || '—', sub.IsActive ? t.common.active : t.common.inactive])
                  : tab === 'curriculum'
                    ? db.classSubjects.map((cs) => {
                        const secObj = db.classSections.find((x) => x.Id === cs.ClassSectionId);
                        const subObj = db.subjects.find((x) => x.Id === cs.SubjectId);
                        return [
                          secObj ? getCsName(secObj) : cs.ClassSectionId,
                          subObj?.Name || cs.SubjectId,
                          cs.WeeklyPeriods,
                          cs.MaxDailyPeriods,
                        ];
                      })
                    : [
                        ...db.classes.map((c) => [c.Name, `${tri('کچه', 'سطح', 'Level')} ${c.Level}`]),
                        ...db.sections.map((s) => [s.Name, tri('شعبه', 'شعبه', 'Section')]),
                      ]
            }
          />
          {tab === 'classSections' && (
            <button
              type="button"
              onClick={() => {
                setEditingCsId(null);
                setCsForm({
                  ClassId: db.classes[0]?.Id || '',
                  SectionId: db.sections[0]?.Id || '',
                  Shift: 'Morning',
                  SupervisorPersonnelId: db.personnel[0]?.Id || '',
                  SupervisorStartDate: todayShamsiISO(),
                  Status: 'Active',
                  Notes: '',
                });
                setCsModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.add}</span>
            </button>
          )}
          {tab === 'subjects' && (
            <button
              type="button"
              onClick={() => setSubModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.add}</span>
            </button>
          )}
        </div>
      </div>

      {(tab === 'classSections' || tab === 'subjects') && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200/80 bg-white p-3.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.searchPlaceholder}
              aria-label={t.searchPlaceholder}
              className={`${inputClassName} ps-9`}
            />
          </div>
          {tab === 'classSections' && (
            <select
              value={shiftFilter}
              onChange={(e) => setShiftFilter(e.target.value)}
              aria-label={tri('شفت', 'شفت', 'Shift')}
              className={selectInlineClassName}
            >
              <option value="ALL">{t.all}</option>
              <option value="Morning">{getWorkShiftLabel('Morning', lang)}</option>
              <option value="Afternoon">{getWorkShiftLabel('Afternoon', lang)}</option>
            </select>
          )}
        </div>
      )}

      {tab === 'classSections' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">{tri('ټولګی او شعبه', 'صنف و شعبه', 'Class Section')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('شفت', 'شفت', 'Shift')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('نګران استاد', 'استاد نگران', 'Supervisor')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('شاګردان', 'شاگردان', 'Students')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.status}</th>
                  <th className="px-4 py-3 text-end font-semibold">{t.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {yearClassSections
                  .filter((cs) => {
                    const q = search.trim().toLowerCase();
                    const matchShift = shiftFilter === 'ALL' || cs.Shift === shiftFilter;
                    const matchQ =
                      !q ||
                      getCsName(cs).toLowerCase().includes(q) ||
                      cs.Id.toLowerCase().includes(q);
                    return matchShift && matchQ;
                  })
                  .map((cs) => {
                  const sup = db.personnel.find((p) => p.Id === cs.SupervisorPersonnelId);
                  const studentCount = countClassSectionStudents(db, cs.Id, activeYearId);
                  return (
                    <tr
                      key={cs.Id}
                      data-testid={`class-row-${cs.Id}`}
                      className={`hover:bg-slate-50 ${
                        highlightedCsId === cs.Id ? 'bg-teal-50/90 ring-1 ring-inset ring-teal-300' : ''
                      }`}
                    >
                      <td className="px-4 py-3 font-medium text-slate-900">{getCsName(cs)}</td>
                      <td className="px-4 py-3 text-slate-600">{getWorkShiftLabel(cs.Shift, lang)}</td>
                      <td className="px-4 py-3 text-slate-700">
                        {sup ? `${sup.FirstName} ${sup.FatherName}` : '—'}
                      </td>
                      <td className="px-4 py-3 font-mono-num font-semibold text-teal-800">{studentCount}</td>
                      <td className="px-4 py-3">
                        <StatusText
                          label={cs.Status === 'Active' ? t.common.active : t.common.inactive}
                          tone={cs.Status === 'Active' ? 'success' : 'neutral'}
                        />
                      </td>
                      <td className="px-4 py-3 text-end whitespace-nowrap space-x-2 rtl:space-x-reverse">
                        <button
                          type="button"
                          aria-label={`${t.edit} ${getCsName(cs)}`}
                          onClick={() => {
                            setEditingCsId(cs.Id);
                            setCsForm({
                              ClassId: db.classes.some((c) => c.Id === cs.ClassId)
                                ? cs.ClassId
                                : db.classes[0]?.Id || '',
                              SectionId: db.sections.some((s) => s.Id === cs.SectionId)
                                ? cs.SectionId
                                : db.sections[0]?.Id || '',
                              Shift: cs.Shift,
                              SupervisorPersonnelId: cs.SupervisorPersonnelId || db.personnel[0]?.Id || '',
                              SupervisorStartDate: cs.SupervisorStartDate || todayShamsiISO(),
                              Status: cs.Status,
                              Notes: cs.Notes || '',
                            });
                            setCsModal(true);
                          }}
                          className="text-teal-700 hover:text-teal-900 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5 inline" />
                        </button>
                        <button
                          type="button"
                          aria-label={`${t.delete} ${getCsName(cs)}`}
                          onClick={() =>
                            updateDb((prev) => ({
                              ...prev,
                              classSections: prev.classSections.filter((x) => x.Id !== cs.Id),
                            }))
                          }
                          className="text-red-600 hover:text-red-800 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'subjects' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">{t.code}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.name}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.notes}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.status}</th>
                  <th className="px-4 py-3 text-end font-semibold">{t.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {db.subjects
                  .filter((sub) => {
                    const q = search.trim().toLowerCase();
                    return (
                      !q ||
                      sub.Name.toLowerCase().includes(q) ||
                      sub.Code.toLowerCase().includes(q)
                    );
                  })
                  .map((sub) => (
                  <tr key={sub.Id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono-num font-medium text-slate-700">{sub.Code}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">{sub.Name}</td>
                    <td className="px-4 py-3 text-slate-500">{sub.Notes || '—'}</td>
                    <td className="px-4 py-3">
                      <StatusText
                        label={sub.IsActive ? t.common.active : t.common.inactive}
                        tone={sub.IsActive ? 'success' : 'neutral'}
                      />
                    </td>
                    <td className="px-4 py-3 text-end">
                      <button
                        type="button"
                        aria-label={`${t.delete} ${sub.Name}`}
                        onClick={() =>
                          updateDb((prev) => ({
                            ...prev,
                            subjects: prev.subjects.filter((x) => x.Id !== sub.Id),
                          }))
                        }
                        className="text-red-600 hover:text-red-800 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5 inline" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'curriculum' && (
        <div className="space-y-4">
          <form
            data-testid="curriculum-checklist-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!activeCurrClassId) return;
              updateDb(
                (prev) => ({
                  ...prev,
                  classSubjects: applyClassCurriculumSelection(
                    prev.classSubjects,
                    activeCurrClassId,
                    checklist,
                    () => uid('csub'),
                  ),
                }),
                {
                  action: 'SAVE_CURRICULUM',
                  module: 'Classes',
                  recordId: activeCurrClassId,
                  details: `Updated curriculum checklist for ${activeCurrClassId}`,
                },
              );
              setCurrSavedMsg(
                tri(
                  'د ټولګي نصاب په بریالیتوب ثبت شو.',
                  'نصاب صنف با موفقیت ثبت شد.',
                  'Class curriculum saved.',
                ),
              );
              setTimeout(() => setCurrSavedMsg(''), 3000);
            }}
            className="rounded-xl border border-slate-200 bg-white overflow-hidden"
          >
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 bg-slate-50/70 p-4">
              <div className="flex flex-wrap items-end gap-3 flex-1">
                <div className="min-w-[200px] flex-1 max-w-xs">
                  <Field label={tri('ټولګی وټاکئ', 'انتخاب صنف', 'Select Class Section')}>
                    {(id) => (
                      <select
                        id={id}
                        className={selectClassName}
                        value={activeCurrClassId}
                        onChange={(e) => {
                          setSelectedCurrClassId(e.target.value);
                          setCurrSavedMsg('');
                        }}
                      >
                        {yearClassSections.map((cs) => (
                          <option key={cs.Id} value={cs.Id}>
                            {getCsName(cs)}
                          </option>
                        ))}
                      </select>
                    )}
                  </Field>
                </div>

                <div className="min-w-[180px] flex-1 max-w-xs">
                  <Field label={tri('په مضامینو کې لټون', 'جستجو در مضامین', 'Filter Subjects')}>
                    {(id) => (
                      <input
                        id={id}
                        type="search"
                        value={currSearch}
                        onChange={(e) => setCurrSearch(e.target.value)}
                        placeholder={t.searchPlaceholder}
                        className={inputClassName}
                      />
                    )}
                  </Field>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-900 font-mono-num">
                  {tri('انتخاب شوي', 'انتخاب‌شده', 'Selected')}:{' '}
                  {checklist.filter((x) => x.selected).length} / {checklist.length} ·{' '}
                  {checklist
                    .filter((x) => x.selected)
                    .reduce((sum, x) => sum + (Number(x.weeklyPeriods) || 0), 0)}{' '}
                  {tri('ساعته', 'ساعت', 'hrs')}
                </span>

                <button
                  type="button"
                  onClick={() => {
                    const allSelected = checklist.length > 0 && checklist.every((x) => x.selected);
                    setChecklist((prev) => prev.map((x) => ({ ...x, selected: !allSelected })));
                    setCurrSavedMsg('');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <CheckSquare className="w-3.5 h-3.5 text-teal-700" />
                  <span>
                    {checklist.length > 0 && checklist.every((x) => x.selected)
                      ? tri('ټول لغوه کول', 'لغو همه', 'Clear All')
                      : tri('ټول انتخابول', 'انتخاب همه', 'Select All')}
                  </span>
                </button>

                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{tri('نصاب ثبتول', 'ثبت نصاب', 'Save Curriculum')}</span>
                </button>
              </div>
            </div>

            {currSavedMsg && (
              <div className="border-b border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800 flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>{currSavedMsg}</span>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 text-start font-semibold w-14">
                      {tri('ټک', 'تیک', 'Pick')}
                    </th>
                    <th className="px-4 py-3 text-start font-semibold">{t.code}</th>
                    <th className="px-4 py-3 text-start font-semibold">{tri('مضمون', 'مضمون', 'Subject')}</th>
                    <th className="px-4 py-3 text-start font-semibold">{tri('استاد (اختیاري)', 'استاد (اختیاری)', 'Teacher (Opt.)')}</th>
                    <th className="px-4 py-3 text-start font-semibold w-32">{tri('هفته وار ساعتونه', 'ساعات هفته‌وار', 'Weekly Periods')}</th>
                    <th className="px-4 py-3 text-start font-semibold w-28">{tri('ورځني حد', 'حداکثر روزانه', 'Max Daily')}</th>
                    <th className="px-4 py-3 text-center font-semibold w-24">{tri('لازمي', 'الزامی', 'Required')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {checklist
                    .filter((item) => {
                      const q = currSearch.trim().toLowerCase();
                      return (
                        !q ||
                        item.subjectName.toLowerCase().includes(q) ||
                        item.subjectCode.toLowerCase().includes(q)
                      );
                    })
                    .map((item) => {
                      const teachers = db.personnel.filter(
                        (p) =>
                          p.Status === 'Active' &&
                          (p.PersonnelType === 'Teacher' || p.PersonnelType === 'Mudarris'),
                      );
                      return (
                        <tr
                          key={item.subjectId}
                          className={item.selected ? 'bg-teal-50/40 hover:bg-teal-50/70' : 'hover:bg-slate-50'}
                        >
                          <td className="px-4 py-2.5">
                            <input
                              type="checkbox"
                              checked={item.selected}
                              aria-label={item.subjectName}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setChecklist((prev) =>
                                  prev.map((x) =>
                                    x.subjectId === item.subjectId ? { ...x, selected: checked } : x,
                                  ),
                                );
                                setCurrSavedMsg('');
                              }}
                              className="w-4 h-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600 cursor-pointer accent-teal-700"
                            />
                          </td>
                          <td className="px-4 py-2.5 font-mono-num text-slate-600">
                            {item.subjectCode}
                          </td>
                          <td className="px-4 py-2.5 font-medium text-slate-900">
                            <label
                              onClick={() => {
                                setChecklist((prev) =>
                                  prev.map((x) =>
                                    x.subjectId === item.subjectId ? { ...x, selected: !x.selected } : x,
                                  ),
                                );
                                setCurrSavedMsg('');
                              }}
                              className="cursor-pointer select-none flex items-center gap-2"
                            >
                              <span>{item.subjectName}</span>
                              {!item.isActiveSubject && (
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
                                  {t.common.inactive}
                                </span>
                              )}
                            </label>
                          </td>
                          <td className="px-4 py-2.5">
                            <select
                              aria-label={`${tri('استاد', 'استاد', 'Teacher')} ${item.subjectName}`}
                              value={item.personnelId}
                              disabled={!item.selected}
                              onChange={(e) => {
                                const val = e.target.value;
                                setChecklist((prev) =>
                                  prev.map((x) =>
                                    x.subjectId === item.subjectId ? { ...x, personnelId: val } : x,
                                  ),
                                );
                                setCurrSavedMsg('');
                              }}
                              className={`${selectClassName} disabled:opacity-50`}
                            >
                              <option value="">{tri('— ټاکل شوی نه دی —', '— تعیین نشده —', '— Unassigned —')}</option>
                              {teachers.map((p) => (
                                <option key={p.Id} value={p.Id}>
                                  {p.FirstName} {p.FatherName}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-4 py-2.5">
                            <input
                              type="number"
                              min={1}
                              max={20}
                              aria-label={`${tri('هفته وار ساعتونه', 'ساعات هفته‌وار', 'Weekly')} ${item.subjectName}`}
                              disabled={!item.selected}
                              value={item.weeklyPeriods}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                setChecklist((prev) =>
                                  prev.map((x) =>
                                    x.subjectId === item.subjectId ? { ...x, weeklyPeriods: val } : x,
                                  ),
                                );
                                setCurrSavedMsg('');
                              }}
                              className={`${inputClassName} font-mono-num disabled:opacity-50`}
                            />
                          </td>
                          <td className="px-4 py-2.5">
                            <input
                              type="number"
                              min={1}
                              max={6}
                              aria-label={`${tri('ورځني حد', 'حداکثر روزانه', 'Max Daily')} ${item.subjectName}`}
                              disabled={!item.selected}
                              value={item.maxDailyPeriods}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                setChecklist((prev) =>
                                  prev.map((x) =>
                                    x.subjectId === item.subjectId ? { ...x, maxDailyPeriods: val } : x,
                                  ),
                                );
                                setCurrSavedMsg('');
                              }}
                              className={`${inputClassName} font-mono-num disabled:opacity-50`}
                            />
                          </td>
                          <td className="px-4 py-2.5 text-center">
                            <input
                              type="checkbox"
                              checked={item.isRequired}
                              disabled={!item.selected}
                              aria-label={`${tri('لازمي', 'الزامی', 'Required')} ${item.subjectName}`}
                              onChange={(e) => {
                                const req = e.target.checked;
                                setChecklist((prev) =>
                                  prev.map((x) =>
                                    x.subjectId === item.subjectId ? { ...x, isRequired: req } : x,
                                  ),
                                );
                                setCurrSavedMsg('');
                              }}
                              className="w-4 h-4 rounded border-slate-300 accent-teal-700 cursor-pointer disabled:opacity-50"
                            />
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </form>

          {/* Saved Class Curriculum Overview Table */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-200 bg-slate-50/70 px-4 py-3 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800">
                {tri('ثبت شوی نصاب', 'نصاب ثبت‌شده', 'Saved Class Curriculum')}
              </span>
              <span className="text-slate-500 font-mono-num">
                {db.classSubjects.filter((x) => !activeCurrClassId || x.ClassSectionId === activeCurrClassId).length}{' '}
                {tri('مضامین په ټاکل شوي ټولګي کې', 'مضمون در صنف انتخاب‌شده', 'subjects in selected class')}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 text-start font-semibold">{tri('ټولګی', 'صنف', 'Class Section')}</th>
                    <th className="px-4 py-3 text-start font-semibold">{tri('مضمون', 'مضمون', 'Subject')}</th>
                    <th className="px-4 py-3 text-start font-semibold">{tri('استاد', 'استاد', 'Teacher')}</th>
                    <th className="px-4 py-3 text-start font-semibold">{tri('هفته وار', 'هفته‌وار', 'Weekly')}</th>
                    <th className="px-4 py-3 text-start font-semibold">{tri('ورځني حد', 'حد روزانه', 'Max Daily')}</th>
                    <th className="px-4 py-3 text-end font-semibold">{t.actions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {db.classSubjects.map((cs) => {
                    const secObj = db.classSections.find((x) => x.Id === cs.ClassSectionId);
                    const subObj = db.subjects.find((x) => x.Id === cs.SubjectId);
                    const teacherObj = db.personnel.find((p) => p.Id === cs.PersonnelId);
                    return (
                      <tr
                        key={cs.Id}
                        className={
                          cs.ClassSectionId === activeCurrClassId
                            ? 'bg-teal-50/30 hover:bg-teal-50/60'
                            : 'hover:bg-slate-50'
                        }
                      >
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {secObj ? getCsName(secObj) : cs.ClassSectionId}
                        </td>
                        <td className="px-4 py-3 text-slate-800 font-medium">{subObj?.Name || cs.SubjectId}</td>
                        <td className="px-4 py-3 text-slate-600">
                          {teacherObj ? `${teacherObj.FirstName} ${teacherObj.FatherName}` : '—'}
                        </td>
                        <td className="px-4 py-3 font-mono-num text-slate-700">{cs.WeeklyPeriods}</td>
                        <td className="px-4 py-3 font-mono-num text-slate-700">{cs.MaxDailyPeriods}</td>
                        <td className="px-4 py-3 text-end">
                          <button
                            type="button"
                            onClick={() =>
                              updateDb((prev) => ({
                                ...prev,
                                classSubjects: prev.classSubjects.filter((x) => x.Id !== cs.Id),
                              }))
                            }
                            className="text-red-600 hover:underline cursor-pointer"
                          >
                            {t.delete}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'master' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">
              {tri('اساسي ټولګي (Classes)', 'صنوف اساسی', 'Classes')}
            </h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newClass.Name.trim()) return;
                updateDb((prev) => ({
                  ...prev,
                  classes: [...prev.classes, { Id: uid('cls'), Name: newClass.Name.trim(), Level: newClass.Level, IsActive: true }],
                }));
                setNewClass({ Name: '', Level: newClass.Level + 1 });
              }}
              className="flex gap-2"
            >
              <input
                placeholder={t.name}
                className={inputClassName}
                value={newClass.Name}
                onChange={(e) => setNewClass({ ...newClass, Name: e.target.value })}
                required
              />
              <input
                type="number"
                className={`${inputClassName} w-20`}
                value={newClass.Level}
                onChange={(e) => setNewClass({ ...newClass, Level: Number(e.target.value) })}
              />
              <button
                type="submit"
                className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white cursor-pointer"
              >
                {t.add}
              </button>
            </form>
            <div className="divide-y divide-slate-100">
              {db.classes.map((c) => (
                <div key={c.Id} className="py-2 flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-900">
                    {c.Name} · {tri('کچه', 'سطح', 'Level')} {c.Level}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateDb((prev) => ({
                        ...prev,
                        classes: prev.classes.filter((x) => x.Id !== c.Id),
                      }))
                    }
                    className="text-red-600 hover:underline cursor-pointer"
                  >
                    {t.delete}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">
              {tri('شعبې (Sections)', 'شعبات', 'Sections')}
            </h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newSection.trim()) return;
                updateDb((prev) => ({
                  ...prev,
                  sections: [...prev.sections, { Id: uid('sec'), Name: newSection.trim(), IsActive: true }],
                }));
                setNewSection('');
              }}
              className="flex gap-2"
            >
              <input
                placeholder={t.name}
                className={inputClassName}
                value={newSection}
                onChange={(e) => setNewSection(e.target.value)}
                required
              />
              <button
                type="submit"
                className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white cursor-pointer"
              >
                {t.add}
              </button>
            </form>
            <div className="divide-y divide-slate-100">
              {db.sections.map((s) => (
                <div key={s.Id} className="py-2 flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-900">{s.Name}</span>
                  <button
                    type="button"
                    onClick={() =>
                      updateDb((prev) => ({
                        ...prev,
                        sections: prev.sections.filter((x) => x.Id !== s.Id),
                      }))
                    }
                    className="text-red-600 hover:underline cursor-pointer"
                  >
                    {t.delete}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <Modal
        open={csModal}
        onClose={() => {
          setCsModal(false);
          setEditingCsId(null);
        }}
        title={
          editingCsId
            ? tri('د ټولګي او شعبې سمون', 'ویرایش صنف و شعبه', 'Edit Class Section')
            : tri('د نوي ټولګي او شعبې ثبت', 'ثبت صنف و شعبه جدید', 'Add Class Section')
        }
        size="md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!effectiveClassId || !effectiveSectionId) return;
            updateDb((prev) => {
              if (editingCsId) {
                return {
                  ...prev,
                  classSections: prev.classSections.map((item) =>
                    item.Id === editingCsId
                      ? {
                          ...item,
                          ClassId: effectiveClassId,
                          SectionId: effectiveSectionId,
                          Shift: csForm.Shift,
                          SupervisorPersonnelId: effectiveSupervisorId,
                          SupervisorStartDate: csForm.SupervisorStartDate || todayShamsiISO(),
                          Status: csForm.Status,
                          Notes: csForm.Notes,
                        }
                      : item,
                  ),
                };
              }
              return {
                ...prev,
                classSections: [
                  ...prev.classSections,
                  {
                    Id: uid('cs'),
                    SchoolYearId: activeYearId,
                    ClassId: effectiveClassId,
                    SectionId: effectiveSectionId,
                    Shift: csForm.Shift,
                    SupervisorPersonnelId: effectiveSupervisorId,
                    SupervisorStartDate: csForm.SupervisorStartDate || todayShamsiISO(),
                    Status: csForm.Status,
                    Notes: csForm.Notes,
                  },
                ],
              };
            });
            setCsModal(false);
            setEditingCsId(null);
          }}
          className="space-y-4"
        >
          {(db.classes.length === 0 || db.sections.length === 0) && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 space-y-2">
              <div>
                {tri(
                  'لومړی باید لږ تر لږه یو اساسي ټولګی او یوه شعبه ثبت شي.',
                  'ابتدا باید حداقل یک صنف اساسی و یک شعبه ثبت شود.',
                  'Please register at least one Class and one Section first.',
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setCsModal(false);
                  setEditingCsId(null);
                  setTab('master');
                }}
                className="inline-flex items-center rounded-md bg-amber-700 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-amber-800 cursor-pointer"
              >
                {tri('اساسي صنفونو او شعبو ته تلل', 'رفتن به صنف‌ها و شعبات', 'Go to Classes & Sections')}
              </button>
            </div>
          )}
          <Field label={tri('ټولګی', 'صنف', 'Class')} required>
            {(id) => (
              <select
                id={id}
                className={selectClassName}
                value={effectiveClassId}
                onChange={(e) => setCsForm({ ...csForm, ClassId: e.target.value })}
                required
              >
                {db.classes.map((c) => (
                  <option key={c.Id} value={c.Id}>
                    {c.Name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={tri('شعبه', 'شعبه', 'Section')} required>
            {(id) => (
              <select
                id={id}
                className={selectClassName}
                value={effectiveSectionId}
                onChange={(e) => setCsForm({ ...csForm, SectionId: e.target.value })}
                required
              >
                {db.sections.map((s) => (
                  <option key={s.Id} value={s.Id}>
                    {s.Name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={tri('شفت', 'شفت', 'Shift')}>
            {(id) => (
              <select
                id={id}
                className={selectClassName}
                value={csForm.Shift}
                onChange={(e) =>
                  setCsForm({ ...csForm, Shift: e.target.value as ClassSection['Shift'] })
                }
              >
                <option value="Morning">{getWorkShiftLabel('Morning', lang)}</option>
                <option value="Afternoon">{getWorkShiftLabel('Afternoon', lang)}</option>
              </select>
            )}
          </Field>
          <Field label={tri('نګران استاد', 'استاد نگران', 'Supervisor')}>
            {(id) => (
              <select
                id={id}
                className={selectClassName}
                value={effectiveSupervisorId}
                onChange={(e) => setCsForm({ ...csForm, SupervisorPersonnelId: e.target.value })}
              >
                {db.personnel.length === 0 && <option value="">—</option>}
                {db.personnel.map((p) => (
                  <option key={p.Id} value={p.Id}>
                    {p.FirstName} {p.FatherName}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t.status}>
            {(id) => (
              <select
                id={id}
                className={selectClassName}
                value={csForm.Status}
                onChange={(e) =>
                  setCsForm({ ...csForm, Status: e.target.value as ClassSection['Status'] })
                }
              >
                <option value="Active">{t.common.active}</option>
                <option value="Inactive">{t.common.inactive}</option>
              </select>
            )}
          </Field>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setCsModal(false);
                setEditingCsId(null);
              }}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={!effectiveClassId || !effectiveSectionId}
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              {t.save}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={subModal} onClose={() => setSubModal(false)} title={t.add} size="md">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!subForm.Code.trim() || !subForm.Name.trim()) return;
            updateDb((prev) => ({
              ...prev,
              subjects: [
                ...prev.subjects,
                { Id: uid('sub'), Code: subForm.Code.trim(), Name: subForm.Name.trim(), IsActive: true, Notes: subForm.Notes },
              ],
            }));
            setSubModal(false);
            setSubForm({ Code: '', Name: '', Notes: '' });
          }}
          className="space-y-4"
        >
          <Field label={t.code} required>
            {(id) => (
              <input
                id={id}
                className={inputClassName}
                value={subForm.Code}
                onChange={(e) => setSubForm({ ...subForm, Code: e.target.value })}
                required
              />
            )}
          </Field>
          <Field label={t.name} required>
            {(id) => (
              <input
                id={id}
                className={inputClassName}
                value={subForm.Name}
                onChange={(e) => setSubForm({ ...subForm, Name: e.target.value })}
                required
              />
            )}
          </Field>
          <Field label={t.notes}>
            {(id) => (
              <input
                id={id}
                className={inputClassName}
                value={subForm.Notes}
                onChange={(e) => setSubForm({ ...subForm, Notes: e.target.value })}
              />
            )}
          </Field>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setSubModal(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white cursor-pointer"
            >
              {t.save}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
