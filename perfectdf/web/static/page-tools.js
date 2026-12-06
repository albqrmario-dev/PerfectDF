import { splitPlan } from './split-plan.js';
const $ = id => document.getElementById(id);
export function createPageTools(ctx) {
  let groups = null, error = '', planKey = '', source = null;
  const splitFields = () => ({ modo: $('split-mode').value, tamanho: $('split-size').value, grupos: $('split-ranges').value, parte: $('split-part').value });
  function sync() {
    const fields = splitFields();
    $('split-size-options').classList.toggle('hidden', fields.modo !== 'tamanho');
    $('split-range-options').classList.toggle('hidden', fields.modo !== 'intervalos');
    $('resize-custom-options').classList.toggle('hidden', $('resize-paper').value !== 'personalizado');
    const key = JSON.stringify([ctx.total(), fields.modo, fields.tamanho, fields.grupos]);
    if (source !== ctx.file() || key !== planKey) {
      const previous = source === ctx.file() ? $('split-part').value : '1'; source = ctx.file(); planKey = key; groups = null; error = '';
      try { if (!source || !ctx.total()) throw new Error('Abra um PDF e aguarde a análise.'); groups = splitPlan(ctx.total(), fields); }
      catch (e) { error = e.message; }
      const selector = $('split-part'); selector.replaceChildren();
      groups?.forEach((group, i) => { const option = document.createElement('option'); option.value = i + 1; const pages = group.length > 12 ? `${group.slice(0, 6).map(n => n + 1).join(', ')}… (${group.length} páginas)` : group.map(n => n + 1).join(', '); option.textContent = `Parte ${i + 1} — páginas ${pages}`; selector.append(option); });
      if (groups) selector.value = Number.isInteger(Number(previous)) && Number(previous) >= 1 && Number(previous) <= groups.length ? previous : '1';
      $('split-summary').textContent = error || `${groups.length} arquivo(s), ${groups.reduce((sum, group) => sum + group.length, 0)} páginas de saída.`;
    }
    $('split-part').disabled = !groups || ctx.busy();
    $('split-download').disabled = !groups || ctx.busy() || ctx.key() !== 'tab-paginas:dividir';
  }
  $('split-download').addEventListener('click', async () => {
    sync(); if (!groups || ctx.busy() || ctx.key() !== 'tab-paginas:dividir') return;
    const fields = splitFields(), job = ctx.start(), body = new FormData(); body.append('arquivo', job.source);
    for (const [key, value] of Object.entries({ ...fields, zip: 'true' })) body.append(key, value);
    ctx.refresh();
    try {
      const response = await window.localPdfRequest('/api/paginas/dividir', { body, signal: job.controller.signal, onProgress: p => { if (ctx.valid(job)) ctx.feedback(`${p.stage}: ${p.completed}/${p.total}`, 'info'); } });
      if (!ctx.valid(job)) return;
      const blob = await response.blob(); if (!ctx.valid(job)) return;
      ctx.download(blob, 'pdf_dividido.zip'); ctx.feedback('Todas as partes foram baixadas em ZIP.', 'success');
    } catch (e) { if (ctx.valid(job) && e.name !== 'AbortError') ctx.feedback(e.message, 'error'); }
    finally { ctx.finish(job); }
  });
  return { sync,
    state() { if (ctx.key() !== 'tab-paginas:dividir') return null; return { ready: Boolean(groups) }; },
    data() { sync(); if (!groups) throw new Error(error); return splitFields(); },
    resizeData() { return { papel: $('resize-paper').value, largura: $('resize-width').value, altura: $('resize-height').value, orientacao: $('resize-orientation').value, margem: $('resize-margin').value }; },
  };
}
