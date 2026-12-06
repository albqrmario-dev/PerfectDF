import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as mupdf from '../perfectdf/web/static/vendor/mupdf/mupdf.js';
import { processPdf } from '../perfectdf/web/static/pdf-engine.js';
const original = readFileSync(new URL('./fixtures/browser.pdf', import.meta.url));
const file = (name = 'base.pdf', bytes = original) => ({ name, bytes });
const organize = (organization, files = [file()]) => processPdf({ operation: 'paginas/organizar', fields: { organizacao: JSON.stringify(organization) }, files }).bytes;
function inspect(bytes, callback) { const doc = mupdf.Document.openDocument(bytes, 'application/pdf').asPDF(); try { callback(doc); } finally { doc.destroy(); } }
function pageText(doc, index) { const page = doc.loadPage(index), text = page.toStructuredText(); try { return text.asText(); } finally { text.destroy(); page.destroy(); } }
test('organization inserts blank and imported PDF pages in explicit sequence', () => {
  const result = organize([{ arquivo: 0, pagina: 3 }, { branco: [612, 792] }, { arquivo: 1, pagina: 1 }, { arquivo: 0, pagina: 2 }], [file(), file('adicional.pdf')]);
  inspect(result, doc => {
    assert.equal(doc.countPages(), 4); assert.match(pageText(doc, 0), /Pagina 3/); assert.equal(pageText(doc, 1), ''); assert.match(pageText(doc, 2), /Pagina 1/); assert.match(pageText(doc, 3), /Pagina 2/);
    const page = doc.loadPage(1); try { assert.deepEqual(page.getBounds(), [0, 0, 612, 792]); } finally { page.destroy(); }
    assert.ok(doc.loadPage(2).getAnnotations().some(note => note.getContents() === 'Nota original'));
  });
});
test('duplicated pages have independent rotations and independent fillable fields', () => {
  const output = organize([{ arquivo: 0, pagina: 1 }, { arquivo: 0, pagina: 1, giro: 90 }, { arquivo: 0, pagina: 2 }]);
  inspect(output, doc => { assert.notEqual(doc.findPage(0).asIndirect(), doc.findPage(1).asIndirect()); assert.equal(doc.findPage(0).getInheritable('Rotate').asNumber(), 0); assert.equal(doc.findPage(1).getInheritable('Rotate').asNumber(), 90); });
  const filled = processPdf({ operation: 'formularios/preencher', fields: { dados_json: JSON.stringify({ nome: 'Original', nome_copia2: 'Cópia', aceito_copia2: true }) }, files: [file('organizado.pdf', output)] }).bytes;
  const fields = processPdf({ operation: 'formularios/listar', files: [file('organizado.pdf', filled)] }).json.campos;
  assert.equal(fields.find(field => field.nome === 'nome').valor, 'Original'); assert.equal(fields.find(field => field.nome === 'nome_copia2').valor, 'Cópia'); assert.equal(fields.find(field => field.nome === 'aceito_copia2').valor, 'Yes'); assert.equal(fields.find(field => field.nome === 'aceito').valor, 'Off');
});
test('inserted forms remain independent across source files', () => {
  const output = organize([{ arquivo: 0, pagina: 1 }, { arquivo: 1, pagina: 1 }], [file(), file('segundo.pdf')]);
  const filled = processPdf({ operation: 'formularios/preencher', fields: { dados_json: JSON.stringify({ arquivo1_nome: 'Primeiro', arquivo2_nome: 'Segundo' }) }, files: [file('organizado.pdf', output)] }).bytes;
  const fields = processPdf({ operation: 'formularios/listar', files: [file('organizado.pdf', filled)] }).json.campos;
  assert.equal(fields.find(field => field.nome === 'arquivo1_nome').valor, 'Primeiro'); assert.equal(fields.find(field => field.nome === 'arquivo2_nome').valor, 'Segundo');
});
test('blank rotations and range validation reject invalid operations without changing input', () => {
  inspect(organize([{ branco: [612, 792], giro: 90 }]), doc => { const page = doc.loadPage(0); try { assert.deepEqual(page.getBounds(), [0, 0, 792, 612]); } finally { page.destroy(); } });
  for (const entries of [[], [{ arquivo: 1, pagina: 1 }], [{ arquivo: 0, pagina: 4 }], [{ branco: [-1, 100] }], [{ arquivo: 0, pagina: 1, giro: 45 }]]) assert.throws(() => organize(entries));
  inspect(original, doc => assert.equal(doc.countPages(), 3));
});

test('keeping only selected pages removes form references from discarded pages', () => {
  const output = organize([{ arquivo: 0, pagina: 3 }]);
  inspect(output, doc => { assert.equal(doc.countPages(), 1); assert.equal(doc.getTrailer().get('Root', 'AcroForm', 'Fields').length, 0); });
});
