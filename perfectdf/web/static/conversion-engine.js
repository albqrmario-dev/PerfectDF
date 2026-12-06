import * as mupdf from './vendor/mupdf/mupdf.js';
import { zipFiles } from './zip.js';

const limit = 256 * 1024 * 1024;
export function imagesToPdf(files, fields, progress) {
  if (!files.length) throw new Error('Escolha pelo menos uma imagem PNG ou JPG.');
  const margin = Number(fields.margem ?? 20);
  if (!Number.isFinite(margin) || margin < 0 || margin > 100) throw new Error('Margem deve estar entre 0 e 100 pontos.');
  if (!['a4', 'carta', 'imagem'].includes(fields.papel)) throw new Error('Tamanho de página inválido.');
  if (!['retrato', 'paisagem'].includes(fields.orientacao)) throw new Error('Orientação inválida.');
  const doc = new mupdf.PDFDocument();
  try {
    files.forEach((file, index) => {
      const bytes = new Uint8Array(file.bytes);
      if (!(bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)
        && !(bytes[0] === 0xff && bytes[1] === 0xd8)) throw new Error(`Imagem inválida: ${file.name}. Use PNG ou JPG.`);
      const image = new mupdf.Image(bytes);
      try {
        const iw = image.getWidth(), ih = image.getHeight();
        if (iw * ih > 40000000) throw new Error('Imagem muito grande. Reduza para até 40 megapixels.');
        let [w, h] = fields.papel === 'imagem' ? [iw + 2 * margin, ih + 2 * margin]
          : fields.papel === 'carta' ? [612, 792] : [595.28, 841.89];
        if (fields.papel !== 'imagem' && fields.orientacao === 'paisagem') [w, h] = [h, w];
        const scale = Math.min((w - 2 * margin) / iw, (h - 2 * margin) / ih);
        const dw = iw * scale, dh = ih * scale, x = (w - dw) / 2, y = (h - dh) / 2;
        const ref = doc.addImage(image);
        const page = doc.addPage([0, 0, w, h], 0, { XObject: { Im0: ref } }, `q ${dw} 0 0 ${dh} ${x} ${y} cm /Im0 Do Q`);
        try { doc.insertPage(-1, page); } finally { page.destroy(); ref.destroy(); }
        progress?.({ completed: index + 1, total: files.length });
      } finally { image.destroy(); }
    });
    const buffer = doc.saveToBuffer({ garbage: 4, compress: true });
    try { return { bytes: buffer.asUint8Array().slice(), filename: 'imagens.pdf', mimeType: 'application/pdf' }; }
    finally { buffer.destroy(); }
  } finally { doc.destroy(); }
}

export function exportPdf(doc, selected, fields, progress) {
  const format = fields.formato;
  if (!['png', 'jpg', 'txt'].includes(format)) throw new Error('Formato de conversão inválido.');
  const dpi = Number(fields.dpi ?? 150), quality = Number(fields.qualidade ?? 85);
  if (format !== 'txt' && (!Number.isInteger(dpi) || dpi < 36 || dpi > 600)) throw new Error('Resolução deve estar entre 36 e 600 DPI.');
  if (format === 'jpg' && (!Number.isInteger(quality) || quality < 1 || quality > 100)) throw new Error('Qualidade deve estar entre 1 e 100.');
  const entries = []; let size = 0, text = '';
  selected.forEach((number, index) => {
    const page = doc.loadPage(number);
    try {
      if (format === 'txt') {
        const structured = page.toStructuredText();
        try { text += `--- Página ${number + 1} ---\n${structured.asText()}\n`; } finally { structured.destroy(); }
      } else {
        const scale = dpi / 72, bounds = page.getBounds();
        if ((bounds[2] - bounds[0]) * (bounds[3] - bounds[1]) * scale * scale > 40000000)
          throw new Error('Página muito grande nesta resolução. Reduza o DPI (limite de 40 megapixels por página).');
        const pixmap = page.toPixmap([scale, 0, 0, scale, 0, 0], mupdf.ColorSpace.DeviceRGB, false, true);
        try {
          const bytes = (format === 'png' ? pixmap.asPNG() : pixmap.asJPEG(quality)).slice();
          size += bytes.length;
          if (size > limit) throw new Error('Resultado maior que 256 MB. Converta menos páginas por vez.');
          entries.push({ name: `pagina_${String(number + 1).padStart(3, '0')}_${index + 1}.${format}`, bytes });
        } finally { pixmap.destroy(); }
      }
      progress?.({ completed: index + 1, total: selected.length });
    } finally { page.destroy(); }
  });
  if (format === 'txt') return { bytes: new TextEncoder().encode(text), filename: 'texto.txt', mimeType: 'text/plain; charset=utf-8' };
  return { bytes: zipFiles(entries), filename: 'paginas.zip', mimeType: 'application/zip' };
}
