const $ = id => document.getElementById(id);
function pageRange(spec, total) {
  if (!spec.trim()) return Array.from({ length: total }, (_, i) => i + 1);
  const values = [];
  for (const part of spec.split(',')) {
    const match = part.trim().match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/);
    if (!match) throw new Error('Use páginas como 1, 3-5.');
    const first = Number(match[1]), last = Number(match[2] || first);
    if (first < 1 || last < first || last > total || last - first + values.length > 1000) throw new Error(`Escolha páginas entre 1 e ${total}, até 1000 no resultado.`);
    for (let number = first; number <= last; number++) values.push(number);
  }
  if (values.length > 1000) throw new Error('O resultado aceita até 1000 páginas.');
  return values;
}
export function createPageOrganizer({ file, active, busy, changed, feedback }) {
  const container = $('page-organizer'), orderInput = $('input-paginas-ordem');
  let source = null, files = [], catalog = [], entries = [], selected = new Set(), thumbs = new Map(), generation = 0, serial = 0;
  let importing = false, thumbnailsRunning = false, resumeThumbnails = false, initialized = false, dragged = null;
  const jobs = new Set();
  const valid = token => token === generation && source && source === file();
  const entry = (catalogId, giro = 0) => ({ id: ++serial, catalogId, giro });
  const definition = item => catalog[item.catalogId - 1];
  function reset() {
    generation++; for (const task of jobs) task.destroy().catch(() => {}); jobs.clear();
    source = null; files = []; catalog = []; entries = []; selected.clear(); thumbs.clear(); initialized = false; importing = false; thumbnailsRunning = false; resumeThumbnails = false;
    container.replaceChildren(); orderInput.value = ''; $('organizer-status').textContent = ''; $('organizer-insert-position').value = 0; sync();
  }
  async function withDocument(input, token, callback) {
    const bytes = await input.arrayBuffer(); if (!valid(token)) return;
    const task = window.pdfjsLib.getDocument({ data: bytes, isEvalSupported: false }); jobs.add(task);
    try { const doc = await task.promise; if (valid(token)) return await callback(doc); }
    finally { jobs.delete(task); await task.destroy(); }
  }
  function updateSelection() {
    selected = new Set([...selected].filter(id => entries.some(item => item.id === id)));
    $('organizer-status').textContent = importing ? 'Lendo páginas do arquivo adicional…' : `${selected.size} de ${entries.length} página(s) selecionada(s).`;
    const unavailable = !initialized || importing || busy();
    for (const id of ['move-up', 'move-down', 'rotate', 'duplicate', 'delete', 'extract']) $('organizer-' + id).disabled = unavailable || !selected.size;
    $('organizer-delete').disabled ||= selected.size >= entries.length;
    $('organizer-duplicate').disabled ||= entries.length + selected.size > 1000;
    for (const id of ['select-all', 'clear-selection', 'add-blank', 'insert-pdf']) $('organizer-' + id).disabled = unavailable;
    $('organizer-insert-position').max = entries.length;
    orderInput.disabled = unavailable;
    container.querySelectorAll('button').forEach(button => { button.disabled = unavailable || button.dataset.boundaryDisabled === 'true'; });
    container.querySelectorAll('input[type=checkbox]').forEach(input => { input.disabled = unavailable; });
    container.querySelectorAll('.page-thumbnail').forEach(card => { card.draggable = !unavailable; });
  }
  function draw(focusId) {
    container.replaceChildren();
    entries.forEach((item, index) => {
      const page = definition(item), card = document.createElement('div'); card.className = 'page-thumbnail'; card.classList.toggle('selected', selected.has(item.id)); card.draggable = !busy() && !importing;
      const label = document.createElement('label'); label.className = 'organizer-page-label';
      const checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.checked = selected.has(item.id); checkbox.disabled = busy() || importing; checkbox.id = `organizer-page-${item.id}`;
      checkbox.setAttribute('aria-label', `Selecionar ${page.label}, posição ${index + 1}`); checkbox.addEventListener('input', event => event.stopPropagation()); checkbox.addEventListener('change', event => { event.stopPropagation(); selectionChange(); });
      const selectionChange = () => { checkbox.checked ? selected.add(item.id) : selected.delete(item.id); card.classList.toggle('selected', checkbox.checked); updateSelection(); };
      const name = document.createElement('span'); name.textContent = page.label; label.append(checkbox, name); card.append(label);
      const number = document.createElement('small'); number.textContent = `Número ${item.catalogId} · posição ${index + 1}`; card.append(number);
      if (page.branco) { const blank = document.createElement('div'); blank.className = 'organizer-blank'; blank.textContent = 'Em branco'; card.append(blank); }
      else { const image = document.createElement('img'); image.dataset.page = item.catalogId; image.alt = `Miniatura de ${page.label}`; if (thumbs.has(item.catalogId)) image.src = thumbs.get(item.catalogId); image.style.transform = `rotate(${item.giro}deg)`; card.append(image); }
      if (item.giro) { const rotation = document.createElement('small'); rotation.textContent = `Rotação adicional: ${item.giro}°`; card.append(rotation); }
      const move = target => { const [moved] = entries.splice(index, 1); entries.splice(target, 0, moved); commit(`organizer-page-${item.id}`); };
      for (const [text, action, disabled] of [
        ['Mover antes', () => move(index - 1), index === 0], ['Mover depois', () => move(index + 1), index === entries.length - 1],
        ['Duplicar', () => { entries.splice(index + 1, 0, entry(item.catalogId, item.giro)); commit(); }, entries.length >= 1000],
        ['Remover', () => { entries.splice(index, 1); commit(); }, entries.length === 1],
      ]) {
        const button = document.createElement('button'); button.type = 'button'; button.textContent = text; button.dataset.boundaryDisabled = String(disabled); button.disabled = disabled || busy() || importing;
        button.setAttribute('aria-label', `${text}: ${page.label.toLowerCase()}, posição ${index + 1}`); button.addEventListener('click', action); card.append(button);
      }
      card.addEventListener('dragstart', event => {
        if (busy() || importing) { event.preventDefault(); return; }
        dragged = selected.has(item.id) ? entries.filter(item => selected.has(item.id)).map(item => item.id) : [item.id];
        event.dataTransfer.setData('text/plain', dragged.join(','));
      });
      card.addEventListener('dragover', event => event.preventDefault());
      card.addEventListener('drop', event => {
        event.preventDefault(); if (!dragged || busy() || importing || dragged.includes(item.id)) return;
        const ids = new Set(dragged), group = entries.filter(item => ids.has(item.id)), remaining = entries.filter(item => !ids.has(item.id));
        remaining.splice(remaining.findIndex(target => target.id === item.id), 0, ...group); entries = remaining; dragged = null; commit();
      });
      card.addEventListener('dragend', () => { dragged = null; }); container.append(card);
    });
    updateSelection(); if (focusId) document.getElementById(focusId)?.focus();
  }
  function commit(focusId) { orderInput.value = entries.map(item => item.catalogId).join(', '); changed(orderInput); draw(focusId); }
  function parseOrder() {
    if (!initialized) throw new Error('Aguarde a leitura das páginas do organizador.');
    const values = pageRange(orderInput.value, catalog.length);
    if (!orderInput.value.trim()) throw new Error('Informe a ordem das páginas.');
    if (values.join(',') === entries.map(item => item.catalogId).join(',')) return;
    const available = new Map();
    for (const item of entries) { if (!available.has(item.catalogId)) available.set(item.catalogId, []); available.get(item.catalogId).push(item); }
    entries = values.map(id => available.get(id)?.shift() || entry(id)); draw();
  }
  orderInput.addEventListener('change', () => { try { parseOrder(); } catch (error) { feedback(error.message, 'error'); } });
  $('organizer-select-all').addEventListener('click', () => { selected = new Set(entries.map(item => item.id)); draw(); });
  $('organizer-clear-selection').addEventListener('click', () => { selected.clear(); draw(); });
  for (const [id, direction] of [['move-up', -1], ['move-down', 1]]) $('organizer-' + id).addEventListener('click', () => {
    if (busy() || importing) return;
    if (direction < 0) for (let i = 1; i < entries.length; i++) { if (selected.has(entries[i].id) && !selected.has(entries[i - 1].id)) [entries[i - 1], entries[i]] = [entries[i], entries[i - 1]]; }
    else for (let i = entries.length - 2; i >= 0; i--) { if (selected.has(entries[i].id) && !selected.has(entries[i + 1].id)) [entries[i], entries[i + 1]] = [entries[i + 1], entries[i]]; }
    commit();
  });
  $('organizer-rotate').addEventListener('click', () => { for (const item of entries) if (selected.has(item.id)) item.giro = (item.giro + 90) % 360; commit(); });
  $('organizer-duplicate').addEventListener('click', () => {
    if (entries.length + selected.size > 1000) return;
    const clones = entries.filter(item => selected.has(item.id)).map(item => entry(item.catalogId, item.giro));
    const last = entries.findLastIndex(item => selected.has(item.id)); entries.splice(last + 1, 0, ...clones); selected = new Set(clones.map(item => item.id)); commit();
  });
  $('organizer-delete').addEventListener('click', () => { if (selected.size < entries.length) { entries = entries.filter(item => !selected.has(item.id)); selected.clear(); commit(); } });
  $('organizer-extract').addEventListener('click', () => { if (selected.size) { entries = entries.filter(item => selected.has(item.id)); commit(); } });
  function insertPosition() { const position = Number($('organizer-insert-position').value); if (!Number.isInteger(position) || position < 0 || position > entries.length) throw new Error(`Escolha uma posição entre 0 e ${entries.length}.`); return position; }
  function insert(definitions, position) {
    if (entries.length + definitions.length > 1000) throw new Error('O resultado aceita até 1000 páginas.');
    const additions = definitions.map(page => { catalog.push(page); return entry(catalog.length); });
    entries.splice(position, 0, ...additions); selected = new Set(additions.map(item => item.id)); $('organizer-insert-position').value = position + additions.length; commit();
  }
  $('organizer-add-blank').addEventListener('click', () => {
    try {
      const position = insertPosition(), mode = $('organizer-blank-size').value;
      const neighbor = entries[Math.min(Math.max(position - 1, 0), entries.length - 1)], size = mode === 'a4' ? [595.28, 841.89] : mode === 'letter' ? [612, 792] : [...definition(neighbor).size];
      if (mode === 'same' && neighbor.giro % 180) size.reverse();
      insert([{ branco: size, size, label: 'Página em branco' }], position);
    } catch (error) { feedback(error.message, 'error'); }
  });
  $('organizer-insert-pdf').addEventListener('change', async event => {
    const input = event.target.files[0]; event.target.value = ''; if (!input) return;
    const token = generation;
    try {
      const position = insertPosition(), spec = $('organizer-import-pages').value;
      if (!/\.pdf$/i.test(input.name) || files.length >= 21 || files.reduce((sum, file) => sum + file.size, input.size) > 200 * 1024 * 1024) throw new Error('Use até 20 PDFs adicionais, somando no máximo 200 MB com o original.');
      importing = true; updateSelection();
      const definitions = await withDocument(input, token, async doc => {
        const selected = pageRange(spec, doc.numPages);
        if (entries.length + selected.length > 1000) throw new Error('O resultado aceita até 1000 páginas.');
        const pages = [];
        for (const number of selected) { const page = await doc.getPage(number), view = page.getViewport({ scale: 1 }); pages.push({ arquivo: files.length, pagina: number, size: [view.width, view.height], label: `${input.name} — página ${number}` }); }
        return pages;
      });
      if (!definitions || !valid(token) || !active()) return;
      files.push(input); insert(definitions, position);
    } catch (error) { if (valid(token)) feedback(`Não foi possível inserir o PDF: ${error.message}`, 'error'); }
    finally { if (valid(token)) { importing = false; draw(); await loadThumbnails(token); } }
  });
  async function loadThumbnails(token) {
    if (thumbnailsRunning || !valid(token)) return;
    thumbnailsRunning = true;
    try {
      for (let fileIndex = 0; fileIndex < files.length && valid(token) && active(); fileIndex++) {
        const pages = catalog.map((page, index) => ({ ...page, id: index + 1 })).filter(page => page.arquivo === fileIndex && !thumbs.has(page.id));
        if (!pages.length) continue;
        await withDocument(files[fileIndex], token, async doc => {
          for (const item of pages) {
            if (!valid(token) || !active()) break;
            const page = await doc.getPage(item.pagina), view = page.getViewport({ scale: 1 }), viewport = page.getViewport({ scale: Math.min(0.25, 140 / Math.max(view.width, view.height)) });
            const canvas = document.createElement('canvas'); canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
            try {
              await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
              if (valid(token)) { thumbs.set(item.id, canvas.toDataURL()); container.querySelectorAll(`img[data-page="${item.id}"]`).forEach(image => { image.src = thumbs.get(item.id); }); }
            } finally { canvas.width = canvas.height = 0; page.cleanup(); }
          }
        });
      }
    } catch (error) { if (valid(token)) feedback(`Não foi possível carregar uma miniatura: ${error.message}`, 'error'); }
    finally { if (valid(token)) { thumbnailsRunning = false; if (resumeThumbnails && active()) { resumeThumbnails = false; queueMicrotask(() => loadThumbnails(token)); } } }
  }
  async function open() {
    const current = file(); if (!current) return;
    if (source !== current) reset();
    if (initialized) { draw(); if (thumbnailsRunning) resumeThumbnails = true; await loadThumbnails(generation); return; }
    if (source) return;
    source = current; files = [current]; const token = generation;
    try {
      await withDocument(current, token, async doc => {
        if (doc.numPages > 1000) throw new Error('Este organizador aceita documentos de até 1000 páginas.');
        const definitions = [];
        for (let index = 0; index < doc.numPages; index++) { if (!valid(token)) return; const page = await doc.getPage(index + 1), viewport = page.getViewport({ scale: 1 }); definitions.push({ arquivo: 0, pagina: index + 1, size: [viewport.width, viewport.height], label: `Página ${index + 1}` }); }
        if (!valid(token)) return;
        catalog = definitions; entries = catalog.map((_, index) => entry(index + 1)); initialized = true; $('organizer-insert-position').value = entries.length; orderInput.value = entries.map(item => item.catalogId).join(', '); draw();
      });
      await loadThumbnails(token);
    } catch (error) { if (valid(token)) { source = null; feedback(`Não foi possível abrir o organizador: ${error.message}`, 'error'); } }
  }
  function payload() {
    if (importing) throw new Error('Aguarde a inserção do PDF terminar.');
    parseOrder();
    const usedSources = [0, ...new Set(entries.map(item => definition(item).arquivo).filter(index => index !== undefined && index !== 0))];
    return { files: usedSources.map(index => files[index]), organization: entries.map(item => { const page = definition(item); return page.branco ? { branco: page.branco, giro: item.giro } : { arquivo: usedSources.indexOf(page.arquivo), pagina: page.pagina, giro: item.giro }; }) };
  }
  function sync() { updateSelection(); }
  return { open, reset, payload, sync };
}
