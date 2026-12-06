export function createRegionEditor({ key, original, pageNumber, goPage, showOriginal, changed, error, busy, marks }) {
  const $ = id => document.getElementById(id), layer = $('region-layer');
  let viewport = null, base = null, shown = 0, drawing = false, gesture = null, activeKind = null;
  const kind = () => key() === 'tab-seguranca:remover-conteudo' && $('redact-mode').value === 'areas' ? 'redact' : key() === 'tab-formularios:criar' ? 'field' : key() === 'tab-paginas:recortar' ? 'crop' : null;
  for (const prefix of ['redact', 'field', 'crop']) {
    const host = $(`${prefix}-geometry`);
    for (const [name, label, value] of [['page', 'Página', 1], ['x', 'Esquerda (%)', 10], ['y', 'Topo (%)', 10], ['width', 'Largura (%)', 30], ['height', 'Altura (%)', 5]]) {
      const row = document.createElement('div'); row.className = 'form-row';
      const title = document.createElement('label'); title.htmlFor = `${prefix}-${name}`; title.textContent = label;
      const input = document.createElement('input'); input.type = 'number'; input.id = title.htmlFor; input.className = 'input-control'; input.value = prefix === 'crop' && ['width', 'height'].includes(name) ? 80 : value; input.min = name === 'page' ? 1 : name === 'width' || name === 'height' ? 0.1 : 0; input.step = name === 'page' ? 1 : 0.1;
      if (name !== 'page') input.max = 100;
      input.addEventListener('input', () => sync());
      if (name === 'page') input.addEventListener('change', async () => { const number = Number(input.value); if (Number.isInteger(number) && number >= 1 && number <= Number(input.max)) { if (!original()) await showOriginal(); await goPage(number); } });
      row.append(title, input); host.append(row);
    }
    $(`${prefix}-draw`).addEventListener('click', async () => {
      try {
        if (busy()) return;
        if (!original()) await showOriginal();
        if (kind() !== prefix) return;
        if (!viewport) throw new Error('Abra um PDF e aguarde a página carregar.');
        drawing = !drawing; activeKind = prefix; sync();
      } catch (e) { error(e.message); }
    });
  }
  function data(prefix = kind()) {
    if (!prefix) throw new Error('Escolha uma ferramenta de área.');
    const pagina = Number($(`${prefix}-page`).value), rect = ['x', 'y', 'width', 'height'].map(name => Number($(`${prefix}-${name}`).value));
    if (!Number.isInteger(pagina) || pagina < 1 || !rect.every(Number.isFinite) || rect[0] < 0 || rect[1] < 0 || rect[2] <= 0 || rect[3] <= 0 || rect[0] + rect[2] > 100.001 || rect[1] + rect[3] > 100.001) throw new Error('A posição e o tamanho devem ficar dentro da página (0 a 100%).');
    return { pagina, rect };
  }
  const position = event => { const r = layer.getBoundingClientRect(); return [Math.max(0, Math.min(viewport.width, (event.clientX - r.left) * viewport.width / r.width)), Math.max(0, Math.min(viewport.height, (event.clientY - r.top) * viewport.height / r.height))]; };
  layer.addEventListener('pointerdown', event => {
    if (!drawing || busy() || !original() || event.button !== 0) return;
    event.preventDefault(); layer.setPointerCapture(event.pointerId); gesture = { id: event.pointerId, start: position(event), end: position(event) };
  });
  layer.addEventListener('pointermove', event => { if (gesture?.id === event.pointerId) { gesture.end = position(event); sync(); } });
  layer.addEventListener('pointerup', event => {
    if (gesture?.id !== event.pointerId) return;
    const points = [gesture.start, position(event)].map(point => base.convertToViewportPoint(...viewport.convertToPdfPoint(...point)));
    const x = Math.min(...points.map(p => p[0])) / base.width * 100, y = Math.min(...points.map(p => p[1])) / base.height * 100;
    const w = Math.abs(points[1][0] - points[0][0]) / base.width * 100, h = Math.abs(points[1][1] - points[0][1]) / base.height * 100;
    const prefix = kind(); gesture = null; drawing = false;
    if (prefix && w >= 0.1 && h >= 0.1) {
      $(`${prefix}-page`).value = shown;
      for (const [name, value] of [['x', x], ['y', y], ['width', w], ['height', h]]) $(`${prefix}-${name}`).value = Number(value.toFixed(3));
      changed();
    }
    sync();
  });
  for (const type of ['pointercancel', 'lostpointercapture']) layer.addEventListener(type, () => { gesture = null; sync(); });
  function box(rect, className, label) {
    const element = document.createElement('div'); element.className = `region-box ${className}`; element.textContent = label;
    const [x0, y0, x1, y1] = rect; Object.assign(element.style, { left: `${Math.min(x0, x1)}px`, top: `${Math.min(y0, y1)}px`, width: `${Math.abs(x1 - x0)}px`, height: `${Math.abs(y1 - y0)}px` }); layer.append(element);
  }
  function projected(rect) {
    const [x, y, w, h] = rect;
    const points = [[x, y], [x + w, y + h]].map(([a, b]) => viewport.convertToViewportPoint(...base.convertToPdfPoint(base.width * a / 100, base.height * b / 100)));
    return [...points[0], ...points[1]];
  }
  function sync() {
    const prefix = kind();
    if (activeKind !== prefix || busy()) { drawing = false; gesture = null; }
    activeKind = prefix;
    layer.replaceChildren(); layer.classList.toggle('drawing', Boolean(prefix && drawing && original() && !busy()));
    for (const p of ['field', 'redact', 'crop']) {
      $(`${p}-draw`).disabled = busy() || !viewport;
      $(`${p}-draw`).setAttribute('aria-pressed', String(drawing && prefix === p));
    }
    if (!prefix || !original() || !viewport || !base) return;
    marks(prefix).forEach((mark, index) => { if (mark.pagina === shown) box(projected(mark.rect), prefix, String(index + 1)); });
    try { const draft = data(prefix); if (draft.pagina === shown) box(projected(draft.rect), 'draft', 'Área atual'); } catch {}
    if (gesture) box([...gesture.start, ...gesture.end], 'draft', '');
  }
  return { data, sync,
    viewport(current, normal, number, total) { for (const prefix of ['field', 'redact', 'crop']) if (Number($(`${prefix}-page`).value) === shown || !shown) $(`${prefix}-page`).value = number; viewport = current; base = normal; shown = number; for (const prefix of ['field', 'redact', 'crop']) $(`${prefix}-page`).max = total; sync(); },
    reset() { viewport = base = null; gesture = null; drawing = false; for (const prefix of ['field', 'redact', 'crop']) $(`${prefix}-page`).value = 1; sync(); },
  };
}
