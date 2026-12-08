// Testy czystych funkcji scalania z bloku merge-core w app/index.html.
// Uruchamiać: TZ=Europe/Warsaw node --test tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../app/index.html', import.meta.url), 'utf8');
const core = html.match(/\/\/ <merge-core>([\s\S]*?)\/\/ <\/merge-core>/);
if (!core) throw new Error('Brak bloku // <merge-core> … // </merge-core> w app/index.html');
const { stamp, stampChanges, mergeStates } = new Function(core[1] + '; return { stamp, stampChanges, mergeStates };')();

const sub = (id, extra = {}) => ({ id, title: id, done: false, ...extra });
const blk = (id, extra = {}) => ({ id, title: id, category: 'Materiał', owner: 'K', resolved: false, createdAt: '2026-12-01', ...extra });
const task = (id, extra = {}) => ({
  id, title: id, description: '', trade: 'Ogólne', crew: 'A', status: 'todo', priority: 'średni',
  startDate: '2026-12-01', endDate: '2026-12-02', milestoneId: '', isMilestone: false, manualProgress: 0,
  subtasks: [], dependencies: [], blockers: [], ...extra
});
const ms = (id, extra = {}) => ({ id, title: id, targetDate: '2026-12-20', ...extra });
const st = (extra = {}) => ({
  projectName: 'Dom', activeView: 'kanban', ganttScale: 'day',
  filters: { search: '', trade: '', crew: '', milestoneId: '', onlyBlocked: false },
  milestones: [], tasks: [], deleted: {}, ...extra
});
const clone = (x) => JSON.parse(JSON.stringify(x));
const counts = (m) => ({ added: m.added, updated: m.updated, removed: m.removed });

test('stamp: brak updatedAt → 0', () => {
  assert.equal(stamp({}), 0);
  assert.equal(stamp({ updatedAt: 7 }), 7);
});

test('stampChanges(null, s, 5) → identyczne s', () => {
  const s = st({ tasks: [task('t1')] });
  const copy = clone(s);
  assert.deepEqual(stampChanges(null, s, 5), copy);
});

test('stampChanges: zmiana tytułu zadania → updatedAt tylko na tym zadaniu', () => {
  const prev = st({ milestones: [ms('m1')], tasks: [task('t1', { subtasks: [sub('s1')], blockers: [blk('b1')] }), task('t2')] });
  const next = clone(prev);
  next.tasks[0].title = 'Nowy';
  const before = clone(next);
  const out = stampChanges(prev, next, 5);
  assert.deepEqual(next, before, 'wejście niezmienione');
  assert.equal(out.tasks[0].updatedAt, 5);
  assert.equal(out.tasks[0].subtasks[0].updatedAt, undefined);
  assert.equal(out.tasks[0].blockers[0].updatedAt, undefined);
  assert.equal(out.tasks[1].updatedAt, undefined);
  assert.equal(out.milestones[0].updatedAt, undefined);
  assert.deepEqual(out.deleted, {});
});

test('stampChanges: odhaczenie podzadania → updatedAt tylko na podzadaniu', () => {
  const prev = st({ tasks: [task('t1', { updatedAt: 1, subtasks: [sub('s1'), sub('s2')] })] });
  const next = clone(prev);
  next.tasks[0].subtasks[0].done = true;
  const out = stampChanges(prev, next, 5);
  assert.equal(out.tasks[0].updatedAt, 1);
  assert.equal(out.tasks[0].subtasks[0].updatedAt, 5);
  assert.equal(out.tasks[0].subtasks[1].updatedAt, undefined);
});

test('stampChanges: nowy element i zmiana samego updatedAt', () => {
  const prev = st({ milestones: [ms('m1', { updatedAt: 3 })] });
  const next = clone(prev);
  next.milestones.push(ms('m2'));
  const out = stampChanges(prev, next, 5);
  assert.equal(out.milestones[0].updatedAt, 3);
  assert.equal(out.milestones[1].updatedAt, 5);
});

test('stampChanges: usunięcie blokady → deleted[blk] = 5, zadanie bez zmiany znacznika', () => {
  const prev = st({ tasks: [task('t1', { updatedAt: 2, blockers: [blk('b1'), blk('b2')] })], deleted: { old: 1 } });
  const next = clone(prev);
  next.tasks[0].blockers.splice(0, 1);
  const out = stampChanges(prev, next, 5);
  assert.equal(out.deleted.b1, 5);
  assert.equal(out.deleted.old, 1);
  assert.equal(out.tasks[0].updatedAt, 2);
  assert.deepEqual(next.deleted, { old: 1 }, 'wejście niezmienione');
});

test('stampChanges: usunięcie zadania → nagrobki zadania i jego dzieci', () => {
  const prev = st({ tasks: [task('t1', { subtasks: [sub('s1')], blockers: [blk('b1')] })] });
  const out = stampChanges(prev, st(), 5);
  assert.deepEqual(out.deleted, { t1: 5, s1: 5, b1: 5 });
});

