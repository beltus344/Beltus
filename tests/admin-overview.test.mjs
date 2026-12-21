import assert from 'node:assert/strict';
import test from 'node:test';
import { dayKey, projectSummary, taskSummary } from '../lib/admin-overview.mjs';

test('pipeline counts and estimates include revisions and exclude closed projects', () => {
  const projects = [
    { status: 'Assigned', estimatedValue: 4500, dueDate: '2026-12-27' },
    { status: 'Declined', estimatedValue: 25000 },
    { status: 'Completed', estimatedValue: 8500 },
    { status: 'Revision Requested', estimatedValue: 2000, dueDate: '2026-12-23' },
    { status: 'Assigned', dueDate: '2026-12-29' },
  ];
  const summary = projectSummary(projects);
  assert.equal(summary.completed, 1);
  assert.equal(summary.value, 6500);
  assert.equal(summary.open.length, 3);
  assert.deepEqual(summary.stages.filter(({ count }) => count), [
    { name: 'Assigned', count: 2, value: 4500 },
    { name: 'Revision Requested', count: 1, value: 2000 },
  ]);
  assert.deepEqual(summary.open.map(({ dueDate }) => dueDate), ['2026-12-23', '2026-12-27', '2026-12-29']);
  assert.equal(projects[0].dueDate, '2026-12-27');
});

test('empty pipeline keeps each stage at zero', () => {
  const { value, stages, open } = projectSummary([]);
  assert.equal(value, 0);
  assert.deepEqual(open, []);
  assert.equal(stages.length, 5);
  assert.ok(stages.every((stage) => !stage.value && !stage.count));
});

test('follow-ups use the India calendar day and prioritize unfinished, urgent tasks', () => {
  const today = dayKey(new Date('2026-12-30T18:30:00Z'));
  assert.equal(today, '2026-12-31');
  const result = taskSummary([
    { id: 1, date: '2026-12-29', done: true },
    { id: 2, date: 'Today', done: false },
    { id: 3, date: 'Tomorrow', done: false },
    { id: 4, date: '2026-12-31', done: false, priority: 'High' },
    { id: 5, date: '', done: false },
    { id: 6, date: '2026-12-30', done: false },
  ], today);
  assert.equal(result.remaining, 5);
  assert.equal(result.completed, 1);
  assert.equal(result.overdue, 1);
  assert.equal(result.dueToday, 2);
  assert.equal(result.nextDay, '2027-01-01');
  assert.deepEqual(result.items.map(({ id }) => id), [6, 4, 2, 3, 5, 1]);
});
