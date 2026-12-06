import * as mupdf from '../perfectdf/web/static/vendor/mupdf/mupdf.js';
export function complexTablePDF({ filledRules = false, borderless = false, shortTokens = false } = {}) {
  const doc = new mupdf.PDFDocument(), regular = new mupdf.Font('Helvetica'), bold = new mupdf.Font('Helvetica-Bold'), resources = { Font: { F: doc.addSimpleFont(regular, 'Latin'), B: doc.addSimpleFont(bold, 'Latin') } }, commands = [];
  const text = (x, y, value, strong = false, size = 11) => { const hex = [...value].map(c => c.charCodeAt(0).toString(16).padStart(2, '0')).join(''); commands.push(`BT /${strong ? 'B' : 'F'} ${size} Tf 1 0 0 -1 ${x} ${y} Tm <${hex}> Tj ET`); };
  const line = (x0, y0, x1, y1) => { if (borderless || shortTokens) return; commands.push(filledRules ? `${x0} ${y0} ${Math.max(.7, x1 - x0)} ${Math.max(.7, y1 - y0)} re f` : `${x0} ${y0} m ${x1} ${y1} l S`); };
  commands.push('q 1 0 0 -1 0 800 cm 0 0 0 rg 0 0 0 RG .7 w');
  if (shortTokens) {
    for (const y of [60, 80, 100]) for (const [x, token] of [[40, 'ABC'], [80, 'DEF'], [120, 'GHI']]) text(x, y, token);
  } else if (borderless) {
    text(40, 35, 'Lista principal', true);
    for (const [y, label, n] of [[65, 'Produto', 'Quantidade'], [90, 'Cafe', '12'], [115, 'Cha', '7']]) { text(40, y, label); text(260, y, n); }
    text(40, 155, 'Texto entre tabelas');
    for (const [y, label, n, value] of [[195, 'Servico', 'Prazo', 'Total'], [220, 'Entrega', 'Hoje', '99,00'], [245, 'Seguro', 'Amanha', '8,00']]) { text(40, y, label); text(240, y, n); const x = y === 195 ? 340 : 390 - [...value].reduce((s, c) => s + regular.advanceGlyph(regular.encodeCharacter(c)) * 11, 0); text(x, y, value); }
  } else {
    text(40, 35, 'Relatorio de itens', true, 14);
    const xs = [40, 300, 360, 500], ys = [60, 90, 140, 175];
    for (const x of xs) line(x, 60, x, 175);
    for (const y of ys) line(40, y, 500, y);
    text(46, 80, 'Descricao', true); text(306, 80, 'Qtd', true); text(366, 80, 'Valor', true);
    text(46, 110, 'Produto com texto'); text(46, 127, 'em duas linhas'); text(306, 110, '2'); text(460, 110, '12,50');
    text(46, 160, 'Servico'); text(460, 160, '5,00');
    text(520, 110, 'Nota lateral');
    text(40, 205, 'Resumo independente');
    // Second table: merged heading across two columns and a vertical merge.
    for (const y of [230, 260, 295, 330]) line(40, y, 400, y);
    line(40, 230, 40, 330); line(400, 230, 400, 330); line(200, 260, 200, 330);
    if (!borderless) {
      // Remove the internal horizontal border in the left half for rowspan.
      const index = commands.findIndex(c => c.startsWith('40 295 ')); if (index >= 0) commands.splice(index, 1);
      line(200, 295, 400, 295);
    }
    text(46, 250, 'Resumo mesclado', true); text(46, 282, 'Grupo unico'); text(206, 282, 'Primeiro'); text(206, 317, 'Segundo');
    text(40, 370, 'Rodape preservado');
  }
  if (filledRules === 'batched') { const paths = commands.filter(c => / re f$/.test(c)); for (let i = commands.length - 1; i >= 0; i--) if (/ re f$/.test(commands[i])) commands.splice(i, 1); commands.splice(1, 0, paths.map(c => c.replace(/ f$/, '')).join(' ') + ' f'); }
  commands.push('Q'); const page = doc.addPage([0, 0, 650, 800], 0, resources, commands.join('\n')); doc.insertPage(-1, page);
  const buffer = doc.saveToBuffer({ compress: true });
  try { return buffer.asUint8Array().slice(); } finally { buffer.destroy(); page.destroy(); regular.destroy(); bold.destroy(); doc.destroy(); }
}