test('mergeStates: blokada z incoming + podzadanie odhaczone lokalnie → obie zmiany', () => {
  const base = task('t1', { updatedAt: 1, subtasks: [sub('s1', { updatedAt: 1 })] });
  const local = st({ tasks: [{ ...base, subtasks: [sub('s1', { done: true, updatedAt: 10 })] }] });
  const incoming = st({ tasks: [{ ...base, blockers: [blk('b1', { updatedAt: 12 })] }] });
  const localCopy = clone(local), incomingCopy = clone(incoming);
  const m = mergeStates(local, incoming);
  assert.deepEqual(local, localCopy, 'local niezmienione');
  assert.deepEqual(incoming, incomingCopy, 'incoming niezmienione');
  const t = m.state.tasks[0];
  assert.equal(t.subtasks[0].done, true);
  assert.deepEqual(t.blockers.map((b) => b.id), ['b1']);
  assert.deepEqual(counts(m), { added: 1, updated: 0, removed: 0 });
});

test('mergeStates: zadanie usunięte lokalnie (10), w incoming blokada 20 → zadanie wraca z blokadą', () => {
  const local = st({ deleted: { t1: 10 } });
  const incoming = st({ tasks: [task('t1', { updatedAt: 5, blockers: [blk('b1', { updatedAt: 20 })] })] });
  const m = mergeStates(local, incoming);
  assert.deepEqual(m.state.tasks.map((t) => t.id), ['t1']);
  assert.deepEqual(m.state.tasks[0].blockers.map((b) => b.id), ['b1']);
  assert.equal(m.added, 1);
});

test('mergeStates: przywrócone zadanie zostaje po usunięciu dziecka, które je przywróciło', () => {
  const local = st({ deleted: { t1: 10 } });
  const incoming = st({ tasks: [task('t1', { updatedAt: 5, blockers: [blk('b1', { updatedAt: 20 })] })] });
  const m = mergeStates(local, incoming);
  assert.equal(m.state.tasks[0].updatedAt, 20);
  assert.deepEqual(counts(mergeStates(m.state, incoming)), { added: 0, updated: 0, removed: 0 });
  assert.deepEqual(mergeStates(m.state, incoming).state, m.state);
  const s2 = clone(m.state);
  s2.tasks[0].blockers = [];
  const s3 = stampChanges(m.state, s2, 30);
  assert.equal(s3.deleted.b1, 30);
  const after = mergeStates(s3, st({ projectName: '' }));
  assert.deepEqual(after.state.tasks.map((t) => t.id), ['t1']);
  assert.deepEqual(counts(after), { added: 0, updated: 0, removed: 0 });
});

test('mergeStates: zadanie usunięte lokalnie (30), w incoming znaczniki ≤ 20 → zadania brak, removed 0', () => {
  const local = st({ deleted: { t1: 30 } });
  const incoming = st({ tasks: [task('t1', { updatedAt: 20, subtasks: [sub('s1', { updatedAt: 15 })], blockers: [blk('b1', { updatedAt: 20 })] })] });
  const m = mergeStates(local, incoming);
  assert.deepEqual(m.state.tasks, []);
  assert.deepEqual(counts(m), { added: 0, updated: 0, removed: 0 });
  assert.equal(m.state.deleted.t1, 30);
});

test('mergeStates: nagrobek z incoming usuwa lokalne zadanie → removed 1', () => {
  const local = st({ tasks: [task('t1', { updatedAt: 5 })] });
  const incoming = st({ deleted: { t1: 9 } });
  const m = mergeStates(local, incoming);
  assert.deepEqual(m.state.tasks, []);
  assert.deepEqual(counts(m), { added: 0, updated: 0, removed: 1 });
});

test('mergeStates: plik bez updatedAt/deleted + dane ze znacznikami → nic nie ginie, remisy lokalne', () => {
  const local = st({
    milestones: [ms('m1', { title: 'lokalny' })],
    tasks: [task('t1', { title: 'lokalny', subtasks: [sub('s1', { title: 'lokalny' })] })]
  });
  const incoming = st({
    milestones: [ms('m1', { title: 'obcy', updatedAt: 0 }), ms('m2', { updatedAt: 4 })],
    tasks: [
      task('t1', { title: 'obcy', subtasks: [sub('s1', { title: 'obcy' }), sub('s2', { updatedAt: 3 })] }),
      task('t2', { updatedAt: 4, blockers: [blk('b2', { updatedAt: 4 })] })
    ],
    deleted: { gone: 2 }
  });
  delete local.deleted;
  const m = mergeStates(local, incoming);
  assert.deepEqual(m.state.milestones.map((x) => [x.id, x.title]), [['m1', 'lokalny'], ['m2', 'm2']]);
  assert.deepEqual(m.state.tasks.map((x) => [x.id, x.title]), [['t1', 'lokalny'], ['t2', 't2']]);
  assert.deepEqual(m.state.tasks[0].subtasks.map((x) => [x.id, x.title]), [['s1', 'lokalny'], ['s2', 's2']]);
  assert.deepEqual(m.state.tasks[1].blockers.map((x) => x.id), ['b2']);
  assert.deepEqual(m.state.deleted, { gone: 2 });
  assert.deepEqual(counts(m), { added: 3, updated: 0, removed: 0 });
});

