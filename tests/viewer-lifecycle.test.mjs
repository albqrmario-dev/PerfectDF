import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocumentViewer } from '../perfectdf/web/static/document-viewer.js';

const flush = () => new Promise(resolve => setImmediate(resolve));
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function documentFixture(numPages = 3, renderGate = null) {
  const renders = [];
  const page = {
    rotate: 90,
    getViewport({ scale, rotation = 90 }) { return { width: 600 * scale, height: 800 * scale, scale, rotation }; },
    render(options) {
      renders.push(options);
      return {
        promise: renderGate?.promise || Promise.resolve(),
        cancel() { renderGate?.reject(Object.assign(new Error('cancelled'), { name: 'RenderingCancelledException' })); },
      };
    },
  };
  return { doc: { numPages, async getPage() { return page; } }, page, renders };
}

function viewerFixture() {
  const elements = new Map();
  const root = {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, Object.assign(new EventTarget(), {
        style: {}, dataset: {}, classList: { remove() {} }, getContext() { return {}; },
      }));
      return elements.get(id);
    },
    querySelector() { return { clientWidth: 632 }; },
  };
  const queued = [], tasks = [], frames = [], errors = [];
  const pdfjs = {
    GlobalWorkerOptions: {},
    getDocument(options) {
      const { doc, destroyGate } = queued.shift();
      const task = { options, destroyed: 0, promise: Promise.resolve(doc), destroy() { this.destroyed++; return destroyGate?.promise || Promise.resolve(); } };
      tasks.push(task); return task;
    },
  };
  const viewer = createDocumentViewer({
    root, pdfjs, pixelRatio: () => 2, loaded() {},
    rendered(viewport, nativeViewport, number, total) { frames.push({ viewport, nativeViewport, number, total }); },
    feedback(message) { errors.push(message); },
  });
  return {
    viewer, tasks, frames, errors, elements,
    load(doc, destroyGate, valid) { queued.push({ doc, destroyGate }); return viewer.load(new Uint8Array(), valid); },
    event(id, type = 'click') { root.getElementById(id).dispatchEvent(new Event(type)); },
  };
}

test('viewer navigation, zoom and rotation update the rendered viewport at device resolution', async () => {
  const ctx = viewerFixture(), { doc, renders } = documentFixture();
  assert.equal(await ctx.load(doc), true); await flush();
  assert.equal(ctx.viewer.pageCount, 3);
  assert.equal(ctx.elements.get('pdf-canvas').width, 1200);
  assert.equal(renders[0].viewport.rotation, 90);
  ctx.event('btn-next-page'); await flush();
  assert.equal(ctx.frames.at(-1).number, 2);
  ctx.event('btn-zoom-in'); await flush();
  assert.equal(ctx.frames.at(-1).viewport.scale, 1.25);
  ctx.event('btn-rotate'); await flush();
  assert.equal(ctx.viewer.rotation, 90);
  assert.equal(ctx.frames.at(-1).viewport.rotation, 180);
  ctx.elements.get('input-page-num').value = '99'; ctx.event('input-page-num', 'change'); await flush();
  assert.equal(ctx.viewer.pageNumber, 3);
  ctx.event('btn-prev-page'); await flush();
  assert.equal(ctx.viewer.pageNumber, 2);
  await ctx.viewer.dispose();
});

test('replacing a PDF waits for its previous worker to be destroyed', async () => {
  const ctx = viewerFixture(), destroyGate = deferred();
  await ctx.load(documentFixture().doc, destroyGate); await flush();
  const next = ctx.load(documentFixture(5).doc);
  await flush();
  assert.equal(ctx.tasks[0].destroyed, 1);
  assert.equal(ctx.tasks.length, 1);
  assert.equal(ctx.viewer.hasDocument, false);
  destroyGate.resolve();
  assert.equal(await next, true); await flush();
  assert.equal(ctx.viewer.pageCount, 5);
  await ctx.viewer.dispose();
  assert.equal(ctx.tasks[1].destroyed, 1);
  assert.equal(ctx.viewer.pageCount, 0);
});

test('an older PDF resolving late cannot replace the new document or its page overlays', async () => {
  const ctx = viewerFixture(), delayedPage = deferred();
  const previous = documentFixture(2), current = documentFixture(4);
  previous.doc.getPage = () => delayedPage.promise;
  const oldLoad = ctx.load(previous.doc); await flush();
  assert.equal(ctx.viewer.loading, true);
  await ctx.load(current.doc); await flush();
  delayedPage.resolve(previous.page);
  assert.equal(await oldLoad, false);
  assert.equal(ctx.viewer.pageCount, 4);
  assert.deepEqual(ctx.frames.map(frame => frame.total), [4]);
  assert.deepEqual(ctx.errors, []);
  await ctx.viewer.dispose();
});

test('disposing a rendering document discards queued navigation and releases its task', async () => {
  const ctx = viewerFixture(), renderGate = deferred();
  await ctx.load(documentFixture(3, renderGate).doc); await flush();
  const navigation = ctx.viewer.goPage(2);
  await ctx.viewer.dispose();
  await navigation;
  assert.equal(ctx.tasks[0].destroyed, 1);
  assert.equal(ctx.viewer.hasDocument, false);
  assert.equal(ctx.viewer.pageNumber, 1);
  assert.deepEqual(ctx.frames, []);
});
