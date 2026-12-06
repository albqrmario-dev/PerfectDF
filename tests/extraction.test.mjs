import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as mupdf from '../perfectdf/web/static/vendor/mupdf/mupdf.js';
import { processPdf, appendOCRLines } from '../perfectdf/web/static/pdf-engine.js';
import { tablePDF, scannedPDF } from './extraction-fixtures.mjs';
import { exportTables } from '../perfectdf/web/static/spreadsheet.js';
const run = (operation, fields = {}, bytes = tablePDF()) => processPdf({ operation, fields, files: [{ bytes, name: 'test.pdf' }] });
test('table extraction detects aligned cells and supports manual columns and area', () => {
  const auto = run('tabelas/extrair').json.tables[0];
  assert.equal(auto.rows[1][0], 'Produto'); assert.equal(auto.rows[1][1], 'Quantidade'); assert.equal(auto.rows[2][2], '35,00');
  const manual = run('tabelas/extrair', { area: '0,25,100,80', colunas: '30,65' }).json.tables[0];
  assert.deepEqual(manual.rows, [['Produto', 'Quantidade', 'Valor'], ['Cafe', '12', '35,00'], ['Cha', '7', '18,50']]);
  assert.throws(() => run('tabelas/extrair', { colunas: '65,30' }), /Divisórias|divisórias/);
  assert.throws(() => run('tabelas/extrair', {}, scannedPDF()), /OCR/);
});
test('embedded extraction recovers native image dimensions instead of rendered page dimensions', () => {
  const result = run('conversao/extrair-imagens', {}, scannedPDF());
  const decoded = spawnSync('python3', ['-c', 'import zipfile,io,sys; z=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())); assert z.testzip() is None; assert len(z.namelist())==1; sys.stdout.buffer.write(z.read(z.namelist()[0]))'], { input: result.bytes });
  assert.equal(decoded.status, 0, decoded.stderr?.toString());
  const image = new mupdf.Image(decoded.stdout);
  try { assert.equal(image.getWidth(), 1200); assert.equal(image.getHeight(), 400); } finally { image.destroy(); }
  assert.throws(() => run('conversao/extrair-imagens'), /Nenhuma imagem/);
});
test('XLSX preserves literal strings including leading zeroes, accents and formula-like values', () => {
  const tables = [{ pagina: 1, rows: [['Código', 'Valor'], ['0012', '35,00'], ['=1+1', 'São Paulo']] }, { pagina: 3, rows: [['Outra aba']] }];
  const result = exportTables(tables, 'xlsx');
  const check = spawnSync('python3', ['-c', 'import zipfile,io,sys,xml.etree.ElementTree as E; z=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())); assert z.testzip() is None; n={"s":"http://schemas.openxmlformats.org/spreadsheetml/2006/main"}; w=E.fromstring(z.read("xl/workbook.xml")); assert len(w.find("s:sheets",n))==2; s=E.fromstring(z.read("xl/worksheets/sheet1.xml")); cells={c.attrib["r"]:c for c in s.findall(".//s:c",n)}; assert cells["A2"].find(".//s:t",n).text=="0012"; assert cells["B3"].find(".//s:t",n).text=="São Paulo"; assert cells["A3"].find(".//s:t",n).text=="=1+1"; assert cells["A3"].attrib["t"]=="inlineStr"; assert not s.findall(".//s:f",n)'], { input: result.bytes });
  assert.equal(check.status, 0, check.stderr?.toString());
  const csv = new TextDecoder().decode(exportTables(tables.slice(0, 1), 'csv').bytes);
  assert.ok(csv.includes('"\'=1+1"'));
});
test('invisible OCR text is searchable without changing rendered pixels, including rotated pages', () => {
  for (const rotation of [0, 90]) {
    const doc = mupdf.Document.openDocument(scannedPDF(), 'application/pdf').asPDF();
    doc.findPage(0).put('Rotate', rotation);
    let page = doc.loadPage(0);
    const before = page.toPixmap([0.3, 0, 0, 0.3, 0, 0], mupdf.ColorSpace.DeviceRGB, false);
    const pixels = before.getPixels().slice(); before.destroy();
    appendOCRLines(doc, page, [{ text: 'São Paulo Cafe', bbox: { x0: 30, y0: 50, x1: 300, y1: 75 } }], 1);
    page.destroy(); page = doc.loadPage(0);
    const after = page.toPixmap([0.3, 0, 0, 0.3, 0, 0], mupdf.ColorSpace.DeviceRGB, false);
    const text = page.toStructuredText();
    try { assert.deepEqual(after.getPixels(), pixels); assert.match(text.asText(), /São Paulo Cafe/); assert.ok(page.search('Cafe').length); }
    finally { text.destroy(); after.destroy(); page.destroy(); doc.destroy(); }
  }
});
