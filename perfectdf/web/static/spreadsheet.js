import { zipFiles } from './zip.js';
const xml = value => String(value).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
export function validateTables(tables) {
  if (!Array.isArray(tables) || !tables.length || tables.length > 100) throw new Error('Revise as tabelas antes de exportar (até 100 páginas).');
  let cells = 0;
  for (const table of tables) {
    if (!Number.isInteger(table.pagina) || table.pagina < 1 || !Array.isArray(table.rows) || !table.rows.length || table.rows.length > 1000) throw new Error('Tabela inválida ou maior que 1000 linhas.');
    for (const row of table.rows) {
      if (!Array.isArray(row) || !row.length || row.length > 50 || row.some(value => typeof value !== 'string' || value.length > 32767)) throw new Error('Células inválidas (até 50 colunas e 32767 caracteres por célula).');
      cells += row.length;
    }
  }
  if (cells > 100000) throw new Error('Exporte até 100 mil células por vez.');
}
export function tableCSV(rows) {
  // Preserve literal text and prevent spreadsheet applications from interpreting formulas.
  const safe = value => /^[\s]*[=+\-@\t\r]/.test(value) ? "'" + value : value;
  return '\ufeff' + rows.map(row => row.map(value => '"' + safe(value).replaceAll('"', '""') + '"').join(';')).join('\r\n');
}
export function exportTables(tables, format) {
  validateTables(tables);
  const encoder = new TextEncoder();
  if (format === 'csv') {
    const entries = tables.map((table, index) => ({ name: `pagina_${table.pagina}_${index + 1}.csv`, bytes: encoder.encode(tableCSV(table.rows)) }));
    return entries.length === 1 ? { bytes: entries[0].bytes, filename: 'tabela.csv', mimeType: 'text/csv; charset=utf-8' }
      : { bytes: zipFiles(entries), filename: 'tabelas.zip', mimeType: 'application/zip' };
  }
  if (format !== 'xlsx') throw new Error('Escolha CSV ou XLSX.');
  // A small OOXML writer: all cells are strings, with no formula or macro support.
  const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const files = [
    { name: '[Content_Types].xml', text: `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${tables.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>` },
    { name: '_rels/.rels', text: '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: 'xl/workbook.xml', text: `<workbook xmlns="${ns}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${tables.map((table, i) => `<sheet name="Página ${table.pagina} (${i + 1})" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', text: `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${tables.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>` },
  ];
  const column = index => { let name = ''; for (let n = index + 1; n; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + (n - 1) % 26) + name; return name; };
  tables.forEach((table, index) => files.push({ name: `xl/worksheets/sheet${index + 1}.xml`, text: `<worksheet xmlns="${ns}"><sheetData>${table.rows.map((row, r) => `<row r="${r + 1}">${row.map((value, c) => `<c r="${column(c)}${r + 1}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`).join('')}</row>`).join('')}</sheetData></worksheet>` }));
  return { bytes: zipFiles(files.map(({ name, text }) => ({ name, bytes: encoder.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + text) }))), filename: 'tabelas.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
}
