import { validateOfficePackage } from './office-package.js';
export function officeSupported() {
  return typeof WebAssembly.Suspending === 'function' && typeof WebAssembly.promising === 'function' && typeof DecompressionStream === 'function';
}
export async function officeToPDF(file, { signal, onProgress } = {}) {
  signal?.throwIfAborted();
  if (!officeSupported()) throw new Error('A conversão Office requer Chrome ou Edge atualizado com suporte a WebAssembly JSPI.');
  if (!/\.(docx|xlsx|pptx)$/i.test(file.name)) throw new Error('Escolha um arquivo DOCX, XLSX ou PPTX.');
  if (!file.size || file.size > 50 * 1024 * 1024) throw new Error('Escolha um arquivo Office de até 50 MB.');
  const bytes = await file.arrayBuffer(); signal?.throwIfAborted();
  validateOfficePackage(bytes, file.name.split('.').pop().toLowerCase());
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe'); frame.hidden = true; frame.title = 'Conversor Office local';
    frame.src = '/static/vendor/office/engine.html?v=0.2.0';
    const id = crypto.randomUUID(), name = `documento.${file.name.split('.').pop().toLowerCase()}`;
    const cleanup = () => { clearTimeout(timeout); window.removeEventListener('message', message); signal?.removeEventListener('abort', abort); frame.remove(); };
    const abort = () => { cleanup(); reject(new DOMException('Operação cancelada.', 'AbortError')); };
    const timeout = setTimeout(() => { cleanup(); reject(new Error('A conversão Office excedeu cinco minutos. Tente um documento menor.')); }, 300000);
    const message = event => {
      if (event.source !== frame.contentWindow || event.origin !== location.origin) return;
      const data = event.data;
      if (data.type === 'lo-ready') {
        onProgress?.({ stage: 'Abrindo documento no motor Office' });
        frame.contentWindow.postMessage({ type: 'lo-run', id,
          args: ['-env:UserInstallation=file:///tmp/profile', '--headless', '--nologo', '--nodefault', '--norestore', '--convert-to', 'pdf', '--outdir', '/tmp/out', `/tmp/in/${name}`], files: [{ name, bytes }] }, location.origin, [bytes]);
      } else if (data.type === 'lo-progress') onProgress?.(data);
      else if (data.type === 'lo-done' && data.id === id) {
        cleanup();
        const output = data.files?.find(result => /\.pdf$/i.test(result.name));
        if (!output || data.code !== 0 || new TextDecoder().decode(new Uint8Array(output.bytes, 0, Math.min(5, output.bytes.byteLength))) !== '%PDF-') {
          reject(new Error('Não foi possível converter este documento. Verifique se ele abre no Office e se não exige senha.')); return;
        }
        resolve(new Blob([output.bytes], { type: 'application/pdf' }));
      }
    };
    window.addEventListener('message', message); signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) { abort(); return; }
    document.body.append(frame);
  });
}
