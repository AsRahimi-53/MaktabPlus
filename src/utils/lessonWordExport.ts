import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { getQuestionTypeLabel } from '../logic/lessonAssistant';
import type { Language, LessonPlanRecord, QuestionSetRecord } from '../types/schema';

const FONT_NAME = 'Noto Naskh Arabic';
const COLOR_PRIMARY = '0B3B66';
const COLOR_TEAL = '0F766E';
const COLOR_TEXT = '0F172A';
const COLOR_MUTED = '475569';
const COLOR_BORDER = 'CBD5E1';
const COLOR_BG_LIGHT = 'F8FAFC';
const COLOR_BG_HEADER = 'E2E8F0';
const COLOR_BG_ANSWER = 'ECFDF5';
const COLOR_ANSWER_TEXT = '065F46';

const STANDARD_BORDER = {
  style: BorderStyle.SINGLE,
  size: 4,
  color: COLOR_BORDER,
};

const CELL_BORDERS = {
  top: STANDARD_BORDER,
  bottom: STANDARD_BORDER,
  left: STANDARD_BORDER,
  right: STANDARD_BORDER,
};

export interface WordExportOptions {
  schoolNameFallback?: string;
  academicYearLabel?: string;
  lang?: Language;
}

export function sanitizeWordFilename(title: string, fallback: string): string {
  const cleaned = String(title || '')
    .replace(/[<>:"/\\|?*\x00-\x1F]+/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  const base = cleaned || fallback;
  return base.toLowerCase().endsWith('.docx') ? base : `${base}.docx`;
}

function isRtl(lang: Language): boolean {
  return lang !== 'en';
}

function textRun(
  text: string,
  opts: { bold?: boolean; size?: number; color?: string; rtl?: boolean } = {},
): TextRun {
  return new TextRun({
    text: text || '',
    bold: opts.bold ?? false,
    size: opts.size ?? 22, // 11pt (half-points)
    color: opts.color ?? COLOR_TEXT,
    font: {
      ascii: 'Calibri',
      hAnsi: 'Calibri',
      cs: FONT_NAME,
    },
    rightToLeft: opts.rtl ?? true,
  });
}

function para(
  children: TextRun[] | string,
  opts: {
    rtl?: boolean;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    spaceBefore?: number;
    spaceAfter?: number;
    bold?: boolean;
    size?: number;
    color?: string;
    pageBreakBefore?: boolean;
    borderBottom?: boolean;
  } = {},
): Paragraph {
  const rtl = opts.rtl ?? true;
  const runs =
    typeof children === 'string'
      ? [textRun(children, { bold: opts.bold, size: opts.size, color: opts.color, rtl })]
      : children;
  return new Paragraph({
    bidirectional: rtl,
    alignment: opts.align ?? (rtl ? AlignmentType.RIGHT : AlignmentType.LEFT),
    spacing: { before: opts.spaceBefore ?? 0, after: opts.spaceAfter ?? 80 },
    pageBreakBefore: opts.pageBreakBefore ?? false,
    border: opts.borderBottom
      ? {
          bottom: { style: BorderStyle.SINGLE, size: 12, color: COLOR_PRIMARY, space: 6 },
        }
      : undefined,
    children: runs,
  });
}

function cell(
  paragraphs: Paragraph[],
  opts: { widthPct?: number; bg?: string; borders?: boolean; pad?: number } = {},
): TableCell {
  const pad = opts.pad ?? 100;
  return new TableCell({
    width: opts.widthPct
      ? { size: opts.widthPct, type: WidthType.PERCENTAGE }
      : undefined,
    borders: opts.borders === false ? undefined : CELL_BORDERS,
    shading: opts.bg
      ? { type: ShadingType.CLEAR, color: 'auto', fill: opts.bg }
      : undefined,
    margins: { top: pad, bottom: pad, left: pad + 20, right: pad + 20 },
    children: paragraphs.length > 0 ? paragraphs : [para('')],
  });
}

function bulletLines(items: string[], rtl: boolean, size = 20): Paragraph[] {
  if (!items || items.length === 0) return [para('—', { rtl, size, color: COLOR_MUTED })];
  return items.map((item) => para(`• ${item}`, { rtl, size, spaceAfter: 40 }));
}

function buildMetaGridTable(
  pairs: Array<[string, string]>,
  rtl: boolean,
): Table {
  const rowCells = pairs.map(([label, value]) =>
    cell(
      [
        para(
          [
            textRun(`${label}: `, { size: 19, color: COLOR_MUTED, rtl }),
            textRun(value || '—', { bold: true, size: 20, color: COLOR_TEXT, rtl }),
          ],
          { rtl, spaceAfter: 0 },
        ),
      ],
      { widthPct: Math.floor(100 / Math.max(1, pairs.length)), bg: COLOR_BG_LIGHT, pad: 80 },
    ),
  );
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    visuallyRightToLeft: rtl,
    rows: [new TableRow({ children: rowCells })],
  });
}

