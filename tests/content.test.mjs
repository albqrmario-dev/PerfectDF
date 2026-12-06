import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as mupdf from '../perfectdf/web/static/vendor/mupdf/mupdf.js';
import { processPdf } from '../perfectdf/web/static/pdf-engine.js';
const original = readFileSync(new URL('./fixtures/browser.pdf', import.meta.url));
const textSpec = { tipo: 'texto', pagina: 1, texto: 'São Paulo\nTexto selecionável', tamanho: 20, fonte: 'Helvetica-Bold', cor: 'azul', rect: [10, 20, 60, 20] };
function insert(spec, bytes = original, image) { return processPdf({ operation: 'conteudo/inserir', fields: { elemento: JSON.stringify(spec) }, files: [{ bytes }, ...(image ? [{ bytes: image }] : [])] }).bytes; }
function open(bytes, callback) { const doc = mupdf.Document.openDocument(bytes, 'application/pdf').asPDF(); try { callback(doc); } finally { doc.destroy(); } }
function markerPNG() {
  const pix = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, 40, 20], true); pix.clear(0);
  try { const p = pix.getPixels(); p.fill(0); for (let y = 0; y < 20; y++) for (let x = 0; x < 20; x++) p.set(y < 10 ? [255, 0, 0, 255] : [0, 0, 255, 255], (y * 40 + x) * 4); return pix.asPNG().slice(); } finally { pix.destroy(); }
}
test('text preview uses the export layout and exported text remains selectable and styled', () => {
  const preview = processPdf({ operation: 'conteudo/medir-texto', fields: { elemento: JSON.stringify({ ...textSpec, largura: 200 }) }, files: [] }).json;
  assert.deepEqual(preview.linhas, ['São Paulo', 'Texto selecionável']); assert.ok(preview.altura > 40); assert.ok(preview.png.length > 100);
  const output = insert(textSpec);
  open(output, doc => { const page = doc.loadPage(0), structured = page.toStructuredText(); try { assert.match(structured.asText(), /São Paulo/); const chars = []; structured.walk({ onChar(c, origin, font, size, quad, color) { if (font.getName().includes('Bold')) chars.push({ c, size, color }); } }); assert.ok(chars.length); assert.equal(chars[0].size, 20); assert.deepEqual(chars[0].color, [0, 0, 1]); } finally { structured.destroy(); page.destroy(); } });
});
test('text and PNG positions follow cropped and rotated page coordinates', () => {
  for (const rotation of [0, 90, 180, 270]) {
    const source = new mupdf.PDFDocument(), page = source.addPage([0, 0, 400, 300], rotation, {}, 'q 0 1 0 rg 0 0 400 300 re f Q'); source.insertPage(-1, page); page.put('CropBox', [20, 30, 380, 270]);
    const buffer = source.saveToBuffer({ compress: true }); let bytes;
    try { bytes = buffer.asUint8Array().slice(); } finally { buffer.destroy(); page.destroy(); source.destroy(); }
    const imageOutput = insert({ tipo: 'imagem', pagina: 1, rect: [10, 20, 40, 20] }, bytes, markerPNG());
    open(imageOutput, doc => {
      const page = doc.loadPage(0), [x0, y0, x1, y1] = page.getBounds(), pix = page.toPixmap([1, 0, 0, 1, 0, 0], mupdf.ColorSpace.DeviceRGB, false, true);
      try {
        const pixel = (x, y) => { const offset = (Math.floor(y) * pix.getWidth() + Math.floor(x)) * 3; return [...pix.getPixels().slice(offset, offset + 3)]; };
        const w = x1 - x0, h = y1 - y0;
        assert.deepEqual(pixel(w * .15, h * .24), [255, 0, 0]); assert.deepEqual(pixel(w * .15, h * .36), [0, 0, 255]); assert.deepEqual(pixel(w * .45, h * .25), [0, 255, 0]);
      } finally { pix.destroy(); page.destroy(); }
    });
    open(insert({ ...textSpec, texto: 'POSICAO', tamanho: 12, rect: [10, 20, 60, 20] }, bytes), doc => {
      const page = doc.loadPage(0), structured = page.toStructuredText(), bounds = page.getBounds();
      try { const found = page.search('POSICAO'); assert.ok(found.length); const quad = found[0][0]; assert.ok(Math.abs(Math.min(quad[0], quad[2], quad[4], quad[6]) - (bounds[0] + (bounds[2] - bounds[0]) * .1 + 3)) < 1); }
      finally { structured.destroy(); page.destroy(); }
    });
  }
});
test('text wrapping rejects overflow and unsupported characters while validating image input', () => {
  const preview = processPdf({ operation: 'conteudo/medir-texto', fields: { elemento: JSON.stringify({ ...textSpec, texto: 'Uma frase longa precisa quebrar em linhas', largura: 130 }) }, files: [] }).json;
  assert.ok(preview.linhas.length > 2);
  assert.throws(() => insert({ ...textSpec, rect: [10, 99, 60, 1] }), /cabe/);
  assert.throws(() => insert({ ...textSpec, texto: '测试' }), /latinos/);
  assert.throws(() => insert({ tipo: 'imagem', pagina: 1, rect: [10, 10, 30, 20] }, original, original), /PNG/);
  assert.throws(() => insert({ ...textSpec, rect: [-1, 20, 60, 20] }), /Posição/);
});

test('image inspection validates input before browser decoding', () => {
  const png = markerPNG();
  const result = processPdf({ operation: 'conteudo/inspecionar-imagem', files: [{ bytes: png }] }).json;
  assert.deepEqual(result, { largura: 40, altura: 20 });
  assert.throws(() => processPdf({ operation: 'conteudo/inspecionar-imagem', files: [{ bytes: original }] }), /PNG/);
});
