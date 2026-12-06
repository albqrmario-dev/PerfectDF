import { createRegionEditor } from './region-editor.js';
const $ = id => document.getElementById(id);
const labels = { 'paginas/girar': 'Girar páginas', 'compressao/comprimir': 'Comprimir PDF', 'anotacoes/marca-dagua': 'Marca-d’água', 'anotacoes/numerar': 'Numerar páginas', 'formularios/achatar': 'Fixar formulários' };
const definitions = {
  'paginas/girar': [['graus', 'Rotação', ['90', '180', '270'], '90'], ['paginas', 'Páginas (vazio = todas)', null, '']],
  'compressao/comprimir': [['nivel', 'Nível de compressão', ['baixo', 'medio', 'alto'], 'medio']],
  'anotacoes/marca-dagua': [['texto', 'Texto da marca-d’água', null, 'CONFIDENCIAL'], ['opacidade', 'Opacidade (0 a 1)', null, '0.25']],
  'anotacoes/numerar': [['formato', 'Formato da numeração', null, 'Página {n} de {total}'], ['posicao', 'Posição', ['rodape-centro', 'rodape-direita', 'topo-centro'], 'rodape-centro']],
  'formularios/achatar': [],
};
const escapeHTML = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function createReviewTools(ctx) {
  let areas = [], fields = [], compareFile = null, comparison = null, comparisonSource = null;
  let batchFiles = [], steps = [], batchResults = [], batchReport = [], activeBatch = null;
  const region = createRegionEditor({ key: ctx.key, original: ctx.original, pageNumber: ctx.pageNumber, goPage: ctx.goPage, showOriginal: ctx.showOriginal,
    changed: () => ctx.changed($('region-layer')), error: message => ctx.feedback(message, 'error'), busy: ctx.busy, marks: prefix => prefix === 'redact' ? areas : prefix === 'field' ? fields : [] });
  function changed(target) { ctx.changed(target); sync(); }
  function clearComparison() { comparison = null; comparisonSource = null; $('compare-result').classList.add('hidden'); $('compare-images').replaceChildren(); $('compare-text').replaceChildren(); }
  function resetBatchResults() { batchResults = []; batchReport = []; $('batch-report').replaceChildren(); $('batch-download').disabled = true; }
  function listMarks(prefix, entries) {
    const list = $(`${prefix}-list`); list.replaceChildren();
    entries.forEach((entry, index) => {
      const row = document.createElement('div'); row.className = 'review-list-row';
      const text = document.createElement('span'); text.textContent = `${index + 1}. ${prefix === 'field' ? entry.nome + ' — ' : ''}Página ${entry.pagina}: ${entry.rect.map(n => n.toFixed(1)).join(', ')}%`;
      const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'btn btn-text'; remove.textContent = 'Remover'; remove.setAttribute('aria-label', `Remover ${prefix === 'field' ? 'campo' : 'área'} ${index + 1}`);
      remove.addEventListener('click', () => { ctx.cancel(); entries.splice(index, 1); listMarks(prefix, entries); changed(list); }); row.append(text, remove); list.append(row);
    });
  }
  $('redact-add').addEventListener('click', () => {
    try { if (!ctx.file()) throw new Error('Abra um PDF para marcar áreas.'); if (areas.length >= 500) throw new Error('Adicione até 500 áreas.'); ctx.cancel(); areas.push(region.data('redact')); listMarks('redact', areas); changed($('redact-list')); }
    catch (error) { ctx.feedback(error.message, 'error'); }
  });
  $('field-add').addEventListener('click', () => {
    try {
      if (!ctx.file()) throw new Error('Abra um PDF para criar campos.');
      const nome = $('field-name').value.trim(), tipo = $('field-type').value;
      if (!nome || fields.some(field => field.nome === nome) || fields.length >= 100) throw new Error('Informe um nome único e adicione até 100 campos.');
      if (tipo === 'lista' && !$('field-choices').value.trim()) throw new Error('Informe as opções da lista.');
      ctx.cancel(); fields.push({ ...region.data('field'), nome, tipo, opcoes: $('field-choices').value, obrigatorio: $('field-required').checked });
      listMarks('field', fields); $('field-name').value = ''; changed($('field-list'));
    } catch (error) { ctx.feedback(error.message, 'error'); }
  });
  $('field-type').addEventListener('change', () => { $('field-choice-options').classList.toggle('hidden', $('field-type').value !== 'lista'); });
  $('redact-mode').addEventListener('change', () => { const terms = $('redact-mode').value === 'termos'; $('redact-area-options').classList.toggle('hidden', terms); $('redact-term-options').classList.toggle('hidden', !terms); sync(); });
  $('compare-file').addEventListener('change', event => {
    ctx.cancel(); clearComparison(); const file = event.target.files[0]; event.target.value = '';
    if (file && /\.pdf$/i.test(file.name) && file.size <= 100 * 1024 * 1024) { compareFile = file; $('compare-file-name').textContent = file.name; }
    else { compareFile = null; $('compare-file-name').textContent = 'Escolha um PDF de até 100 MB.'; }
    changed($('compare-file-name'));
  });
  function renderComparison() {
    if (!comparison || comparisonSource !== ctx.file()) return;
    const page = comparison.pages[Number($('compare-page').value) || 0];
    $('compare-page-status').textContent = `${page.estado}. ${page.textoAlterado ? 'Texto alterado. ' : 'Mesmo texto. '}${page.tamanhoAlterado ? 'Tamanho da página diferente. ' : ''}${page.percentualVisual}% dos pixels da prévia diferem (tolerância de cor: 16/255). Vermelho indica diferenças visuais.`;
    const images = $('compare-images'); images.replaceChildren();
    for (const [label, data] of [['Antes', page.anterior], ['Depois', page.posterior], ['Diferenças visuais', page.mapa]]) {
      const figure = document.createElement('figure'), caption = document.createElement('figcaption'); caption.textContent = label; figure.append(caption);
      if (data) { const image = document.createElement('img'); image.src = 'data:image/png;base64,' + data; image.alt = `${label}, página ${page.pagina}`; figure.append(image); }
      else { const empty = document.createElement('p'); empty.textContent = 'Página ausente'; figure.append(empty); } images.append(figure);
    }
    const text = $('compare-text'); text.replaceChildren();
    for (const change of page.diferencas) {
      const line = document.createElement(change.tipo === 'adicionado' ? 'ins' : change.tipo === 'removido' ? 'del' : 'p');
      line.textContent = `${change.tipo === 'adicionado' ? '+ ' : change.tipo === 'removido' ? '− ' : ''}${change.texto}`; text.append(line);
    }
  }
  $('compare-page').addEventListener('change', renderComparison);
  $('compare-export').addEventListener('click', () => {
    if (!comparison || comparisonSource !== ctx.file() || ctx.busy()) return;
    const body = comparison.pages.map(page => `<section><h2>Página ${page.pagina}: ${page.estado}</h2><p>Pixels diferentes: ${page.percentualVisual}%</p>${[['Antes', page.anterior], ['Depois', page.posterior], ['Diferenças', page.mapa]].map(([label, data]) => `<figure><figcaption>${label}</figcaption>${data ? `<img alt="${label}" src="data:image/png;base64,${data}">` : '<p>Página ausente</p>'}</figure>`).join('')}<pre>${page.diferencas.map(change => escapeHTML((change.tipo === 'adicionado' ? '+ ' : change.tipo === 'removido' ? '− ' : '  ') + change.texto)).join('\n')}</pre></section>`).join('');
    const html = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Comparação de PDFs</title><style>body{font:16px sans-serif;max-width:1100px;margin:30px auto;padding:20px}img{max-width:100%;width:280px}figure{display:inline-block;vertical-align:top;margin:5px}pre{white-space:pre-wrap}section{border-top:1px solid #aaa;padding-top:20px}</style><h1>Comparação de PDFs</h1><p>${comparison.nomes.map(escapeHTML).join(' → ')}</p><p>Correspondência por número de página. Vermelho destaca diferenças visuais na prévia. Metadados, anexos e validade de assinaturas não são comparados.</p>${body}</html>`;
    ctx.download(new Blob([html], { type: 'text/html;charset=utf-8' }), 'comparacao.html');
  });
  function renderBatchFiles() {
    const list = $('batch-file-list'); list.replaceChildren();
    batchFiles.forEach((file, index) => {
      const row = document.createElement('div'); row.className = 'review-list-row'; const text = document.createElement('span'); text.textContent = `${index + 1}. ${file.name}`;
      const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'btn btn-text'; remove.textContent = 'Remover'; remove.setAttribute('aria-label', `Remover PDF ${index + 1} do lote`);
      remove.addEventListener('click', () => { ctx.cancel(); batchFiles.splice(index, 1); resetBatchResults(); renderBatchFiles(); changed(list); }); row.append(text, remove); list.append(row);
    });
  }
  $('batch-files').addEventListener('change', event => {
    const files = [...batchFiles, ...event.target.files]; event.target.value = '';
    if (files.length > 20 || files.some(file => !/\.pdf$/i.test(file.name) || file.size > 100 * 1024 * 1024) || files.reduce((sum, file) => sum + file.size, 0) > 200 * 1024 * 1024) { ctx.feedback('Escolha até 20 PDFs, até 100 MB por arquivo e 200 MB no total.', 'error'); return; }
    ctx.cancel(); batchFiles = files; resetBatchResults(); renderBatchFiles(); changed($('batch-file-list'));
  });
  function renderStepOptions() {
    const host = $('batch-step-options'); host.replaceChildren();
    for (const [name, label, options, initial] of definitions[$('batch-operation').value]) {
      const row = document.createElement('div'); row.className = 'form-row'; const title = document.createElement('label'); title.htmlFor = `batch-param-${name}`; title.textContent = label;
      const input = document.createElement(options ? 'select' : 'input'); input.className = 'input-control'; input.id = title.htmlFor;
      if (options) for (const option of options) { const element = document.createElement('option'); element.value = option; element.textContent = option; input.append(element); }
      input.value = initial; row.append(title, input); host.append(row);
    }
  }
  $('batch-operation').addEventListener('change', renderStepOptions); renderStepOptions();
  function renderSteps() {
    const list = $('batch-step-list'); list.replaceChildren();
    steps.forEach((step, index) => {
      const row = document.createElement('li'); const text = document.createElement('span'); text.textContent = `${labels[step.operation]}${Object.values(step.fields).filter(Boolean).length ? ': ' + Object.values(step.fields).filter(Boolean).join(' · ') : ''}`; row.append(text);
      for (const [label, move, disabled] of [['Subir', -1, index === 0], ['Descer', 1, index === steps.length - 1], ['Remover', 0, false]]) {
        const button = document.createElement('button'); button.type = 'button'; button.className = 'btn btn-text'; button.textContent = label; button.disabled = disabled; button.setAttribute('aria-label', `${label} etapa ${index + 1}`);
        button.addEventListener('click', () => { ctx.cancel(); if (!move) steps.splice(index, 1); else [steps[index], steps[index + move]] = [steps[index + move], steps[index]]; resetBatchResults(); renderSteps(); changed(list); }); row.append(button);
      }
      list.append(row);
    });
  }
  $('batch-add-step').addEventListener('click', () => {
    if (steps.length >= 10) { ctx.feedback('Adicione até 10 etapas por sequência.', 'error'); return; }
    ctx.cancel(); const operation = $('batch-operation').value, fields = {};
    for (const [name] of definitions[operation]) fields[name] = $(`batch-param-${name}`).value;
    steps.push({ operation, fields }); resetBatchResults(); renderSteps(); changed($('batch-step-list'));
  });
  $('batch-save-flow').addEventListener('click', () => { if (steps.length) ctx.download(new Blob([JSON.stringify({ version: 1, steps }, null, 2)], { type: 'application/json' }), 'sequencia_perfectdf.json'); });
  $('batch-load-flow').addEventListener('change', async event => {
    const file = event.target.files[0]; event.target.value = ''; if (!file) return;
    try {
      if (file.size > 20000) throw new Error('Sequência JSON maior que 20 KB.');
      const result = JSON.parse(await file.text());
      if (result.version !== 1 || !Array.isArray(result.steps) || !result.steps.length || result.steps.length > 10) throw new Error('Sequência inválida.');
      const loaded = result.steps.map(step => {
        if (!definitions[step.operation] || !step.fields || typeof step.fields !== 'object') throw new Error('Etapa inválida.');
        const fields = {}; for (const [name] of definitions[step.operation]) { if (typeof step.fields[name] !== 'string' || step.fields[name].length > 1000) throw new Error('Parâmetro inválido.'); fields[name] = step.fields[name]; }
        return { operation: step.operation, fields };
      });
      ctx.cancel(); steps = loaded; resetBatchResults(); renderSteps(); changed($('batch-step-list'));
    } catch (error) { ctx.feedback('Não foi possível carregar a sequência: ' + error.message, 'error'); }
  });
  function renderBatchReport() {
    const host = $('batch-report'); host.replaceChildren();
    batchReport.forEach(entry => { const line = document.createElement('p'); line.textContent = `${entry.arquivo}: ${entry.estado}${entry.erro ? ' — ' + entry.erro : ''}`; host.append(line); });
    $('batch-download').disabled = ctx.busy() || !batchReport.some(entry => entry.estado !== 'pendente');
  }
  $('batch-download').addEventListener('click', async () => {
    if (ctx.busy() || !batchReport.length) return;
    const job = ctx.start(), body = new FormData(); batchResults.forEach(file => body.append('arquivo', file)); body.append('relatorio', JSON.stringify(batchReport)); ctx.refresh();
    try { const response = await window.localPdfRequest('/api/automacao/empacotar', { body, signal: job.controller.signal }); if (ctx.valid(job)) { const blob = await response.blob(); if (ctx.valid(job)) ctx.download(blob, 'lote_processado.zip'); } }
    catch (error) { if (ctx.valid(job) && error.name !== 'AbortError') ctx.feedback(error.message, 'error'); }
    finally { ctx.finish(job); renderBatchReport(); }
  });
  $('select-sub-revisao').addEventListener('change', () => { const batch = $('select-sub-revisao').value === 'lote'; $('batch-options').classList.toggle('hidden', !batch); $('compare-options').classList.toggle('hidden', batch); });
  function state() {
    const operation = ctx.key();
    if (operation === 'tab-revisao:lote') return { label: 'Executar lote', disabled: !batchFiles.length || !steps.length };
    if (operation === 'tab-revisao:comparar') return { label: 'Comparar PDFs', disabled: !ctx.file() || !compareFile };
    if (operation === 'tab-seguranca:remover-conteudo') return { label: 'Gerar prévia da remoção', disabled: !ctx.file() || ($('redact-mode').value === 'areas' ? !areas.length : !$('redact-terms').value.trim()) };
    if (operation === 'tab-formularios:criar') return { label: 'Gerar prévia do formulário', disabled: !ctx.file() || !fields.length };
    return null;
  }
  async function execute() {
    const action = state(); if (!action || action.disabled || ctx.busy()) return;
    const key = ctx.key(), job = ctx.start(); ctx.refresh(); $('review-progress').textContent = 'Preparando…';
    try {
      if (key === 'tab-revisao:lote') {
        resetBatchResults(); const pipeline = JSON.stringify(steps), files = [...batchFiles];
        batchReport = files.map(file => ({ arquivo: file.name, estado: 'pendente' }));
        const report = batchReport, results = batchResults; activeBatch = { job, report };
        let outputSize = 0;
        for (const [index, file] of files.entries()) {
          if (!ctx.valid(job)) break;
          const body = new FormData(); body.append('arquivo', file); body.append('etapas', pipeline);
          report[index].estado = 'processando'; renderBatchReport();
          try {
            const response = await window.localPdfRequest('/api/automacao/processar', { body, signal: job.controller.signal, onProgress: progress => { if (ctx.valid(job)) $('review-progress').textContent = `Arquivo ${index + 1}/${files.length}: etapa ${progress.completed}/${progress.total}`; } });
            if (!ctx.valid(job)) { report[index].estado = 'cancelado'; break; }
            const blob = await response.blob(); if (!ctx.valid(job)) { report[index].estado = 'cancelado'; break; }
            if (outputSize + blob.size > 200 * 1024 * 1024) throw new Error('Limite de 200 MB de resultados atingido. Execute um lote menor.');
            outputSize += blob.size; results.push(new File([blob], file.name, { type: 'application/pdf' }));
            Object.assign(report[index], { estado: 'concluído', tamanhoOriginal: file.size, tamanhoFinal: blob.size, etapas: steps.map(step => labels[step.operation]) });
          } catch (error) {
            report[index].estado = error.name === 'AbortError' ? 'cancelado' : 'erro'; report[index].erro = error.name === 'AbortError' ? '' : error.message;
            if (error.name === 'AbortError' || !ctx.valid(job)) break;
          }
          renderBatchReport();
        }
        if (ctx.valid(job)) { $('review-progress').textContent = `${results.length} arquivo(s) concluído(s). Baixe os resultados e o relatório.`; ctx.feedback('Lote concluído. Confira o relatório por arquivo.', 'success'); }
      } else {
        const body = new FormData(); body.append('arquivo', ctx.file()); let path;
        if (key === 'tab-revisao:comparar') { clearComparison(); body.append('novo', compareFile); path = '/api/comparacao/comparar'; }
        else if (key === 'tab-formularios:criar') { body.append('campos', JSON.stringify(fields)); path = '/api/formularios/criar'; }
        else { body.append('modo', $('redact-mode').value); body.append('areas', JSON.stringify(areas)); body.append('termos', $('redact-terms').value); body.append('paginas', $('redact-pages').value); path = '/api/seguranca/remover-conteudo'; }
        const response = await window.localPdfRequest(path, { body, signal: job.controller.signal, onProgress: progress => {
          if (!ctx.valid(job)) return;
          if (progress.warnings) ctx.feedback(progress.warnings.join(' '), 'info');
          else $('review-progress').textContent = `${progress.stage || 'Processando'}: ${progress.completed}/${progress.total}`;
        } });
        if (!ctx.valid(job)) return;
        if (key === 'tab-revisao:comparar') {
          const result = await response.json(); if (!ctx.valid(job)) return;
          comparison = result; comparisonSource = job.source; const selector = $('compare-page'); selector.replaceChildren();
          comparison.pages.forEach((page, index) => { const option = document.createElement('option'); option.value = index; option.textContent = `Página ${page.pagina}: ${page.estado}`; selector.append(option); });
          $('compare-summary').textContent = `${comparison.pages.filter(page => page.estado !== 'igual').length} de ${comparison.pages.length} páginas com diferenças.`;
          $('compare-result').classList.remove('hidden'); renderComparison(); $('review-progress').textContent = 'Comparação concluída.';
        } else { await ctx.preview(job, response, key === 'tab-formularios:criar' ? 'formulario_editavel.pdf' : 'conteudo_removido.pdf'); $('review-progress').textContent = 'Prévia pronta. Confira o resultado antes de baixar ou aplicar.'; }
      }
    } catch (error) { if (ctx.valid(job) && error.name !== 'AbortError') ctx.feedback(error.message, 'error'); }
    finally { if (activeBatch?.job === job) activeBatch = null; ctx.finish(job); renderBatchReport(); }
  }
  function sync() { region.sync(); $('batch-download').disabled = ctx.busy() || !batchReport.some(entry => entry.estado !== 'pendente'); $('compare-export').disabled = ctx.busy() || !comparison || comparisonSource !== ctx.file(); }
  return { state, execute, sync, cropData: () => region.data('crop'), viewport: region.viewport,
    cancelled(job) {
      if (activeBatch?.job !== job) return;
      for (const entry of activeBatch.report) { if (entry.estado === 'processando') entry.estado = 'cancelado'; else if (entry.estado === 'pendente') entry.estado = 'não processado'; }
      $('review-progress').textContent = 'Lote cancelado. Resultados concluídos continuam disponíveis para download.'; renderBatchReport();
    },
    reset() { areas = []; fields = []; listMarks('redact', areas); listMarks('field', fields); clearComparison(); region.reset(); },
  };
}
