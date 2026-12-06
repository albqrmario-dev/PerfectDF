import * as mupdf from '../perfectdf/web/static/vendor/mupdf/mupdf.js';
import { imagesToPdf } from '../perfectdf/web/static/conversion-engine.js';
export function tablePDF() {
  const doc = new mupdf.PDFDocument(), font = new mupdf.Font('Helvetica');
  const ref = doc.addSimpleFont(font, 'Latin'); font.destroy();
  const lines = [
    [35, 170, 'Relatorio de vendas'],
    [35, 130, 'Produto'], [230, 130, 'Quantidade'], [430, 130, 'Valor'],
    [35, 95, 'Cafe'], [230, 95, '12'], [430, 95, '35,00'],
    [35, 60, 'Cha'], [230, 60, '7'], [430, 60, '18,50'],
    [35, 25, 'São Paulo'],
  ];
  const content = lines.map(([x, y, text]) => `BT /F1 18 Tf ${x} ${y} Td <${[...text].map(c => c.charCodeAt(0).toString(16).padStart(2, '0')).join('')}> Tj ET`).join('\n');
  const page = doc.addPage([0, 0, 600, 200], 0, { Font: { F1: ref } }, content); doc.insertPage(-1, page); page.destroy(); ref.destroy();
  const buffer = doc.saveToBuffer({ compress: true });
  try { return buffer.asUint8Array().slice(); } finally { buffer.destroy(); doc.destroy(); }
}
export function scannedPDF() {
  const doc = mupdf.Document.openDocument(tablePDF(), 'application/pdf'), page = doc.loadPage(0);
  const pix = page.toPixmap([2, 0, 0, 2, 0, 0], mupdf.ColorSpace.DeviceRGB, false);
  try {
    return imagesToPdf([{ name: 'scan.png', bytes: pix.asPNG().slice() }], { papel: 'imagem', orientacao: 'retrato', margem: 0 }).bytes;
  } finally { pix.destroy(); page.destroy(); doc.destroy(); }
}
