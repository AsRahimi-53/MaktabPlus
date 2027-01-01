import React from 'react';
import { createPortal } from 'react-dom';
import { getQuestionTypeLabel } from '../../logic/lessonAssistant';
import type { Language, LessonPlanRecord, QuestionSetRecord } from '../../types/schema';

interface LessonPlanPrintPortalProps {
  plan: LessonPlanRecord | null;
  schoolNameFallback: string;
  academicYearLabel?: string;
  lang: Language;
}

export const LessonPlanPrintPortal: React.FC<LessonPlanPrintPortalProps> = ({
  plan,
  schoolNameFallback,
  academicYearLabel,
  lang,
}) => {
  if (!plan || typeof document === 'undefined') return null;
  const dir = lang === 'en' ? 'ltr' : 'rtl';

  return createPortal(
    <div
      className="lesson-plan-print-portal hidden print:block bg-white text-slate-900 p-6"
      dir={dir}
    >
      <div className="border-b-2 border-[#0B3B66] pb-4 mb-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="text-sm font-bold text-[#0B3B66]">
              {plan.schoolName || schoolNameFallback}
            </div>
            <h1 className="text-xl font-bold text-slate-900 mt-1">{plan.title}</h1>
            <div className="text-xs text-slate-600 mt-1">
              {lang === 'en'
                ? 'Daily Lesson Plan'
                : lang === 'fa'
                  ? 'پلان درسی روزانه'
                  : 'ورځنی درسي پلان'}
              {academicYearLabel ? ` · ${academicYearLabel}` : ''}
            </div>
          </div>
          <div className="text-xs text-slate-700 space-y-1 text-end shrink-0">
            <div>
              <span className="font-semibold">نېټه:</span> {plan.teachingDate || '—'}
            </div>
            <div>
              <span className="font-semibold">ساعتونه:</span> {plan.periodCount} ({plan.periodDurationMinutes} دقیقې)
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
          <div>
            <span className="text-slate-500">ښوونکی: </span>
            <strong className="text-slate-900">{plan.teacherName || '—'}</strong>
          </div>
          <div>
            <span className="text-slate-500">ټولګی: </span>
            <strong className="text-slate-900">{plan.className}</strong>
          </div>
          <div>
            <span className="text-slate-500">مضمون: </span>
            <strong className="text-slate-900">{plan.subjectName}</strong>
          </div>
          <div>
            <span className="text-slate-500">موضوع: </span>
            <strong className="text-slate-900">{plan.topic}</strong>
          </div>
        </div>
      </div>

      {plan.summary && (
        <div className="mb-4 text-xs leading-relaxed text-slate-800 border border-slate-200 rounded-lg p-3">
          <div className="font-bold text-slate-900 mb-1">د درس لنډیز:</div>
          <p>{plan.summary}</p>
        </div>
      )}

      {plan.teachingAids.length > 0 && (
        <div className="mb-4 text-xs border border-slate-200 rounded-lg p-3">
          <div className="font-bold text-slate-900 mb-1">تدریسي وسایل:</div>
          <p className="text-slate-800">{plan.teachingAids.join('، ')}</p>
        </div>
      )}

      <div className="space-y-4">
        {plan.periods.map((period) => (
          <div
            key={period.periodNumber}
            className="border border-slate-300 rounded-lg p-4 break-inside-avoid"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2 mb-3">
              <h2 className="text-sm font-bold text-[#0B3B66]">
                {period.periodNumber} ساعت — {period.title}
              </h2>
              <span className="text-xs font-semibold text-slate-600">
                {period.durationMinutes} دقیقې
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 text-xs leading-relaxed">
              {period.objectives.length > 0 && (
                <div>
                  <div className="font-bold text-slate-900">د زده کړې موخې:</div>
                  <ul className="list-disc ps-5 space-y-0.5 text-slate-800">
                    {period.objectives.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <div className="font-bold text-slate-900">د تېر درس تکرار:</div>
                <p className="text-slate-800">{period.previousLessonReview || '—'}</p>
              </div>

              <div>
                <div className="font-bold text-slate-900">د نوي درس وړاندې کول:</div>
                <p className="text-slate-800 whitespace-pre-line">{period.newLessonPresentation || '—'}</p>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="border border-slate-200 rounded p-2.5">
                  <div className="font-bold text-slate-900 mb-1">د ښوونکي فعالیتونه:</div>
                  <ul className="list-disc ps-4 space-y-0.5 text-slate-800">
                    {period.teacherActivities.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
                <div className="border border-slate-200 rounded p-2.5">
                  <div className="font-bold text-slate-900 mb-1">د زده کوونکو فعالیتونه:</div>
                  <ul className="list-disc ps-4 space-y-0.5 text-slate-800">
                    {period.studentActivities.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <div className="font-bold text-slate-900">ارزونه:</div>
                  <p className="text-slate-800">{period.assessment || '—'}</p>
                </div>
                <div>
                  <div className="font-bold text-slate-900">کورنۍ دنده:</div>
                  <p className="text-slate-800">{period.homework || '—'}</p>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-8 pt-4 border-t border-slate-300 grid grid-cols-2 gap-6 text-xs text-slate-700">
        <div>د ښوونکي لاسلیک: _______________________</div>
        <div className="text-end">د ادارې / مدیر تایید: _______________________</div>
      </div>
    </div>,
    document.body,
  );
};

interface QuestionPrintPortalProps {
  questionSet: QuestionSetRecord | null;
  mode: 'questions' | 'answers' | 'both';
  schoolNameFallback: string;
  academicYearLabel?: string;
  lang: Language;
}

export const QuestionPrintPortal: React.FC<QuestionPrintPortalProps> = ({
  questionSet,
  mode,
  schoolNameFallback,
  academicYearLabel,
  lang,
}) => {
  if (!questionSet || typeof document === 'undefined') return null;
  const dir = lang === 'en' ? 'ltr' : 'rtl';
  const showQuestions = mode === 'questions' || mode === 'both';
  const showAnswers = mode === 'answers' || mode === 'both';

  const renderHeader = (subtitle: string) => (
    <div className="border-b-2 border-[#0B3B66] pb-3 mb-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-sm font-bold text-[#0B3B66]">
            {questionSet.schoolName || schoolNameFallback}
          </div>
          <h1 className="text-lg font-bold text-slate-900 mt-1">{questionSet.title}</h1>
          <div className="text-xs font-semibold text-teal-800 mt-0.5">
            {subtitle}
            {academicYearLabel ? ` · ${academicYearLabel}` : ''}
          </div>
        </div>
        <div className="text-xs text-slate-700 space-y-1 text-end shrink-0">
          <div>
            <span className="font-semibold">نېټه:</span> {questionSet.teachingDate || '—'}
          </div>
          <div>
            <span className="font-semibold">ټولې نمرې:</span> {questionSet.totalMarks}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
        <div>
          <span className="text-slate-500">ښوونکی: </span>
          <strong>{questionSet.teacherName || '—'}</strong>
        </div>
        <div>
          <span className="text-slate-500">ټولګی: </span>
          <strong>{questionSet.className}</strong>
        </div>
        <div>
          <span className="text-slate-500">مضمون: </span>
          <strong>{questionSet.subjectName}</strong>
        </div>
        <div>
          <span className="text-slate-500">فصل / موضوع: </span>
          <strong>
            {questionSet.chapter ? `${questionSet.chapter} — ` : ''}
            {questionSet.topic}
          </strong>
        </div>
      </div>
    </div>
  );

  return createPortal(
    <div
      className="question-paper-print-portal hidden print:block bg-white text-slate-900 p-6"
      dir={dir}
    >
      {showQuestions && (
        <section>
          {renderHeader('د ازموینې / تمرین پوښتنپاڼه')}

          <div className="grid grid-cols-2 gap-4 mb-4 text-xs border border-slate-200 rounded p-2.5">
            <div>د زده کوونکي نوم: ___________________________</div>
            <div>د پلار نوم / اساس نمبر: _______________________</div>
          </div>

          {questionSet.instructions && (
            <p className="text-xs text-slate-700 mb-4 border-s-2 border-teal-700 ps-3">
              <strong>لارښوونې:</strong> {questionSet.instructions}
            </p>
          )}

          <div className="space-y-3">
            {questionSet.questions.map((q) => (
              <div
                key={q.number}
                className="border border-slate-200 rounded-lg p-3 text-xs break-inside-avoid"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="font-semibold text-slate-900 leading-relaxed">
                    {q.number}. {q.prompt}
                  </div>
                  <div className="text-[11px] font-semibold text-slate-600 shrink-0 whitespace-nowrap">
                    ({q.marks} نمرې) · {getQuestionTypeLabel(q.type, lang)}
                  </div>
                </div>
                {q.type === 'mcq' && q.options.length > 0 && (
                  <div className="grid grid-cols-2 gap-2 mt-2 ps-4">
                    {q.options.map((opt, idx) => (
                      <div key={idx} className="text-slate-800">
                        {String.fromCharCode(65 + idx)}) {opt}
                      </div>
                    ))}
                  </div>
                )}
                {q.type === 'true_false' && (
                  <div className="mt-2 ps-4 text-slate-700">☐ سم &nbsp;&nbsp;&nbsp; ☐ ناسم</div>
                )}
                {(q.type === 'short_answer' || q.type === 'applied') && (
                  <div className="mt-3 border-b border-dashed border-slate-300 h-5" />
                )}
                {q.type === 'descriptive' && (
                  <div className="mt-3 space-y-4">
                    <div className="border-b border-dashed border-slate-300" />
                    <div className="border-b border-dashed border-slate-300" />
                    <div className="border-b border-dashed border-slate-300" />
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {showAnswers && (
        <section className={showQuestions ? 'lesson-answer-key-page pt-2' : ''}>
          {renderHeader('د سمو ځوابونو کلید (یوازې د ښوونکي لپاره)')}

          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 border border-slate-300">
                <th className="p-2 text-start border border-slate-300 w-10">#</th>
                <th className="p-2 text-start border border-slate-300 w-32">ډول</th>
                <th className="p-2 text-start border border-slate-300">سم ځواب</th>
                <th className="p-2 text-start border border-slate-300">وضاحت</th>
                <th className="p-2 text-center border border-slate-300 w-16">نمرې</th>
              </tr>
            </thead>
            <tbody>
              {questionSet.questions.map((q) => (
                <tr key={q.number} className="border border-slate-300 break-inside-avoid">
                  <td className="p-2 border border-slate-300 font-semibold">{q.number}</td>
                  <td className="p-2 border border-slate-300 text-slate-600">
                    {getQuestionTypeLabel(q.type, lang)}
                  </td>
                  <td className="p-2 border border-slate-300 font-medium text-emerald-900">
                    {q.correctAnswer}
                  </td>
                  <td className="p-2 border border-slate-300 text-slate-700">
                    {q.explanation || '—'}
                  </td>
                  <td className="p-2 border border-slate-300 text-center font-semibold">
                    {q.marks}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>,
    document.body,
  );
};
