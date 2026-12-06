import * as mupdf from './vendor/mupdf/mupdf.js';

function lineDiff(before, after) {
  const a = before.trimEnd().split('\n'), b = after.trimEnd().split('\n');
  if (a.length > 600 || b.length > 600) return [{ tipo: 'removido', texto: before }, { tipo: 'adicionado', texto: after }];
  const width = b.length + 1, scores = new Uint16Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) scores[i * width + j] = a[i] === b[j] ? scores[(i + 1) * width + j + 1] + 1 : Math.max(scores[(i + 1) * width + j], scores[i * width + j + 1]);
  const changes = []; let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { changes.push({ tipo: 'igual', texto: a[i++] }); j++; }
    else if (j < b.length && (i === a.length || scores[i * width + j + 1] >= scores[(i + 1) * width + j])) changes.push({ tipo: 'adicionado', texto: b[j++] });
    else changes.push({ tipo: 'removido', texto: a[i++] });
  }
  return changes;
}
function base64(bytes) { let text = ''; for (let i = 0; i < bytes.length; i += 16384) text += String.fromCharCode(...bytes.subarray(i, i + 16384)); return btoa(text); }
export function comparePDFs(files, progress) {
  if (files.length !== 2) throw new Error('Abra o PDF original e escolha um segundo PDF para comparar.');
  const docs = []; let totalImageBytes = 0, totalText = 0;
  try {
    for (const file of files) {
      const doc = mupdf.Document.openDocument(file.bytes, 'application/pdf').asPDF(); docs.push(doc);
      if (!doc || doc.needsPassword()) throw new Error('A comparação exige PDFs sem senha.');
      if (doc.countPages() > 100) throw new Error('Compare documentos com até 100 páginas cada.');
    }
    const pages = [], total = Math.max(...docs.map(doc => doc.countPages()));
    for (let number = 0; number < total; number++) {
      const sides = []; let diffPixmap;
      try {
        for (const doc of docs) {
          if (number >= doc.countPages()) { sides.push(null); continue; }
          const page = doc.loadPage(number); let text, pix;
          try {
            text = page.toStructuredText(); const plain = text.asText(); totalText += plain.length;
            if (totalText > 2000000) throw new Error('Texto demais para uma comparação. Extraia documentos menores.');
            const bounds = page.getBounds(), width = bounds[2] - bounds[0], height = bounds[3] - bounds[1], scale = Math.min(1, 900 / Math.max(width, height));
            pix = page.toPixmap([scale, 0, 0, scale, 0, 0], mupdf.ColorSpace.DeviceRGB, false, true);
            sides.push({ text: plain, pix, width, height }); pix = null;
          } finally { text?.destroy(); pix?.destroy(); page.destroy(); }
        }
        const [a, b] = sides, rasterWidth = Math.max(...sides.filter(Boolean).map(side => side.pix.getWidth())), rasterHeight = Math.max(...sides.filter(Boolean).map(side => side.pix.getHeight()));
        diffPixmap = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, rasterWidth, rasterHeight], false); diffPixmap.clear(255);
        const output = diffPixmap.getPixels(), arrays = sides.map(side => side?.pix.getPixels());
        let changed = 0;
        for (let y = 0; y < rasterHeight; y++) for (let x = 0; x < rasterWidth; x++) {
          const colors = sides.map((side, index) => side && x < side.pix.getWidth() && y < side.pix.getHeight() ? arrays[index].subarray((y * side.pix.getWidth() + x) * 3, (y * side.pix.getWidth() + x) * 3 + 3) : [255, 255, 255]);
          const different = !a || !b || colors[0].some((value, channel) => Math.abs(value - colors[1][channel]) > 16);
          const offset = (y * rasterWidth + x) * 3;
          if (different) { output.set([220, 45, 45], offset); changed++; }
          else { const gray = Math.round(colors[1].reduce((sum, value) => sum + value, 0) / 3); output.set([gray, gray, gray], offset); }
        }
        const textChanged = (a?.text || '') !== (b?.text || '');
        const geometryChanged = !a || !b || Math.abs(a.width - b.width) > 0.1 || Math.abs(a.height - b.height) > 0.1;
        const encode = pix => {
          if (!pix) return null;
          const bytes = pix.asPNG(); totalImageBytes += bytes.length;
          if (totalImageBytes > 64 * 1024 * 1024) throw new Error('As prévias da comparação excedem 64 MB. Compare menos páginas.');
          return base64(bytes);
        };
        pages.push({ pagina: number + 1, estado: !a ? 'adicionada' : !b ? 'removida' : textChanged || changed || geometryChanged ? 'alterada' : 'igual', textoAlterado: textChanged, tamanhoAlterado: geometryChanged,
          pixelsAlterados: changed, percentualVisual: Math.round(changed / (rasterWidth * rasterHeight) * 10000) / 100,
          diferencas: lineDiff(a?.text || '', b?.text || ''), anterior: encode(a?.pix), posterior: encode(b?.pix), mapa: encode(diffPixmap) });
      } finally { diffPixmap?.destroy(); for (const side of sides) side?.pix.destroy(); }
      progress?.({ completed: number + 1, total, stage: 'Comparando texto e aparência' });
    }
    return { json: { nomes: files.map(file => file.name), paginasAntes: docs[0].countPages(), paginasDepois: docs[1].countPages(), pages } };
  } finally { for (const doc of docs) doc?.destroy(); }
}
