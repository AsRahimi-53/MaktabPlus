import type {
  CorrespondencePriority,
  CorrespondenceRecord,
  CorrespondenceStatus,
  CorrespondenceType,
} from '../types/schema';
import type { ProfileFieldItem } from '../utils/profileSheet';

export interface CorrespondenceStats {
  total: number;
  incoming: number;
  outgoing: number;
  documents: number;
  pending: number;
  urgent: number;
  replied: number;
  archived: number;
}

export function getCorrespondencePrefix(type: CorrespondenceType): string {
  if (type === 'Incoming') return 'WRD';
  if (type === 'Outgoing') return 'SDR';
  return 'DOC';
}

export function extractShamsiYearDigits(dateOrYearName: string | undefined): string {
  const match = (dateOrYearName || '').match(/\d{4}/);
  return match ? match[0] : '1405';
}

export function generateNextCorrespondenceNumber(
  records: CorrespondenceRecord[],
  type: CorrespondenceType,
  dateOrYearName?: string,
): string {
  const prefix = getCorrespondencePrefix(type);
  const year = extractShamsiYearDigits(dateOrYearName);
  const token = `${prefix}-${year}-`;
  let maxSeq = 0;
  for (const r of records) {
    if (r.Type !== type && !r.RecordNumber.startsWith(prefix)) continue;
    if (r.RecordNumber.startsWith(token)) {
      const tail = Number(r.RecordNumber.slice(token.length));
      if (Number.isFinite(tail) && tail > maxSeq) {
        maxSeq = tail;
      }
    }
  }
  return `${token}${String(maxSeq + 1).padStart(3, '0')}`;
}

export function filterCorrespondenceRecords(
  records: CorrespondenceRecord[],
  opts: {
    type?: 'ALL' | CorrespondenceType;
    status?: 'ALL' | CorrespondenceStatus;
    priority?: 'ALL' | CorrespondencePriority;
    schoolYearId?: string;
    query?: string;
  },
): CorrespondenceRecord[] {
  const q = (opts.query || '').trim().toLowerCase();
  return [...records]
    .filter((rec) => {
      if (opts.schoolYearId && rec.SchoolYearId && rec.SchoolYearId !== opts.schoolYearId) {
        return false;
      }
      if (opts.type && opts.type !== 'ALL' && rec.Type !== opts.type) {
        return false;
      }
      if (opts.status && opts.status !== 'ALL' && rec.Status !== opts.status) {
        return false;
      }
      if (opts.priority && opts.priority !== 'ALL' && rec.Priority !== opts.priority) {
        return false;
      }
      if (q) {
        const hay = [
          rec.RecordNumber,
          rec.LetterNumber,
          rec.ReferenceNumber,
          rec.Sender,
          rec.Recipient,
          rec.Department,
          rec.Subject,
          rec.Summary,
          rec.Notes,
          rec.Date,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const byDate = (b.Date || '').localeCompare(a.Date || '');
      if (byDate !== 0) return byDate;
      return (b.CreatedAt || '').localeCompare(a.CreatedAt || '');
    });
}

export function computeCorrespondenceStats(
  records: CorrespondenceRecord[],
  schoolYearId?: string,
): CorrespondenceStats {
  const scoped = schoolYearId
    ? records.filter((r) => !r.SchoolYearId || r.SchoolYearId === schoolYearId)
    : records;

  let incoming = 0;
  let outgoing = 0;
  let documents = 0;
  let pending = 0;
  let urgent = 0;
  let replied = 0;
  let archived = 0;

  for (const r of scoped) {
    if (r.Type === 'Incoming') incoming += 1;
    else if (r.Type === 'Outgoing') outgoing += 1;
    else documents += 1;

    if (r.Status === 'Pending' || r.Status === 'InProgress') pending += 1;
    else if (r.Status === 'Replied') replied += 1;
    else if (r.Status === 'Archived') archived += 1;

    if (r.Priority === 'Urgent') urgent += 1;
  }

  return {
    total: scoped.length,
    incoming,
    outgoing,
    documents,
    pending,
    urgent,
    replied,
    archived,
  };
}

export function validateCorrespondenceInput(input: {
  type: CorrespondenceType;
  date: string;
  subject: string;
  sender: string;
  recipient: string;
  letterNumber: string;
}): {
  ok: boolean;
  errorKey?:
    | 'emptySubject'
    | 'emptyDate'
    | 'emptySender'
    | 'emptyRecipient'
    | 'emptyLetterNumber';
} {
  if (!input.letterNumber.trim()) {
    return { ok: false, errorKey: 'emptyLetterNumber' };
  }
  if (!input.date.trim()) {
    return { ok: false, errorKey: 'emptyDate' };
  }
  if (!input.subject.trim()) {
    return { ok: false, errorKey: 'emptySubject' };
  }
  if (input.type === 'Incoming' && !input.sender.trim()) {
    return { ok: false, errorKey: 'emptySender' };
  }
  if (input.type === 'Outgoing' && !input.recipient.trim()) {
    return { ok: false, errorKey: 'emptyRecipient' };
  }
  return { ok: true };
}

export function buildCorrespondenceProfileFields(
  rec: CorrespondenceRecord,
  labels: {
    recordNumber: string;
    letterNumber: string;
    typeLabel: string;
    typeValue: string;
    date: string;
    sender: string;
    recipient: string;
    department: string;
    referenceNumber: string;
    referenceDate: string;
    priorityLabel: string;
    priorityValue: string;
    statusLabel: string;
    statusValue: string;
    subject: string;
    summary: string;
    attachment: string;
    recordedBy: string;
    notes: string;
  },
): ProfileFieldItem[] {
  return [
    { label: labels.recordNumber, value: rec.RecordNumber, mono: true },
    { label: labels.letterNumber, value: rec.LetterNumber, mono: true },
    { label: labels.typeLabel, value: labels.typeValue },
    { label: labels.date, value: rec.Date, mono: true },
    { label: labels.sender, value: rec.Sender },
    { label: labels.recipient, value: rec.Recipient },
    { label: labels.department, value: rec.Department },
    { label: labels.referenceNumber, value: rec.ReferenceNumber || '—', mono: true },
    { label: labels.referenceDate, value: rec.ReferenceDate || '—', mono: true },
    { label: labels.priorityLabel, value: labels.priorityValue },
    { label: labels.statusLabel, value: labels.statusValue },
    { label: labels.recordedBy, value: rec.RecordedBy },
    { label: labels.subject, value: rec.Subject },
    { label: labels.summary, value: rec.Summary || '—' },
    { label: labels.attachment, value: rec.AttachmentName || '—' },
    { label: labels.notes, value: rec.Notes || '—' },
  ];
}
