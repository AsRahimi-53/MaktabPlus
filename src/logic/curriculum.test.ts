import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedDatabase } from '../db/seedData';
import { applyClassCurriculumSelection, buildCurriculumChecklist } from './curriculum';

test('buildCurriculumChecklist marks existing class subjects as selected and others unselected', () => {
  const db = createSeedDatabase();
  const checklist = buildCurriculumChecklist(db.subjects, db.classSubjects, 'cs-8a');

  assert.equal(checklist.length, db.subjects.length);
  const math = checklist.find((c) => c.subjectId === 'sub-math');
  const pashto = checklist.find((c) => c.subjectId === 'sub-pashto');
  assert.equal(math?.selected, true);
  assert.equal(math?.weeklyPeriods, 5);
  assert.equal(pashto?.selected, false);
  assert.equal(pashto?.weeklyPeriods, 4);
});

test('applyClassCurriculumSelection adds newly checked subjects, updates periods, and preserves other classes', () => {
  const db = createSeedDatabase();
  let seq = 0;
  const checklist = buildCurriculumChecklist(db.subjects, db.classSubjects, 'cs-8a');

  const modified = checklist.map((item) => {
    if (item.subjectId === 'sub-pashto') {
      return { ...item, selected: true, weeklyPeriods: 4, maxDailyPeriods: 1 };
    }
    if (item.subjectId === 'sub-eng') {
      return { ...item, selected: true, weeklyPeriods: 3, maxDailyPeriods: 1 };
    }
    return item;
  });

  const next = applyClassCurriculumSelection(
    db.classSubjects,
    'cs-8a',
    modified,
    () => `csub-new-${++seq}`,
  );

  const cs8aSubjects = next.filter((c) => c.ClassSectionId === 'cs-8a');
  assert.deepEqual(
    cs8aSubjects.map((c) => c.SubjectId).sort(),
    ['sub-eng', 'sub-math', 'sub-pashto'],
  );

  // Other classes remain untouched
  const cs7aSubjects = next.filter((c) => c.ClassSectionId === 'cs-7a');
  assert.equal(
    cs7aSubjects.length,
    db.classSubjects.filter((c) => c.ClassSectionId === 'cs-7a').length,
  );
});

test('applyClassCurriculumSelection removes unchecked subjects for the target class', () => {
  const db = createSeedDatabase();
  const checklist = buildCurriculumChecklist(db.subjects, db.classSubjects, 'cs-7a').map((item) =>
    item.subjectId === 'sub-dari' ? { ...item, selected: false } : item,
  );

  const next = applyClassCurriculumSelection(db.classSubjects, 'cs-7a', checklist, () => 'x');
  const cs7aIds = next.filter((c) => c.ClassSectionId === 'cs-7a').map((c) => c.SubjectId);
  assert.equal(cs7aIds.includes('sub-dari'), false);
  assert.equal(cs7aIds.includes('sub-math'), true);
});