function buildHeaderBlock(params: {
  schoolName: string;
  title: string;
  subtitle: string;
  metaRight: string;
  metaGrid: Array<[string, string]>;
  rtl: boolean;
}): Array<Paragraph | Table> {
  const { rtl } = params;
  return [
    para(params.schoolName || 'MaktabPlus', {
      rtl,
      bold: true,
      size: 24,
      color: COLOR_PRIMARY,
      spaceAfter: 40,
    }),
    para(params.title, {
      rtl,
      bold: true,
      size: 32,
      color: COLOR_TEXT,
      spaceAfter: 40,
    }),
    para(
      [
        textRun(params.subtitle, { bold: true, size: 20, color: COLOR_TEAL, rtl }),
        textRun(params.metaRight ? `  |  ${params.metaRight}` : '', {
          size: 19,
          color: COLOR_MUTED,
          rtl,
        }),
      ],
      { rtl, spaceAfter: 120, borderBottom: true },
    ),
    buildMetaGridTable(params.metaGrid, rtl),
    para('', { rtl, spaceAfter: 80 }),
  ];
}

export function buildLessonPlanDocx(
  plan: LessonPlanRecord,
  options: WordExportOptions = {},
): Document {
  const lang = options.lang ?? 'ps';
  const rtl = isRtl(lang);
  const schoolName = plan.schoolName || options.schoolNameFallback || '';
  const docLabel =
    lang === 'en'
      ? 'Daily Lesson Plan'
      : lang === 'fa'
        ? 'پلان درسی روزانه'
        : 'ورځنی درسي پلان';
  const subtitle = options.academicYearLabel
    ? `${docLabel} · ${options.academicYearLabel}`
    : docLabel;

  const children: Array<Paragraph | Table> = [
    ...buildHeaderBlock({
      schoolName,
      title: plan.title,
      subtitle,
      metaRight: `نېټه: ${plan.teachingDate || '—'} · ${plan.periodCount} ساعت (${plan.periodDurationMinutes} دقیقې)`,
      metaGrid: [
        ['ښوونکی', plan.teacherName || '—'],
        ['ټولګی', plan.className],
        ['مضمون', plan.subjectName],
        ['موضوع', plan.topic],
      ],
      rtl,
    }),
  ];

  if (plan.summary) {
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        visuallyRightToLeft: rtl,
        rows: [
          new TableRow({
            children: [
              cell(
                [
                  para('د درس لنډیز:', { rtl, bold: true, size: 20, color: COLOR_PRIMARY, spaceAfter: 40 }),
                  para(plan.summary, { rtl, size: 20, color: COLOR_TEXT, spaceAfter: 0 }),
                ],
                { widthPct: 100, bg: COLOR_BG_LIGHT, pad: 100 },
              ),
            ],
          }),
        ],
      }),
      para('', { rtl, spaceAfter: 60 }),
    );
  }

  if (plan.teachingAids.length > 0) {
    children.push(
      para(
        [
          textRun('تدریسي وسایل: ', { bold: true, size: 20, color: COLOR_PRIMARY, rtl }),
          textRun(plan.teachingAids.join('، '), { size: 20, color: COLOR_TEXT, rtl }),
        ],
        { rtl, spaceAfter: 120 },
      ),
    );
  }

  for (const period of plan.periods) {
    children.push(
      para(
        [
          textRun(`${period.periodNumber} ساعت — ${period.title}`, {
            bold: true,
            size: 24,
            color: COLOR_PRIMARY,
            rtl,
          }),
          textRun(`  (${period.durationMinutes} دقیقې)`, {
            bold: true,
            size: 20,
            color: COLOR_TEAL,
            rtl,
          }),
        ],
        { rtl, spaceBefore: 160, spaceAfter: 80 },
      ),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        visuallyRightToLeft: rtl,
        rows: [
          new TableRow({
            children: [
              cell(
                [para('د زده کړې موخې', { rtl, bold: true, size: 20, color: COLOR_PRIMARY, spaceAfter: 0 })],
                { widthPct: 24, bg: COLOR_BG_HEADER, pad: 90 },
              ),
              cell(bulletLines(period.objectives, rtl, 20), { widthPct: 76, pad: 90 }),
            ],
          }),
          new TableRow({
            children: [
              cell(
                [para('د تېر درس تکرار', { rtl, bold: true, size: 20, color: COLOR_PRIMARY, spaceAfter: 0 })],
                { widthPct: 24, bg: COLOR_BG_HEADER, pad: 90 },
              ),
              cell([para(period.previousLessonReview || '—', { rtl, size: 20, spaceAfter: 0 })], {
                widthPct: 76,
                pad: 90,
              }),
            ],
          }),
          new TableRow({
            children: [
              cell(
                [para('د نوي درس وړاندې کول', { rtl, bold: true, size: 20, color: COLOR_PRIMARY, spaceAfter: 0 })],
                { widthPct: 24, bg: COLOR_BG_HEADER, pad: 90 },
              ),
              cell([para(period.newLessonPresentation || '—', { rtl, size: 20, spaceAfter: 0 })], {
                widthPct: 76,
                pad: 90,
              }),
            ],
          }),
          new TableRow({
            children: [
              cell(
                [
                  para('د ښوونکي فعالیتونه:', { rtl, bold: true, size: 20, color: COLOR_PRIMARY, spaceAfter: 60 }),
                  ...bulletLines(period.teacherActivities, rtl, 19),
                ],
                { widthPct: 50, bg: COLOR_BG_LIGHT, pad: 90 },
              ),
              cell(
                [
                  para('د زده کوونکو فعالیتونه:', { rtl, bold: true, size: 20, color: COLOR_TEAL, spaceAfter: 60 }),
                  ...bulletLines(period.studentActivities, rtl, 19),
                ],
                { widthPct: 50, bg: COLOR_BG_LIGHT, pad: 90 },
              ),
            ],
          }),
          new TableRow({
            children: [
              cell(
                [
                  para('ارزونه:', { rtl, bold: true, size: 20, color: COLOR_PRIMARY, spaceAfter: 40 }),
                  para(period.assessment || '—', { rtl, size: 20, spaceAfter: 0 }),
                ],
                { widthPct: 50, pad: 90 },
              ),
              cell(
                [
                  para('کورنۍ دنده:', { rtl, bold: true, size: 20, color: COLOR_PRIMARY, spaceAfter: 40 }),
                  para(period.homework || '—', { rtl, size: 20, spaceAfter: 0 }),
                ],
                { widthPct: 50, pad: 90 },
              ),
            ],
          }),
        ],
      }),
      para('', { rtl, spaceAfter: 80 }),
    );
  }

  // Signature row
  children.push(
    para('', { rtl, spaceBefore: 240, spaceAfter: 60 }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      visuallyRightToLeft: rtl,
      rows: [
        new TableRow({
          children: [
            cell(
              [para('د ښوونکي لاسلیک: _____________________', { rtl, size: 20, spaceAfter: 0 })],
              { widthPct: 50, borders: false, pad: 60 },
            ),
            cell(
              [
                para('د ادارې / مدیر تایید: _____________________', {
                  rtl,
                  size: 20,
                  align: rtl ? AlignmentType.LEFT : AlignmentType.RIGHT,
                  spaceAfter: 0,
                }),
              ],
              { widthPct: 50, borders: false, pad: 60 },
            ),
          ],
        }),
      ],
    }),
  );

  return new Document({
    creator: 'MaktabPlus',
    title: plan.title,
    sections: [
      {
        properties: {
          page: {
            margin: { top: 720, bottom: 720, left: 720, right: 720 },
          },
        },
        children,
      },
    ],
  });
}

