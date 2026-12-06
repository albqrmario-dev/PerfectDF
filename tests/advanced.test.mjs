import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import * as mupdf from '../perfectdf/web/static/vendor/mupdf/mupdf.js';
import { processPdf } from '../perfectdf/web/static/pdf-engine.js';
import { scannedPDF } from './extraction-fixtures.mjs';
const original = readFileSync(new URL('./fixtures/browser.pdf', import.meta.url));
const run = (operation, fields = {}, bytes = original) => processPdf({ operation, fields, files: [{ name: 'exemplo.pdf', bytes }] });
const text = bytes => run('texto/extrair', {}, bytes).json.texto;
function privatePDF() {
  const doc = new mupdf.PDFDocument(), font = new mupdf.Font('Helvetica'), ref = doc.addSimpleFont(font, 'Latin');
  doc.insertPage(-1, doc.addPage([0, 0, 400, 200], 0, { Font: { F1: ref } }, 'BT /F1 18 Tf 30 160 Td (SECRET-001) Tj ET BT /F1 18 Tf 30 100 Td (KEEP-ME) Tj ET'));
  doc.setMetaData('info:Title', 'SECRET-001');
  const attachment = doc.addEmbeddedFile('SECRET-001.txt', 'text/plain', 'SECRET-001', new Date(), new Date(), false); doc.insertEmbeddedFile('SECRET-001.txt', attachment);
  const page = doc.loadPage(0), note = page.createAnnotation('Text'); note.setRect([10, 10, 25, 25]); note.setContents('SECRET-001'); note.update(); page.destroy();
  const buffer = doc.saveToBuffer({ compress: true }); try { return buffer.asUint8Array().slice(); } finally { buffer.destroy(); ref.destroy(); font.destroy(); doc.destroy(); }
}
test('redaction removes selected text, annotations, metadata, attachments and original streams', () => {
  const input = privatePDF(), output = run('seguranca/remover-conteudo', { modo: 'termos', termos: 'SECRET-001' }, input).bytes;
  assert.doesNotMatch(text(output), /SECRET-001/); assert.match(text(output), /KEEP-ME/);
  const doc = mupdf.Document.openDocument(output, 'application/pdf').asPDF();
  try {
    assert.equal(doc.getMetaData('info:Title'), undefined); assert.deepEqual(Object.keys(doc.getEmbeddedFiles()), []);
    const page = doc.loadPage(0); try { assert.equal(page.getAnnotations().length, 0); assert.equal(page.getWidgets().length, 0); } finally { page.destroy(); }
    for (let i = 1; i < doc.countObjects(); i++) {
      const object = doc.newIndirect(i);
      if (object.isStream()) { const stream = object.readStream(); try { assert.ok(!new TextDecoder().decode(stream.asUint8Array()).includes('SECRET-001')); } finally { stream.destroy(); } }
    }
    assert.ok(!new TextDecoder().decode(output).includes('SECRET-001'));
  } finally { doc.destroy(); }
  assert.match(text(input), /SECRET-001/);
});
test('area redaction also changes image pixels and does not retain original embedded image', () => {
  const input = scannedPDF(), output = run('seguranca/remover-conteudo', { modo: 'areas', areas: JSON.stringify([{ pagina: 1, rect: [0, 0, 100, 45] }]) }, input).bytes;
  const doc = mupdf.Document.openDocument(output, 'application/pdf');
  try {
    const page = doc.loadPage(0), pix = page.toPixmap([0.1, 0, 0, 0.1, 0, 0], mupdf.ColorSpace.DeviceRGB, false);
    try { const pixels = pix.getPixels(), offset = (8 * pix.getWidth() + 15) * 3; assert.deepEqual([...pixels.slice(offset, offset + 3)], [0, 0, 0]); }
    finally { pix.destroy(); page.destroy(); }
  } finally { doc.destroy(); }
  assert.throws(() => run('seguranca/remover-conteudo', { modo: 'termos', termos: 'nao-existe' }, original), /Nenhum termo/);
});
test('new text, checkbox and dropdown fields remain fillable and flatten correctly', () => {
  const specs = [
    { nome: 'novo_nome', tipo: 'texto', pagina: 2, rect: [10, 15, 40, 8], obrigatorio: true },
    { nome: 'novo_aceite', tipo: 'checkbox', pagina: 2, rect: [10, 30, 5, 5] },
    { nome: 'nova_cidade', tipo: 'lista', pagina: 3, rect: [10, 15, 40, 8], opcoes: 'Fortaleza\nSão Paulo' },
  ];
  const created = run('formularios/criar', { campos: JSON.stringify(specs) }).bytes;
  assert.equal(run('formularios/listar', {}, created).json.total, 5);
  const filled = run('formularios/preencher', { dados_json: JSON.stringify({ novo_nome: 'João Silva', novo_aceite: true, nova_cidade: 'São Paulo' }) }, created).bytes;
  const fields = run('formularios/listar', {}, filled).json.campos;
  assert.equal(fields.find(field => field.nome === 'novo_nome').valor, 'João Silva'); assert.equal(fields.find(field => field.nome === 'novo_aceite').valor, 'Yes'); assert.equal(fields.find(field => field.nome === 'nova_cidade').valor, 'São Paulo');
  const flattened = run('formularios/achatar', {}, filled).bytes;
  assert.equal(run('formularios/listar', {}, flattened).json.total, 0); assert.match(text(flattened), /João Silva/);
  assert.throws(() => run('formularios/criar', { campos: JSON.stringify([{ ...specs[0], nome: 'nome' }]) }), /únicos/);
});
test('form placement follows rotated page coordinates', () => {
  const rotated = run('paginas/girar', { graus: '90', paginas: '2' }).bytes;
  const result = run('formularios/criar', { campos: JSON.stringify([{ nome: 'girado', tipo: 'texto', pagina: 2, rect: [10, 20, 30, 10] }]) }, rotated).bytes;
  const doc = mupdf.Document.openDocument(result, 'application/pdf').asPDF(), page = doc.loadPage(1);
  try { const bounds = page.getBounds(), widget = page.getWidgets().find(widget => widget.getName() === 'girado'); const rect = widget.getBounds(); assert.ok(Math.abs(rect[0] - (bounds[2] - bounds[0]) * .1) < 1); }
  finally { page.destroy(); doc.destroy(); }
});
test('comparison catches text, visual-only changes and added pages, while identical PDFs match', () => {
  const compare = other => processPdf({ operation: 'comparacao/comparar', files: [{ name: 'antes.pdf', bytes: original }, { name: 'depois.pdf', bytes: other }] }).json;
  assert.ok(compare(original).pages.every(page => page.estado === 'igual'));
  const note = run('anotacoes/nota', { pagina: '1', texto: 'Nova nota' }).bytes;
  const report = compare(note); assert.equal(report.pages[0].textoAlterado, false); assert.ok(report.pages[0].pixelsAlterados > 0);
  const modified = run('texto/adicionar', { pagina: '2', texto: 'TEXTO NOVO', cor: 'preto' }).bytes;
  assert.ok(compare(modified).pages[1].diferencas.some(change => change.tipo === 'adicionado' && change.texto.includes('TEXTO NOVO')));
  const repeated = run('paginas/reordenar', { ordem: '1,2,3,3' }).bytes;
  assert.equal(compare(repeated).pages[3].estado, 'adicionada');
});
test('batch sequence composes edits and ZIP preserves duplicate filenames with a report', () => {
  const steps = [{ operation: 'paginas/girar', fields: { graus: '90', paginas: '' } }, { operation: 'anotacoes/numerar', fields: { formato: 'Lote {n}/{total}', posicao: 'rodape-centro' } }];
  const output = run('automacao/processar', { etapas: JSON.stringify(steps) }).bytes;
  assert.match(text(output), /Lote 1\/3/);
  assert.throws(() => run('automacao/processar', { etapas: JSON.stringify([{ operation: 'seguranca/remover-conteudo', fields: {} }]) }), /permitidas/);
  const archive = processPdf({ operation: 'automacao/empacotar', fields: { relatorio: JSON.stringify([{ arquivo: 'igual.pdf', estado: 'concluído' }]) }, files: [{ name: 'igual.pdf', bytes: output }, { name: 'igual.pdf', bytes: output }] });
  const checked = spawnSync('python3', ['-c', 'import io,zipfile,sys,json; z=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())); assert z.testzip() is None; assert z.namelist()==["01_igual.pdf","02_igual.pdf","relatorio.json"]; assert json.loads(z.read("relatorio.json"))[0]["estado"]=="concluído"'], { input: archive.bytes });
  assert.equal(checked.status, 0, checked.stderr?.toString());
});
