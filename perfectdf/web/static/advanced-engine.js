import * as mupdf from './vendor/mupdf/mupdf.js';
import { zipFiles } from './zip.js';

const save = doc => {
  const buffer = doc.saveToBuffer({ garbage: 4, compress: true, 'compress-images': true, 'compress-fonts': true });
  try { return buffer.asUint8Array().slice(); } finally { buffer.destroy(); }
};
export function percentRect(page, values) {
  if (!Array.isArray(values) || values.length !== 4 || values.some(n => !Number.isFinite(n)) || values[0] < 0 || values[1] < 0 || values[2] <= 0 || values[3] <= 0 || values[0] + values[2] > 100.001 || values[1] + values[3] > 100.001) throw new Error('Área inválida. Use posição e tamanho dentro de 0 a 100% da página.');
  const [x0, y0, x1, y1] = page.getBounds(), [x, y, w, h] = values;
  return [x0 + (x1 - x0) * x / 100, y0 + (y1 - y0) * y / 100, x0 + (x1 - x0) * (x + w) / 100, y0 + (y1 - y0) * (y + h) / 100];
}

export function redactDocument(doc, fields, selected, appendText, progress) {
  if (doc.countPages() > 100) throw new Error('A cópia reconstruída aceita até 100 páginas por vez. Extraia um documento menor.');
  const areas = JSON.parse(fields.areas || '[]'), mode = fields.modo || 'areas';
  if (!['areas', 'termos'].includes(mode) || !Array.isArray(areas) || areas.length > 500) throw new Error('Configuração de remoção inválida.');
  const terms = String(fields.termos || '').split('\n').map(term => term.trim()).filter(Boolean);
  if (mode === 'termos' && (!terms.length || terms.length > 50 || terms.some(term => term.length > 200))) throw new Error('Informe até 50 termos, um por linha (até 200 caracteres por termo).');
  if (mode === 'areas' && !areas.length) throw new Error('Adicione pelo menos uma área para remover.');
  for (const area of areas) if (!Number.isInteger(area.pagina) || area.pagina < 1 || area.pagina > doc.countPages()) throw new Error('Página da área inválida.');
  // Do not retain annotations, embedded payloads or interactive forms in the sanitized copy.
  for (let i = 0; i < doc.countPages(); i++) {
    const page = doc.loadPage(i);
    try { for (const annotation of page.getAnnotations()) page.deleteAnnotation(annotation); }
    finally { page.destroy(); }
  }
  doc.bake(false, true);
  let matches = 0;
  for (let i = 0; i < doc.countPages(); i++) {
    const page = doc.loadPage(i);
    try {
      const rects = mode === 'areas' ? areas.filter(area => area.pagina === i + 1).map(area => percentRect(page, area.rect)) : [];
      if (mode === 'termos' && selected.includes(i)) for (const term of terms) for (const hit of page.search(term)) for (const quad of hit) {
        rects.push([Math.min(quad[0], quad[2], quad[4], quad[6]), Math.min(quad[1], quad[3], quad[5], quad[7]), Math.max(quad[0], quad[2], quad[4], quad[6]), Math.max(quad[1], quad[3], quad[5], quad[7])]);
      }
      for (const rect of rects) { if (matches >= 5000) throw new Error('Mais de 5000 áreas encontradas. Use menos termos ou páginas.'); const mark = page.createAnnotation('Redact'); mark.setRect(rect); mark.getObject().put('IC', [0, 0, 0]); mark.update(); matches++; }
      if (rects.length) page.applyRedactions(true, mupdf.PDFPage.REDACT_IMAGE_PIXELS, mupdf.PDFPage.REDACT_LINE_ART_REMOVE_IF_TOUCHED, mupdf.PDFPage.REDACT_TEXT_REMOVE);
    } finally { page.destroy(); }
  }
  if (!matches) throw new Error('Nenhum termo encontrado. Para digitalizações, use uma área ou aplique OCR antes.');
  const clean = new mupdf.PDFDocument(), warnings = new Set(); let imageBytes = 0;
  try {
    for (let i = 0; i < doc.countPages(); i++) {
      const page = doc.loadPage(i); let pix, image, ref, pageRef, outputPage, structured;
      try {
        const bounds = page.getBounds(), w = bounds[2] - bounds[0], h = bounds[3] - bounds[1], scale = 200 / 72;
        if (w * h * scale * scale > 40000000) throw new Error('Página maior que 40 megapixels na reconstrução. Reduza o tamanho da página antes de remover conteúdo.');
        pix = page.toPixmap([scale, 0, 0, scale, 0, 0], mupdf.ColorSpace.DeviceRGB, false, false);
        const bytes = pix.asPNG().slice(); imageBytes += bytes.length;
        if (imageBytes > 200 * 1024 * 1024) throw new Error('Cópia reconstruída excede 200 MB. Use um documento menor.');
        image = new mupdf.Image(bytes); ref = clean.addImage(image);
        pageRef = clean.addPage([0, 0, w, h], 0, { XObject: { Sanitized: ref } }, `q ${w} 0 0 ${h} 0 0 cm /Sanitized Do Q`); clean.insertPage(-1, pageRef);
        outputPage = clean.loadPage(i); structured = page.toStructuredText();
        const lines = JSON.parse(structured.asJSON()).blocks.filter(block => block.type === 'text').flatMap(block => block.lines || []).filter(line => {
          const supported = [...line.text].every(c => c.codePointAt(0) <= 255 || '€‚ƒ„…†‡ˆ‰Š‹Œ‘’“”•–—˜™š›œŸ'.includes(c));
          if (!supported) warnings.add('Linhas com caracteres fora do alfabeto latino permanecem visíveis na imagem, mas não foram incluídas na camada pesquisável.');
          return supported;
        }).map(line => ({ text: line.text, bbox: { x0: line.bbox.x - bounds[0], y0: line.bbox.y - bounds[1], x1: line.bbox.x + line.bbox.w - bounds[0], y1: line.bbox.y + line.bbox.h - bounds[1] } }));
        appendText(clean, outputPage, lines, 1);
        progress?.({ completed: i + 1, total: doc.countPages(), stage: 'Reconstruindo cópia limpa' });
      } finally { structured?.destroy(); outputPage?.destroy(); pageRef?.destroy(); ref?.destroy(); image?.destroy(); pix?.destroy(); page.destroy(); }
    }
    return { bytes: save(clean), filename: 'conteudo_removido.pdf', mimeType: 'application/pdf', warnings: [...warnings] };
  } finally { clean.destroy(); }
}

