import * as mupdf from './vendor/mupdf/mupdf.js';
import { zipFiles } from './zip.js';
import { detectDocxTables } from './docx-tables.js';
const xml = value => String(value).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
const officeFont = name => {
  const clean = name.replace(/^[A-Z]{6}\+/, '');
  if (/^(Helvetica|Arial)/i.test(clean)) return 'Arial';
  if (/^(Times|TimesNewRoman)/i.test(clean)) return 'Times New Roman';
  if (/^Courier/i.test(clean)) return 'Courier New';
  return clean.replace(/[-,](BoldItalic|BoldOblique|Bold|Italic|Oblique|Regular|Roman)$/i, '');
};
const num = (value, fallback) => Number.isFinite(value) ? value : fallback;

export function pdfToDocx(doc, selected, fields, progress) {
  if (!['editavel', 'visual'].includes(fields.modo || 'editavel')) throw new Error('Escolha texto editável ou aparência das páginas.');
  if (selected.length > 100) throw new Error('Converta até 100 páginas por vez.');
  const visual = fields.modo === 'visual', files = [], relationships = [], paragraphs = [], warnings = new Set();
  let imageIndex = 0, imageBytes = 0, textCount = 0;
  const imageParagraph = (bytes, width, height, label) => {
    imageBytes += bytes.length;
    if (imageBytes > 128 * 1024 * 1024) throw new Error('Imagens do DOCX excedem 128 MB. Selecione menos páginas.');
    const index = ++imageIndex, path = `media/imagem_${index}.png`;
    files.push({ name: `word/${path}`, bytes }); relationships.push(`<Relationship Id="img${index}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${path}"/>`);
    const cx = Math.round(width * 12700), cy = Math.round(height * 12700);
    return `<w:p><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${index}" name="${xml(label)}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${index}" name="${xml(label)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="img${index}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
  };
  const renderRuns = (chars, scale = 1) => {
    const runs = [];
    for (const char of chars) { const last = runs.at(-1); if (last?.key === char.key) last.text += char.c; else runs.push({ ...char, text: char.c }); }
    return runs.map(run => `<w:r><w:rPr><w:rFonts w:ascii="${xml(run.name)}" w:hAnsi="${xml(run.name)}"/><w:sz w:val="${Math.max(4, Math.round(run.size * scale * 2))}"/>${run.bold ? '<w:b/>' : ''}${run.italic ? '<w:i/>' : ''}<w:color w:val="${run.hex}"/></w:rPr><w:t xml:space="preserve">${xml(run.text)}</w:t></w:r>`).join('');
  };
  const tableXML = (table, availableWidth, factor, pageLeft, margin) => {
    const originalWidth = table.bounds[2] - table.bounds[0], fit = Math.min(factor, availableWidth / originalWidth);
    const widths = table.xs.slice(1).map((x, i) => Math.max(1, Math.round((x - table.xs[i]) * fit * 20))), total = widths.reduce((sum, w) => sum + w, 0);
    const indent = Math.max(0, Math.min((table.bounds[0] - pageLeft - margin) * factor * 20, availableWidth * 20 - total));
    const rows = table.ys.slice(1).map((_, r) => {
      const cells = table.cells.filter(cell => cell.r <= r && r < cell.r + cell.rowspan).sort((a, b) => a.c - b.c);
      return `<w:tr>${cells.map(cell => {
        const continuation = cell.r !== r, width = widths.slice(cell.c, cell.c + cell.colspan).reduce((sum, w) => sum + w, 0);
        const paragraphs = continuation ? '<w:p/>' : cell.lines.map(chars => {
          const left = Math.max(0, (chars[0].rect[0] - cell.bounds[0]) * fit * 20);
          return `<w:p><w:pPr><w:spacing w:before="0" w:after="0"/><w:ind w:left="${Math.round(Math.min(left, Math.max(0, width - 200)))}"/></w:pPr>${renderRuns(chars, fit / factor)}</w:p>`;
        }).join('') || '<w:p/>';
        return `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${cell.colspan > 1 ? `<w:gridSpan w:val="${cell.colspan}"/>` : ''}${cell.rowspan > 1 ? `<w:vMerge w:val="${continuation ? 'continue' : 'restart'}"/>` : ''}<w:vAlign w:val="top"/></w:tcPr>${paragraphs}</w:tc>`;
      }).join('')}</w:tr>`;
    }).join('');
    return `<w:tbl><w:tblPr><w:tblW w:w="${total}" w:type="dxa"/><w:tblInd w:w="${Math.round(indent)}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(side => `<w:${side} w:val="${table.ruled ? 'single' : 'nil'}" w:sz="4" w:color="AAAAAA"/>`).join('')}</w:tblBorders><w:tblCellMar><w:top w:w="30" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="30" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${widths.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${rows}</w:tbl><w:p/>`;
  };
  selected.forEach((number, selectionIndex) => {
    const page = doc.loadPage(number);
    try {
      const bounds = page.getBounds(), width = bounds[2] - bounds[0], height = bounds[3] - bounds[1];
      const factor = Math.min(1, 1584 / width, 1584 / height), margin = visual ? 0 : Math.min(36, width / 10, height / 10);
      const contentWidth = (width - 2 * margin) * factor;
      const elements = [];
      if (visual) {
        const scale = 150 / 72;
        if (width * height * scale * scale > 40000000) throw new Error('Página maior que 40 megapixels. Selecione outro intervalo ou use o modo editável.');
        const pix = page.toPixmap([scale, 0, 0, scale, 0, 0], mupdf.ColorSpace.DeviceRGB, false, true);
        try { elements.push(imageParagraph(pix.asPNG().slice(), Math.max(1, width * factor - 2), Math.max(1, height * factor - 16), `Página ${number + 1}`)); }
        finally { pix.destroy(); }
      } else {
        let hasInvisibleText = false;
        const trace = new mupdf.Device({ ignoreText() { hasInvisibleText = true; } });
        try { page.runPageContents(trace, mupdf.Matrix.identity); trace.close(); } finally { trace.destroy(); }
        const structured = page.toStructuredText('preserve-images');
        const textLines = []; let line = null;
        try {
          structured.walk({
            beginLine(bbox, wmode, direction) { line = { bbox, chars: [], horizontal: wmode === 0 && Math.abs(direction[1]) < .05 && direction[0] > 0 }; },
            onChar(c, origin, font, size, quad, color) {
              const name = officeFont(font.getName()), bold = font.isBold(), italic = font.isItalic();
              const rgb = color.length >= 3 ? color.slice(0, 3) : [color[0] || 0, color[0] || 0, color[0] || 0];
              const hex = rgb.map(value => Math.round(Math.max(0, Math.min(1, value)) * 255).toString(16).padStart(2, '0')).join('');
              const properties = { name, size: Math.max(2, Math.min(400, num(size, 11) * factor)), bold, italic, hex };
              line.chars.push({ ...properties, key: JSON.stringify(properties), c, x: origin[0], y: origin[1], rawSize: size, rect: [Math.min(quad[0], quad[2], quad[4], quad[6]), Math.min(quad[1], quad[3], quad[5], quad[7]), Math.max(quad[0], quad[2], quad[4], quad[6]), Math.max(quad[1], quad[3], quad[5], quad[7])] });
              if (++textCount > 1000000) throw new Error('Texto demais para este lote DOCX. Selecione menos páginas.');
            },
            endLine() { textLines.push(line); },
            onImageBlock(bbox, _transform, image) {
              try {
                if (hasInvisibleText && (bbox[2] - bbox[0]) * (bbox[3] - bbox[1]) > width * height * 0.8) {
                  warnings.add('A imagem de fundo da digitalização foi omitida no modo editável para aproveitar o texto do OCR. Use Páginas como imagens para manter a aparência.');
                  return;
                }
                if (image.getWidth() * image.getHeight() > 40000000) throw new Error('Imagem maior que 40 megapixels. Converta menos páginas.');
                const pix = image.toPixmap(); let rgb;
                try {
                  rgb = pix.convertToColorSpace(mupdf.ColorSpace.DeviceRGB, true);
                  const iw = Math.max(1, bbox[2] - bbox[0]), ih = Math.max(1, bbox[3] - bbox[1]);
                  const fit = Math.min(factor, contentWidth / iw, (height - 2 * margin) * factor / ih);
                  elements.push({ y: bbox[1], x: bbox[0], xml: imageParagraph(rgb.asPNG().slice(), iw * fit, ih * fit, `Imagem da página ${number + 1}`) });
                } finally { rgb?.destroy(); pix.destroy(); }
              } finally { image.destroy(); }
            },
          });
        } finally { structured.destroy(); }
        const { tables, consumed } = fields.tabelas === 'true' ? detectDocxTables(page, textLines) : { tables: [], consumed: new Set() };
        for (const line of textLines) {
          let remaining = [];
          const flush = () => {
            if (!remaining.length) return;
            const first = remaining[0], indent = Math.max(0, Math.min(contentWidth / 2, (first.rect[0] - bounds[0] - margin) * factor));
            elements.push({ y: first.rect[1], x: first.rect[0], xml: `<w:p><w:pPr><w:spacing w:after="0"/><w:ind w:left="${Math.round(indent * 20)}"/></w:pPr>${renderRuns(remaining)}</w:p>` }); remaining = [];
          };
          for (const char of line.chars) { if (consumed.has(char)) flush(); else remaining.push(char); } flush();
        }
        for (const table of tables) elements.push({ y: table.bounds[1], x: table.bounds[0], xml: tableXML(table, contentWidth, factor, bounds[0], margin) });
        elements.sort((a, b) => a.y - b.y || a.x - b.x);
        elements.splice(0, elements.length, ...elements.map(element => element.xml));
        warnings.add('O DOCX editável reconstrói linhas, fontes e imagens. Colunas, fontes ausentes, desenhos vetoriais e leiautes complexos podem mudar. Revise no Word ou LibreOffice.');
      }
      // Each source page becomes a section with its original paper dimensions.
      const section = `<w:sectPr>${selectionIndex < selected.length - 1 ? '<w:type w:val="nextPage"/>' : ''}<w:pgSz w:w="${Math.round(width * factor * 20)}" w:h="${Math.round(height * factor * 20)}"/><w:pgMar w:top="${Math.round(margin * factor * 20)}" w:right="${Math.round(margin * factor * 20)}" w:bottom="${Math.round(margin * factor * 20)}" w:left="${Math.round(margin * factor * 20)}" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>`;
      paragraphs.push(...elements);
      paragraphs.push(selectionIndex < selected.length - 1 ? `<w:p><w:pPr>${section}</w:pPr></w:p>` : section);
    } finally { page.destroy(); }
    progress?.({ completed: selectionIndex + 1, total: selected.length });
  });
  if (!visual && !textCount) throw new Error('Nenhum texto editável encontrado. Aplique OCR antes ou escolha Páginas como imagens.');
  const ns = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const documents = [
    ['[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'],
    ['_rels/.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'],
    ['word/_rels/document.xml.rels', `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relationships.join('')}</Relationships>`],
    ['word/document.xml', `<w:document xmlns:w="${ns}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>${paragraphs.join('')}</w:body></w:document>`],
  ];
  const encoder = new TextEncoder();
  files.push(...documents.map(([name, text]) => ({ name, bytes: encoder.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + text) })));
  return { bytes: zipFiles(files), filename: 'documento.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', warnings: [...warnings] };
}
