import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import * as mupdf from '../perfectdf/web/static/vendor/mupdf/mupdf.js';
import { processPdf } from '../perfectdf/web/static/pdf-engine.js';
import { zipFiles } from '../perfectdf/web/static/zip.js';
const source = readFileSync(new URL('./fixtures/browser.pdf', import.meta.url));
const run = fields => processPdf({ operation: 'conversao/exportar', fields, files: [{ name: 'documento.pdf', bytes: source }] });
function unzip(bytes) {
  const result = spawnSync('python3', ['-c', 'import sys,io,zipfile,json,base64; z=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())); assert z.testzip() is None; print(json.dumps({n:base64.b64encode(z.read(n)).decode() for n in z.namelist()}))'], { input: bytes, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return Object.entries(JSON.parse(result.stdout)).map(([name, bytes]) => ({ name, bytes: Buffer.from(bytes, 'base64') }));
}
test('ZIP is readable by Python zipfile with valid CRCs and UTF-8 names', () => {
  const entries = unzip(zipFiles([{ name: 'página.txt', bytes: new TextEncoder().encode('ação') }]));
  assert.equal(entries[0].name, 'página.txt'); assert.equal(entries[0].bytes.toString(), 'ação');
});
test('PDF exports selected pages in requested order as valid PNG and JPG in ZIP', () => {
  for (const formato of ['png', 'jpg']) {
    const progress = [];
    const result = processPdf({ operation: 'conversao/exportar', fields: { formato, paginas: '3,1', dpi: 72, qualidade: 80 }, files: [{ bytes: source }] }, value => progress.push(value));
    assert.equal(result.mimeType, 'application/zip');
    const entries = unzip(result.bytes); assert.equal(entries.length, 2);
    assert.match(entries[0].name, /^pagina_003/); assert.match(entries[1].name, /^pagina_001/);
    for (const entry of entries) {
      const image = new mupdf.Image(entry.bytes);
      try { assert.ok(image.getWidth() > 0); assert.ok(image.getHeight() > 0); } finally { image.destroy(); }
    }
    assert.deepEqual(progress.at(-1), { completed: 2, total: 2 });
  }
});
test('TXT exports actual text with selected page separators', () => {
  const result = run({ formato: 'txt', paginas: '2' });
  const text = new TextDecoder().decode(result.bytes);
  assert.match(text, /Página 2/); assert.doesNotMatch(text, /Página 1/);
  const doc = mupdf.Document.openDocument(source, 'application/pdf'), page = doc.loadPage(1), structured = page.toStructuredText();
  try { assert.ok(text.includes(structured.asText())); }
  finally { structured.destroy(); page.destroy(); doc.destroy(); }
});
test('images create proportional pages in chosen order and paper size', () => {
  const png = unzip(run({ formato: 'png', paginas: '1', dpi: 72 }).bytes)[0].bytes;
  const files = [{ name: 'a.png', bytes: png }, { name: 'b.png', bytes: png }];
  const result = processPdf({ operation: 'conversao/imagens-pdf', fields: { papel: 'carta', orientacao: 'paisagem', margem: 30 }, files });
  const doc = mupdf.Document.openDocument(result.bytes, 'application/pdf');
  try {
    assert.equal(doc.countPages(), 2);
    const page = doc.loadPage(0);
    try {
      assert.deepEqual(page.getBounds(), [0, 0, 792, 612]);
      const pix = page.toPixmap([0.2, 0, 0, 0.2, 0, 0], mupdf.ColorSpace.DeviceRGB, false);
      try { assert.ok(pix.asPNG().length > 100); } finally { pix.destroy(); }
    } finally { page.destroy(); }
  } finally { doc.destroy(); }
});
test('conversion rejects invalid ranges, sizes, settings and disguised images', () => {
  assert.throws(() => run({ formato: 'png', paginas: '99' }), /entre 1 e/);
  assert.throws(() => run({ formato: 'png', dpi: 601 }), /DPI/);
  assert.throws(() => run({ formato: 'jpg', qualidade: 0 }), /Qualidade/);
  assert.throws(() => processPdf({ operation: 'conversao/imagens-pdf', fields: { papel: 'a4', orientacao: 'retrato', margem: 10 }, files: [{ name: 'fake.png', bytes: source }] }), /Imagem inválida/);
});
test('image PDF preserves image order, margins and proportions', () => {
  const solid = color => {
    const pix = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, 20, 10], false);
    try { const pixels = pix.getPixels(); for (let i = 0; i < pixels.length; i += 3) pixels.set(color, i); return pix.asPNG().slice(); }
    finally { pix.destroy(); }
  };
  const result = processPdf({ operation: 'conversao/imagens-pdf', fields: { papel: 'imagem', orientacao: 'retrato', margem: 5 }, files: [
    { name: 'red.png', bytes: solid([255, 0, 0]) }, { name: 'blue.png', bytes: solid([0, 0, 255]) },
  ] });
  const doc = mupdf.Document.openDocument(result.bytes, 'application/pdf');
  try {
    for (const [index, color] of [[0, [255, 0, 0]], [1, [0, 0, 255]]]) {
      const page = doc.loadPage(index);
      try {
        assert.deepEqual(page.getBounds(), [0, 0, 30, 20]);
        const pix = page.toPixmap([1, 0, 0, 1, 0, 0], mupdf.ColorSpace.DeviceRGB, false);
        try {
          const bytes = pix.getPixels();
          assert.deepEqual(Array.from(bytes.slice((10 * 30 + 15) * 3, (10 * 30 + 15) * 3 + 3)), color);
          assert.deepEqual(Array.from(bytes.slice(0, 3)), [255, 255, 255]);
        } finally { pix.destroy(); }
      } finally { page.destroy(); }
    }
  } finally { doc.destroy(); }
});