export function createFormFields(doc, fields, progress) {
  const entries = JSON.parse(fields.campos || '[]');
  if (!Array.isArray(entries) || !entries.length || entries.length > 100) throw new Error('Adicione entre 1 e 100 campos.');
  const names = new Set();
  for (let i = 0; i < doc.countPages(); i++) {
    const page = doc.loadPage(i);
    try { for (const widget of page.getWidgets()) names.add(widget.getName()); } finally { page.destroy(); }
  }
  const specs = entries.map(field => {
    if (!['texto', 'checkbox', 'lista'].includes(field.tipo) || typeof field.nome !== 'string' || !field.nome.trim() || field.nome !== field.nome.trim() || !/^[\p{L}\p{N}_ -]{1,100}$/u.test(field.nome) || names.has(field.nome)) throw new Error('Use nomes únicos de até 100 letras, números, espaços, hífens ou sublinhados para os campos.');
    names.add(field.nome);
    if (!Number.isInteger(field.pagina) || field.pagina < 1 || field.pagina > doc.countPages()) throw new Error('Página do campo inválida.');
    const options = field.tipo === 'lista' ? String(field.opcoes || '').split('\n').map(s => s.trim()).filter(Boolean) : [];
    if (field.tipo === 'lista' && (!options.length || options.length > 100 || options.some(option => option.length > 200) || new Set(options).size !== options.length)) throw new Error('Listas exigem entre 1 e 100 opções distintas, uma por linha.');
    const page = doc.loadPage(field.pagina - 1);
    try { return { ...field, options, pdfRect: mupdf.Rect.transform(percentRect(page, field.rect), mupdf.Matrix.invert(page.getTransform())) }; }
    finally { page.destroy(); }
  });
  const root = doc.getTrailer().get('Root'); let form = root.get('AcroForm');
  if (form.isNull()) { form = doc.newDictionary(); root.put('AcroForm', form); }
  if (form.get('Fields').isNull()) form.put('Fields', doc.newArray());
  if (form.get('DR').isNull()) form.put('DR', doc.newDictionary());
  if (form.get('DR', 'Font').isNull()) form.get('DR').put('Font', doc.newDictionary());
  const fonts = form.get('DR', 'Font'), font = new mupdf.Font('Helvetica');
  let fontIndex = 0; while (!fonts.get(`PerfectDFField${fontIndex}`).isNull()) fontIndex++;
  const fontName = `PerfectDFField${fontIndex}`;
  try { fonts.put(fontName, doc.addSimpleFont(font, 'Latin')); } finally { font.destroy(); }
  const changedPages = new Set();
  specs.forEach((field, index) => {
    const page = doc.loadPage(field.pagina - 1);
    try {
      const pageObject = page.getObject(), rect = field.pdfRect, width = rect[2] - rect[0], height = rect[3] - rect[1];
      const props = { Type: 'Annot', Subtype: 'Widget', Rect: rect, T: doc.newString(field.nome), TU: doc.newString(field.nome), P: pageObject,
        FT: { texto: 'Tx', checkbox: 'Btn', lista: 'Ch' }[field.tipo], F: 4, Ff: (field.obrigatorio ? 2 : 0) | (field.tipo === 'lista' ? 131072 : 0),
        DA: doc.newString(`/${fontName} 12 Tf 0 g`), MK: { BC: [0.3, 0.3, 0.3], BG: [1, 1, 1] }, BS: { W: 1, S: 'S' } };
      if (field.tipo === 'checkbox') { props.V = 'Off'; props.AS = 'Off'; }
      else { props.V = doc.newString(''); if (field.tipo === 'lista') props.Opt = field.options.map(option => doc.newString(option)); }
      const normal = `q 1 g 0 0 ${width} ${height} re f 0.3 G 1 w 0.5 0.5 ${Math.max(0, width - 1)} ${Math.max(0, height - 1)} re S Q`;
      const appearance = content => doc.addStream(content, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, width, height], Resources: {} });
      props.AP = field.tipo === 'checkbox' ? { N: { Off: appearance(normal), Yes: appearance(normal + ` q 0 G 2 w ${width * .2} ${height * .5} m ${width * .4} ${height * .2} l ${width * .8} ${height * .8} l S Q`) } } : { N: appearance(normal) };
      const object = doc.addObject(props);
      if (pageObject.get('Annots').isNull()) pageObject.put('Annots', doc.newArray());
      pageObject.get('Annots').push(object); form.get('Fields').push(object); object.destroy(); changedPages.add(field.pagina - 1);
    } finally { page.destroy(); }
    progress?.({ completed: index + 1, total: specs.length, stage: 'Criando campos' });
  });
  for (const index of changedPages) { const page = doc.loadPage(index); try { for (const widget of page.getWidgets()) widget.update(); page.update(); } finally { page.destroy(); } }
  return { bytes: save(doc), filename: 'formulario_editavel.pdf', mimeType: 'application/pdf' };
}

