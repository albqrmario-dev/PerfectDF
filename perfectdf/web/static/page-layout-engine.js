import * as mupdf from './vendor/mupdf/mupdf.js';
import { splitPlan } from './split-plan.js';
import { zipFiles } from './zip.js';
const save = (doc, filename) => { const buffer = doc.saveToBuffer({ garbage: 4, compress: true, 'compress-fonts': true, 'compress-images': true }); try { return { bytes: buffer.asUint8Array().slice(), filename, mimeType: 'application/pdf' }; } finally { buffer.destroy(); } };
export function splitDocument(files, total, fields, processPdf, progress) {
  if (files.length !== 1) throw new Error('Divida um PDF por vez.');
  const groups = splitPlan(total, fields);
  const selected = Number(fields.parte ?? 1);
  const zip = fields.zip === 'true';
  if (!zip && (!Number.isInteger(selected) || selected < 1 || selected > groups.length)) throw new Error('Escolha uma parte válida para a prévia.');
  if (files[0].bytes.byteLength > 100 * 1024 * 1024) throw new Error('A divisão aceita arquivos de até 100 MB.');
  const entries = []; let size = 0;
  for (const [i, group] of groups.entries()) {
    if (!zip && selected !== i + 1) continue;
    const result = processPdf({ operation: 'paginas/organizar', files, fields: { organizacao: JSON.stringify(group.map(index => ({ arquivo: 0, pagina: index + 1 }))) } });
    const name = `parte_${String(i + 1).padStart(3, '0')}.pdf`;
    if (!zip) return { ...result, filename: name };
    size += result.bytes.length;
    if (size > 256 * 1024 * 1024) throw new Error('As partes excedem 256 MB. Escolha menos grupos.');
    entries.push({ name, bytes: result.bytes });
    progress?.({ completed: i + 1, total: groups.length, stage: 'Dividindo PDF' });
  }
  entries.push({ name: 'indice.json', bytes: new TextEncoder().encode(JSON.stringify(groups.map((group, i) => ({ arquivo: entries[i].name, paginas: group.map(n => n + 1) })), null, 2)) });
  return { bytes: zipFiles(entries), filename: 'pdf_dividido.zip', mimeType: 'application/zip' };
}
export function cropPages(doc, selected, fields, progress) {
  let rect; try { rect = JSON.parse(fields.area); } catch { throw new Error('Informe uma área válida para o recorte.'); }
  if (!Array.isArray(rect) || rect.length !== 4 || rect.some(n => !Number.isFinite(n)) || rect[0] < 0 || rect[1] < 0 || rect[2] <= 0 || rect[3] <= 0 || rect[0] + rect[2] > 100.001 || rect[1] + rect[3] > 100.001) throw new Error('O recorte deve ficar dentro da página (0 a 100%).');
  selected.forEach((index, i) => {
    const page = doc.loadPage(index);
    try {
      const [x0, y0, x1, y1] = page.getBounds(), w = x1 - x0, h = y1 - y0;
      const visible = [x0 + w * rect[0] / 100, y0 + h * rect[1] / 100, x0 + w * (rect[0] + rect[2]) / 100, y0 + h * (rect[1] + rect[3]) / 100];
      if (visible[2] - visible[0] < 18 || visible[3] - visible[1] < 18) throw new Error('O recorte deve manter pelo menos 18 pontos de largura e altura.');
      page.getObject().put('CropBox', mupdf.Rect.transform(visible, mupdf.Matrix.invert(page.getTransform())));
    } finally { page.destroy(); }
    progress?.({ completed: i + 1, total: selected.length, stage: 'Recortando páginas' });
  });
  return save(doc, 'paginas_recortadas.pdf');
}
const point = (x, y, m) => [x * m[0] + y * m[2] + m[4], x * m[1] + y * m[3] + m[5]];
function transformPoints(value, matrix) { const data = []; for (let i = 0; i + 1 < value.length; i += 2) data.push(...point(value.get(i).asNumber(), value.get(i + 1).asNumber(), matrix)); return data; }
function clipAnnotation(doc, object, crop) {
  const value = object.get('Rect'); if (!value.isArray() || value.length !== 4) return;
  const rect = value.asJS(), clipped = [Math.max(rect[0], crop[0]), Math.max(rect[1], crop[1]), Math.min(rect[2], crop[2]), Math.min(rect[3], crop[3])];
  if (clipped[2] <= clipped[0] || clipped[3] <= clipped[1]) { object.put('F', object.get('F').asNumber() | 2); return; }
  if (rect.every((n, i) => Math.abs(n - clipped[i]) < .001)) return;
  const wrap = appearance => {
    if (!appearance.isStream()) return appearance;
    const bbox = appearance.get('BBox'), transform = appearance.get('Matrix');
    if (!bbox.isArray() || bbox.length !== 4) return appearance;
    const bounds = mupdf.Rect.transform(bbox.asJS(), transform.isArray() && transform.length === 6 ? transform.asJS() : mupdf.Matrix.identity);
    if (bounds[2] <= bounds[0] || bounds[3] <= bounds[1]) return appearance;
    const sx = (rect[2] - rect[0]) / (bounds[2] - bounds[0]), sy = (rect[3] - rect[1]) / (bounds[3] - bounds[1]);
    // Clip an existing appearance in its original page coordinates. Its new
    // rectangle then scales proportionally without revealing cropped margins.
    return doc.addStream(`q ${sx} 0 0 ${sy} ${rect[0] - sx * bounds[0]} ${rect[1] - sy * bounds[1]} cm /Original Do Q`, { Type: 'XObject', Subtype: 'Form', BBox: clipped, Resources: { XObject: { Original: appearance } } });
  };
  const appearances = object.get('AP');
  if (appearances.isDictionary()) {
    const copy = doc.newDictionary();
    appearances.forEach((appearance, key) => {
      if (appearance.isStream()) copy.put(key, wrap(appearance));
      else if (appearance.isDictionary()) { const states = doc.newDictionary(); appearance.forEach((state, name) => states.put(name, wrap(state))); copy.put(key, states); states.destroy(); }
      else copy.put(key, appearance);
    });
    object.put('AP', copy); copy.destroy();
  }
  object.put('Rect', clipped);
}
function transformAnnotation(doc, object, matrix, scale) {
  const rect = object.get('Rect'); if (rect.isArray() && rect.length === 4) object.put('Rect', mupdf.Rect.transform(Array.from({ length: 4 }, (_, i) => rect.get(i).asNumber()), matrix));
  for (const key of ['QuadPoints', 'Vertices', 'L', 'CL']) { const value = object.get(key); if (value.isArray()) object.put(key, transformPoints(value, matrix)); }
  const ink = object.get('InkList'); if (ink.isArray()) { const lines = []; ink.forEach(line => lines.push(transformPoints(line, matrix))); object.put('InkList', lines); }
  const border = object.get('Border'); if (border.isArray()) { const values = border.asJS(); for (let i = 0; i < Math.min(3, values.length); i++) values[i] *= scale; if (Array.isArray(values[3])) values[3] = values[3].map(n => n * scale); object.put('Border', values); }
  const bs = object.get('BS'); if (bs.isDictionary()) { const copy = doc.newDictionary(); bs.forEach((v, k) => copy.put(k, v)); copy.put('W', bs.get('W').isNumber() ? bs.get('W').asNumber() * scale : scale); const dash = bs.get('D'); if (dash.isArray()) copy.put('D', dash.asJS().map(n => n * scale)); object.put('BS', copy); copy.destroy(); }
  const rd = object.get('RD'); if (rd.isArray()) object.put('RD', rd.asJS().map(n => n * scale));
  let da = object.getInheritable('DA'); if (da.isNull()) da = doc.getTrailer().get('Root', 'AcroForm', 'DA'); if (da.isString()) object.put('DA', doc.newString(da.asString().replace(/(-?(?:\d*\.)?\d+)\s+Tf\b/g, (_, size) => `${Number(size) * scale} Tf`)));
}
function updateDestinations(doc, transforms) {
  const visited = new Set();
  const update = destination => {
    if (!destination.isArray() || visited.has(destination.resolve().pointer)) return;
    visited.add(destination.resolve().pointer);
    const target = destination.get(0); if (!target.isIndirect()) return;
    const matrix = transforms.get(target.asIndirect()); if (!matrix) return;
    const mode = destination.get(1).asName();
    const coordinate = (index, axis) => { const v = destination.get(index); if (v.isNumber()) destination.put(index, v.asNumber() * matrix[axis === 'x' ? 0 : 3] + matrix[axis === 'x' ? 4 : 5]); };
    if (mode === 'XYZ') { coordinate(2, 'x'); coordinate(3, 'y'); }
    if (['FitH', 'FitBH'].includes(mode)) coordinate(2, 'y');
    if (['FitV', 'FitBV'].includes(mode)) coordinate(2, 'x');
    if (mode === 'FitR') { coordinate(2, 'x'); coordinate(3, 'y'); coordinate(4, 'x'); coordinate(5, 'y'); }
  };
  for (let i = 1, total = doc.countObjects(); i < total; i++) {
    const ref = doc.newIndirect(i);
    try { if (ref.isArray()) update(ref); if (ref.isDictionary()) { update(ref.get('Dest')); update(ref.get('D')); } } finally { ref.destroy(); }
  }
  const root = doc.getTrailer().get('Root'); root.get('Dests').forEach(value => update(value.isArray() ? value : value.get('D')));
  const walkNames = (node, depth = 0) => { if (!node.isDictionary()) return; if (depth > 30) throw new Error('Árvore de destinos muito profunda.'); const names = node.get('Names'); for (let i = 1; i < names.length; i += 2) { const v = names.get(i); update(v.isArray() ? v : v.get('D')); } node.get('Kids').forEach(child => walkNames(child, depth + 1)); };
  walkNames(root.get('Names', 'Dests'));
}
export function resizePages(doc, selected, fields, progress) {
  const paper = fields.papel || 'a4', presets = { a4: [210, 297], a3: [297, 420], carta: [215.9, 279.4], oficio: [215.9, 355.6] };
  let dims = paper === 'personalizado' ? [Number(fields.largura), Number(fields.altura)] : presets[paper]?.slice();
  if (!dims || dims.some(n => !Number.isFinite(n) || n < 12.7 || n > 5080)) throw new Error('Use largura e altura de 12,7 a 5080 mm.');
  if (!['retrato', 'paisagem'].includes(fields.orientacao || 'retrato')) throw new Error('Orientação inválida.');
  if (fields.orientacao === 'paisagem') dims.reverse();
  const [width, height] = dims.map(n => n * 72 / 25.4), margin = Number(fields.margem ?? 0) * 72 / 25.4;
  if (!Number.isFinite(margin) || margin < 0 || width - margin * 2 < 18 || height - margin * 2 < 18) throw new Error('A margem deve deixar ao menos 18 pontos de área útil.');
  const transforms = new Map();
  selected.forEach((index, i) => {
    let page = doc.loadPage(index);
    const bounds = page.getBounds(), oldMatrix = page.getTransform(), object = page.getObject();
    const crop = mupdf.Rect.transform(bounds, mupdf.Matrix.invert(oldMatrix));
    const sourceW = bounds[2] - bounds[0], sourceH = bounds[3] - bounds[1], scale = Math.min((width - margin * 2) / sourceW, (height - margin * 2) / sourceH);
    if (![sourceW, sourceH, scale].every(n => Number.isFinite(n) && n > 0)) { page.destroy(); object.destroy(); throw new Error('A página possui dimensões inválidas.'); }
    const rotation = ((object.getInheritable('Rotate').asNumber() % 360) + 360) % 360;
    if (![0, 90, 180, 270].includes(rotation)) { page.destroy(); throw new Error('Rotação da página inválida.'); }
    const target = rotation % 180 ? [0, 0, height, width] : [0, 0, width, height];
    object.put('MediaBox', target); object.put('CropBox', target); object.put('Rotate', rotation); object.put('UserUnit', 1);
    for (const key of ['BleedBox', 'TrimBox', 'ArtBox']) object.put(key, target);
    page.destroy(); page = doc.loadPage(index);
    try {
      const placement = [scale, 0, 0, scale, (width - scale * sourceW) / 2 - bounds[0] * scale, (height - scale * sourceH) / 2 - bounds[1] * scale];
      const matrix = mupdf.Matrix.concat(mupdf.Matrix.concat(oldMatrix, placement), mupdf.Matrix.invert(page.getTransform()));
      transforms.set(object.asIndirect(), matrix);
      const old = object.get('Contents'), content = doc.newArray();
      content.push(doc.addStream(`q ${matrix.map(n => Number(n.toFixed(8))).join(' ')} cm ${crop[0]} ${crop[1]} ${crop[2] - crop[0]} ${crop[3] - crop[1]} re W n\n`, {}));
      if (old.isArray()) old.forEach(value => content.push(value)); else if (!old.isNull()) content.push(old);
      content.push(doc.addStream('\nQ', {})); object.put('Contents', content);
      object.get('Annots').forEach(annotation => { clipAnnotation(doc, annotation, crop); transformAnnotation(doc, annotation, matrix, Math.abs(matrix[0])); });
      content.destroy();
    } finally { page.destroy(); object.destroy(); }
    progress?.({ completed: i + 1, total: selected.length, stage: 'Redimensionando páginas' });
  });
  updateDestinations(doc, transforms);
  return save(doc, 'paginas_redimensionadas.pdf');
}
