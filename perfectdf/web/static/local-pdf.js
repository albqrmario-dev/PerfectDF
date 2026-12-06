// Adapter for local workers. Aborting a request also releases its WASM memory.
window.localPdfRequest = async (path, { body, signal, onProgress } = {}) => {
  signal?.throwIfAborted();
  const fields = {}, files = [];
  for (const [key, value] of body.entries()) {
    if (value instanceof File) files.push({ name: value.name, bytes: await value.arrayBuffer() });
    else fields[key] = value;
    signal?.throwIfAborted();
  }
  return new Promise((resolve, reject) => {
    const ocr = path === '/api/ocr/reconhecer';
    const worker = new Worker(ocr ? '/static/ocr-worker.js' : '/static/pdf-worker.js', { type: 'module' });
    const finish = () => { clearTimeout(timeout); signal?.removeEventListener('abort', abort); worker.terminate(); };
    const abort = () => {
      clearTimeout(timeout); signal?.removeEventListener('abort', abort);
      if (ocr) worker.postMessage({ cancel: true }); else worker.terminate();
      reject(new DOMException('Operação cancelada.', 'AbortError'));
    };
    const timeout = setTimeout(() => { if (ocr) worker.postMessage({ cancel: true }); else finish(); reject(new Error('O processamento demorou demais. Tente um documento menor.')); }, 300000);
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) { abort(); return; }
    worker.onerror = () => { finish(); reject(new Error('Não foi possível iniciar o editor local. Recarregue a página ou tente um documento menor.')); };
    worker.onmessage = ({ data }) => {
      if (data.cancelled) { finish(); return; }
      if (signal?.aborted) return;
      if (data.ready) {
        worker.postMessage({ operation: path.replace(/^\/api\//, ''), fields, files }, files.map(file => file.bytes));
        return;
      }
      if (data.progress) { onProgress?.(data.progress); return; }
      finish();
      if (data.error) { reject(new Error(data.error)); return; }
      if (data.warnings?.length) onProgress?.({ warnings: data.warnings });
      if (data.json) resolve(new Response(JSON.stringify(data.json), { headers: { 'Content-Type': 'application/json' } }));
      else resolve(new Response(data.bytes, { headers: {
        'Content-Type': data.mimeType || 'application/pdf',
        'Content-Disposition': `attachment; filename="${data.filename.replace(/[\r\n"\\]/g, '_').replace(/[^\x20-\x7e]/g, '_')}"`,
      } }));
    };
  });
};