const allowed = new Set(['paginas/girar', 'compressao/comprimir', 'anotacoes/marca-dagua', 'anotacoes/numerar', 'formularios/achatar']);
export function validatePipeline(steps) {
  if (!Array.isArray(steps) || !steps.length || steps.length > 10 || steps.some(step => !step || !allowed.has(step.operation) || !step.fields || typeof step.fields !== 'object' || Array.isArray(step.fields))) throw new Error('Escolha entre 1 e 10 etapas permitidas para o lote.');
  if (JSON.stringify(steps).length > 20000) throw new Error('Configuração do lote muito grande.');
}
export function processPipeline(files, fields, process, progress) {
  const steps = JSON.parse(fields.etapas || '[]'); validatePipeline(steps);
  let file = files[0];
  if (!file || file.bytes.byteLength > 100 * 1024 * 1024) throw new Error('Cada PDF do lote deve ter até 100 MB.');
  for (const [index, step] of steps.entries()) {
    const result = process({ operation: step.operation, fields: step.fields, files: [file] });
    if (!result.bytes || result.bytes.byteLength > 100 * 1024 * 1024) throw new Error('O resultado de uma etapa excede 100 MB.');
    file = { name: files[0].name, bytes: result.bytes };
    progress?.({ completed: index + 1, total: steps.length, stage: 'Executando sequência' });
  }
  return { bytes: file.bytes, filename: 'processado.pdf', mimeType: 'application/pdf' };
}
export function packageBatch(files, fields) {
  if (files.length > 20 || files.reduce((sum, file) => sum + file.bytes.byteLength, 0) > 200 * 1024 * 1024) throw new Error('O ZIP do lote aceita até 20 resultados e 200 MB.');
  const report = JSON.parse(fields.relatorio || '[]');
  const entries = files.map((file, index) => ({ name: `${String(index + 1).padStart(2, '0')}_${file.name.replace(/[\\/\x00-\x1f]/g, '_').slice(0, 200)}`, bytes: new Uint8Array(file.bytes) }));
  entries.push({ name: 'relatorio.json', bytes: new TextEncoder().encode(JSON.stringify(report, null, 2)) });
  return { bytes: zipFiles(entries), filename: 'lote_processado.zip', mimeType: 'application/zip' };
}
