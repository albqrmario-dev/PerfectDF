import Tesseract from './vendor/ocr/tesseract.esm.min.js';
import { recognizePDF } from './ocr-engine.js';

// Track nested OCR workers so cancellation also stops initialization and recognition.
const children = new Set(), NativeWorker = self.Worker;
self.Worker = class extends NativeWorker {
  constructor(...args) { super(...args); children.add(this); }
};
let cancelled = false;
self.onmessage = async ({ data }) => {
  if (data.cancel) {
    cancelled = true;
    for (const child of children) child.terminate();
    self.postMessage({ cancelled: true }); self.close(); return;
  }
  try {
    const result = await recognizePDF(data, (language, logger) => Tesseract.createWorker(language, 1, {
      workerPath: new URL('./vendor/ocr/worker.min.js', import.meta.url).href,
      corePath: new URL('./vendor/ocr/core/', import.meta.url).href,
      langPath: new URL('./vendor/ocr/lang', import.meta.url).href,
      workerBlobURL: false, cacheMethod: 'none', logger,
    }), progress => { if (!cancelled) self.postMessage({ progress }); });
    if (!cancelled) self.postMessage(result, [result.bytes.buffer]);
  } catch (error) { if (!cancelled) self.postMessage({ error: error.message || 'Não foi possível reconhecer o texto.' }); }
  finally { for (const child of children) child.terminate(); }
};
self.postMessage({ ready: true });