test('mergeStates: nowsza wersja z incoming → updated', () => {
  const local = st({ milestones: [ms('m1', { updatedAt: 1 })], tasks: [task('t1', { updatedAt: 1 })] });
  const incoming = st({ milestones: [ms('m1', { title: 'X', updatedAt: 2 })], tasks: [task('t1', { status: 'done', updatedAt: 2 })] });
  const m = mergeStates(local, incoming);
  assert.equal(m.state.milestones[0].title, 'X');
  assert.equal(m.state.tasks[0].status, 'done');
  assert.deepEqual(counts(m), { added: 0, updated: 2, removed: 0 });
});

test('mergeStates: idempotencja', () => {
  const local = st({
    tasks: [
      task('t1', { updatedAt: 1, dependencies: ['t3'], subtasks: [sub('s1', { done: true, updatedAt: 10 })] }),
      task('t3', { updatedAt: 1 })
    ],
    deleted: { t2: 10 }
  });
  const incoming = st({
    milestones: [ms('m1', { updatedAt: 3 })],
    tasks: [
      task('t1', { updatedAt: 6, title: 'obcy', subtasks: [sub('s1', { updatedAt: 1 })], blockers: [blk('b1', { updatedAt: 12 })] }),
      task('t2', { updatedAt: 20 })
    ],
    deleted: { t3: 5 }
  });
  const m = mergeStates(local, incoming);
  const again = mergeStates(m.state, incoming);
  assert.deepEqual(counts(again), { added: 0, updated: 0, removed: 0 });
  assert.deepEqual(again.state, m.state);
});

test('mergeStates: zależność od zadania usuniętego nagrobkiem z incoming → usunięta z dependencies', () => {
  const local = st({ tasks: [task('t1', { updatedAt: 3, dependencies: ['t2', 't3'] }), task('t2', { updatedAt: 1 }), task('t3', { updatedAt: 1 })] });
  const incoming = st({ deleted: { t2: 5 } });
  const m = mergeStates(local, incoming);
  assert.deepEqual(m.state.tasks.map((t) => t.id), ['t1', 't3']);
  assert.deepEqual(m.state.tasks[0].dependencies, ['t3']);
  assert.equal(m.state.tasks[0].updatedAt, 3);
  assert.deepEqual(local.tasks[0].dependencies, ['t2', 't3'], 'local niezmienione');
  assert.equal(m.removed, 1);
});

test('mergeStates: projectName pusta lokalnie → z incoming; niepusta → lokalna; reszta pól lokalna', () => {
  const incoming = st({ projectName: 'Obcy', activeView: 'gantt', ganttScale: 'month' });
  assert.equal(mergeStates(st({ projectName: '' }), incoming).state.projectName, 'Obcy');
  const m = mergeStates(st(), incoming);
  assert.equal(m.state.projectName, 'Dom');
  assert.equal(m.state.activeView, 'kanban');
  assert.equal(m.state.ganttScale, 'day');
});

test('mergeStates: deleted to unia z maksimum', () => {
  const m = mergeStates(st({ deleted: { a: 1, b: 9 } }), st({ deleted: { b: 3, c: 4 } }));
  assert.deepEqual(m.state.deleted, { a: 1, b: 9, c: 4 });
});

test('stampChanges: edycja po zegarze wstecz → updatedAt = poprzedni + 1', () => {
  const prev = st({ tasks: [task('t1', { updatedAt: 1000 })] });
  const next = clone(prev);
  next.tasks[0].title = 'Nowy';
  assert.equal(stampChanges(prev, next, 500).tasks[0].updatedAt, 1001);
  assert.equal(stampChanges(prev, next, 2000).tasks[0].updatedAt, 2000);
});

test('merge: import pliku z zegara „do przodu”, lokalna edycja, ponowny import → wygrywa edycja', () => {
  const incoming = st({ tasks: [task('t1', { title: 'Z pliku', updatedAt: 1000 })] });
  const local0 = mergeStates(st(), incoming).state;
  const edited = clone(local0);
  edited.tasks[0].title = 'Moja edycja';
  const local1 = stampChanges(local0, edited, 500);
  const m = mergeStates(local1, incoming);
  assert.equal(m.state.tasks[0].title, 'Moja edycja');
});
