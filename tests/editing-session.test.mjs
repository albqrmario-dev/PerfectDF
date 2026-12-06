import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEditingHistory } from '../perfectdf/web/static/editing-history.js';
import { createOperationController } from '../perfectdf/web/static/operation-controller.js';

test('cancellation aborts the previous job and a late completion keeps the new job active', () => {
  const source = {}, cancelled = [];
  const operations = createOperationController({
    context: () => ({ revision: 1, source, tool: 'pages', tab: 'pages' }),
    cancelled: job => cancelled.push(job),
  });
  const previous = operations.begin(), current = operations.begin();
  assert.equal(previous.controller.signal.aborted, true);
  assert.equal(operations.isCurrent(previous), false);
  assert.equal(operations.finish(previous), false);
  assert.equal(operations.active, current);
  assert.equal(operations.isCurrent(current), true);
  assert.equal(operations.finish(current), true);
  assert.equal(operations.isCurrent(current), false);
  assert.ok(cancelled.includes(previous));
});

test('jobs belong to their PDF, tool and Office input, while edits retain the starting revision', () => {
  const context = { source: {}, tool: 'convert', tab: 'conversion', revision: 1, officeSource: {} };
  const operations = createOperationController({ context: () => context, cancelled() {} });
  const job = operations.begin();
  job.officeSource = context.officeSource;
  context.revision = 2;
  assert.equal(job.revision, 1);
  assert.equal(operations.isCurrent(job), true);
  for (const field of ['source', 'tool', 'officeSource']) {
    const value = context[field];
    context[field] = {};
    assert.equal(operations.isCurrent(job), false);
    context[field] = value;
  }
  operations.cancel();
  assert.equal(job.controller.signal.aborted, true);
  assert.equal(operations.active, null);
});

function editingSession() {
  const controls = Object.fromEntries(['apply', 'undo', 'redo', 'restore', 'cancel'].map(key => [key, new EventTarget()]));
  controls.status = {};
  let file = new File(['original'], 'original.pdf'), busy = false;
  const original = file;
  const history = createEditingHistory({
    controls, file: () => file, busy: () => busy, canApply: () => !busy,
    preview: () => ({ blob: new Blob(['edited']), name: 'edited.pdf' }),
    open(next, preserve) { assert.equal(preserve, true); file = next; }, feedback() {},
  });
  history.reset(original);
  return {
    history, controls, original, file: () => file,
    setFile(next) { file = next; }, setBusy(value) { busy = value; },
    click(key) { controls[key].dispatchEvent(new Event('click')); history.sync(); },
  };
}

test('history composes changes, restores the original and clears redo after a new edit', () => {
  const session = editingSession();
  session.click('apply'); const first = session.file();
  session.click('apply'); const second = session.file();
  session.click('undo'); assert.equal(session.file(), first);
  session.click('redo'); assert.equal(session.file(), second);
  session.click('undo'); session.click('apply');
  assert.equal(session.controls.redo.disabled, true);
  session.click('restore'); assert.equal(session.file(), session.original);
  assert.equal(session.controls.restore.disabled, true);
  session.click('undo'); assert.notEqual(session.file(), session.original);
});

test('history bounds retained steps and bytes while preserving the session original', () => {
  const session = editingSession();
  for (let i = 0; i < 12; i++) session.click('apply');
  for (let i = 0; i < 10; i++) session.click('undo');
  assert.equal(session.controls.undo.disabled, true);
  assert.equal(session.history.original, session.original);
  session.setFile({ name: 'large.pdf', size: 101 * 1024 * 1024 });
  session.click('apply');
  assert.equal(session.controls.undo.disabled, true);
  session.click('restore'); assert.equal(session.file(), session.original);
});

test('busy operations block history changes and opening another PDF clears the session', () => {
  const session = editingSession();
  session.click('apply'); const edited = session.file();
  session.setBusy(true);
  for (const action of ['undo', 'redo', 'restore', 'apply']) {
    session.click(action);
    assert.equal(session.file(), edited);
    assert.equal(session.controls[action].disabled, true);
  }
  const other = new File(['other'], 'other.pdf');
  session.setBusy(false); session.setFile(other); session.history.reset(other); session.history.sync();
  assert.equal(session.controls.undo.disabled, true);
  assert.equal(session.controls.redo.disabled, true);
  assert.equal(session.history.original, other);
  session.history.reset();
  assert.equal(session.history.original, null);
});
