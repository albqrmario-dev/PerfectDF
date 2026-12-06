const $ = id => document.getElementById(id);
const round = n => Number(n.toFixed(5));
export function createContentEditor(ctx) {
  const layer = $('content-placement-layer'), drafts = { text: null, image: null }, meta = new Map();
  let viewport = null, base = null, shown = 0, count = 0, generation = 0, gesture = null, previousKind = null;
  let imageLoading = false, imageError = '', imageRequest = 0, imageController = null, textPending = false, textError = '', textKey = '', textPNG = null, measureTimer = null, measureController = null, measureRequest = 0;
  let pageRequest = 0, pagePending = false, restoring = false;
  const kind = () => ctx.key() === 'tab-texto:adicionar-texto' ? 'text' : ctx.key() === 'tab-texto:adicionar-imagem' ? 'image' : null;
  const pageInput = type => $(type === 'text' ? 'input-add-texto-pagina' : 'input-add-imagem-pagina');
  const dimensions = type => meta.get(drafts[type]?.pagina || Number(pageInput(type).value));
  const spec = () => ({ texto: $('input-add-texto-conteudo').value, fonte: $('add-text-font').value, tamanho: Number($('add-text-size').value), cor: $('select-add-texto-cor').value });
  function writeGeometry(type) { const draft = drafts[type]; if (!draft) return; ['x', 'y', 'width', 'height'].forEach((name, i) => { $(`add-${type}-${name}`).value = round(draft.rect[i]); }); }
  function ensureText() {
    if (!$('input-add-texto-conteudo').value.trim()) { drafts.text = null; textPNG = null; clearTimeout(measureTimer); measureController?.abort(); textPending = false; textKey = ''; textError = ''; return; }
    if (drafts.text) return;
    const page = Number(pageInput('text').value), size = meta.get(page); if (!size) return;
    const width = Math.min(300, size.width * .8), x = Math.min(50, size.width * .1), y = Math.min(85, size.height * .2);
    drafts.text = { pagina: page, rect: [x / size.width * 100, y / size.height * 100, width / size.width * 100, 20 / size.height * 100] }; writeGeometry('text');
  }
  function errorFor(type) {
    const draft = drafts[type], size = dimensions(type);
    if (!ctx.file()) return 'Abra um PDF para posicionar o elemento.';
    if (pagePending) return 'Abrindo a página escolhida…';
    if (type === 'image' && imageLoading) return 'Preparando a imagem…';
    if (!draft || !size) return type === 'text' ? 'Digite um texto e aguarde a página carregar.' : imageError || 'Escolha uma imagem para posicionar no PDF.';
    if (!Number.isInteger(draft.pagina) || draft.pagina < 1 || draft.pagina > count) return 'Escolha uma página válida.';
    const r = draft.rect;
    if (r.some(n => !Number.isFinite(n)) || r[0] < 0 || r[1] < 0 || r[2] <= 0 || r[3] <= 0 || r[0] + r[2] > 100.001 || r[1] + r[3] > 100.001) return 'A caixa deve caber na página. Ajuste posição, largura ou tamanho.';
    if (type === 'text') return textError || (textPending ? 'Atualizando a prévia do texto…' : !textPNG ? 'Aguarde a prévia do texto.' : '');
    return imageError;
  }
  async function ensureOriginal() {
    if (ctx.original() || restoring || ctx.busy()) return;
    restoring = true; const token = generation;
    try { await ctx.showOriginal(); } finally { if (token === generation) { restoring = false; render(); } }
  }
  function scheduleText() {
    ensureText(); const draft = drafts.text, size = dimensions('text');
    if (!draft || !size) { ctx.ready(); render(); return; }
    const request = { ...spec(), largura: draft.rect[2] * size.width / 100 }, key = JSON.stringify(request);
    if (key === textKey) { ctx.ready(); render(); return; }
    textKey = key; textError = ''; textPending = true; clearTimeout(measureTimer); measureController?.abort(); const id = ++measureRequest, token = generation;
    measureTimer = setTimeout(async () => {
      const controller = new AbortController(); measureController = controller;
      try {
        const body = new FormData(); body.append('elemento', JSON.stringify(request));
        const response = await window.localPdfRequest('/api/conteudo/medir-texto', { body, signal: controller.signal });
        const result = await response.json(); if (id !== measureRequest || token !== generation || !drafts.text) return;
        drafts.text.rect[3] = result.altura / size.height * 100; textPNG = `data:image/png;base64,${result.png}`; writeGeometry('text');
      } catch (error) { if (id === measureRequest && token === generation && error.name !== 'AbortError') { textError = error.message; textPNG = null; } }
      finally { if (id === measureRequest && token === generation) { textPending = false; ctx.ready(); render(); } }
    }, 120);
    ctx.ready(); render();
  }
  function readGeometry(type, changedName) {
    const draft = drafts[type], size = dimensions(type); if (!draft || !size) return;
    draft.rect = ['x', 'y', 'width', 'height'].map(name => Number($(`add-${type}-${name}`).value));
    if (type === 'image' && $('add-image-lock').checked) {
      if (changedName === 'height') draft.rect[2] = draft.rect[3] * size.height * draft.ratio / size.width;
      else draft.rect[3] = draft.rect[2] * size.width / draft.ratio / size.height;
      $(`add-${type}-height`).value = round(draft.rect[3]);
    }
  }
  async function movePage(type) {
    const value = Number(pageInput(type).value);
    if (!Number.isInteger(value) || value < 1 || value > count) { ctx.feedback('Escolha uma página válida.', 'error'); return; }
    const token = generation, request = ++pageRequest;
    if (drafts[type]) drafts[type].pagina = value;
    pagePending = true; ctx.ready();
    try {
      await ensureOriginal(); await ctx.goPage(value);
      if (request !== pageRequest || token !== generation) return;
      if (drafts[type] && dimensions(type)) {
        if (type === 'text') { textKey = ''; scheduleText(); }
        else if ($('add-image-lock').checked) { const size = dimensions(type); drafts.image.rect[3] = drafts.image.rect[2] * size.width / drafts.image.ratio / size.height; writeGeometry(type); }
      }
    } catch (error) { if (token === generation) ctx.feedback(error.message, 'error'); }
    finally { if (token === generation && request === pageRequest) { pagePending = false; ctx.ready(); render(); } }
  }
  for (const type of ['text', 'image']) {
    for (const [name, label] of [['x', 'Esquerda (%)'], ['y', 'Topo (%)'], ['width', 'Largura (%)'], ['height', type === 'text' ? 'Altura calculada (%)' : 'Altura (%)']]) {
      const row = document.createElement('div'); row.className = 'form-row'; const title = document.createElement('label'); title.htmlFor = `add-${type}-${name}`; title.textContent = label;
      const input = document.createElement('input'); input.id = title.htmlFor; input.className = 'input-control'; input.type = 'number'; input.min = name === 'x' || name === 'y' ? 0 : 0.1; input.max = 100; input.step = 0.1; if (type === 'text' && name === 'height') input.readOnly = true;
      input.addEventListener('input', () => { ensureOriginal(); if (type === 'text') ensureText(); readGeometry(type, name); if (type === 'text') scheduleText(); else { ctx.ready(); render(); } }); row.append(title, input); $(`add-${type}-geometry`).append(row);
    }
    for (const [label, axis, value] of [['Esquerda', 0, 0], ['Centro horizontal', 0, .5], ['Direita', 0, 1], ['Topo', 1, 0], ['Centro vertical', 1, .5], ['Base', 1, 1]]) {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'btn btn-text'; button.textContent = label; button.setAttribute('aria-label', `Alinhar ${type === 'text' ? 'texto' : 'imagem'}: ${label.toLowerCase()}`);
      button.addEventListener('click', () => { if (!drafts[type] || ctx.busy()) return; ensureOriginal(); drafts[type].rect[axis] = (100 - drafts[type].rect[axis + 2]) * value; writeGeometry(type); ctx.changed(layer); render(); }); $(`add-${type}-align`).append(button);
    }
    pageInput(type).addEventListener('change', () => movePage(type));
    $(`add-${type}-remove`).addEventListener('click', () => remove(type));
  }
  for (const id of ['input-add-texto-conteudo', 'add-text-font', 'add-text-size', 'select-add-texto-cor']) $(id).addEventListener('input', () => { ensureOriginal(); scheduleText(); });
  $('add-image-lock').addEventListener('change', () => { readGeometry('image', 'width'); ctx.ready(); render(); });
  $('input-add-imagem-arquivo').addEventListener('change', async event => {
    const file = event.target.files[0]; event.target.value = ''; if (!file) return;
    const token = generation, request = ++imageRequest; imageController?.abort(); imageController = new AbortController(); const imageSignal = imageController.signal; imageLoading = true; imageError = ''; ctx.ready(); render(); let bitmap;
    try {
      if (!/\.(png|jpe?g)$/i.test(file.name) || !file.size || file.size > 50 * 1024 * 1024) throw new Error('Escolha uma imagem PNG ou JPG de até 50 MB.');
      const body = new FormData(); body.append('imagem', file);
      await window.localPdfRequest('/api/conteudo/inspecionar-imagem', { body, signal: imageSignal });
      if (token !== generation || request !== imageRequest) return;
      bitmap = await createImageBitmap(file);
      if (bitmap.width * bitmap.height > 40000000) throw new Error('A imagem deve ter até 40 megapixels.');
      const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
      let blob;
      try { canvas.getContext('2d').drawImage(bitmap, 0, 0); blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png')); }
      finally { canvas.width = canvas.height = 0; }
      if (!blob || blob.size > 100 * 1024 * 1024) throw new Error('A imagem normalizada ficou grande demais. Reduza suas dimensões.');
      await ensureOriginal(); if (token !== generation || request !== imageRequest || kind() !== 'image') return;
      const page = Number(pageInput('image').value), size = meta.get(page); if (!size) throw new Error('Aguarde a página carregar antes de escolher a imagem.');
      const ratio = bitmap.width / bitmap.height, w = Math.min(size.width * .4, size.height * .4 * ratio), h = w / ratio;
      if (drafts.image?.url) URL.revokeObjectURL(drafts.image.url);
      drafts.image = { pagina: page, rect: [(size.width - w) / size.width * 50, (size.height - h) / size.height * 50, w / size.width * 100, h / size.height * 100], ratio, nome: file.name, file: new File([blob], 'imagem.png', { type: 'image/png' }), url: URL.createObjectURL(blob) };
      $('add-image-lock').checked = true; writeGeometry('image'); ctx.changed(layer);
    } catch (error) { if (token === generation && request === imageRequest) { imageError = error.message; ctx.feedback('Não foi possível preparar a imagem: ' + error.message, 'error'); } }
    finally { bitmap?.close(); if (token === generation && request === imageRequest) { imageLoading = false; ctx.ready(); render(); } }
  });
  function remove(type) {
    if (type === 'text') { $('input-add-texto-conteudo').value = ''; measureRequest++; measureController?.abort(); clearTimeout(measureTimer); textPending = false; textPNG = null; textKey = ''; textError = ''; }
    else { imageRequest++; imageController?.abort(); imageLoading = false; imageError = ''; if (drafts.image?.url) URL.revokeObjectURL(drafts.image.url); }
    drafts[type] = null; gesture = null; ctx.changed(layer); ctx.ready(); render();
  }
  const basePoint = event => { const r = $('pdf-canvas').getBoundingClientRect(); return base.convertToViewportPoint(...viewport.convertToPdfPoint((event.clientX - r.left) * viewport.width / r.width, (event.clientY - r.top) * viewport.height / r.height)); };
  function transform(type, rect, dx, dy, resizing) {
    const size = dimensions(type), draft = drafts[type]; if (!size || !draft) return;
    let [x, y, w, h] = rect;
    if (!resizing) { x = Math.max(0, Math.min(x + dx, size.width - w)); y = Math.max(0, Math.min(y + dy, size.height - h)); }
    else if (type === 'text' || $('add-image-lock').checked) {
      let factor = Math.max((w + dx) / w, (h + dy) / h);
      const upper = Math.min((size.width - x) / w, (size.height - y) / h, type === 'text' ? 96 / gesture.fontSize : Infinity);
      const lower = Math.min(upper, type === 'text' ? 8 / gesture.fontSize : Math.max(4 / w, 4 / h)); factor = Math.min(upper, Math.max(lower, factor));
      w *= factor; h *= factor; if (type === 'text') $('add-text-size').value = round(gesture.fontSize * factor);
    } else { w = Math.max(4, Math.min(w + dx, size.width - x)); h = Math.max(4, Math.min(h + dy, size.height - y)); }
    draft.rect = [x / size.width * 100, y / size.height * 100, w / size.width * 100, h / size.height * 100]; writeGeometry(type);
    ctx.changed(layer); if (resizing && type === 'text') scheduleText(); render();
  }
  layer.addEventListener('pointermove', event => { if (gesture?.id !== event.pointerId) return; const p = basePoint(event); transform(gesture.type, gesture.rect, p[0] - gesture.start[0], p[1] - gesture.start[1], gesture.resize); });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) layer.addEventListener(event, () => { const hadGesture = Boolean(gesture); gesture = null; if (event === 'pointerup' && hadGesture) layer.querySelector('.content-placement')?.focus({ preventScroll: true }); });
  function render() {
    const restoreFocus = layer.contains(document.activeElement) && !ctx.busy();
    layer.replaceChildren(); const type = kind();
    for (const current of ['text', 'image']) {
      const reason = errorFor(current), draft = drafts[current];
      $(`add-${current}-status`).textContent = reason || `${current === 'text' ? 'Texto' : draft?.nome || 'Imagem'} na página ${draft.pagina}. Arraste, redimensione ou use os ajustes abaixo.`;
      $(`add-${current}-remove`).disabled = ctx.busy() || !draft;
      $(`add-${current}-align`).querySelectorAll('button').forEach(button => { button.disabled = ctx.busy() || !draft; });
      for (const name of ['x', 'y', 'width', 'height']) $(`add-${current}-${name}`).disabled = ctx.busy() || !draft || current === 'image' && name === 'height' && $('add-image-lock').checked;
      pageInput(current).disabled = ctx.busy();
    }
    for (const id of ['input-add-texto-conteudo', 'add-text-font', 'add-text-size', 'select-add-texto-cor', 'input-add-imagem-arquivo', 'add-image-lock']) $(id).disabled = ctx.busy() || id === 'input-add-imagem-arquivo' && imageLoading;
    const draft = drafts[type];
    if (!type || !ctx.original() || !viewport || !base || !draft || draft.pagina !== shown || (errorFor(type) && !(type === 'text' && textPending && textPNG && errorFor(type) === 'Atualizando a prévia do texto…'))) return;
    const size = dimensions(type), [x, y, w, h] = draft.rect.map((n, i) => n * (i % 2 === 0 ? size.width : size.height) / 100);
    const project = (px, py) => viewport.convertToViewportPoint(...base.convertToPdfPoint(px, py));
    const a = project(x, y), b = project(x + w, y), c = project(x, y + h);
    const box = document.createElement('div'); box.className = 'content-placement'; box.tabIndex = 0; box.role = 'group'; box.setAttribute('aria-label', `${type === 'text' ? 'Texto' : 'Imagem'} posicionado: arraste ou use as setas para mover`);
    Object.assign(box.style, { width: `${w}px`, height: `${h}px`, transform: `matrix(${(b[0] - a[0]) / w}, ${(b[1] - a[1]) / w}, ${(c[0] - a[0]) / h}, ${(c[1] - a[1]) / h}, ${a[0]}, ${a[1]})` });
    const image = document.createElement('img'); image.src = type === 'text' ? textPNG : draft.url; image.alt = type === 'text' ? spec().texto : draft.nome; image.draggable = false; box.append(image);
    const resize = document.createElement('button'); resize.type = 'button'; resize.className = 'content-resize'; resize.setAttribute('aria-label', `Redimensionar ${type === 'text' ? 'texto' : 'imagem'}`); resize.disabled = ctx.busy(); const scale = Math.hypot((b[0] - a[0]) / w, (b[1] - a[1]) / w); Object.assign(resize.style, { width: `${32 / scale}px`, height: `${32 / scale}px`, right: `${-12 / scale}px`, bottom: `${-12 / scale}px`, borderWidth: `${2 / scale}px` }); box.append(resize);
    box.addEventListener('pointerdown', event => { if (ctx.busy() || event.button !== 0) return; event.preventDefault(); box.focus(); gesture = { type, id: event.pointerId, start: basePoint(event), rect: [x, y, w, h], resize: event.target === resize, fontSize: Number($('add-text-size').value) }; layer.setPointerCapture(event.pointerId); });
    box.addEventListener('keydown', event => {
      if (ctx.busy() || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '-', 'Delete', 'Backspace'].includes(event.key)) return;
      event.preventDefault(); if (['Delete', 'Backspace'].includes(event.key)) { remove(type); return; }
      const step = event.shiftKey ? 10 : 1, resizing = event.key === '+' || event.key === '-';
      gesture = { fontSize: Number($('add-text-size').value) };
      const screenDx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0, screenDy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
      const moved = base.convertToViewportPoint(...viewport.convertToPdfPoint(a[0] + screenDx, a[1] + screenDy));
      transform(type, [x, y, w, h], resizing ? w * (event.key === '+' ? .05 : -.05) : moved[0] - x, resizing ? h * (event.key === '+' ? .05 : -.05) : moved[1] - y, resizing);
      gesture = null; layer.querySelector('.content-placement')?.focus();
    });
    layer.append(box); if (restoreFocus) box.focus({ preventScroll: true });
  }
  function sync() {
    const type = kind(); if (ctx.busy()) gesture = null;
    if (type !== previousKind) { gesture = null; previousKind = type; if (type && !drafts[type]) pageInput(type).value = shown || 1; }
    render();
  }
  return { sync,
    state() { const type = kind(); return type ? { ready: !errorFor(type) && !ctx.busy() } : null; },
    data() { const type = kind(), reason = type && errorFor(type); if (!type || reason) throw new Error(reason || 'Escolha um elemento para inserir.'); const draft = drafts[type]; return { element: { tipo: type === 'text' ? 'texto' : 'imagem', pagina: draft.pagina, rect: draft.rect, ...(type === 'text' ? spec() : {}) }, image: type === 'image' ? draft.file : null }; },
    viewport(current, normal, number, total) { if (viewport && (viewport.scale !== current.scale || viewport.rotation !== current.rotation || shown !== number)) gesture = null; viewport = current; base = normal; shown = number; count = total; for (const type of ['text', 'image']) pageInput(type).max = total; if (ctx.original()) { meta.set(number, { width: normal.width, height: normal.height }); if (kind() === 'text' && $('input-add-texto-conteudo').value.trim()) scheduleText(); } sync(); },
    reset() { generation++; imageRequest++; imageController?.abort(); measureRequest++; pageRequest++; clearTimeout(measureTimer); measureController?.abort(); if (drafts.image?.url) URL.revokeObjectURL(drafts.image.url); drafts.text = drafts.image = null; meta.clear(); viewport = base = null; shown = count = 0; imageLoading = textPending = pagePending = restoring = false; textPNG = null; textKey = textError = imageError = ''; gesture = null; $('input-add-texto-conteudo').value = ''; $('input-add-imagem-arquivo').value = ''; for (const type of ['text', 'image']) pageInput(type).value = 1; render(); },
  };
}
