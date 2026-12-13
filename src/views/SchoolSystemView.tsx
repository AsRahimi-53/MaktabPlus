import React, { useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import { uid, useDatabase, useModuleSubTab } from '../context/DatabaseContext';
import { useI18n } from '../context/I18nContext';
import { Field, inputClassName, selectClassName } from '../components/common/FormField';
import { ShamsiDateInput } from '../components/common/ShamsiDateInput';
import { Modal } from '../components/common/Modal';
import { ConfirmModal, StatusText } from '../components/common/StatusText';
import { ExportButtons } from '../components/common/ExportButtons';
import { SchoolReferralCard } from '../components/common/SchoolReferralCard';
import { deriveDeterministicReferralCode } from '../logic/referral';
import { canAccessSubTab } from '../logic/permissions';
import { formatShamsiDate, parseDateParts, todayShamsiDateTimeISO, todayShamsiISO } from '../utils/date';
import type { School, SchoolYear, SystemSetting } from '../types/schema';

export const SchoolSystemView: React.FC = () => {
  const { db, updateDb, activationCert, isModuleReadOnlyNow, userAccess } = useDatabase();
  const { lang, t, tri } = useI18n();
  const isReadOnly = isModuleReadOnlyNow('school');
  const [tab, setTab] = useModuleSubTab<'profile' | 'years' | 'settings'>('school', 'profile');

  const school = db?.schools[0];
  const [schoolForm, setSchoolForm] = useState<School | null>(school || null);
  const [savedNotice, setSavedNotice] = useState(false);

  const [yearModalOpen, setYearModalOpen] = useState(false);
  const [editingYear, setEditingYear] = useState<SchoolYear | null>(null);
  const [yearForm, setYearForm] = useState({
    YearName: '',
    StartDate: '',
    EndDate: '',
    IsCurrent: false,
    Status: 'Active' as SchoolYear['Status'],
  });

  const [settingModalOpen, setSettingModalOpen] = useState(false);
  const [settingForm, setSettingForm] = useState({ Key: '', Value: '', Category: 'General' });
  const [deleteYearId, setDeleteYearId] = useState<string | null>(null);

  if (!db || !schoolForm) return null;

  const saveSchool = (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolForm.Name.trim() || !schoolForm.Code.trim()) return;
    const updated: School = {
      ...schoolForm,
      UpdatedDate: todayShamsiISO(),
    };
    updateDb(
      (prev) => ({
        ...prev,
        schools: [updated, ...prev.schools.slice(1)],
      }),
      {
        action: 'UPDATE',
        module: 'School',
        recordId: updated.Id,
        details: `Updated school profile ${updated.Name}`,
      },
    );
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const openYearModal = (yr?: SchoolYear) => {
    if (yr) {
      setEditingYear(yr);
      setYearForm({
        YearName: yr.YearName,
        StartDate: yr.StartDate,
        EndDate: yr.EndDate,
        IsCurrent: yr.IsCurrent,
        Status: yr.Status,
      });
    } else {
      setEditingYear(null);
      const currentYearNum = parseDateParts(todayShamsiISO())?.year || 1405;
      setYearForm({
        YearName: String(currentYearNum),
        StartDate: `${currentYearNum}-01-01`,
        EndDate: `${currentYearNum}-12-29`,
        IsCurrent: false,
        Status: 'Active',
      });
    }
    setYearModalOpen(true);
  };

  const saveYear = (e: React.FormEvent) => {
    e.preventDefault();
    if (!yearForm.YearName.trim() || !yearForm.StartDate || !yearForm.EndDate) return;
    const savedId = editingYear?.Id || uid('sy');
    updateDb(
      (prev) => {
        const list = editingYear
          ? prev.schoolYears.map((y) => (y.Id === editingYear.Id ? { ...y, ...yearForm } : y))
          : [...prev.schoolYears, { Id: savedId, ...yearForm }];
        const normalized = yearForm.IsCurrent
          ? list.map((y) =>
              y.Id === savedId ? { ...y, IsCurrent: true } : { ...y, IsCurrent: false },
            )
          : list;
        return { ...prev, schoolYears: normalized };
      },
      {
        action: editingYear ? 'UPDATE' : 'CREATE',
        module: 'SchoolYears',
        recordId: savedId,
        details: `Saved school year ${yearForm.YearName}`,
      },
    );
    setYearModalOpen(false);
  };

  const saveSetting = (e: React.FormEvent) => {
    e.preventDefault();
    if (!settingForm.Key.trim()) return;
    const item: SystemSetting = {
      Id: uid('set'),
      Key: settingForm.Key.trim(),
      Value: settingForm.Value.trim(),
      Category: settingForm.Category.trim() || 'General',
      UpdatedAt: todayShamsiDateTimeISO(),
    };
    updateDb(
      (prev) => ({
        ...prev,
        systemSettings: [
          item,
          ...prev.systemSettings.filter((s) => s.Key !== item.Key),
        ],
      }),
      {
        action: 'UPSERT',
        module: 'SystemSettings',
        recordId: item.Id,
        details: `Updated setting ${item.Key}`,
      },
    );
    setSettingModalOpen(false);
    setSettingForm({ Key: '', Value: '', Category: 'General' });
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation Tabs & Export */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 w-fit">
          {(
            [
              { id: 'profile', label: tri('د ښوونځي پروفایل او تاسیسات', 'پروفایل مکتب و تاسیسات', 'School Profile & Infrastructure') },
              { id: 'years', label: tri('تعلیمي کلونه', 'سال‌های تعلیمی', 'School Years') },
              { id: 'settings', label: tri('سیسټم تنظیمات', 'تنظیمات سیستم', 'System Settings') },
            ] as const
          )
            .filter((item) => canAccessSubTab(userAccess, 'school', item.id))
            .map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                tab === item.id
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <ExportButtons
          title={
            tab === 'profile'
              ? tri('د ښوونځي پروفایل او تاسیسات', 'پروفایل مکتب و تاسیسات', 'School Profile')
              : tab === 'years'
                ? tri('تعلیمي کلونه', 'سال‌های تعلیمی', 'School Years')
                : tri('سیسټم تنظیمات', 'تنظیمات سیستم', 'System Settings')
          }
          filename={`school-${tab}`}
          headers={
            tab === 'profile'
              ? [tri('مشخصه', 'مشخصه', 'Field'), tri('معلومات', 'معلومات', 'Value')]
              : tab === 'years'
                ? [t.name, tri('پیل نېټه', 'تاریخ شروع', 'Start Date'), tri('پای نېټه', 'تاریخ ختم', 'End Date'), t.status]
                : ['Key', 'Value', 'Category']
          }
          rows={
            tab === 'profile'
              ? [
                  [t.code, schoolForm.Code],
                  [t.name, schoolForm.Name],
                  [tri('تاسیس کال', 'سال تاسیس', 'Establishment Year'), schoolForm.EstablishmentYear],
                  [tri('تعلیمي سطحه', 'سطح تعلیمی', 'Level Type'), schoolForm.LevelType],
                  [tri('ملکیت ډول', 'نوع مالکیت', 'Ownership'), schoolForm.OwnershipType],
                  [t.common.province, schoolForm.Province],
                  [t.common.district, schoolForm.District],
                  [t.common.address, schoolForm.Address],
                  [tri('فعالې تدريسي خونې', 'اتاق درسی فعال', 'Teaching Rooms'), `${schoolForm.TeachingRoomsActive}/${schoolForm.TeachingRoomsTotal}`],
                  [tri('فعالې اداري خونې', 'اتاق اداری فعال', 'Admin Rooms'), `${schoolForm.AdminRoomsActive}/${schoolForm.AdminRoomsTotal}`],
                  [tri('ودانۍ حالت', 'وضعیت تعمیر', 'Building Condition'), schoolForm.BuildingCondition],
                ]
              : tab === 'years'
                ? db.schoolYears.map((yr) => [
                    `${yr.YearName}${yr.IsCurrent ? ` (${tri('اوسنی', 'جاری', 'Current')})` : ''}`,
                    formatShamsiDate(yr.StartDate, lang),
                    formatShamsiDate(yr.EndDate, lang),
                    yr.Status,
                  ])
                : db.systemSettings.map((s) => [s.Key, s.Value, s.Category])
          }
        />
      </div>

      {activationCert && (
        <div className="rounded-xl border border-teal-200 bg-teal-50/60 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-teal-950">
          <div>
            <span className="font-semibold">
              {tri('ثبت شوی رسمي جواز:', 'جواز رسمی فعال‌شده:', 'Activated License:')}
            </span>{' '}
            {activationCert.province} · {activationCert.district} · {activationCert.schoolName}
          </div>
          <div className="font-mono-num text-teal-800 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>
              {tri('کوډ:', 'کود:', 'Code:')} {activationCert.uniqueCode}
            </span>
            <span>
              · {tri('ریفرل کوډ:', 'کود ریفرل:', 'Ref:')}{' '}
              {activationCert.referralCode ||
                deriveDeterministicReferralCode(activationCert.licenseId, activationCert.province)}
            </span>
            {activationCert.expiresAt ? (
              <span>
                · {tri('پای:', 'انقضا:', 'Exp:')} {activationCert.expiresAt}
              </span>
            ) : null}
          </div>
        </div>
      )}

      {tab === 'profile' && <SchoolReferralCard />}

      {tab === 'profile' && (
        <form onSubmit={saveSchool} className="rounded-xl border border-slate-200 bg-white p-6 space-y-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {tri('د ښوونځي / مدرسې اساسي معلومات', 'معلومات اساسی مکتب / مدرسه', 'Institution Identity & Facilities')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {tri('وروستی سمون', 'آخرین ویرایش', 'Updated')}: {formatShamsiDate(schoolForm.UpdatedDate, lang)}
              </p>
            </div>
            <div className="flex items-center gap-3">
              {savedNotice && <StatusText label={t.common.createSuccess} tone="success" />}
              {!isReadOnly && (
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{t.save}</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Field label={t.code} required>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={schoolForm.Code}
                  onChange={(e) => setSchoolForm({ ...schoolForm, Code: e.target.value })}
                  required
                />
              )}
            </Field>
            <Field label={t.name} required>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={schoolForm.Name}
                  onChange={(e) => setSchoolForm({ ...schoolForm, Name: e.target.value })}
                  required
                />
              )}
            </Field>
            <Field label={tri('تاسیس کال', 'سال تاسیس', 'Establishment Year')}>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  className={inputClassName}
                  value={schoolForm.EstablishmentYear}
                  onChange={(e) =>
                    setSchoolForm({ ...schoolForm, EstablishmentYear: Number(e.target.value) })
                  }
                />
              )}
            </Field>
            <Field label={tri('د تعلیمي مرکز ډول (مکتب / مدرسه)', 'نوعیت مرکز (مکتب / مدرسه)', 'Institution Type')}>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={
                    schoolForm.InstitutionType ||
                    (schoolForm.LevelType === 'Madrasa' || schoolForm.LevelType === 'DarulUloom'
                      ? 'Madrasa'
                      : 'School')
                  }
                  onChange={(e) => {
                    const inst = e.target.value as 'School' | 'Madrasa';
                    setSchoolForm({
                      ...schoolForm,
                      InstitutionType: inst,
                      LevelType:
                        inst === 'Madrasa'
                          ? schoolForm.LevelType === 'DarulUloom'
                            ? 'DarulUloom'
                            : 'Madrasa'
                          : schoolForm.LevelType === 'Primary' ||
                              schoolForm.LevelType === 'Secondary' ||
                              schoolForm.LevelType === 'HighSchool'
                            ? schoolForm.LevelType
                            : 'HighSchool',
                    });
                  }}
                >
                  <option value="School">{tri('مکتب', 'مکتب', 'School')}</option>
                  <option value="Madrasa">{tri('مدرسه', 'مدرسه', 'Madrasa')}</option>
                </select>
              )}
            </Field>
            <Field label={tri('تعلیمي سطحه', 'سطح تعلیمی', 'Level Type')}>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={schoolForm.LevelType}
                  onChange={(e) =>
                    setSchoolForm({ ...schoolForm, LevelType: e.target.value as School['LevelType'] })
                  }
                >
                  <option value="Primary">{tri('لومړنۍ', 'ابتدائیه', 'Primary')}</option>
                  <option value="Secondary">{tri('منځنۍ', 'متوسطه', 'Secondary')}</option>
                  <option value="HighSchool">{tri('لیسه', 'لیسه', 'High School')}</option>
                  <option value="Madrasa">{tri('مدرسه', 'مدرسه', 'Madrasa')}</option>
                  <option value="DarulUloom">{tri('دارالعلوم', 'دارالعلوم', 'Darul Uloom')}</option>
                </select>
              )}
            </Field>
            <Field label={tri('ملکیت ډول', 'نوع مالکیت', 'Ownership Type')}>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={schoolForm.OwnershipType}
                  onChange={(e) =>
                    setSchoolForm({ ...schoolForm, OwnershipType: e.target.value as School['OwnershipType'] })
                  }
                >
                  <option value="Public">{tri('دولتي', 'دولتی', 'Public')}</option>
                  <option value="Private">{tri('خصوصي', 'خصوصی', 'Private')}</option>
                  <option value="Community">{tri('ولسي', 'مردمی', 'Community')}</option>
                  <option value="Waqf">{tri('وقف', 'وقف', 'Waqf')}</option>
                </select>
              )}
            </Field>
            <Field label={tri('جنس ډول', 'نوعیت جنسیت', 'Gender Type')}>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={schoolForm.GenderType}
                  onChange={(e) =>
                    setSchoolForm({ ...schoolForm, GenderType: e.target.value as School['GenderType'] })
                  }
                >
                  <option value="Boys">{tri('هلکان', 'پسرانه', 'Boys')}</option>
                  <option value="Girls">{tri('نجونې', 'دخترانه', 'Girls')}</option>
                  <option value="Mixed">{tri('ګډ', 'مختلط', 'Mixed')}</option>
                </select>
              )}
            </Field>
          </div>

          <div className="border-t border-slate-100 pt-5 grid grid-cols-1 md:grid-cols-3 gap-4">
            <Field label={t.common.province}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={schoolForm.Province}
                  onChange={(e) => setSchoolForm({ ...schoolForm, Province: e.target.value })}
                />
              )}
            </Field>
            <Field label={t.common.district}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={schoolForm.District}
                  onChange={(e) => setSchoolForm({ ...schoolForm, District: e.target.value })}
                />
              )}
            </Field>
            <Field label={t.common.village}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={schoolForm.Village}
                  onChange={(e) => setSchoolForm({ ...schoolForm, Village: e.target.value })}
                />
              )}
            </Field>
            <Field label={t.common.address}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={schoolForm.Address}
                  onChange={(e) => setSchoolForm({ ...schoolForm, Address: e.target.value })}
                />
              )}
            </Field>
            <Field label={tri('عرض البلد (Latitude)', 'عرض البلد', 'Latitude')}>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  step="0.0001"
                  className={inputClassName}
                  value={schoolForm.Latitude}
                  onChange={(e) => setSchoolForm({ ...schoolForm, Latitude: Number(e.target.value) })}
                />
              )}
            </Field>
            <Field label={tri('طول البلد (Longitude)', 'طول البلد', 'Longitude')}>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  step="0.0001"
                  className={inputClassName}
                  value={schoolForm.Longitude}
                  onChange={(e) => setSchoolForm({ ...schoolForm, Longitude: Number(e.target.value) })}
                />
              )}
            </Field>
          </div>

          <div className="border-t border-slate-100 pt-5 grid grid-cols-2 md:grid-cols-4 gap-4">
            <Field label={tri('د ځمکې اوږدوالی (m)', 'طول زمین (متر)', 'Land Length (m)')}>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  className={inputClassName}
                  value={schoolForm.LandLength}
                  onChange={(e) => setSchoolForm({ ...schoolForm, LandLength: Number(e.target.value) })}
                />
              )}
            </Field>
            <Field label={tri('د ځمکې پلنوالی (m)', 'عرض زمین (متر)', 'Land Width (m)')}>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  className={inputClassName}
                  value={schoolForm.LandWidth}
                  onChange={(e) => setSchoolForm({ ...schoolForm, LandWidth: Number(e.target.value) })}
                />
              )}
            </Field>
            <Field label={tri('اداري خونې (ټول/فعال/غیرفعال)', 'اتاق اداری (کل)', 'Admin Rooms Total')}>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  className={inputClassName}
                  value={schoolForm.AdminRoomsTotal}
                  onChange={(e) =>
                    setSchoolForm({ ...schoolForm, AdminRoomsTotal: Number(e.target.value) })
                  }
                />
              )}
            </Field>
            <Field label={tri('فعالې اداري خونې', 'اتاق اداری فعال', 'Admin Rooms Active')}>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  className={inputClassName}
                  value={schoolForm.AdminRoomsActive}
                  onChange={(e) =>
                    setSchoolForm({
                      ...schoolForm,
                      AdminRoomsActive: Number(e.target.value),
                      AdminRoomsInactive: Math.max(0, schoolForm.AdminRoomsTotal - Number(e.target.value)),
                    })
                  }
                />
              )}
            </Field>
            <Field label={tri('تدريسي خونې (ټول)', 'اتاق درسی (کل)', 'Teaching Rooms Total')}>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  className={inputClassName}
                  value={schoolForm.TeachingRoomsTotal}
                  onChange={(e) =>
                    setSchoolForm({ ...schoolForm, TeachingRoomsTotal: Number(e.target.value) })
                  }
                />
              )}
            </Field>
            <Field label={tri('فعالې تدريسي خونې', 'اتاق درسی فعال', 'Teaching Rooms Active')}>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  className={inputClassName}
                  value={schoolForm.TeachingRoomsActive}
                  onChange={(e) =>
                    setSchoolForm({
                      ...schoolForm,
                      TeachingRoomsActive: Number(e.target.value),
                      TeachingRoomsInactive: Math.max(0, schoolForm.TeachingRoomsTotal - Number(e.target.value)),
                    })
                  }
                />
              )}
            </Field>
            <Field label={tri('تشنابونه', 'تعداد تشناب', 'Toilets Count')}>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  className={inputClassName}
                  value={schoolForm.ToiletsCount}
                  onChange={(e) => setSchoolForm({ ...schoolForm, ToiletsCount: Number(e.target.value) })}
                />
              )}
            </Field>
            <Field label={tri('ودانۍ حالت', 'وضعیت تعمیر', 'Building Condition')}>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={schoolForm.BuildingCondition}
                  onChange={(e) =>
                    setSchoolForm({
                      ...schoolForm,
                      BuildingCondition: e.target.value as School['BuildingCondition'],
                    })
                  }
                >
                  <option value="Good">{tri('ښه', 'خوب', 'Good')}</option>
                  <option value="Fair">{tri('منځنی', 'متوسط', 'Fair')}</option>
                  <option value="NeedsRepair">{tri('ترمیم ته اړتیا', 'نیاز به ترمیم', 'Needs Repair')}</option>
                  <option value="Rented">{tri('کرایي', 'کرایی', 'Rented')}</option>
                </select>
              )}
            </Field>
            <Field label={tri('د بریښنا سرچینه', 'منبع برق', 'Electricity Source')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={schoolForm.ElectricitySource}
                  onChange={(e) =>
                    setSchoolForm({ ...schoolForm, ElectricitySource: e.target.value })
                  }
                />
              )}
            </Field>
            <Field label={tri('د اوبو سرچینه', 'منبع آب', 'Water Source Type')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={schoolForm.WaterSourceType}
                  onChange={(e) =>
                    setSchoolForm({ ...schoolForm, WaterSourceType: e.target.value })
                  }
                />
              )}
            </Field>
            <Field label={tri('د اوبو سرچینو شمېر', 'تعداد منابع آب', 'Water Sources')}>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  className={inputClassName}
                  value={schoolForm.WaterSourceCount}
                  onChange={(e) =>
                    setSchoolForm({ ...schoolForm, WaterSourceCount: Number(e.target.value) })
                  }
                />
              )}
            </Field>
            <div className="flex items-end gap-4 pb-2">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={schoolForm.ElectricityAvailable}
                  onChange={(e) =>
                    setSchoolForm({ ...schoolForm, ElectricityAvailable: e.target.checked })
                  }
                />
                <span>{tri('بریښنا لري', 'برق دارد', 'Electricity')}</span>
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={schoolForm.BoundaryWall}
                  onChange={(e) =>
                    setSchoolForm({ ...schoolForm, BoundaryWall: e.target.checked })
                  }
                />
                <span>{tri('احاطوي دېوال', 'دیوار احاطه', 'Boundary Wall')}</span>
              </label>
            </div>
          </div>

          <Field label={tri('نور تفصیلات', 'توضیحات بیشتر', 'Other Description')}>
            {(id) => (
              <textarea
                id={id}
                rows={2}
                className={inputClassName}
                value={schoolForm.OtherDescription}
                onChange={(e) =>
                  setSchoolForm({ ...schoolForm, OtherDescription: e.target.value })
                }
              />
            )}
          </Field>
        </form>
      )}

      {tab === 'years' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
            <h2 className="text-sm font-semibold text-slate-900">
              {tri('تعلیمي کلونه', 'سال‌های تعلیمی', 'School Years')}
            </h2>
            <button
              type="button"
              onClick={() => openYearModal()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.add}</span>
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">{t.name}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('پیل نېټه', 'تاریخ شروع', 'Start Date')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('پای نېټه', 'تاریخ ختم', 'End Date')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.status}</th>
                  <th className="px-4 py-3 text-end font-semibold">{t.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {db.schoolYears.map((yr) => (
                  <tr key={yr.Id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {yr.YearName} {yr.IsCurrent ? `· ${tri('اوسنی', 'جاری', 'Current')}` : ''}
                    </td>
                    <td className="px-4 py-3 font-mono-num text-slate-600">{formatShamsiDate(yr.StartDate, lang)}</td>
                    <td className="px-4 py-3 font-mono-num text-slate-600">{formatShamsiDate(yr.EndDate, lang)}</td>
                    <td className="px-4 py-3">
                      <StatusText
                        label={yr.Status}
                        tone={yr.Status === 'Active' ? 'success' : 'neutral'}
                      />
                    </td>
                    <td className="px-4 py-3 text-end space-x-2">
                      <button
                        type="button"
                        onClick={() => openYearModal(yr)}
                        className="text-xs font-medium text-teal-700 hover:underline cursor-pointer me-2"
                      >
                        {t.edit}
                      </button>
                      <button
                        type="button"
                        aria-label={`${t.delete} ${yr.YearName}`}
                        onClick={() => setDeleteYearId(yr.Id)}
                        className="text-xs font-medium text-red-600 hover:underline cursor-pointer"
                      >
                        {t.delete}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'settings' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
            <h2 className="text-sm font-semibold text-slate-900">
              {tri('د سیسټم تنظیمات', 'تنظیمات سیستم', 'System Settings')}
            </h2>
            <button
              type="button"
              onClick={() => setSettingModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.add}</span>
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">Key</th>
                  <th className="px-4 py-3 text-start font-semibold">Value</th>
                  <th className="px-4 py-3 text-start font-semibold">Category</th>
                  <th className="px-4 py-3 text-end font-semibold">{t.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {db.systemSettings.map((s) => (
                  <tr key={s.Id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono-num font-medium text-slate-900">{s.Key}</td>
                    <td className="px-4 py-3 font-mono-num text-slate-700">{s.Value}</td>
                    <td className="px-4 py-3 text-slate-500">{s.Category}</td>
                    <td className="px-4 py-3 text-end">
                      <button
                        type="button"
                        aria-label={`${t.delete} ${s.Key}`}
                        onClick={() =>
                          updateDb((prev) => ({
                            ...prev,
                            systemSettings: prev.systemSettings.filter((x) => x.Id !== s.Id),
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

      <Modal
        open={yearModalOpen}
        onClose={() => setYearModalOpen(false)}
        title={editingYear ? t.edit : t.add}
        size="md"
      >
        <form onSubmit={saveYear} className="space-y-4">
          <Field label={tri('د تعلیمي کال نوم', 'نام سال تعلیمی', 'Year Name')} required>
            {(id) => (
              <input
                id={id}
                placeholder="۱۴۰۵"
                className={inputClassName}
                value={yearForm.YearName}
                onChange={(e) => setYearForm({ ...yearForm, YearName: e.target.value })}
                required
              />
            )}
          </Field>
          <Field label={tri('پیل نېټه', 'تاریخ شروع', 'Start Date')} required>
            {(id) => (
              <ShamsiDateInput
                id={id}
                required
                value={yearForm.StartDate}
                onChange={(val) => setYearForm({ ...yearForm, StartDate: val })}
              />
            )}
          </Field>
          <Field label={tri('پای نېټه', 'تاریخ ختم', 'End Date')} required>
            {(id) => (
              <ShamsiDateInput
                id={id}
                required
                value={yearForm.EndDate}
                onChange={(val) => setYearForm({ ...yearForm, EndDate: val })}
              />
            )}
          </Field>
          <Field label={t.status}>
            {(id) => (
              <select
                id={id}
                className={selectClassName}
                value={yearForm.Status}
                onChange={(e) =>
                  setYearForm({ ...yearForm, Status: e.target.value as SchoolYear['Status'] })
                }
              >
                <option value="Active">Active</option>
                <option value="Planned">Planned</option>
                <option value="Closed">Closed</option>
              </select>
            )}
          </Field>
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={yearForm.IsCurrent}
              onChange={(e) => setYearForm({ ...yearForm, IsCurrent: e.target.checked })}
            />
            <span>{tri('فعلی تعلیمي کال', 'سال تعلیمی جاری', 'Set as Current Year')}</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setYearModalOpen(false)}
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

      <Modal
        open={settingModalOpen}
        onClose={() => setSettingModalOpen(false)}
        title={t.add}
        size="md"
      >
        <form onSubmit={saveSetting} className="space-y-4">
          <Field label="Key" required>
            {(id) => (
              <input
                id={id}
                className={inputClassName}
                value={settingForm.Key}
                onChange={(e) => setSettingForm({ ...settingForm, Key: e.target.value })}
                required
              />
            )}
          </Field>
          <Field label="Value" required>
            {(id) => (
              <input
                id={id}
                className={inputClassName}
                value={settingForm.Value}
                onChange={(e) => setSettingForm({ ...settingForm, Value: e.target.value })}
                required
              />
            )}
          </Field>
          <Field label="Category">
            {(id) => (
              <input
                id={id}
                className={inputClassName}
                value={settingForm.Category}
                onChange={(e) => setSettingForm({ ...settingForm, Category: e.target.value })}
              />
            )}
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSettingModalOpen(false)}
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
        open={!!deleteYearId}
        message={t.confirmDelete}
        confirmLabel={t.delete}
        cancelLabel={t.cancel}
        onCancel={() => setDeleteYearId(null)}
        onConfirm={() => {
          if (deleteYearId) {
            updateDb((prev) => ({
              ...prev,
              schoolYears: prev.schoolYears.filter((y) => y.Id !== deleteYearId),
            }));
          }
          setDeleteYearId(null);
        }}
      />
    </div>
  );
};
