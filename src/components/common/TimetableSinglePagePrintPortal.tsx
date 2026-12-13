import React from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '../../context/I18nContext';
import { BrandLogo } from './BrandLogo';
import { formatShamsiDate, todayShamsiISO } from '../../utils/date';
import { formatClassSectionLabel } from '../../logic/classLabels';
import {
  getDayPeriodsCount,
  getSubjectAccentColor,
} from '../../logic/timetable';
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

interface TimetableSinglePagePrintPortalProps {
  open: boolean;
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

export const TimetableSinglePagePrintPortal: React.FC<TimetableSinglePagePrintPortalProps> = ({
  open,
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

  const daysCount = Math.max(1, settings.DaysPerWeek || 6);
  const breakAfter = settings.BreakAfterPeriod ?? 3;
  const breakDur = settings.BreakDuration ?? 15;
  const todayStr = formatShamsiDate(todayShamsiISO(), lang);

  // Calculate total rendered rows so typography & padding auto-fit strictly on 1 A4 landscape page
  let totalRows = 1; // header row
  for (let d = 0; d < daysCount; d += 1) {
    const dp = getDayPeriodsCount(settings, d);
    const hasBreak = breakAfter >= 1 && breakAfter < dp && breakDur > 0;
    totalRows += dp + (hasBreak ? 1 : 0);
  }

  const classCount = Math.max(1, classSections.length);
  const isDenseRows = totalRows > 34;
  const isVeryDenseCols = classCount > 10;

  const baseFontSizePx =
    isVeryDenseCols || totalRows > 42
      ? 6.8
      : isDenseRows || classCount > 6
        ? 7.5
        : 8.5;

  const teacherFontSizePx = Math.max(5.8, Math.round((baseFontSizePx - 1) * 10) / 10);
  const cellPadY = totalRows > 40 ? '1px' : totalRows > 30 ? '1.5px' : '2.5px';
  const cellPadX = classCount > 10 ? '2px' : '3px';

  return createPortal(
    <div
      dir={dir}
      data-testid="single-timetable-print-portal"
      className="single-timetable-print-portal hidden print:block bg-white text-slate-900"
      style={{
        width: '100%',
        maxHeight: '196mm',
        overflow: 'hidden',
        padding: '2mm 3mm',
        boxSizing: 'border-box',
        pageBreakInside: 'avoid',
        breakInside: 'avoid',
      }}
    >
      <style>{`@page { size: A4 landscape; margin: 5mm; }`}</style>

      {/* Compact Single-Page Header */}
      <div
        className="flex items-center justify-between border-b-2 border-teal-800 pb-1 mb-1.5"
        style={{ fontSize: '9.5px' }}
      >
        <div className="flex items-center gap-1.5 font-bold text-teal-900">
          <BrandLogo size={18} variant="mark" title={t.appName} className="rounded bg-white" />
          <span>
            {schoolName} ({t.appName}) — {tri('عمومي درسي مهالوېش (په یوه پاڼه)', 'تقسیم اوقات عمومی (یک صفحه)', 'Master Timetable (Single Page)')}
          </span>
        </div>
        <div className="text-slate-600 flex items-center gap-3">
          <span>{t.activeYear}: {yearName}</span>
          <span>{tri('ټولګي', 'صنوف', 'Classes')}: <span className="font-mono-num">{classSections.length}</span></span>
          <span>{todayStr}</span>
        </div>
      </div>

      {/* Full Master Grid sized to fit 100% width and 1 page height */}
      <table
        className="w-full border-collapse"
        style={{
          tableLayout: 'fixed',
          fontSize: `${baseFontSizePx}px`,
          lineHeight: 1.12,
          pageBreakInside: 'avoid',
          breakInside: 'avoid',
        }}
      >
        <thead>
          <tr className="bg-teal-800 text-white">
            <th
              className="border border-teal-700 text-center font-bold"
              style={{ width: '44px', padding: `${cellPadY} ${cellPadX}` }}
            >
              {tri('ورځ', 'روز', 'Day')}
            </th>
            <th
              className="border border-teal-700 text-center font-bold"
              style={{ width: '36px', padding: `${cellPadY} ${cellPadX}` }}
            >
              {tri('ساعت', 'ساعت', 'P')}
            </th>
            {classSections.map((cs) => (
              <th
                key={cs.Id}
                className="border border-teal-700 text-center font-bold truncate"
                style={{ padding: `${cellPadY} ${cellPadX}` }}
              >
                {getCsName(cs.Id)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {t.days.slice(0, daysCount).map((dayName, dayIdx) => {
            const dp = getDayPeriodsCount(settings, dayIdx);
            const hasBreak = breakAfter >= 1 && breakAfter < dp && breakDur > 0;
            const rowspan = dp + (hasBreak ? 1 : 0);
            const rowBg = dayIdx % 2 === 0 ? '#F8FBFA' : '#FFFFFF';

            return Array.from({ length: dp }, (_, i) => i + 1).map((pNum) => {
              const pInfo = periods.find((x) => x.PeriodNumber === pNum);
              return (
                <React.Fragment key={`${dayIdx}-${pNum}`}>
                  <tr style={{ backgroundColor: rowBg, pageBreakInside: 'avoid', breakInside: 'avoid' }}>
                    {pNum === 1 && (
                      <td
                        rowSpan={rowspan}
                        className="border border-slate-300 text-center font-bold text-slate-800 align-middle"
                        style={{ padding: `${cellPadY} ${cellPadX}`, backgroundColor: '#EDF6F4' }}
                      >
                        {dayName}
                      </td>
                    )}
                    <td
                      className="border border-slate-300 text-center font-semibold text-slate-700"
                      style={{ padding: `${cellPadY} ${cellPadX}`, backgroundColor: '#F8FAFC' }}
                    >
                      <span className="font-mono-num">P{pNum}</span>
                      {pInfo && totalRows <= 38 && (
                        <div className="font-mono-num text-slate-500" style={{ fontSize: `${teacherFontSizePx}px` }}>
                          {pInfo.StartTime}
                        </div>
                      )}
                    </td>
                    {classSections.map((cs) => {
                      const entry = entries.find(
                        (e) =>
                          e.ClassSectionId === cs.Id &&
                          e.Day === dayIdx &&
                          e.PeriodNumber === pNum,
                      );
                      if (!entry) {
                        return (
                          <td
                            key={cs.Id}
                            className="border border-slate-300 text-center text-slate-400"
                            style={{ padding: `${cellPadY} ${cellPadX}` }}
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
                          key={cs.Id}
                          className="border border-slate-300 text-center align-middle"
                          style={{
                            padding: `${cellPadY} ${cellPadX}`,
                            borderInlineStart: `2px solid ${color}`,
                          }}
                        >
                          <div className="font-bold truncate" style={{ color }}>
                            {sub?.Name || entry.SubjectId}
                          </div>
                          <div
                            className="text-slate-600 truncate"
                            style={{ fontSize: `${teacherFontSizePx}px` }}
                          >
                            {teacher?.FirstName || entry.PersonnelId}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                  {hasBreak && pNum === breakAfter && (
                    <tr className="bg-amber-50 text-amber-900">
                      <td
                        colSpan={1 + classSections.length}
                        className="border border-slate-300 text-center font-semibold"
                        style={{ padding: '1px 3px', fontSize: `${teacherFontSizePx}px` }}
                      >
                        {tri('تفریح', 'تفریح', 'Break')} ({breakDur} {tri('دقیقې', 'دقیقه', 'min')})
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            });
          })}
        </tbody>
      </table>
    </div>,
    document.body,
  );
};
