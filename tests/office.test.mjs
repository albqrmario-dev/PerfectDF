import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import * as mupdf from '../perfectdf/web/static/vendor/mupdf/mupdf.js';
import { processPdf } from '../perfectdf/web/static/pdf-engine.js';
import { tablePDF, scannedPDF } from './extraction-fixtures.mjs';
const pdf = readFileSync(new URL('./fixtures/browser.pdf', import.meta.url));
const run = (fields = {}, bytes = pdf) => processPdf({ operation: 'conversao/pdf-docx', fields, files: [{ bytes }] });
function inspect(bytes, script) {
  const result = spawnSync('python3', ['-c', 'import io,sys,zipfile,xml.etree.ElementTree as E; z=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())); assert z.testzip() is None; ns={"w":"http://schemas.openxmlformats.org/wordprocessingml/2006/main"}; root=E.fromstring(z.read("word/document.xml")); ' + script], { input: bytes });
  assert.equal(result.status, 0, result.stderr?.toString());
}
test('editable DOCX contains selected text in requested order and separate page sections', () => {
  const result = run({ paginas: '3,1' }); // selected pages are resolved by the PDF engine
  inspect(result.bytes, 's="".join(root.itertext()); assert s.index("Pagina 3")<s.index("Pagina 1"); assert "Pagina 2" not in s; assert len(root.findall(".//w:sectPr",ns))==2');
  assert.match(result.mimeType, /wordprocessingml/);
});
test('simple aligned PDF tables become actual DOCX tables without duplicated headers', () => {
  const result = run({ tabelas: 'true' }, tablePDF());
  inspect(result.bytes, 't=root.findall(".//w:tbl",ns); assert len(t)==1; rows=t[0].findall("w:tr",ns); assert len(rows)==3; assert "Cafe" in "".join(rows[1].itertext()); assert "".join(root.itertext()).count("Produto")==1; assert "São Paulo" in "".join(root.itertext())');
});
test('DOCX visual mode includes PNG pages and rejects scanned PDFs in editable mode until OCR', () => {
  assert.throws(() => run({}, scannedPDF()), /OCR/);
  const result = run({ modo: 'visual' }, scannedPDF());
  inspect(result.bytes, 'assert "word/media/imagem_1.png" in z.namelist(); assert len(root.findall(".//w:drawing",ns))==1; assert not root.findall(".//w:t",ns)');
});
test('native PDFs with images retain editable text and embedded images', () => {
  const doc = mupdf.Document.openDocument(scannedPDF(), 'application/pdf').asPDF();
  const page = doc.loadPage(0), object = page.getObject(), resources = object.get('Resources');
  const font = new mupdf.Font('Helvetica'), ref = doc.addSimpleFont(font, 'Latin'); resources.put('Font', { F1: ref });
  const content = object.get('Contents'); object.put('Contents', [content, doc.addStream('BT /F1 18 Tf 30 40 Td (Texto editavel) Tj ET', {})]);
  const buffer = doc.saveToBuffer({ compress: true });
  try {
    const result = run({}, buffer.asUint8Array().slice());
    inspect(result.bytes, 'assert "Texto editavel" in "".join(root.itertext()); assert any(n.startswith("word/media/") for n in z.namelist())');
  } finally { buffer.destroy(); ref.destroy(); font.destroy(); page.destroy(); doc.destroy(); }
});

test('Office validation accepts genuine packages and rejects wrong formats and corrupt archives', async () => {
  const { validateOfficePackage } = await import('../perfectdf/web/static/office-package.js');
  for (const [name, extension] of [['office-documento.docx', 'docx'], ['office-planilha.xlsx', 'xlsx'], ['office-apresentacao.pptx', 'pptx']]) {
    const data = readFileSync(new URL(`./fixtures/${name}`, import.meta.url));
    assert.doesNotThrow(() => validateOfficePackage(data, extension));
    assert.throws(() => validateOfficePackage(data, extension === 'xlsx' ? 'docx' : 'xlsx'), /inválido/);
    assert.throws(() => validateOfficePackage(data.subarray(0, data.length - 30), extension), /inválido/);
  }
  assert.throws(() => validateOfficePackage(pdf, 'docx'), /inválido/);
});

test('OCR text exports as editable DOCX without duplicating the scanned page background', async () => {
  const { appendOCRLines } = await import('../perfectdf/web/static/pdf-engine.js');
  const doc = mupdf.Document.openDocument(scannedPDF(), 'application/pdf').asPDF(), page = doc.loadPage(0);
  appendOCRLines(doc, page, [{ text: 'São Paulo Cafe', bbox: { x0: 30, y0: 50, x1: 300, y1: 75 } }], 1);
  const buffer = doc.saveToBuffer({ compress: true });
  try {
    const result = run({}, buffer.asUint8Array().slice());
    inspect(result.bytes, 'assert "São Paulo Cafe" in "".join(root.itertext()); assert not any(n.startswith("word/media/") for n in z.namelist())');
    assert.ok(result.warnings.some(warning => warning.includes('fundo')));
  } finally { buffer.destroy(); page.destroy(); doc.destroy(); }
});
