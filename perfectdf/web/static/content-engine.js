import * as mupdf from './vendor/mupdf/mupdf.js';
const fonts = new Set(['Helvetica', 'Helvetica-Bold', 'Times-Roman', 'Times-Bold', 'Courier']);
const colors = { preto: [0, 0, 0], azul: [0, 0, 1], vermelho: [1, 0, 0] };
const extra = '€‚ƒ„…†‡ˆ‰Š‹Œ‘’“”•–—˜™š›œŸ';
export function layoutText(spec) {
  const text = String(spec.texto || '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ');
  const fontName = spec.fonte || 'Helvetica', size = Number(spec.tamanho ?? 12), width = Number(spec.largura);
  if (!text.trim() || text.length > 2000) throw new Error('Informe entre 1 e 2000 caracteres de texto.');
  if ([...text].some(c => c !== '\n' && (c.codePointAt(0) < 32 || c.codePointAt(0) > 255 && !extra.includes(c)))) throw new Error('Use caracteres latinos, incluindo português, neste texto.');
  if (!fonts.has(fontName) || !colors[spec.cor || 'preto']) throw new Error('Fonte ou cor inválida.');
  if (!Number.isFinite(size) || size < 8 || size > 96 || !Number.isFinite(width) || width < 4 || width > 14400) throw new Error('Use fonte de 8 a 96 pontos e uma largura válida para a caixa.');
  const padding = size * 0.25, contentWidth = width - padding * 2;
  if (contentWidth <= 0) throw new Error('Aumente a largura da caixa para esta fonte.');
  const font = new mupdf.Font(fontName), lines = [];
  try {
    const measure = value => [...value].reduce((sum, c) => sum + font.advanceGlyph(font.encodeCharacter(c)) * size, 0);
    for (const paragraph of text.split('\n')) {
      let remaining = paragraph;
      if (!remaining) lines.push('');
      while (remaining) {
        let length = 0, measured = 0;
        for (const c of remaining) { const advance = measure(c); if (measured + advance > contentWidth + 0.001) break; measured += advance; length += c.length; }
        if (!length) throw new Error('A caixa está estreita demais para esta fonte. Aumente a largura ou reduza o tamanho.');
        if (length < remaining.length) { const space = remaining.lastIndexOf(' ', length); if (space > 0) length = space; }
        lines.push(remaining.slice(0, length).trimEnd()); remaining = remaining.slice(length).replace(/^ +/, '');
        if (lines.length > 100) throw new Error('O texto ocupa mais de 100 linhas. Aumente a largura ou reduza o conteúdo.');
      }
      if (lines.length > 100) throw new Error('O texto ocupa mais de 100 linhas. Reduza o conteúdo.');
    }
    return { lines, width, height: Math.max(1, lines.length) * size * 1.25 + padding * 2, padding, size, font: fontName, color: colors[spec.cor || 'preto'] };
  } finally { font.destroy(); }
}
const base64 = bytes => { let text = ''; for (let i = 0; i < bytes.length; i += 16384) text += String.fromCharCode(...bytes.subarray(i, i + 16384)); return btoa(text); };
function drawLayout(doc, page, layout, x, y, drawText) { layout.lines.forEach((line, index) => { if (line) drawText(doc, page, line, x + layout.padding, y + layout.padding + layout.size + index * layout.size * 1.25, layout.size, layout.color, 1, 0, layout.font); }); }
export function previewText(fields, drawText) {
  const layout = layoutText(JSON.parse(fields.elemento || '{}'));
  if (layout.width * layout.height * 4 > 4000000) throw new Error('A caixa de texto é muito grande para a prévia. Reduza seu conteúdo ou largura.');
  const doc = new mupdf.PDFDocument(); let page, pix, reference;
  try {
    reference = doc.addPage([0, 0, layout.width, layout.height], 0, {}, ''); doc.insertPage(-1, reference); page = doc.loadPage(0);
    drawLayout(doc, page, layout, 0, 0, drawText);
    pix = page.toPixmap([2, 0, 0, 2, 0, 0], mupdf.ColorSpace.DeviceRGB, true, false);
    return { json: { largura: layout.width, altura: layout.height, linhas: layout.lines, png: base64(pix.asPNG()) } };
  } finally { pix?.destroy(); page?.destroy(); reference?.destroy(); doc.destroy(); }
}
export function insertContent(doc, files, fields, drawText) {
  const spec = JSON.parse(fields.elemento || '{}');
  if (!['texto', 'imagem'].includes(spec.tipo) || !Number.isInteger(spec.pagina) || spec.pagina < 1 || spec.pagina > doc.countPages()) throw new Error('Escolha um elemento e uma página válidos.');
  const rect = spec.rect;
  if (!Array.isArray(rect) || rect.length !== 4 || rect.some(n => !Number.isFinite(n)) || rect[0] < 0 || rect[1] < 0 || rect[2] <= 0 || rect[3] <= 0 || rect[0] + rect[2] > 100.001 || rect[1] + rect[3] > 100.001) throw new Error('Posição e tamanho devem caber na página (0 a 100%).');
  const page = doc.loadPage(spec.pagina - 1);
  try {
    const bounds = page.getBounds(), pageWidth = bounds[2] - bounds[0], pageHeight = bounds[3] - bounds[1];
    const x = bounds[0] + rect[0] * pageWidth / 100, y = bounds[1] + rect[1] * pageHeight / 100, width = rect[2] * pageWidth / 100, height = rect[3] * pageHeight / 100;
    if (spec.tipo === 'texto') {
      const layout = layoutText({ ...spec, largura: width });
      if (layout.height > height + 0.05 || y + layout.height > bounds[3] + 0.05) throw new Error('O texto não cabe na caixa ou na página. Aumente a largura, suba a posição ou reduza a fonte.');
      drawLayout(doc, page, layout, x, y, drawText);
    } else {
      if (files.length !== 2 || files[1].bytes.byteLength > 100 * 1024 * 1024) throw new Error('Escolha uma imagem PNG/JPG de tamanho válido.');
      const bytes = new Uint8Array(files[1].bytes);
      if (!(bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) && !(bytes[0] === 0xff && bytes[1] === 0xd8)) throw new Error('Use uma imagem PNG ou JPG válida.');
      const image = new mupdf.Image(bytes);
      try {
        if (image.getWidth() * image.getHeight() > 40000000) throw new Error('Imagem maior que 40 megapixels. Reduza suas dimensões.');
        const object = page.getObject(), resources = doc.newDictionary(); object.getInheritable('Resources').forEach((value, key) => resources.put(key, value));
        const images = doc.newDictionary(); resources.get('XObject').forEach((value, key) => images.put(key, value));
        let index = 0; while (!images.get(`PerfectDFImage${index}`).isNull()) index++;
        const name = `PerfectDFImage${index}`, ref = doc.addImage(image); images.put(name, ref); resources.put('XObject', images); object.put('Resources', resources); ref.destroy();
        const content = `q ${mupdf.Matrix.invert(page.getTransform()).join(' ')} cm ${width} 0 0 ${-height} ${x} ${y + height} cm /${name} Do Q`;
        const previous = object.get('Contents'), contents = doc.newArray(); contents.push(doc.addStream('q', {}));
        if (previous.isArray()) previous.forEach(value => contents.push(value)); else if (!previous.isNull()) contents.push(previous);
        contents.push(doc.addStream('Q\n' + content, {})); object.put('Contents', contents);
      } finally { image.destroy(); }
    }
    page.update();
  } finally { page.destroy(); }
  const output = doc.saveToBuffer({ garbage: 4, compress: true, 'compress-images': true, 'compress-fonts': true });
  try { return { bytes: output.asUint8Array().slice(), filename: 'elemento_adicionado.pdf', mimeType: 'application/pdf' }; }
  finally { output.destroy(); }
}

export function inspectPlacementImage(files) {
  if (files.length !== 1 || !files[0].bytes.byteLength || files[0].bytes.byteLength > 50 * 1024 * 1024) throw new Error('Escolha uma imagem PNG/JPG de até 50 MB.');
  const bytes = new Uint8Array(files[0].bytes);
  if (!(bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) && !(bytes[0] === 0xff && bytes[1] === 0xd8)) throw new Error('Use uma imagem PNG ou JPG válida.');
  const image = new mupdf.Image(bytes);
  try { const width = image.getWidth(), height = image.getHeight(); if (width * height > 40000000) throw new Error('A imagem deve ter até 40 megapixels.'); return { json: { largura: width, altura: height } }; }
  finally { image.destroy(); }
}
