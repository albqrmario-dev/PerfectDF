import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as mupdf from '../perfectdf/web/static/vendor/mupdf/mupdf.js';
import { processPdf } from '../perfectdf/web/static/pdf-engine.js';
import { splitPlan } from '../perfectdf/web/static/split-plan.js';
const fixture = readFileSync(new URL('./fixtures/browser.pdf', import.meta.url));
const run = (operation, fields = {}, bytes = fixture) => processPdf({ operation, fields, files: [{ name: 'original.pdf', bytes }] });
const inspect = (bytes, callback) => { const doc = mupdf.Document.openDocument(bytes, 'application/pdf').asPDF(); try { return callback(doc); } finally { doc.destroy(); } };
function layoutFixture() {
  const doc = new mupdf.PDFDocument(), font = new mupdf.Font('Helvetica'), resources = { Font: { F: doc.addSimpleFont(font, 'Latin') } };
  for (const rotation of [0, 90, 180, 270]) {
    const page = doc.addPage([0, 0, 400, 300], rotation, resources, 'q 0 1 0 rg 0 0 400 300 re f 1 0 0 rg 20 30 180 240 re f 0 0 1 rg 200 30 180 240 re f Q BT /F 16 Tf 60 130 Td (DENTRO) Tj ET');
    doc.insertPage(-1, page); page.put('CropBox', [20, 30, 380, 270]); page.put('UserUnit', 2); page.destroy();
  }
  const p = doc.loadPage(0), link = p.createLink([100, 150, 200, 200], 'https://example.org/'); link.destroy(); p.destroy();
  const buffer = doc.saveToBuffer({ compress: true });
  try { return buffer.asUint8Array().slice(); } finally { buffer.destroy(); font.destroy(); doc.destroy(); }
}
const near = (actual, expected, tolerance = .02) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`);
function unzip(bytes) { const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), result = new Map(); let offset = 0; while (view.getUint32(offset, true) === 0x04034b50) { const size = view.getUint32(offset + 18, true), names = view.getUint16(offset + 26, true), extra = view.getUint16(offset + 28, true); const start = offset + 30 + names + extra; result.set(new TextDecoder().decode(bytes.slice(offset + 30, offset + 30 + names)), bytes.slice(start, start + size)); offset = start + size; } return result; }

test('split plans support fixed sizes, individual pages and ordered custom groups with bounded validation', () => {
  assert.deepEqual(splitPlan(5, { tamanho: '2' }), [[0, 1], [2, 3], [4]]);
  assert.deepEqual(splitPlan(3, { modo: 'paginas' }), [[0], [1], [2]]);
  assert.deepEqual(splitPlan(6, { modo: 'intervalos', grupos: '3,1-2; 4–6\n2' }), [[2, 0, 1], [3, 4, 5], [1]]);
  for (const fields of [{ tamanho: '0' }, { modo: 'intervalos', grupos: '1;' }, { modo: 'intervalos', grupos: '1,1' }, { modo: 'intervalos', grupos: '1-8' }]) assert.throws(() => splitPlan(6, fields));
  assert.throws(() => splitPlan(201, { modo: 'paginas' }), /200 arquivos/);
});
test('split ZIP matches individual previews, retains form fields and indexes the original page order', () => {
  const fields = { modo: 'intervalos', grupos: '3,1; 2' }, zip = run('paginas/dividir', { ...fields, zip: 'true' }), entries = unzip(zip.bytes);
  assert.equal(zip.mimeType, 'application/zip'); assert.equal(entries.size, 3);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(entries.get('indice.json'))), [{ arquivo: 'parte_001.pdf', paginas: [3, 1] }, { arquivo: 'parte_002.pdf', paginas: [2] }]);
  for (const part of [1, 2]) {
    const preview = run('paginas/dividir', { ...fields, parte: String(part) }); const exported = entries.get(`parte_00${part}.pdf`);
    assert.equal(run('texto/extrair', {}, preview.bytes).json.texto, run('texto/extrair', {}, exported).json.texto);
    inspect(preview.bytes, a => inspect(exported, b => { for (let i = 0; i < a.countPages(); i++) { const p = a.loadPage(i), q = b.loadPage(i), x = p.toPixmap([.5, 0, 0, .5, 0, 0], mupdf.ColorSpace.DeviceRGB, false, true), y = q.toPixmap([.5, 0, 0, .5, 0, 0], mupdf.ColorSpace.DeviceRGB, false, true); try { assert.deepEqual(x.getPixels(), y.getPixels()); } finally { x.destroy(); y.destroy(); p.destroy(); q.destroy(); } } }));
    assert.equal(run('inspecionar', {}, preview.bytes).json.total_paginas, part === 1 ? 2 : 1);
  }
  const sourceFields = run('formularios/listar').json.campos;
  const exportedFields = [...entries].filter(([name]) => name.endsWith('.pdf')).flatMap(([, bytes]) => run('formularios/listar', {}, bytes).json.campos);
  assert.deepEqual(exportedFields.map(f => f.nome).sort(), sourceFields.map(f => f.nome).sort());
  assert.throws(() => run('paginas/dividir', { ...fields, parte: '3' }), /parte válida/);
});
test('crop maps percentages through rotation, CropBox and UserUnit without altering source content', () => {
  const source = layoutFixture(), result = run('paginas/recortar', { area: '[10,20,60,50]', paginas: '1-4' }, source).bytes;
  inspect(source, before => inspect(result, after => {
    for (let i = 0; i < 4; i++) {
      const p = before.loadPage(i), q = after.loadPage(i);
      try { const a = p.getBounds(), b = q.getBounds(); near(b[2] - b[0], (a[2] - a[0]) * .6); near(b[3] - b[1], (a[3] - a[1]) * .5); assert.equal(q.getObject().get('Rotate').asNumber(), p.getObject().get('Rotate').asNumber()); const old = p.getObject().get('Contents').readStream(), current = q.getObject().get('Contents').readStream(); try { assert.deepEqual(current.asUint8Array(), old.asUint8Array()); } finally { old.destroy(); current.destroy(); } }
      finally { p.destroy(); q.destroy(); }
    }
  }));
  assert.throws(() => run('paginas/recortar', { area: '[99,0,20,80]' }, source), /dentro/);
  assert.throws(() => run('paginas/recortar', { area: '[0,0,0.1,0.1]' }, source), /18 pontos/);
});
test('resize fits editable text and link rectangles on rotated cropped pages and clips hidden content', () => {
  const source = layoutFixture(), result = run('paginas/redimensionar', { papel: 'personalizado', largura: '254', altura: '317.5', margem: '25.4' }, source).bytes;
  inspect(source, before => inspect(result, after => {
    for (let i = 0; i < 4; i++) {
      const p = before.loadPage(i), q = after.loadPage(i), a = p.getBounds(), b = q.getBounds(), scale = Math.min(576 / a[2], 756 / a[3]), dx = (720 - a[2] * scale) / 2, dy = (900 - a[3] * scale) / 2;
      try {
        near(b[2], 720); near(b[3], 900); assert.equal(q.getObject().get('Rotate').asNumber(), i * 90); assert.equal(q.getObject().get('UserUnit').asNumber(), 1);
        const qa = p.search('DENTRO')[0][0], qb = q.search('DENTRO')[0][0]; qa.forEach((v, n) => near(qb[n], v * scale + (n % 2 ? dy : dx)));
        if (i === 0) { const old = p.getLinks(), links = q.getLinks(); assert.equal(links[0].getURI(), 'https://example.org/'); links[0].getBounds().forEach((v, n) => near(v, old[0].getBounds()[n] * scale + (n % 2 ? dy : dx))); [...old, ...links].forEach(link => link.destroy()); }
        const pix = q.toPixmap([1, 0, 0, 1, 0, 0], mupdf.ColorSpace.DeviceRGB, false, true);
        try { const data = pix.getPixels(), pixel = (x, y) => [...data.slice((Math.floor(y) * 720 + Math.floor(x)) * 3, (Math.floor(y) * 720 + Math.floor(x)) * 3 + 3)]; assert.deepEqual(pixel(3, 3), [255, 255, 255]); for (const [x, y] of [[.1, .1], [.8, .8]]) { const rgb = pixel(dx + a[2] * scale * x, dy + a[3] * scale * y); assert.ok(rgb[0] > 200 || rgb[2] > 200); assert.ok(rgb[1] < 20); } } finally { pix.destroy(); }
      } finally { p.destroy(); q.destroy(); }
    }
  }));
});
test('resize preserves interactive fields, annotations and destination coordinates on selected pages only', () => {
  let source = run('formularios/criar', { campos: JSON.stringify([{ nome: 'nome_layout', tipo: 'texto', pagina: 2, rect: [10, 10, 50, 10] }]) }, layoutFixture()).bytes;
  const doc = mupdf.Document.openDocument(source, 'application/pdf').asPDF(), p = doc.loadPage(1), annotation = p.createAnnotation('Highlight'); annotation.setQuadPoints([[20, 50, 100, 50, 20, 80, 100, 80]]); annotation.setColor([1, 1, 0]); annotation.update();
  const link = doc.loadPage(0).createLink([10, 10, 30, 30], '#page=2'); const dest = [doc.findPage(1), 'XYZ', 100, 200, 1]; link.getBounds(); doc.findPage(0).get('Annots', 1).put('Dest', dest); // page 0 already has the external link
  const b = doc.saveToBuffer({ compress: true }); source = b.asUint8Array().slice(); b.destroy(); annotation.destroy(); link.destroy(); p.destroy(); doc.destroy();
  const fields = { papel: 'a4', paginas: '2', margem: '10' }, output = run('paginas/redimensionar', fields, source).bytes;
  const filled = run('formularios/preencher', { dados_json: JSON.stringify({ nome_layout: 'Ana' }) }, output).bytes;
  assert.equal(run('formularios/listar', {}, filled).json.campos.find(f => f.nome === 'nome_layout').valor, 'Ana');
  inspect(source, before => inspect(output, after => {
    const a = before.loadPage(0), c = after.loadPage(0); assert.deepEqual(a.getBounds(), c.getBounds()); a.destroy(); c.destroy();
    const p = before.loadPage(1), q = after.loadPage(1), bounds = p.getBounds(), scale = Math.min((210 - 20) * 72 / 25.4 / bounds[2], (297 - 20) * 72 / 25.4 / bounds[3]);
    try { const r1 = p.getWidgets()[0].getBounds(), r2 = q.getWidgets()[0].getBounds(); near(r2[2] - r2[0], (r1[2] - r1[0]) * scale); assert.equal(q.getAnnotations()[0].getType(), 'Highlight'); const previous = before.findPage(0).get('Annots', 1, 'Dest'), next = after.findPage(0).get('Annots', 1, 'Dest'); assert.notEqual(next.get(2).asNumber(), previous.get(2).asNumber()); } finally { p.destroy(); q.destroy(); }
  }));
  assert.throws(() => run('paginas/redimensionar', { margem: '150' }, source), /margem/);
});

test('resize keeps fully cropped annotations hidden and clips partial appearances to the visible area', () => {
  const doc = new mupdf.PDFDocument(), object = doc.addPage([0, 0, 400, 300], 0, {}, ''), pageIndex = doc.insertPage(-1, object); object.put('CropBox', [100, 100, 300, 250]);
  const page = doc.loadPage(0);
  for (const rect of [[-20, 40, 20, 80], [-70, 80, -30, 110]]) {
    const annotation = page.createAnnotation('Square'); annotation.setRect(rect); annotation.setColor([1, 0, 0]); annotation.setInteriorColor([1, 0, 0]); annotation.setBorderWidth(0); annotation.update(); annotation.destroy();
  }
  const buffer = doc.saveToBuffer({ compress: true }); const source = buffer.asUint8Array().slice(); buffer.destroy(); page.destroy(); object.destroy(); doc.destroy();
  const output = run('paginas/redimensionar', { papel: 'personalizado', largura: '254', altura: '254', margem: '25.4' }, source).bytes;
  inspect(output, doc => {
    const p = doc.loadPage(0), pix = p.toPixmap([1, 0, 0, 1, 0, 0], mupdf.ColorSpace.DeviceRGB, false, true);
    try {
      const scale = 576 / 200, offsetY = (720 - 150 * scale) / 2, pixels = pix.getPixels();
      const pixel = (x, y) => [...pixels.slice((Math.floor(y) * 720 + Math.floor(x)) * 3, (Math.floor(y) * 720 + Math.floor(x)) * 3 + 3)];
      assert.deepEqual(pixel(50, offsetY + 60 * scale), [255, 255, 255]);
      assert.deepEqual(pixel(90, offsetY + 60 * scale), [255, 0, 0]);
      assert.deepEqual(pixel(0, offsetY + 95 * scale), [255, 255, 255]);
      assert.ok(p.getAnnotations()[1].getObject().get('F').asNumber() & 2);
    } finally { pix.destroy(); p.destroy(); }
  });
});
