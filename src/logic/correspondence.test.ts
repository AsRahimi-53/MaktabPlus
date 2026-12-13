import test from 'node:test';
import assert from 'node:assert/strict';
import type { CorrespondenceRecord } from '../types/schema';
import {
  buildCorrespondenceProfileFields,
  computeCorrespondenceStats,
  filterCorrespondenceRecords,
  generateNextCorrespondenceNumber,
  validateCorrespondenceInput,
} from './correspondence';

const sampleRecords: CorrespondenceRecord[] = [
  {
    Id: 'c1',
    RecordNumber: 'WRD-1405-001',
    LetterNumber: '120/م',
    Type: 'Incoming',
    Date: '1405-08-02',
    ReferenceNumber: '',
    ReferenceDate: '',
    Sender: 'ریاست معارف',
    Recipient: 'اداره مکتب',
    Department: 'اداري',
    Subject: 'د ازموینو لارښود',
    Summary: 'د کلنۍ ازموینو لارښود',
    Priority: 'Urgent',
    Status: 'Pending',
    AttachmentName: 'guide.pdf',
    Notes: '',
    SchoolYearId: 'sy-1405',
    RecordedBy: 'admin',
    CreatedAt: '1405-08-02T08:00:00',
    UpdatedAt: '1405-08-02T08:00:00',
  },
  {
    Id: 'c2',
    RecordNumber: 'SDR-1405-001',
    LetterNumber: '85/ص',
    Type: 'Outgoing',
    Date: '1405-08-05',
    ReferenceNumber: '120/م',
    ReferenceDate: '1405-08-02',
    Sender: 'اداره مکتب',
    Recipient: 'ریاست معارف',
    Department: 'اداري',
    Subject: 'د راپور لېږل',
    Summary: 'د پوهنې ریاست ته کلنی راپور',
    Priority: 'Normal',
    Status: 'Replied',
    AttachmentName: '',
    Notes: '',
    SchoolYearId: 'sy-1405',
    RecordedBy: 'admin',
    CreatedAt: '1405-08-05T10:00:00',
    UpdatedAt: '1405-08-05T10:00:00',
  },
  {
    Id: 'c3',
    RecordNumber: 'DOC-1405-001',
    LetterNumber: 'DOC-09',
    Type: 'Document',
    Date: '1405-08-04',
    ReferenceNumber: '',
    ReferenceDate: '',
    Sender: 'اداري شورا',
    Recipient: 'ټول استادان',
    Department: 'تدريسي',
    Subject: 'د ژمني مهالویش مصوبه',
    Summary: '',
    Priority: 'Confidential',
    Status: 'Archived',
    AttachmentName: '',
    Notes: '',
    SchoolYearId: 'sy-1405',
    RecordedBy: 'admin',
    CreatedAt: '1405-08-04T09:00:00',
    UpdatedAt: '1405-08-04T09:00:00',
  },
];

test('generateNextCorrespondenceNumber creates sequential WRD/SDR/DOC codes by year', () => {
  assert.equal(
    generateNextCorrespondenceNumber(sampleRecords, 'Incoming', '1405-08-15'),
    'WRD-1405-002',
  );
  assert.equal(
    generateNextCorrespondenceNumber(sampleRecords, 'Outgoing', '1405-08-15'),
    'SDR-1405-002',
  );
  assert.equal(
    generateNextCorrespondenceNumber(sampleRecords, 'Document', '1405-08-15'),
    'DOC-1405-002',
  );
  assert.equal(
    generateNextCorrespondenceNumber(sampleRecords, 'Incoming', '1406-01-01'),
    'WRD-1406-001',
  );
});

test('filterCorrespondenceRecords filters by type, status, priority, and text query', () => {
  assert.equal(
    filterCorrespondenceRecords(sampleRecords, { type: 'Incoming' }).length,
    1,
  );
  assert.equal(
    filterCorrespondenceRecords(sampleRecords, { status: 'Replied' })[0]?.Id,
    'c2',
  );
  assert.equal(
    filterCorrespondenceRecords(sampleRecords, { priority: 'Urgent' })[0]?.Id,
    'c1',
  );
  assert.equal(
    filterCorrespondenceRecords(sampleRecords, { query: '85/ص' })[0]?.Id,
    'c2',
  );
  // Sorted newest date first when ALL
  const allSorted = filterCorrespondenceRecords(sampleRecords, { type: 'ALL' });
  assert.deepEqual(
    allSorted.map((r) => r.Id),
    ['c2', 'c3', 'c1'],
  );
});

test('computeCorrespondenceStats summarizes incoming, outgoing, documents, pending, urgent', () => {
  const stats = computeCorrespondenceStats(sampleRecords, 'sy-1405');
  assert.deepEqual(stats, {
    total: 3,
    incoming: 1,
    outgoing: 1,
    documents: 1,
    pending: 1,
    urgent: 1,
    replied: 1,
    archived: 1,
  });
});

test('validateCorrespondenceInput enforces required letter fields by direction', () => {
  assert.equal(
    validateCorrespondenceInput({
      type: 'Incoming',
      date: '1405-08-10',
      subject: 'Test',
      sender: '',
      recipient: 'School',
      letterNumber: '12',
    }).errorKey,
    'emptySender',
  );
  assert.equal(
    validateCorrespondenceInput({
      type: 'Outgoing',
      date: '1405-08-10',
      subject: 'Test',
      sender: 'School',
      recipient: '',
      letterNumber: '12',
    }).errorKey,
    'emptyRecipient',
  );
  assert.equal(
    validateCorrespondenceInput({
      type: 'Outgoing',
      date: '1405-08-10',
      subject: 'Official Reply',
      sender: 'School',
      recipient: 'Directorate',
      letterNumber: '12/ص',
    }).ok,
    true,
  );
});

test('buildCorrespondenceProfileFields produces structured fields for single-page A4 sheet', () => {
  const fields = buildCorrespondenceProfileFields(sampleRecords[0], {
    recordNumber: 'Record #',
    letterNumber: 'Letter #',
    typeLabel: 'Type',
    typeValue: 'Incoming',
    date: 'Date',
    sender: 'Sender',
    recipient: 'Recipient',
    department: 'Department',
    referenceNumber: 'Ref #',
    referenceDate: 'Ref Date',
    priorityLabel: 'Priority',
    priorityValue: 'Urgent',
    statusLabel: 'Status',
    statusValue: 'Pending',
    subject: 'Subject',
    summary: 'Summary',
    attachment: 'Attachment',
    recordedBy: 'Recorded By',
    notes: 'Notes',
  });
  assert.equal(fields.length, 16);
  assert.equal(fields[0].value, 'WRD-1405-001');
  assert.equal(fields[12].value, 'د ازموینو لارښود');
});
