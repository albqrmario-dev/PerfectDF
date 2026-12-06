// Owns PDF.js documents, workers, rendering and navigation controls.
export function createDocumentViewer({ pdfjs, root = document, pixelRatio = () => globalThis.devicePixelRatio || 1, loaded, rendered, feedback }) {
  const $ = id => root.getElementById(id);
  const viewerSection = $('viewer-section'), viewerWorkspace = root.querySelector('.viewer-workspace');
  const pdfCanvas = $('pdf-canvas');
  const btnPrevPage = $('btn-prev-page'), btnNextPage = $('btn-next-page');
  const inputPageNum = $('input-page-num'), spanPageCount = $('span-page-count');
  const btnZoomIn = $('btn-zoom-in'), btnZoomOut = $('btn-zoom-out');
  const spanZoomLevel = $('span-zoom-level'), btnRotate = $('btn-rotate');
  if (pdfjs) pdfjs.GlobalWorkerOptions.workerSrc = '/static/vendor/pdfjs/pdf.worker.min.mjs';
  let currentPdfDoc = null, currentPageNum = 1, currentScale = 1, currentRotation = 0;
  let isRendering = false, pendingPageNum = null, currentRenderTask = null;
  let viewerLoadingTask = null, viewerGeneration = 0, viewerDisposal = Promise.resolve();

  function disposeViewer() {
    viewerGeneration++;
    currentRenderTask?.cancel(); currentRenderTask = null;
    const task = viewerLoadingTask, doc = currentPdfDoc;
    viewerLoadingTask = null; currentPdfDoc = null;
    pendingPageNum = null; isRendering = false;
    viewerDisposal = Promise.allSettled([viewerDisposal, task ? task.destroy() : doc?.destroy()]).then(() => undefined);
    return viewerDisposal;
  }

  async function loadPdfInViewer(arrayBuffer, isValid = () => true) {
    if (!pdfjs || !isValid()) return false;
    const disposal = disposeViewer();
    const generation = viewerGeneration;
    await disposal;
    if (generation !== viewerGeneration || !isValid()) return false;
    const loadingTask = pdfjs.getDocument({
      data: arrayBuffer, isEvalSupported: false,
      cMapUrl: '/static/vendor/pdfjs/cmaps/', cMapPacked: true,
      standardFontDataUrl: '/static/vendor/pdfjs/standard_fonts/',
      wasmUrl: '/static/vendor/pdfjs/wasm/',
    });
    viewerLoadingTask = loadingTask;
    try {
      const doc = await loadingTask.promise;
      const firstPage = await doc.getPage(1);
      if (generation !== viewerGeneration || !isValid()) {
        if (viewerLoadingTask === loadingTask) await disposeViewer();
        else await loadingTask.destroy();
        return false;
      }
      currentPdfDoc = doc;
      const pageWidth = firstPage.getViewport({ scale: 1 }).width;
      currentScale = Math.min(1, Math.max(.15, (viewerWorkspace.clientWidth - 32) / pageWidth));
      if (spanZoomLevel) spanZoomLevel.textContent = `${Math.round(currentScale * 100)}%`;
      currentPageNum = 1; currentRotation = 0;
      if (spanPageCount) spanPageCount.textContent = doc.numPages;
      if (inputPageNum) { inputPageNum.max = doc.numPages; inputPageNum.value = 1; }
      viewerSection?.classList.remove('hidden');
      renderPage(1); loaded();
      return true;
    } catch (error) {
      if (generation === viewerGeneration && isValid()) {
        await disposeViewer();
        feedback(`Não foi possível exibir o PDF: ${error.message}`, 'error');
      }
      return false;
    }
  }

  function queueRenderPage(num) {
    if (isRendering) pendingPageNum = num;
    else renderPage(num);
  }

  async function renderPage(num) {
    if (!currentPdfDoc || !pdfCanvas) return;
    const doc = currentPdfDoc, generation = viewerGeneration;
    isRendering = true;
    let task;
    try {
      const page = await doc.getPage(num);
      if (generation !== viewerGeneration || doc !== currentPdfDoc) return;
      const viewport = page.getViewport({ scale: currentScale, rotation: (page.rotate + currentRotation) % 360 });
      const outputScale = pixelRatio();
      pdfCanvas.width = Math.floor(viewport.width * outputScale);
      pdfCanvas.height = Math.floor(viewport.height * outputScale);
      pdfCanvas.style.width = `${viewport.width}px`;
      pdfCanvas.style.height = `${viewport.height}px`;
      task = page.render({ canvas: pdfCanvas, canvasContext: pdfCanvas.getContext('2d'), viewport,
        transform: outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : null });
      currentRenderTask = task;
      await task.promise;
      if (generation !== viewerGeneration || doc !== currentPdfDoc) return;
      pdfCanvas.dataset.renderGeneration = String(generation);
      if (inputPageNum) inputPageNum.value = num;
      rendered(viewport, page.getViewport({ scale: 1 }), num, doc.numPages);
    } catch (error) {
      if (generation === viewerGeneration && error.name !== 'RenderingCancelledException') console.error('Erro na renderização da página:', error);
    } finally {
      if (generation === viewerGeneration && doc === currentPdfDoc) {
        if (currentRenderTask === task) currentRenderTask = null;
        isRendering = false;
        if (pendingPageNum !== null) {
          const next = pendingPageNum; pendingPageNum = null; renderPage(next);
        }
      }
    }
  }

  if (btnPrevPage) {
    btnPrevPage.addEventListener("click", () => {
      if (currentPageNum <= 1) return;
      currentPageNum--;
      queueRenderPage(currentPageNum);
    });
  }

  if (btnNextPage) {
    btnNextPage.addEventListener("click", () => {
      if (!currentPdfDoc || currentPageNum >= currentPdfDoc.numPages) return;
      currentPageNum++;
      queueRenderPage(currentPageNum);
    });
  }

  if (inputPageNum) {
    inputPageNum.addEventListener("change", () => {
      if (!currentPdfDoc) return;
      let val = parseInt(inputPageNum.value, 10);
      if (isNaN(val) || val < 1) val = 1;
      if (val > currentPdfDoc.numPages) val = currentPdfDoc.numPages;
      currentPageNum = val;
      queueRenderPage(currentPageNum);
    });
  }

  if (btnZoomIn) {
    btnZoomIn.addEventListener("click", () => {
      if (currentScale >= 2.5) return;
      currentScale += 0.25;
      if (spanZoomLevel) spanZoomLevel.textContent = `${Math.round(currentScale * 100)}%`;
      queueRenderPage(currentPageNum);
    });
  }

  if (btnZoomOut) {
    btnZoomOut.addEventListener("click", () => {
      if (currentScale <= 0.5) return;
      currentScale -= 0.25;
      if (spanZoomLevel) spanZoomLevel.textContent = `${Math.round(currentScale * 100)}%`;
      queueRenderPage(currentPageNum);
    });
  }

  if (btnRotate) {
    btnRotate.addEventListener("click", () => {
      currentRotation = (currentRotation + 90) % 360;
      queueRenderPage(currentPageNum);
    });
  }

  return {
    get hasDocument() { return Boolean(currentPdfDoc); },
    get pageCount() { return currentPdfDoc?.numPages || 0; },
    get pageNumber() { return currentPageNum; },
    get rotation() { return currentRotation; },
    get loading() { return Boolean(viewerLoadingTask && !currentPdfDoc); },
    load: loadPdfInViewer,
    dispose: disposeViewer,
    selectPage(number) { currentPageNum = number; queueRenderPage(number); },
    async goPage(number) {
      const generation = viewerGeneration;
      if (!currentPdfDoc || number < 1 || number > currentPdfDoc.numPages) return;
      while (isRendering && generation === viewerGeneration) await new Promise(resolve => setTimeout(resolve, 16));
      if (generation !== viewerGeneration) return;
      currentPageNum = number;
      await renderPage(number);
    },
  };
}
