import React from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '../../context/I18nContext';
import { BrandLogo } from './BrandLogo';
import { formatShamsiDate, todayShamsiISO } from '../../utils/date';
import { formatClassSectionLabel } from '../../logic/classLabels';
import { getDayPeriodsCount, getMaxPeriodsPerDay, getSubjectAccentColor } from '../../logic/timetable';
import type {
  ClassSection,
  Personnel,
  SchoolClass,
  Section,
  Subject,
  TimetableEntry,
  TimetablePeriod,
  TimetableSetting,
} from '../../types/schema';

interface BulkItem {
  id: string;
  title: string;
  subtitle?: string;
}

interface TimetableBulkPrintPortalProps {
  open: boolean;
  mode: 'class' | 'teacher';
  perPage: 2 | 4 | 6;
  schoolName: string;
  yearName: string;
  settings: TimetableSetting;
  periods: TimetablePeriod[];
  entries: TimetableEntry[];
  classSections: ClassSection[];
  classes: SchoolClass[];
  sections: Section[];
  subjects: Subject[];
  personnel: Personnel[];
}

export const TimetableBulkPrintPortal: React.FC<TimetableBulkPrintPortalProps> = ({
  open,
  mode,
  perPage,
  schoolName,
  yearName,
  settings,
  periods,
  entries,
  classSections,
  classes,
  sections,
  subjects,
  personnel,
}) => {
  const { lang, dir, t, tri } = useI18n();
  if (!open || typeof document === 'undefined') return null;

  const getCsName = (csId: string) => {
    const cs = classSections.find((x) => x.Id === csId);
    return formatClassSectionLabel(cs, classes, sections, csId);
  };

  const items: BulkItem[] =
    mode === 'class'
      ? classSections.map((cs) => ({
          id: cs.Id,
          title: getCsName(cs.Id),
        }))
      : personnel
          .filter(
            (p) =>
              p.Status === 'Active' &&
              (p.PersonnelType === 'Teacher' ||
                p.PersonnelType === 'Mudarris' ||
                entries.some((e) => e.PersonnelId === p.Id)),
          )
          .map((p) => ({
            id: p.Id,
            title: `${p.FirstName} ${p.FatherName}`.trim(),
            subtitle: p.Specialization || '',
          }));

  const pages: BulkItem[][] = [];
  for (let i = 0; i < items.length; i += perPage) {
    pages.push(items.slice(i, i + perPage));
  }

  const daysCount = Math.max(1, settings.DaysPerWeek || 6);
  const maxP = getMaxPeriodsPerDay(settings);
  const breakAfter = settings.BreakAfterPeriod ?? 3;
  const breakDur = settings.BreakDuration ?? 15;
  const colsClass = perPage === 2 ? 'grid-cols-2' : perPage === 4 ? 'grid-cols-2' : 'grid-cols-3';
  const todayStr = formatShamsiDate(todayShamsiISO(), lang);

  return createPortal(
    <div
      dir={dir}
      data-testid="bulk-timetable-print-portal"
      className="bulk-print-portal hidden print:block p-4 bg-white text-slate-900"
    >
      {pages.map((pageItems, pageIdx) => (
        <div key={pageIdx} className="bulk-print-page mb-4">
          <div className="flex items-center justify-between border-b border-teal-800 pb-1.5 mb-2 text-[10px]">
            <span className="flex items-center gap-1.5 font-bold text-teal-900">
              <BrandLogo size={16} variant="mark" title={t.appName} className="rounded bg-white" />
              <span>
                {schoolName} ({t.appName}) —{' '}
                {mode === 'class'
                  ? tri('د ټولګیو مهالوېشونه', 'تقسیم اوقات صنف‌ها', 'Class Timetables')
                  : tri('د استادانو مهالوېشونه', 'تقسیم اوقات اساتید', 'Teacher Timetables')}
              </span>
            </span>
            <span className="text-slate-600">
              {yearName} · {todayStr} · ({pageIdx + 1}/{pages.length})
            </span>
          </div>

          <div className={`grid ${colsClass} gap-3`}>
            {pageItems.map((item) => {
              const itemEntries = entries.filter((e) =>
                mode === 'class' ? e.ClassSectionId === item.id : e.PersonnelId === item.id,
              );
              return (
                <div
                  key={item.id}
                  className="border border-slate-400 rounded-md p-2 break-inside-avoid bg-white"
                >
                  <div className="text-center font-bold text-[11px] text-teal-900 mb-1">
                    {item.title}
                    {item.subtitle ? (
                      <span className="font-normal text-[9px] text-slate-500"> · {item.subtitle}</span>
                    ) : null}
                  </div>
                  <table className="w-full border-collapse text-[8.5px]">
                    <thead>
                      <tr className="bg-teal-800 text-white">
                        <th className="border border-slate-300 px-1 py-0.5 text-center w-9">
                          {tri('ساعت', 'ساعت', 'P')}
                        </th>
                        {t.days.slice(0, daysCount).map((d, di) => (
                          <th key={di} className="border border-slate-300 px-1 py-0.5 text-center">
                            {d}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {Array.from({ length: maxP }, (_, idx) => idx + 1).map((pNum) => {
                        const periodInfo = periods.find((p) => p.PeriodNumber === pNum);
                        return (
                          <React.Fragment key={pNum}>
                            {pNum === breakAfter + 1 && breakDur > 0 && (
                              <tr className="bg-amber-50 text-amber-800">
                                <td
                                  colSpan={1 + daysCount}
                                  className="border border-slate-300 px-1 py-0.5 text-center font-semibold"
                                >
                                  {tri('تفریح', 'تفریح', 'Break')} ({breakDur}{' '}
                                  {tri('دقیقې', 'دقیقه', 'min')})
                                </td>
                              </tr>
                            )}
                            <tr>
                              <td className="border border-slate-300 px-1 py-0.5 text-center font-semibold bg-slate-50">
                                <div>P{pNum}</div>
                                {periodInfo && (
                                  <div className="text-[7px] text-slate-500 font-mono-num">
                                    {periodInfo.StartTime}
                                  </div>
                                )}
                              </td>
                              {t.days.slice(0, daysCount).map((_, di) => {
                                const dayMax = getDayPeriodsCount(settings, di);
                                if (pNum > dayMax) {
                                  return (
                                    <td
                                      key={di}
                                      className="border border-slate-300 bg-slate-100 px-1 py-0.5 text-center"
                                    />
                                  );
                                }
                                const entry = itemEntries.find(
                                  (e) => e.Day === di && e.PeriodNumber === pNum,
                                );
                                if (!entry) {
                                  return (
                                    <td
                                      key={di}
                                      className="border border-slate-300 px-1 py-0.5 text-center text-slate-400"
                                    >
                                      —
                                    </td>
                                  );
                                }
                                const sub = subjects.find((s) => s.Id === entry.SubjectId);
                                const teacher = personnel.find((p) => p.Id === entry.PersonnelId);
                                const color = getSubjectAccentColor(entry.SubjectId, sub?.Name);
                                return (
                                  <td
                                    key={di}
                                    className="border border-slate-300 px-1 py-0.5 text-center align-middle"
                                    style={{ borderInlineStart: `2px solid ${color}` }}
                                  >
                                    <div className="font-bold truncate" style={{ color }}>
                                      {sub?.Name || entry.SubjectId}
                                    </div>
                                    <div className="text-[7.5px] text-slate-600 truncate">
                                      {mode === 'class'
                                        ? teacher?.FirstName || entry.PersonnelId
                                        : getCsName(entry.ClassSectionId)}
                                    </div>
                                  </td>
                                );
                              })}
                            </tr>
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>,
    document.body,
  );
};
