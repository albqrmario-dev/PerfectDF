import * as mupdf from './vendor/mupdf/mupdf.js';
import { zipFiles } from './zip.js';

export function embeddedImages(doc, selected, progress) {
  const entries = []; let size = 0;
  selected.forEach((number, index) => {
    const page = doc.loadPage(number), structured = page.toStructuredText('preserve-images');
    let imageNumber = 0;
    try {
      structured.walk({ onImageBlock(_bounds, _transform, image) {
        try {
          if (image.getWidth() * image.getHeight() > 40000000) throw new Error('Imagem maior que 40 megapixels. Extraia outro intervalo.');
          const pix = image.toPixmap(); let rgb;
          try {
            rgb = pix.convertToColorSpace(mupdf.ColorSpace.DeviceRGB, true);
            const bytes = rgb.asPNG().slice(); size += bytes.length;
            if (size > 256 * 1024 * 1024) throw new Error('Imagens excedem 256 MB. Extraia menos páginas.');
            entries.push({ name: `pagina_${number + 1}_ocorrencia_${index + 1}_imagem_${++imageNumber}.png`, bytes });
          } finally { rgb?.destroy(); pix.destroy(); }
        } finally { image.destroy(); }
      } });
    } finally { structured.destroy(); page.destroy(); }
    progress?.({ completed: index + 1, total: selected.length });
  });
  if (!entries.length) throw new Error('Nenhuma imagem incorporada encontrada nas páginas selecionadas. Desenhos vetoriais não são imagens.');
  return { bytes: zipFiles(entries), filename: 'imagens_extraidas.zip', mimeType: 'application/zip' };
}

export function extractTables(doc, selected, fields, progress) {
  if (selected.length > 100) throw new Error('Selecione até 100 páginas por extração.');
  const area = String(fields.area || '0,0,100,100').split(',').map(Number);
  if (area.length !== 4 || area.some(n => !Number.isFinite(n) || n < 0 || n > 100) || area[0] >= area[2] || area[1] >= area[3]) throw new Error('Área inválida. Use esquerda, topo, direita, base em porcentagem (0 a 100).');
  const manual = String(fields.colunas || '').trim() ? String(fields.colunas).split(',').map(Number) : [];
  if (manual.length > 49 || manual.some((n, i) => !Number.isFinite(n) || n <= area[0] || n >= area[2] || (i && n <= manual[i - 1]))) throw new Error('Informe divisórias crescentes, em porcentagem, dentro da área selecionada.');
  const tables = [], warnings = [];
  let totalCells = 0;
  selected.forEach((number, index) => {
    const page = doc.loadPage(number), structured = page.toStructuredText();
    try {
      const [x0, y0, x1, y1] = page.getBounds(), w = x1 - x0, h = y1 - y0;
      const chars = []; let horizontal = true;
      structured.walk({
        beginLine(_bbox, mode, direction) { horizontal = mode === 0 && Math.abs(direction[1]) < 0.05 && direction[0] > 0; },
        onChar(c, origin, _font, size, quad) {
          if (!horizontal) return;
          const x = Math.min(quad[0], quad[2], quad[4], quad[6]), right = Math.max(quad[0], quad[2], quad[4], quad[6]);
          const y = origin[1], top = Math.min(quad[1], quad[3], quad[5], quad[7]), bottom = Math.max(quad[1], quad[3], quad[5], quad[7]);
          if (x >= x0 + w * area[0] / 100 && right <= x0 + w * area[2] / 100 && y >= y0 + h * area[1] / 100 && y <= y0 + h * area[3] / 100)
            chars.push({ c, x, right, y, size, top, bottom });
          if (chars.length > 200000) throw new Error('Texto demais nesta área. Selecione uma área menor.');
        },
      });
      chars.sort((a, b) => a.y - b.y || a.x - b.x);
      const rows = [];
      for (const char of chars) {
        let row = rows.findLast(row => Math.abs(row.y - char.y) <= Math.max(2, char.size * 0.25));
        if (!row) { row = { y: char.y, chars: [] }; rows.push(row); if (rows.length > 1000) throw new Error('Selecione uma área com até 1000 linhas.'); }
        row.chars.push(char);
      }
      if (rows.length > 1000) throw new Error('Mais de 1000 linhas nesta área. Selecione uma área menor.');
      const segments = rows.map(row => {
        row.chars.sort((a, b) => a.x - b.x);
        const result = []; let last;
        for (const char of row.chars) {
          if (!last || char.x - last.right > Math.max(8, char.size * 1.3)) { last = { x: char.x, right: char.right, text: '' }; result.push(last); }
          last.text += char.c; last.right = Math.max(last.right, char.right);
        }
        return result.filter(segment => segment.text.trim());
      }).filter(row => row.length);
      let cuts = manual.map(n => x0 + w * n / 100);
      if (!cuts.length) {
        const clusters = [];
        for (const row of segments) for (const cell of row.slice(1)) {
          let cluster = clusters.find(c => Math.abs(c.x - cell.x) < 10);
          if (!cluster) { cluster = { x: cell.x, count: 0 }; clusters.push(cluster); }
          cluster.count++;
        }
        cuts = clusters.filter(cluster => cluster.count >= 2).map(cluster => cluster.x - 1).sort((a, b) => a - b);
      }
      if (!cuts.length || !segments.length) { warnings.push(`Página ${number + 1}: nenhuma tabela alinhada encontrada. Ajuste a área/divisórias ou faça OCR antes.`); }
      else {
        if (cuts.length >= 50) throw new Error('Mais de 50 colunas detectadas. Informe as divisórias manualmente.');
        let tableRows = rows;
        if (fields.somente_tabela === 'true') {
          const aligned = rows.filter(row => {
            const occupied = new Set(row.chars.filter(char => char.c.trim()).map(char => cuts.filter(cut => char.x >= cut).length));
            return occupied.size >= 2;
          });
          if (aligned.length < 2) return;
          tableRows = rows.filter(row => row.y >= aligned[0].y && row.y <= aligned.at(-1).y);
        }
        const data = tableRows.map(row => {
          const cells = Array.from({ length: cuts.length + 1 }, () => '');
          for (const char of row.chars) { const col = cuts.filter(cut => char.x >= cut).length; cells[col] += char.c; }
          return cells.map(cell => cell.trim());
        }).filter(row => row.some(Boolean));
        totalCells += data.reduce((sum, row) => sum + row.length, 0);
        if (totalCells > 100000) throw new Error('Selecione uma área ou intervalo com até 100 mil células.');
        const allChars = tableRows.flatMap(row => row.chars);
        const bounds = allChars.reduce((b, c) => [Math.min(b[0], c.x), Math.min(b[1], c.top), Math.max(b[2], c.right), Math.max(b[3], c.bottom)], [Infinity, Infinity, -Infinity, -Infinity]);
        tables.push({ pagina: number + 1, rows: data, bounds });
      }
    } finally { structured.destroy(); page.destroy(); }
    progress?.({ completed: index + 1, total: selected.length });
  });
  if (!tables.length) throw new Error(warnings.join(' '));
  return { json: { tables, warnings } };
}
