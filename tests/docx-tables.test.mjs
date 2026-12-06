import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { processPdf } from '../perfectdf/web/static/pdf-engine.js';
import { complexTablePDF } from './docx-table-fixtures.mjs';
const run = options => processPdf({ operation: 'conversao/pdf-docx', fields: { tabelas: 'true' }, files: [{ bytes: complexTablePDF(options) }] });
function inspect(bytes, script) { const p = spawnSync('python3', ['-c', 'import io,sys,zipfile,xml.etree.ElementTree as E; z=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())); ns={"w":"http://schemas.openxmlformats.org/wordprocessingml/2006/main"}; root=E.fromstring(z.read("word/document.xml")); text=lambda e: "".join(e.itertext()); tables=root.findall(".//w:tbl",ns); ' + script], { input: bytes }); assert.equal(p.status, 0, p.stderr.toString()); }
for (const filledRules of [false, true, 'batched']) test(`ruled DOCX tables preserve rows, unequal widths, empty cells, multiline text and merges (${filledRules === 'batched' ? 'batched' : filledRules ? 'filled' : 'stroked'} rules)`, () => {
  const result = run({ filledRules });
  inspect(result.bytes, `assert len(tables)==2, len(tables)
t=tables[0]; rows=t.findall('w:tr',ns); assert len(rows)==3
cells=[r.findall('w:tc',ns) for r in rows]; assert [len(c) for c in cells]==[3,3,3]
assert text(cells[1][0])=='Produto com textoem duas linhas'; assert len(cells[1][0].findall('w:p',ns))==2
assert text(cells[1][1])=='2'; assert text(cells[1][2])=='12,50'; assert text(cells[2][1])==''; assert text(cells[2][2])=='5,00'
widths=[int(e.attrib['{'+ns['w']+'}w']) for e in t.findall('w:tblGrid/w:gridCol',ns)]; assert widths[0]>widths[2]>widths[1]
assert t.find('w:tblPr/w:tblLayout',ns).attrib['{'+ns['w']+'}type']=='fixed'
assert tables[1].find('.//w:gridSpan',ns).attrib['{'+ns['w']+'}val']=='2'
assert len(tables[1].findall('.//w:vMerge',ns))==2
alltext=text(root)
for s in ['Descricao','Qtd','Valor','Produto com texto','em duas linhas','Servico','Nota lateral','Resumo independente','Resumo mesclado','Grupo unico','Primeiro','Segundo','Rodape preservado']: assert alltext.count(s)==1, (s,alltext)
assert 'Nota lateral' not in text(tables[0])
assert cells[0][0].find('.//w:b',ns) is not None
assert cells[0][0].find('.//w:rFonts',ns).attrib['{'+ns['w']+'}ascii']=='Arial'`);
});
test('separate borderless tables keep distinct grids, right-aligned values and surrounding paragraphs', () => {
  inspect(run({ borderless: true }).bytes, `assert len(tables)==2, len(tables)
assert [len(t.findall('w:tblGrid/w:gridCol',ns)) for t in tables]==[2,3]
assert [len(t.findall('w:tr',ns)) for t in tables]==[3,3]
assert 'Texto entre tabelas' not in ''.join(text(t) for t in tables)
assert text(root).count('Texto entre tabelas')==1
assert '99,00' in text(tables[1]) and '8,00' in text(tables[1])
assert tables[0].find('w:tblPr/w:tblBorders/w:top',ns).attrib['{'+ns['w']+'}val']=='nil'`);
});
test('short aligned token fragments are retained as text rather than artificial tiny cells', () => {
  inspect(run({ shortTokens: true }).bytes, "assert not tables; assert text(root).count('ABC')==3; assert text(root).count('DEF')==3; assert text(root).count('GHI')==3");
});