export function buildQuestionSetDocx(
  questionSet: QuestionSetRecord,
  mode: 'questions' | 'answers' | 'both',
  options: WordExportOptions = {},
): Document {
  const lang = options.lang ?? 'ps';
  const rtl = isRtl(lang);
  const schoolName = questionSet.schoolName || options.schoolNameFallback || '';
  const showQuestions = mode === 'questions' || mode === 'both';
  const showAnswers = mode === 'answers' || mode === 'both';
  const topicText = questionSet.chapter
    ? `${questionSet.chapter} — ${questionSet.topic}`
    : questionSet.topic;

  const children: Array<Paragraph | Table> = [];

  if (showQuestions) {
    children.push(
      ...buildHeaderBlock({
        schoolName,
        title: questionSet.title,
        subtitle: options.academicYearLabel
          ? `د ازموینې / تمرین پوښتنپاڼه · ${options.academicYearLabel}`
          : 'د ازموینې / تمرین پوښتنپاڼه',
        metaRight: `نېټه: ${questionSet.teachingDate || '—'} · ټولې نمرې: ${questionSet.totalMarks}`,
        metaGrid: [
          ['ښوونکی', questionSet.teacherName || '—'],
          ['ټولګی', questionSet.className],
          ['مضمون', questionSet.subjectName],
          ['فصل / موضوع', topicText],
        ],
        rtl,
      }),
      buildMetaGridTable(
        [
          ['د زده کوونکي نوم', '______________________'],
          ['د پلار نوم / اساس نمبر', '______________________'],
        ],
        rtl,
      ),
      para('', { rtl, spaceAfter: 80 }),
    );

    if (questionSet.instructions) {
      children.push(
        para(
          [
            textRun('لارښوونې: ', { bold: true, size: 20, color: COLOR_TEAL, rtl }),
            textRun(questionSet.instructions, { size: 20, color: COLOR_MUTED, rtl }),
          ],
          { rtl, spaceAfter: 120 },
        ),
      );
    }

    for (const q of questionSet.questions) {
      const qParagraphs: Paragraph[] = [
        para(
          [
            textRun(`${q.number}. ${q.prompt}`, { bold: true, size: 21, color: COLOR_TEXT, rtl }),
            textRun(`   (${q.marks} نمرې · ${getQuestionTypeLabel(q.type, lang)})`, {
              size: 18,
              color: COLOR_MUTED,
              rtl,
            }),
          ],
          { rtl, spaceAfter: 60 },
        ),
      ];

      if (q.type === 'mcq' && q.options.length > 0) {
        const optRows: TableRow[] = [];
        for (let i = 0; i < q.options.length; i += 2) {
          const leftOpt = `${String.fromCharCode(65 + i)}) ${q.options[i]}`;
          const rightOpt =
            q.options[i + 1] !== undefined
              ? `${String.fromCharCode(65 + i + 1)}) ${q.options[i + 1]}`
              : '';
          optRows.push(
            new TableRow({
              children: [
                cell([para(leftOpt, { rtl, size: 20, spaceAfter: 0 })], {
                  widthPct: 50,
                  borders: false,
                  pad: 40,
                }),
                cell([para(rightOpt, { rtl, size: 20, spaceAfter: 0 })], {
                  widthPct: 50,
                  borders: false,
                  pad: 40,
                }),
              ],
            }),
          );
        }
        children.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            visuallyRightToLeft: rtl,
            rows: [
              new TableRow({
                children: [
                  cell(qParagraphs, { widthPct: 100, bg: COLOR_BG_LIGHT, pad: 80 }),
                ],
              }),
            ],
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            visuallyRightToLeft: rtl,
            rows: optRows,
          }),
          para('', { rtl, spaceAfter: 60 }),
        );
        continue;
      }

      if (q.type === 'true_false') {
        qParagraphs.push(para('☐ سم        ☐ ناسم', { rtl, size: 20, color: COLOR_MUTED, spaceAfter: 20 }));
      } else if (q.type === 'short_answer' || q.type === 'applied') {
        qParagraphs.push(
          para('__________________________________________________________________________', {
            rtl,
            size: 18,
            color: COLOR_BORDER,
            spaceBefore: 60,
            spaceAfter: 20,
          }),
        );
      } else if (q.type === 'descriptive') {
        for (let line = 0; line < 3; line++) {
          qParagraphs.push(
            para('__________________________________________________________________________', {
              rtl,
              size: 18,
              color: COLOR_BORDER,
              spaceBefore: 40,
              spaceAfter: 20,
            }),
          );
        }
      }

      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          visuallyRightToLeft: rtl,
          rows: [
            new TableRow({
              children: [cell(qParagraphs, { widthPct: 100, pad: 90 })],
            }),
          ],
        }),
        para('', { rtl, spaceAfter: 60 }),
      );
    }
  }

  if (showAnswers) {
    if (showQuestions) {
      children.push(
        para('', { rtl, pageBreakBefore: true, spaceAfter: 0 }),
      );
    }
    children.push(
      ...buildHeaderBlock({
        schoolName,
        title: questionSet.title,
        subtitle: options.academicYearLabel
          ? `د سمو ځوابونو کلید (یوازې د ښوونکي لپاره) · ${options.academicYearLabel}`
          : 'د سمو ځوابونو کلید (یوازې د ښوونکي لپاره)',
        metaRight: `نېټه: ${questionSet.teachingDate || '—'} · ټولې نمرې: ${questionSet.totalMarks}`,
        metaGrid: [
          ['ښوونکی', questionSet.teacherName || '—'],
          ['ټولګی', questionSet.className],
          ['مضمون', questionSet.subjectName],
          ['فصل / موضوع', topicText],
        ],
        rtl,
      }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        visuallyRightToLeft: rtl,
        rows: [
          new TableRow({
            tableHeader: true,
            children: [
              cell([para('#', { rtl, bold: true, size: 19, color: COLOR_PRIMARY, spaceAfter: 0 })], {
                widthPct: 7,
                bg: COLOR_BG_HEADER,
                pad: 80,
              }),
              cell([para('ډول', { rtl, bold: true, size: 19, color: COLOR_PRIMARY, spaceAfter: 0 })], {
                widthPct: 19,
                bg: COLOR_BG_HEADER,
                pad: 80,
              }),
              cell([para('سم ځواب', { rtl, bold: true, size: 19, color: COLOR_ANSWER_TEXT, spaceAfter: 0 })], {
                widthPct: 30,
                bg: COLOR_BG_ANSWER,
                pad: 80,
              }),
              cell([para('وضاحت', { rtl, bold: true, size: 19, color: COLOR_PRIMARY, spaceAfter: 0 })], {
                widthPct: 34,
                bg: COLOR_BG_HEADER,
                pad: 80,
              }),
              cell(
                [para('نمرې', { rtl, bold: true, size: 19, color: COLOR_PRIMARY, align: AlignmentType.CENTER, spaceAfter: 0 })],
                { widthPct: 10, bg: COLOR_BG_HEADER, pad: 80 },
              ),
            ],
          }),
          ...questionSet.questions.map(
            (q) =>
              new TableRow({
                children: [
                  cell([para(String(q.number), { rtl, bold: true, size: 19, spaceAfter: 0 })], {
                    widthPct: 7,
                    pad: 75,
                  }),
                  cell(
                    [para(getQuestionTypeLabel(q.type, lang), { rtl, size: 18, color: COLOR_MUTED, spaceAfter: 0 })],
                    { widthPct: 19, pad: 75 },
                  ),
                  cell(
                    [para(q.correctAnswer || '—', { rtl, bold: true, size: 19, color: COLOR_ANSWER_TEXT, spaceAfter: 0 })],
                    { widthPct: 30, bg: COLOR_BG_ANSWER, pad: 75 },
                  ),
                  cell([para(q.explanation || '—', { rtl, size: 18, color: COLOR_TEXT, spaceAfter: 0 })], {
                    widthPct: 34,
                    pad: 75,
                  }),
                  cell(
                    [para(String(q.marks), { rtl, bold: true, size: 19, align: AlignmentType.CENTER, spaceAfter: 0 })],
                    { widthPct: 10, pad: 75 },
                  ),
                ],
              }),
          ),
        ],
      }),
    );
  }

  return new Document({
    creator: 'MaktabPlus',
    title: questionSet.title,
    sections: [
      {
        properties: {
          page: {
            margin: { top: 720, bottom: 720, left: 720, right: 720 },
          },
        },
        children,
      },
    ],
  });
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadLessonPlanWord(
  plan: LessonPlanRecord,
  options: WordExportOptions = {},
): Promise<void> {
  const doc = buildLessonPlanDocx(plan, options);
  const blob = await Packer.toBlob(doc);
  triggerBlobDownload(blob, sanitizeWordFilename(plan.title, 'lesson-plan'));
}

export async function downloadQuestionSetWord(
  questionSet: QuestionSetRecord,
  mode: 'questions' | 'answers' | 'both',
  options: WordExportOptions = {},
): Promise<void> {
  const doc = buildQuestionSetDocx(questionSet, mode, options);
  const suffix = mode === 'answers' ? '-answers' : mode === 'questions' ? '-paper' : '-full';
  const blob = await Packer.toBlob(doc);
  triggerBlobDownload(blob, sanitizeWordFilename(`${questionSet.title}${suffix}`, `questions${suffix}`));
}
