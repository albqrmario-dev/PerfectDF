import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as mupdf from '../perfectdf/web/static/vendor/mupdf/mupdf.js';
import { processPdf } from '../perfectdf/web/static/pdf-engine.js';

import { compressionFixture } from './compression-fixtures.mjs';

const compress = (bytes, fields = {}) => processPdf({ operation: 'compressao/comprimir', fields: { nivel: 'medio', imagens: 'true', qualidade: '60', resolucao: '1200', ...fields }, files: [{ name: 'fotos.pdf', bytes }] }).bytes;
function inspect(bytes, callback) { const doc = mupdf.Document.openDocument(bytes, 'application/pdf').asPDF(); try { callback(doc); } finally { doc.destroy(); } }

test('image compression reduces shared image streams without rasterizing text or flipping colors', () => {
  const original = compressionFixture(), result = compress(original);
  assert.ok(result.length < original.length * .5);
  inspect(result, doc => {
    assert.equal(doc.countPages(), 2);
    for (let i = 0; i < 2; i++) {
      const page = doc.loadPage(i), text = page.toStructuredText();
      try {
        assert.match(text.asText(), /Texto preservado/);
        const ref = page.getObject().get('Resources', 'XObject', 'Photo'); assert.equal(ref.get('Width').asNumber(), 1200); assert.equal(ref.get('Height').asNumber(), 600); assert.equal(ref.get('Filter').asName(), 'DCTDecode');
        const pix = page.toPixmap([1, 0, 0, 1, 0, 0], mupdf.ColorSpace.DeviceRGB, false, true);
        try { const p = pix.getPixels(), at = (x, y) => [...p.slice((y * 600 + x) * 3, (y * 600 + x) * 3 + 3)]; assert.ok(at(100, 100)[0] > 150); assert.ok(at(500, 100)[2] > 150); assert.deepEqual(at(300, 350), [0, 255, 0]); } finally { pix.destroy(); }
      } finally { text.destroy(); page.destroy(); }
    }
  });
});
test('transparent images and their masks are preserved byte for byte', () => {
  const source = compressionFixture({ alpha: true }), result = compress(source);
  let original;
  inspect(source, doc => { const ref = doc.findPage(0).get('Resources', 'XObject', 'Photo'), buffer = ref.readRawStream(); try { original = buffer.asUint8Array().slice(); } finally { buffer.destroy(); } });
  inspect(result, doc => { const ref = doc.findPage(0).get('Resources', 'XObject', 'Photo'), buffer = ref.readRawStream(); try { assert.deepEqual(buffer.asUint8Array(), original); assert.equal(ref.get('Width').asNumber(), 1800); assert.ok(!ref.get('SMask').isNull()); } finally { buffer.destroy(); } });
});
test('compression options validate limits and preserve resolution when requested', () => {
  const source = compressionFixture();
  for (const fields of [{ qualidade: '0' }, { qualidade: '101' }, { qualidade: 'NaN' }, { resolucao: '100' }]) assert.throws(() => compress(source, fields), /qualidade|resolução/);
  inspect(compress(source, { resolucao: '0' }), doc => assert.equal(doc.findPage(0).get('Resources', 'XObject', 'Photo', 'Width').asNumber(), 1800));
  const once = compress(source, { qualidade: '20' }); assert.ok(compress(once, { qualidade: '95' }).length <= once.length);
});

test('compressing images preserves editable form values, annotations and page geometry', () => {
  const source = compressionFixture();
  const created = processPdf({ operation: 'formularios/criar', fields: { campos: JSON.stringify([{ nome: 'cliente', tipo: 'texto', pagina: 1, rect: [10, 80, 40, 10] }]) }, files: [{ bytes: source }] }).bytes;
  const filled = processPdf({ operation: 'formularios/preencher', fields: { dados_json: JSON.stringify({ cliente: 'Maria' }) }, files: [{ bytes: created }] }).bytes;
  const doc = mupdf.Document.openDocument(filled, 'application/pdf').asPDF(), page = doc.loadPage(1), note = page.createAnnotation('Text');
  note.setRect([20, 20, 40, 40]); note.setContents('Nota mantida'); note.update();
  doc.findPage(1).put('Rotate', 90); doc.findPage(1).put('CropBox', [10, 10, 580, 380]);
  const buffer = doc.saveToBuffer({ compress: true }); let bytes;
  try { bytes = buffer.asUint8Array().slice(); } finally { buffer.destroy(); note.destroy(); page.destroy(); doc.destroy(); }
  const result = compress(bytes);
  assert.ok(result.length < bytes.length / 2);
  assert.equal(processPdf({ operation: 'formularios/listar', fields: {}, files: [{ bytes: result }] }).json.campos[0].valor, 'Maria');
  const refilled = processPdf({ operation: 'formularios/preencher', fields: { dados_json: JSON.stringify({ cliente: 'Ana' }) }, files: [{ bytes: result }] }).bytes;
  assert.equal(processPdf({ operation: 'formularios/listar', fields: {}, files: [{ bytes: refilled }] }).json.campos[0].valor, 'Ana');
  inspect(result, doc => { const page = doc.loadPage(1); try { assert.deepEqual(page.getBounds(), [0, 0, 370, 570]); assert.equal(page.getAnnotations()[0].getContents(), 'Nota mantida'); } finally { page.destroy(); } });
});
