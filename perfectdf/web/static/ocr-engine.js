import * as mupdf from './vendor/mupdf/mupdf.js';
import { pages, appendOCRLines } from './pdf-engine.js';

export async function recognizePDF({ fields, files }, createWorker, progress = () => {}) {
  if (!['por', 'eng', 'por+eng'].includes(fields.idioma)) throw new Error('Escolha português, inglês ou ambos.');
  if (!['pdf', 'txt'].includes(fields.formato)) throw new Error('Escolha PDF pesquisável ou TXT.');
  const dpi = Number(fields.dpi || 200);
  if (!Number.isInteger(dpi) || dpi < 100 || dpi > 300) throw new Error('OCR aceita resolução entre 100 e 300 DPI.');
  const doc = mupdf.Document.openDocument(files[0].bytes, 'application/pdf').asPDF();
  let worker, plain = '', recognized = 0, activeIndex = 0;
  const warnings = [];
  try {
    if (!doc || doc.needsPassword()) throw new Error('Abra um PDF sem senha antes de reconhecer texto.');
    const selected = [...new Set(pages(fields.paginas, doc.countPages(), true))];
    for (const [index, number] of selected.entries()) {
      activeIndex = index;
      const page = doc.loadPage(number);
      try {
        const structured = page.toStructuredText(); let existing;
        try { existing = structured.asText().trim(); } finally { structured.destroy(); }
        if (existing && fields.forcar !== 'true') { plain += `--- Página ${number + 1} ---\n${existing}\n`; progress({ completed: index + 1, total: selected.length, stage: 'Texto existente preservado' }); continue; }
        if (!worker) {
          progress({ completed: index, total: selected.length, stage: 'Carregando reconhecimento de texto' });
          worker = await createWorker(fields.idioma, message => progress({ completed: activeIndex, total: selected.length, stage: message.status === 'recognizing text' ? `Reconhecendo texto (${Math.round((message.progress || 0) * 100)}%)` : 'Preparando OCR' }));
          await worker.setParameters({ user_defined_dpi: String(dpi) });
        }
        const scale = dpi / 72, bounds = page.getBounds();
        if ((bounds[2] - bounds[0]) * (bounds[3] - bounds[1]) * scale * scale > 40000000) throw new Error('Página maior que 40 megapixels. Reduza a resolução do OCR.');
        const pix = page.toPixmap([scale, 0, 0, scale, 0, 0], mupdf.ColorSpace.DeviceRGB, false, true);
        let data;
        try { ({ data } = await worker.recognize(pix.asPNG().slice(), {}, { text: true, blocks: true })); }
        finally { pix.destroy(); }
        plain += `--- Página ${number + 1} ---\n${data.text || ''}\n`;
        const lines = (data.blocks || []).flatMap(block => (block.paragraphs || []).flatMap(paragraph => paragraph.lines || []));
        if (!data.text?.trim()) warnings.push(`Página ${number + 1}: nenhum texto reconhecido.`);
        else recognized++;
        if (fields.formato === 'pdf') {
          const supported = lines.filter(line => {
            const valid = [...line.text.trim()].every(c => c.codePointAt(0) <= 255 || '€‚ƒ„…†‡ˆ‰Š‹Œ‘’“”•–—˜™š›œŸ'.includes(c));
            if (!valid) warnings.push(`Página ${number + 1}: uma linha com caracteres fora do alfabeto latino não foi incluída no PDF. Exporte TXT para recuperar o texto completo.`);
            return valid;
          });
          appendOCRLines(doc, page, supported, scale);
        }
        progress({ completed: index + 1, total: selected.length, stage: 'Página reconhecida' });
      } finally { page.destroy(); }
    }
    if (!recognized) warnings.push('Nenhuma nova página com texto foi reconhecida. Páginas com texto existente são preservadas por padrão.');
    if (fields.formato === 'txt') return { bytes: new TextEncoder().encode(plain), filename: 'texto_ocr.txt', mimeType: 'text/plain; charset=utf-8', warnings };
    const buffer = doc.saveToBuffer({ garbage: 4, compress: true });
    try { return { bytes: buffer.asUint8Array().slice(), filename: 'pesquisavel.pdf', mimeType: 'application/pdf', warnings }; }
    finally { buffer.destroy(); }
  } finally { await worker?.terminate(); doc?.destroy(); }
}
