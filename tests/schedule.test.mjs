// Testy czystych funkcji harmonogramu z bloku schedule-core w app/index.html.
// Uruchamiać: TZ=Europe/Warsaw node --test tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../app/index.html', import.meta.url), 'utf8');
const core = html.match(/\/\/ <schedule-core>([\s\S]*?)\/\/ <\/schedule-core>/);
if (!core) throw new Error('Brak bloku // <schedule-core> … // </schedule-core> w app/index.html');
const { planAlignment } = new Function(core[1] + '; return { planAlignment };')();

const task = (id, startDate, endDate, extra = {}) => ({ id, startDate, endDate, isMilestone: false, dependencies: [], ...extra });

test('planAlignment: brak konfliktów → []', () => {
  const tasks = [task('t1', '2026-12-01', '2026-12-05'), task('t2', '2026-12-06', '2026-12-08', { dependencies: ['t1'] })];
  assert.deepEqual(planAlignment(tasks), []);
});

test('planAlignment: start przed końcem poprzednika → przesunięcie z zachowaniem długości', () => {
  const tasks = [task('t1', '2026-12-01', '2026-12-05'), task('t2', '2026-12-03', '2026-12-06', { dependencies: ['t1'] })];
  assert.deepEqual(planAlignment(tasks), [{ id: 't2', startDate: '2026-12-06', endDate: '2026-12-09' }]);
});

test('planAlignment: kaskada liczy od nowych dat poprzednika', () => {
  const tasks = [
    task('t3', '2026-12-08', '2026-12-08', { dependencies: ['t2'] }),
    task('t1', '2026-12-01', '2026-12-05'),
    task('t2', '2026-12-03', '2026-12-06', { dependencies: ['t1'] })
  ];
  assert.deepEqual(planAlignment(tasks), [
    { id: 't2', startDate: '2026-12-06', endDate: '2026-12-09' },
    { id: 't3', startDate: '2026-12-10', endDate: '2026-12-10' }
  ]);
});

test('planAlignment: punkt kontrolny może startować w dniu końca poprzednika', () => {
  const t1 = task('t1', '2026-12-01', '2026-12-05');
  assert.deepEqual(planAlignment([t1, task('m', '2026-12-05', '2026-12-05', { isMilestone: true, dependencies: ['t1'] })]), []);
  assert.deepEqual(
    planAlignment([t1, task('m', '2026-12-04', '2026-12-04', { isMilestone: true, dependencies: ['t1'] })]),
    [{ id: 'm', startDate: '2026-12-05', endDate: '2026-12-05' }]
  );
});

test('planAlignment: zależność od nieistniejącego zadania jest pomijana', () => {
  assert.deepEqual(planAlignment([task('t1', '2026-12-01', '2026-12-02', { dependencies: ['brak'] })]), []);
});

test('planAlignment: cykl z importu nie rzuca i nie przesuwa zadań w cyklu', () => {
  const tasks = [
    task('a', '2026-12-01', '2026-12-05', { dependencies: ['b'] }),
    task('b', '2026-12-01', '2026-12-05', { dependencies: ['a'] })
  ];
  const out = planAlignment(tasks);
  assert.ok(Array.isArray(out));
  assert.ok(!out.some((s) => s.id === 'a' || s.id === 'b'));
});

test('planAlignment: nie zmienia wejścia', () => {
  const tasks = [task('t1', '2026-12-01', '2026-12-05'), task('t2', '2026-12-03', '2026-12-06', { dependencies: ['t1'] })];
  const before = JSON.parse(JSON.stringify(tasks));
  planAlignment(tasks);
  assert.deepEqual(tasks, before);
});
