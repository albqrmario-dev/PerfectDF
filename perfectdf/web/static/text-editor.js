// Existing-text selection, replacement drafts and page-relative overlays.
export function createTextEditor(ctx) {
  let editableFile = null, editableInfo = null, editablePageNumber = 0, selectedTextLine = null, textLoadRequest = 0;
  const textDrafts = new Map();
  function isEditingText() { return ctx.active(); }

  function syncTextTargets() {
    const layer = document.getElementById('text-target-layer');
    if (!layer) return;
    layer.replaceChildren();
    if (!isEditingText() || !ctx.original() || !editableInfo?.disponivel || editablePageNumber !== ctx.viewer.pageNumber) return;
    const [x0, y0, x1, y1] = editableInfo.bounds;
    const rotatePoint = (x, y) => {
      const u = (x - x0) / (x1 - x0), v = (y - y0) / (y1 - y0);
      return ctx.viewer.rotation === 90 ? [1 - v, u] : ctx.viewer.rotation === 180 ? [1 - u, 1 - v] : ctx.viewer.rotation === 270 ? [v, 1 - u] : [u, v];
    };
    for (const line of editableInfo.linhas.filter(item => item.supported)) {
      const [left, top, right, bottom] = line.rect;
      const points = [[left, top], [right, top], [left, bottom], [right, bottom]].map(p => rotatePoint(...p));
      const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'text-target';
      button.classList.toggle('selected', selectedTextLine?.id === line.id);
      button.setAttribute('aria-label', `Editar: ${line.texto}`);
      button.setAttribute('aria-pressed', String(selectedTextLine?.id === line.id));
      button.title = line.texto;
      Object.assign(button.style, { left: `${Math.min(...xs) * 100}%`, top: `${Math.min(...ys) * 100}%`, width: `${(Math.max(...xs) - Math.min(...xs)) * 100}%`, height: `${(Math.max(...ys) - Math.min(...ys)) * 100}%` });
      button.addEventListener('click', () => { selectEditableLine(line.id); document.getElementById('input-edit-substituicao').focus(); });
      layer.append(button);
    }
  }

  function selectEditableLine(id) {
    selectedTextLine = id === '' ? null : editableInfo?.linhas.find(line => line.id === Number(id) && line.supported) || null;
    const select = document.getElementById('select-edit-linha');
    const input = document.getElementById('input-edit-substituicao');
    select.value = selectedTextLine ? String(selectedTextLine.id) : '';
    input.disabled = !selectedTextLine;
    const draft = textDrafts.get(`${editablePageNumber}:${selectedTextLine?.id}`);
    input.value = selectedTextLine ? draft?.novo ?? selectedTextLine.texto : '';
    document.getElementById('text-edit-font').textContent = selectedTextLine
      ? `Fonte de substituição: ${selectedTextLine.fonte}. O texto pode diminuir para caber no mesmo espaço.` : 'Selecione uma linha no documento ou na lista.';
    syncTextTargets(); ctx.refresh();
  }

  function resetTextEditor() {
    textLoadRequest++;
    editableFile = null; editableInfo = null; selectedTextLine = null;
    textDrafts.clear();
    document.getElementById('text-edit-count').textContent = '';
    document.getElementById('text-target-layer').replaceChildren();
  }

  async function loadEditableText() {
    if (!isEditingText() || !ctx.file() || !ctx.viewer.hasDocument) return;
    document.getElementById('input-edit-pagina').max = ctx.viewer.pageCount;
    document.getElementById('input-edit-pagina').value = ctx.viewer.pageNumber;
    if (editableFile === ctx.file() && editablePageNumber === ctx.viewer.pageNumber && editableInfo) { syncTextTargets(); return; }
    const request = ++textLoadRequest, source = ctx.file(), pageNumber = ctx.viewer.pageNumber;
    const status = document.getElementById('text-edit-status');
    const controls = document.getElementById('text-edit-controls');
    status.textContent = 'Verificando o texto desta página…'; controls.classList.add('hidden');
    selectedTextLine = null; editableInfo = null; syncTextTargets(); ctx.refresh();
    try {
      const body = new FormData(); body.append('arquivo', source); body.append('pagina', String(pageNumber));
      const response = await ctx.request('/api/texto/listar-editaveis', { body });
      const info = await response.json();
      if (request !== textLoadRequest || source !== ctx.file() || pageNumber !== ctx.viewer.pageNumber) return;
      editableFile = source; editablePageNumber = pageNumber; editableInfo = info;
      status.textContent = info.disponivel ? 'Clique numa linha do documento ou escolha na lista.' : info.motivo;
      status.classList.toggle('unavailable', !info.disponivel);
      controls.classList.toggle('hidden', !info.disponivel);
      const select = document.getElementById('select-edit-linha');
      select.replaceChildren(new Option('Escolha uma linha…', ''));
      for (const line of info.linhas) {
        const option = new Option(line.texto + (line.supported ? '' : ' (estilo não suportado)'), String(line.id));
        option.disabled = !line.supported; select.append(option);
      }
      selectEditableLine('');
    } catch (error) {
      if (request === textLoadRequest) { status.textContent = error.message; status.classList.add('unavailable'); }
    }
  }
  document.getElementById('select-edit-linha').addEventListener('change', event => {
    if (event.target.value === '') { selectedTextLine = null; document.getElementById('input-edit-substituicao').disabled = true; syncTextTargets(); return; }
    selectEditableLine(event.target.value);
  });
  document.getElementById('input-edit-substituicao').addEventListener('input', event => {
    if (!selectedTextLine) return;
    const key = `${editablePageNumber}:${selectedTextLine.id}`, value = event.target.value;
    if (value === selectedTextLine.texto) textDrafts.delete(key);
    else textDrafts.set(key, { pagina: editablePageNumber, linha: selectedTextLine.id, original: selectedTextLine.texto, novo: value });
    document.getElementById('text-edit-count').textContent = textDrafts.size ? `${textDrafts.size} ${textDrafts.size === 1 ? 'linha alterada' : 'linhas alteradas'}. Gere a prévia para conferir.` : '';
    ctx.refresh();
  });
  document.getElementById('input-edit-pagina').addEventListener('change', event => {
    const number = Number(event.target.value);
    if (!Number.isInteger(number) || number < 1 || number > (ctx.viewer.pageCount)) { event.target.value = ctx.viewer.pageNumber; return; }
    ctx.viewer.selectPage(number); loadEditableText();
  });

  return {
    get ready() { return Boolean(textDrafts.size) && [...textDrafts.values()].every(edit => edit.novo.trim()); },
    get edits() { return [...textDrafts.values()]; },
    sync: syncTextTargets, load: loadEditableText, reset: resetTextEditor,
  };
}
