import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedDatabase } from '../db/seedData';
import { computeDashboardAnalytics } from './analytics';

test('computeDashboardAnalytics aggregates class summaries, attendance, exams, finance, and operations accurately', () => {
  const db = createSeedDatabase();
  const res = computeDashboardAnalytics(db, 'sy-1405');

  assert.equal(res.classSummaries.length, 3);
  const totalEnrolledAcrossClasses = res.classSummaries.reduce((sum, c) => sum + c.studentCount, 0);
  assert.equal(totalEnrolledAcrossClasses, 5);

  assert.equal(res.attendanceStats.total, 75);
  assert.equal(res.attendanceStats.present, 46);
  assert.equal(res.attendanceStats.absent, 21);
  assert.equal(res.attendanceStats.sick, 3);
  assert.equal(res.attendanceStats.excused, 3);
  assert.equal(res.attendanceStats.late, 2);
  assert.equal(res.attendanceStats.presentRate, 64);
  assert.equal(res.attendanceStats.attendanceRate, 72);
  assert.equal(res.attendanceStats.latestDate, '1405-08-15');
  assert.equal(res.attendanceStats.latestTotal, 5);

  // Separated Midterm (40) & Final (60) + accurate student-level combined (100) verdict counts
  assert.equal(res.examResultBreakdown.totalGraded, 3);
  assert.equal(res.examResultBreakdown.pass, 2);
  assert.equal(res.examResultBreakdown.conditional, 1);
  assert.equal(res.examResultBreakdown.fail, 0);
  assert.equal(res.examResultBreakdown.averagePct, 67);

  assert.equal(res.examAnalytics.totals.midterm.avgPct, 67.5);
  assert.equal(res.examAnalytics.totals.midterm.subjectPass, 10);
  assert.equal(res.examAnalytics.totals.midterm.subjectFail, 2);
  assert.equal(res.examAnalytics.totals.final.avgPct, 66.3);
  assert.equal(res.examAnalytics.totals.combined.avgPct, 66.8);

  const cs7a = res.classSummaries.find((c) => c.id === 'cs-7a');
  assert.equal(cs7a?.midtermAvgPct, 67.5);
  assert.equal(cs7a?.finalAvgPct, 66.3);
  assert.equal(cs7a?.combinedAvgPct, 66.8);

  assert.equal(res.financeSummary.totalIncome, 390000);
  assert.equal(res.financeSummary.totalExpenses, 70500);
  assert.equal(res.financeSummary.netBalance, 319500);
  assert.ok(res.financeByCategory.length >= 2);

  assert.equal(res.personnelBreakdown.reduce((s, p) => s + p.count, 0), db.personnel.length);
  assert.ok(res.operationsSummary.totalBooks >= res.operationsSummary.availableBooks);
  assert.equal(res.operationsSummary.inventoryItemsCount, db.inventoryItems.length);
  assert.equal(res.operationsSummary.plansCount, db.plans.length);
});

test('computeDashboardAnalytics handles empty active year gracefully', () => {
  const db = createSeedDatabase();
  const res = computeDashboardAnalytics(db, 'sy-nonexistent');

  assert.equal(res.classSummaries.length, 0);
  assert.equal(res.attendanceStats.total, 0);
  assert.equal(res.attendanceStats.presentRate, 0);
  assert.equal(res.examResultBreakdown.totalGraded, 0);
  assert.equal(res.examResultBreakdown.averagePct, 0);
  assert.equal(res.examAnalytics.totals.midterm.avgPct, 0);
  assert.equal(res.examAnalytics.totals.final.avgPct, 0);
});
