import * as mupdf from './vendor/mupdf/mupdf.js';

function duplicatePage(doc, index, usedNames) {
  const source = doc.findPage(index), copy = doc.newDictionary();
  source.forEach((value, key) => { if (!['Parent', 'Annots'].includes(key)) copy.put(key, value); });
  for (const key of ['Resources', 'MediaBox', 'CropBox', 'Rotate']) { const value = source.getInheritable(key); if (!value.isNull()) copy.put(key, value); }
  const reference = doc.addObject(copy), annotations = doc.newArray(), pairs = [];
  source.get('Annots').forEach(annotation => {
    const clone = doc.newDictionary(); annotation.forEach((value, key) => clone.put(key, value)); clone.put('P', reference);
    if (annotation.get('Subtype').asName() === 'Widget') {
      let field = annotation, name = '', depth = 0;
      while (!field.isNull() && depth++ < 50) { const part = field.get('T').asString(); if (part) name = part + (name ? '_' + name : ''); field = field.get('Parent'); }
      for (const key of ['FT', 'V', 'DV', 'Ff', 'DA', 'Q', 'MaxLen', 'Opt']) { const value = annotation.getInheritable(key); if (!value.isNull()) clone.put(key, value); }
      clone.delete('Parent'); clone.delete('Kids');
      let suffix = 2; while (usedNames.has(`${name || 'campo'}_copia${suffix}`)) suffix++;
      const unique = `${name || 'campo'}_copia${suffix}`; usedNames.add(unique); clone.put('T', doc.newString(unique));
      const appearance = annotation.get('AP');
      if (!appearance.isNull()) { const independent = doc.newDictionary(); appearance.forEach((value, key) => { if (value.isDictionary() && !value.isStream()) { const states = doc.newDictionary(); value.forEach((state, stateName) => states.put(stateName, state)); independent.put(key, states); } else independent.put(key, value); }); clone.put('AP', independent); }
    }
    const ref = doc.addObject(clone); annotations.push(ref); pairs.push({ original: annotation, clone: ref });
    if (annotation.get('Subtype').asName() === 'Widget') doc.getTrailer().get('Root', 'AcroForm', 'Fields').push(ref);
  });
  for (const pair of pairs) for (const key of ['Popup', 'Parent']) {
    if (pair.clone.get('Subtype').asName() === 'Widget') continue;
    const linked = pair.original.get(key);
    const replacement = pairs.find(other => linked.isIndirect() && other.original.asIndirect() === linked.asIndirect());
    if (replacement) pair.clone.put(key, replacement.clone);
  }
  if (annotations.length) copy.put('Annots', annotations);
  // addObject copies the dictionary; write Annots to the stored object as well.
  if (annotations.length) reference.put('Annots', annotations);
  doc.insertPage(-1, reference);
  return doc.countPages() - 1;
}

export function organizePages(files, fields, processPdf, progress) {
  const entries = JSON.parse(fields.organizacao || '[]');
  if (!Array.isArray(entries) || !entries.length || entries.length > 1000 || !files.length || files.length > 21) throw new Error('Organize entre 1 e 1000 páginas, usando até 20 PDFs adicionais.');
  if (files.reduce((sum, file) => sum + file.bytes.byteLength, 0) > 200 * 1024 * 1024) throw new Error('Os PDFs da organização excedem 200 MB no total.');
  const counts = [], offsets = []; let offset = 0;
  for (const file of files) {
    const doc = mupdf.Document.openDocument(file.bytes, 'application/pdf').asPDF();
    try { if (!doc || doc.needsPassword()) throw new Error('Use PDFs válidos e sem senha para inserir páginas.'); offsets.push(offset); counts.push(doc.countPages()); offset += doc.countPages(); }
    finally { doc?.destroy(); }
  }
  for (const entry of entries) {
    if (!entry || (entry.branco ? !Array.isArray(entry.branco) || entry.branco.length !== 2 || entry.branco.some(size => !Number.isFinite(size) || size < 36 || size > 14400)
      : !Number.isInteger(entry.arquivo) || entry.arquivo < 0 || entry.arquivo >= files.length || !Number.isInteger(entry.pagina) || entry.pagina < 1 || entry.pagina > counts[entry.arquivo])) throw new Error('Uma página ou tamanho inserido é inválido.');
    if (entry.giro !== undefined && ![0, 90, 180, 270].includes(entry.giro)) throw new Error('Rotação inválida na organização.');
  }
  const combined = files.length === 1 ? files[0].bytes : processPdf({ operation: 'paginas/juntar', files }).bytes;
  const doc = mupdf.Document.openDocument(combined, 'application/pdf').asPDF();
  try {
    const used = new Set(), names = new Set(), baseRotations = new Map(), indices = [];
    for (let i = 0; i < doc.countPages(); i++) { const page = doc.loadPage(i); try { for (const widget of page.getWidgets()) names.add(widget.getName()); } finally { page.destroy(); } }
    for (const [position, entry] of entries.entries()) {
      let index;
      if (entry.branco) { const [w, h] = entry.branco; const page = doc.addPage([0, 0, w, h], 0, {}, ''); try { doc.insertPage(-1, page); } finally { page.destroy(); } index = doc.countPages() - 1; doc.findPage(index).put('Rotate', entry.giro || 0); }
      else {
        const sourceIndex = offsets[entry.arquivo] + entry.pagina - 1;
        if (!baseRotations.has(sourceIndex)) baseRotations.set(sourceIndex, doc.findPage(sourceIndex).getInheritable('Rotate').asNumber());
        index = used.has(sourceIndex) ? duplicatePage(doc, sourceIndex, names) : sourceIndex;
        used.add(sourceIndex);
        doc.findPage(index).put('Rotate', (baseRotations.get(sourceIndex) + (entry.giro || 0)) % 360);
      }
      indices.push(index); progress?.({ completed: position + 1, total: entries.length, stage: 'Organizando páginas' });
    }
    doc.rearrangePages(indices);
    // Drop field references to pages removed from the result, retaining only visible widgets.
    const visible = new Set();
    for (let i = 0; i < doc.countPages(); i++) { const page = doc.loadPage(i); try { for (const widget of page.getWidgets()) visible.add(widget.getObject().asIndirect()); } finally { page.destroy(); } }
    const form = doc.getTrailer().get('Root', 'AcroForm');
    if (!form.isNull()) {
      const prune = (field, depth = 0) => {
        if (depth > 50) throw new Error('Estrutura de formulário muito profunda para organizar com segurança.');
        if (field.get('Subtype').asName() === 'Widget') return visible.has(field.asIndirect());
        const kids = field.get('Kids'), retained = doc.newArray();
        kids.forEach(child => { if (prune(child, depth + 1)) retained.push(child); });
        field.put('Kids', retained); return retained.length > 0;
      };
      const retained = doc.newArray(); form.get('Fields').forEach(field => { if (prune(field)) retained.push(field); }); form.put('Fields', retained);
    }
    const output = doc.saveToBuffer({ garbage: 4, compress: true, 'compress-fonts': true, 'compress-images': true });
    try { return { bytes: output.asUint8Array().slice(), filename: 'paginas_organizadas.pdf', mimeType: 'application/pdf' }; }
    finally { output.destroy(); }
  } finally { doc.destroy(); }
}
