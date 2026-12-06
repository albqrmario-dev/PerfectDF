import { tablePDF, scannedPDF } from './extraction-fixtures.mjs';
import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { processPdf } from '../perfectdf/web/static/pdf-engine.js';
const fixture = new URL('./fixtures/browser.pdf', import.meta.url).pathname;
const themeButton = page => page.getByRole('button', { name: /^Ativar tema (claro|escuro)$/ });
async function expectTheme(page, theme) {
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  await expect(page.locator('html')).toHaveCSS('color-scheme', theme);
  const action = theme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro';
  await expect(themeButton(page)).toHaveAttribute('aria-label', action);
  await expect(themeButton(page)).toHaveAttribute('title', action);
  await expect(themeButton(page).locator(theme === 'dark' ? '.theme-sun' : '.theme-moon')).toBeVisible();
  await expect(themeButton(page).locator(theme === 'dark' ? '.theme-moon' : '.theme-sun')).toBeHidden();
}

for (const theme of ['light', 'dark']) {
  test(`first visit follows the ${theme} system appearance without saving a manual choice`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto('/');
    await expectTheme(page, theme);
    expect(await page.evaluate(() => localStorage.getItem('perfectdf-theme'))).toBeNull();
    await page.reload();
    await expectTheme(page, theme);
  });
}

test('theme toggle supports keyboard, saves the choice and restores it on reopening', async ({ page, browser }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'PerfectDF, início' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(themeButton(page)).toBeFocused();
  await expect(themeButton(page)).toHaveCSS('outline-width', '2px');
  await page.keyboard.press('Space');
  await expectTheme(page, 'dark');
  expect(await page.evaluate(() => localStorage.getItem('perfectdf-theme'))).toBe('dark');
  await page.reload();
  await expectTheme(page, 'dark');
  const reopened = await browser.newContext({ storageState: await page.context().storageState(), colorScheme: 'light' });
  try {
    const next = await reopened.newPage();
    await next.goto(new URL('/', page.url()).href);
    await expectTheme(next, 'dark');
    await themeButton(next).focus();
    await next.keyboard.press('Enter');
    await expectTheme(next, 'light');
    await next.reload();
    await expectTheme(next, 'light');
  } finally { await reopened.close(); }
});

test('system appearance changes are followed until a manual theme is chosen', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await expectTheme(page, 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expectTheme(page, 'dark');
  await themeButton(page).click();
  await expectTheme(page, 'light');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.emulateMedia({ colorScheme: 'dark' });
  await expectTheme(page, 'light');
  expect(await page.evaluate(() => localStorage.getItem('perfectdf-theme'))).toBe('light');
});

test('blocked storage does not break theme switching or opening a PDF', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    for (const key of ['getItem', 'setItem']) Object.defineProperty(Storage.prototype, key, {
      value() { throw new DOMException('Storage blocked', 'SecurityError'); },
    });
  });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expectTheme(page, 'dark');
  await themeButton(page).click();
  await expectTheme(page, 'light');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.emulateMedia({ colorScheme: 'dark' });
  await expectTheme(page, 'light');
  await page.locator('#file-input').setInputFiles(fixture);
  await expect(page.locator('#span-page-count')).toHaveText('3');
  expect(errors).toEqual([]);
});

test('theme choice is shared with the license page and other tabs', async ({ page, context }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  const legal = await context.newPage();
  await legal.emulateMedia({ colorScheme: 'dark' });
  await legal.goto('/licenses.html');
  await expectTheme(legal, 'dark');
  await themeButton(page).click();
  await expectTheme(legal, 'light');
  await expect(legal.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#f3f7fd');
  await themeButton(legal).click();
  await expectTheme(page, 'dark');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#091426');
  await legal.reload();
  await expectTheme(legal, 'dark');
  await legal.evaluate(() => localStorage.removeItem('perfectdf-theme'));
  await expectTheme(page, 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expectTheme(page, 'light');
});

test('theme control remains reachable by touch and keyboard on a small phone', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ viewport: { width: 320, height: 740 }, hasTouch: true, isMobile: true, colorScheme: 'dark', reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    await page.goto(baseURL);
    await expectTheme(page, 'dark');
    const button = await themeButton(page).boundingBox();
    expect(button.width).toBeGreaterThanOrEqual(44);
    expect(button.height).toBeGreaterThanOrEqual(44);
    await page.getByRole('link', { name: 'PerfectDF, início' }).focus();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await themeButton(page).tap();
    await expectTheme(page, 'light');
    await themeButton(page).focus();
    await page.keyboard.press('Space');
    await expectTheme(page, 'dark');
    await page.goto(new URL('/licenses.html', baseURL).href);
    await expectTheme(page, 'dark');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally { await context.close(); }
});

test('changing theme preserves white PDF pages, rendered pixels and the exported bytes', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await page.locator('#file-input').setInputFiles(fixture);
  await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.locator('#btn-executar-acao').click();
  await expect(page.locator('#estado-visualizacao')).toHaveText('Mostrando prévia');
  const downloadBytes = async () => {
    const downloaded = page.waitForEvent('download');
    await page.locator('#btn-baixar-previa').click();
    return readFile(await (await downloaded).path());
  };
  const before = await downloadBytes();
  const pixels = await page.locator('#pdf-canvas').evaluate(canvas => canvas.toDataURL());
  for (const theme of ['dark', 'light']) {
    await themeButton(page).click();
    await expectTheme(page, theme);
    await expect(page.locator('#pdf-canvas')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(page.locator('.pdf-page-surface')).toHaveCSS('color-scheme', 'light');
    await expect(page.locator('#pdf-canvas')).toHaveCSS('filter', 'none');
    expect(await page.locator('#pdf-canvas').evaluate(canvas => canvas.toDataURL())).toBe(pixels);
    await expect(page.locator('#btn-baixar-previa')).toBeEnabled();
    expect(await downloadBytes()).toEqual(before);
  }
  expect(processPdf({ operation: 'inspecionar', files: [{ bytes: new Uint8Array(before), name: 'export.pdf' }] }).json.total_paginas).toBe(3);
});

test('dark panels, controls, dialog and errors have readable contrast while the signature pad stays light', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await page.locator('#file-input').setInputFiles(fixture);
  await expect(page.locator('#span-page-count')).toHaveText('3');
  const contrast = selector => page.locator(selector).first().evaluate(element => {
    const rgb = color => color.match(/[\d.]+/g).map(Number);
    const luminance = color => rgb(color).slice(0, 3).map(c => c / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4).reduce((sum, c, i) => sum + c * [.2126, .7152, .0722][i], 0);
    let surface = element;
    while (surface.parentElement && (rgb(getComputedStyle(surface).backgroundColor)[3] ?? 1) === 0) surface = surface.parentElement;
    const a = luminance(getComputedStyle(element).color), b = luminance(getComputedStyle(surface).backgroundColor);
    return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
  });
  for (const selector of ['.app-header', '.tool-gallery', '.tool-area', '.operation-button.active', '#btn-executar-acao', '#input-paginas-lista', '.field-hint', '.app-footer']) {
    expect(await contrast(selector), selector).toBeGreaterThanOrEqual(4.5);
  }
  await page.locator('#input-paginas-lista').focus();
  await expect(page.locator('#input-paginas-lista')).toHaveCSS('outline-style', 'solid');
  await page.locator('[data-tab="tab-anotacoes"]').click();
  await page.getByRole('button', { name: 'Adicionar assinatura', exact: true }).click();
  await page.locator('#signature-create').click();
  await expect(page.locator('#signature-dialog')).toBeVisible();
  expect(await contrast('#signature-dialog')).toBeGreaterThanOrEqual(4.5);
  await expect(page.locator('#signature-pad')).toHaveCSS('background-color', 'rgb(250, 251, 252)');
  await page.locator('#signature-confirm').click();
  await expect(page.locator('#signature-draw-error')).toContainText('Desenhe');
  expect(await contrast('#signature-draw-error')).toBeGreaterThanOrEqual(4.5);
  await page.locator('#signature-cancel').click();
  await page.locator('#file-input').setInputFiles({ name: 'invalid.pdf', mimeType: 'application/pdf', buffer: Buffer.from('invalid') });
  await expect(page.locator('#feedback-message')).toHaveClass(/error/);
  expect(await contrast('#feedback-message')).toBeGreaterThanOrEqual(4.5);
});

test('static site opens, previews and downloads a PDF without API calls or uploads', async ({ page }) => {
  const requests = [], errors = [];
  page.on('request', request => requests.push({ method: request.method(), url: request.url() }));
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('#api-status-badge')).toHaveText('Processamento local');
  await page.locator('#file-input').setInputFiles(fixture);
  await expect(page.locator('#file-meta')).toContainText('Páginas: 3');
  await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.locator('#input-paginas-lista').fill('1');
  await page.locator('#btn-executar-acao').click();
  await expect(page.locator('#estado-visualizacao')).toHaveText('Mostrando prévia');
  const downloaded = page.waitForEvent('download');
  await page.locator('#btn-baixar-previa').click();
  const download = await downloaded;
  const bytes = new Uint8Array(await readFile(await download.path()));
  const { json } = processPdf({ operation: 'inspecionar', files: [{ bytes, name: 'girado.pdf' }] });
  expect(json.total_paginas).toBe(3);
  expect(requests.filter(r => r.method !== 'GET' || new URL(r.url).pathname.startsWith('/api/'))).toEqual([]);
  expect(errors).toEqual([]);
});

test('joining works without opening a document first', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-tab="tab-juntar"]').click();
  await page.locator('#input-multiplos-pdfs').setInputFiles([fixture, fixture]);
  const downloaded = page.waitForEvent('download');
  await page.locator('#btn-executar-acao').click();
  const download = await downloaded;
  const bytes = new Uint8Array(await readFile(await download.path()));
  const { json } = processPdf({ operation: 'inspecionar', files: [{ bytes, name: 'juntado.pdf' }] });
  expect(json.total_paginas).toBe(6);
});

test('invalid PDFs show a local error', async ({ page }) => {
  await page.goto('/');
  await page.locator('#file-input').setInputFiles({ name: 'invalido.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a pdf') });
  await expect(page.locator('#feedback-message')).toHaveClass(/error/);
});

test('visible tools select the operation before opening a PDF', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /^Páginas(?:\s|$)/ }).click();
  await page.getByRole('button', { name: 'Extrair páginas', exact: true }).click();
  await expect(page.locator('#active-tool-title')).toHaveText('Extrair páginas');
  await expect(page.getByRole('button', { name: 'Extrair páginas', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#file-input').setInputFiles(fixture);
  await expect(page.locator('#file-meta')).toContainText('Páginas: 3');
  await page.locator('#input-paginas-lista').fill('2');
  await page.locator('#btn-executar-acao').click();
  await expect(page.locator('#estado-visualizacao')).toHaveText('Mostrando prévia');
  await expect(page.locator('#span-page-count')).toHaveText('1');
});

test('forms can be filled through labeled fields without writing JSON', async ({ page }) => {
  await page.goto('/');
  await page.locator('#file-input').setInputFiles(fixture);
  await expect(page.locator('#file-meta')).toContainText('Páginas: 3');
  await page.getByRole('button', { name: /^Formulários(?:\s|$)/ }).click();
  await page.getByRole('button', { name: 'Preencher formulário', exact: true }).click();
  await page.getByLabel('nome', { exact: true }).fill('Maria de Souza');
  await page.getByLabel('aceito', { exact: true }).check();
  await page.locator('#btn-executar-acao').click();
  await expect(page.locator('#estado-visualizacao')).toHaveText('Mostrando prévia');
  const downloaded = page.waitForEvent('download');
  await page.locator('#btn-baixar-previa').click();
  const download = await downloaded;
  const bytes = new Uint8Array(await readFile(await download.path()));
  const { json } = processPdf({ operation: 'formularios/listar', files: [{ bytes, name: 'form.pdf' }] });
  expect(json.campos.map(field => field.valor)).toEqual(['Maria de Souza', 'Yes']);
});

test('mobile tools remain usable without horizontal page overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: /^Texto(?:\s|$)/ }).click();
  await page.getByRole('button', { name: 'Adicionar texto', exact: true }).click();
  await page.locator('#file-input').setInputFiles(fixture);
  await expect(page.locator('#file-meta')).toContainText('Páginas: 3');
  await page.locator('#input-add-texto-conteudo').fill('Revisado');
  await page.locator('#btn-executar-acao').click();
  await expect(page.locator('#estado-visualizacao')).toHaveText('Mostrando prévia');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(page.getByRole('link', { name: 'Código-fonte' })).toBeVisible();
  await expect(page.locator('#footer-file')).toHaveText('browser.pdf');
});

test('existing text can be selected on the page and replaced in a downloaded PDF', async ({ page }) => {
  await page.goto('/');
  await page.locator('#file-input').setInputFiles(fixture);
  await expect(page.locator('#file-meta')).toContainText('Páginas: 3');
  await page.getByRole('button', { name: /^Texto(?:\s|$)/ }).click();
  await page.getByRole('button', { name: 'Editar: Pagina 1 Ola teste', exact: true }).click();
  await expect(page.locator('#input-edit-substituicao')).toHaveValue('Pagina 1 Ola teste');
  await page.locator('#input-edit-substituicao').fill('Texto corrigido');
  await page.locator('#input-edit-pagina').fill('2');
  await page.locator('#input-edit-pagina').press('Tab');
  await expect(page.locator('#select-edit-linha')).toContainText('Pagina 2 Ola teste');
  await page.locator('#select-edit-linha').selectOption('0');
  await page.locator('#input-edit-substituicao').fill('Segunda página');
  await expect(page.locator('#text-edit-count')).toContainText('2 linhas alteradas');
  await page.locator('#btn-executar-acao').click();
  await expect(page.locator('#estado-visualizacao')).toHaveText('Mostrando prévia');
  const downloaded = page.waitForEvent('download');
  await page.locator('#btn-baixar-previa').click();
  const download = await downloaded;
  const bytes = new Uint8Array(await readFile(await download.path()));
  const { json } = processPdf({ operation: 'texto/extrair', files: [{ bytes, name: 'editado.pdf' }] });
  expect(json.texto).toContain('Texto corrigido');
  expect(json.texto).toContain('Segunda página');
  expect(json.texto).not.toContain('Pagina 1 Ola teste');
  expect(json.texto).not.toContain('Pagina 2 Ola teste');
  expect(json.texto).toContain('Pagina 3 Ola teste');
});

test('OCR text is blocked in the editor', async ({ page }) => {
  const mupdf = await import('../perfectdf/web/static/vendor/mupdf/mupdf.js');
  const doc = new mupdf.PDFDocument(), font = new mupdf.Font('Helvetica');
  doc.insertPage(-1, doc.addPage([0, 0, 595, 842], 0, { Font: { F1: doc.addSimpleFont(font, 'Latin') } }, 'BT /F1 12 Tf 3 Tr 50 790 Td (OCR text) Tj ET'));
  const output = doc.saveToBuffer({});
  const buffer = Buffer.from(output.asUint8Array()); output.destroy(); font.destroy(); doc.destroy();
  await page.goto('/');
  await page.locator('#file-input').setInputFiles({ name: 'scan-ocr.pdf', mimeType: 'application/pdf', buffer });
  await expect(page.locator('#file-meta')).toContainText('Páginas: 1');
  await page.getByRole('button', { name: /^Texto(?:\s|$)/ }).click();
  await expect(page.locator('#text-edit-status')).toContainText('OCR');
  await expect(page.locator('#text-edit-controls')).toBeHidden();
  await expect(page.locator('#btn-executar-acao')).toBeDisabled();
  await expect(page.locator('.text-target')).toHaveCount(0);
});

test('a delayed merge cannot overwrite another tool or start a stale download', async ({ page }) => {
  let downloads = 0;
  page.on('download', () => downloads++);
  await page.goto('/');
  await page.locator('#file-input').setInputFiles(fixture);
  await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.evaluate(() => {
    const local = window.localPdfRequest;
    window.localPdfRequest = async (...args) => {
      const response = await local(...args);
      if (args[0] === '/api/paginas/juntar') {
        await new Promise(resolve => window.releaseMerge = resolve);
        window.mergeReleased = true;
      }
      return response;
    };
  });
  await page.locator('[data-tab="tab-juntar"]').click();
  await page.locator('#input-multiplos-pdfs').setInputFiles([fixture, fixture]);
  await page.locator('#btn-executar-acao').click();
  await page.waitForFunction(() => typeof window.releaseMerge === 'function');
  await page.locator('[data-tab="tab-paginas"]').click();
  await page.evaluate(() => window.releaseMerge());
  await page.waitForFunction(() => window.mergeReleased);
  await expect(page.locator('#span-page-count')).toHaveText('3');
  await expect(page.locator('#file-name')).toHaveText('browser.pdf');
  await expect(page.locator('#estado-visualizacao')).toHaveText('Mostrando original');
  expect(downloads).toBe(0);
});

test('removing a document invalidates a pending preview', async ({ page }) => {
  await page.goto('/');
  await page.locator('#file-input').setInputFiles(fixture);
  await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.evaluate(() => {
    const local = window.localPdfRequest;
    window.localPdfRequest = async (...args) => {
      const response = await local(...args);
      if (args[0] === '/api/paginas/girar') {
        await new Promise(resolve => window.releasePreview = resolve);
        window.previewReleased = true;
      }
      return response;
    };
  });
  await page.locator('#btn-executar-acao').click();
  await page.waitForFunction(() => typeof window.releasePreview === 'function');
  await page.locator('#btn-remove-file').click();
  await page.evaluate(() => window.releasePreview());
  await page.waitForFunction(() => window.previewReleased);
  await expect(page.locator('#viewer-section')).toBeHidden();
  await expect(page.locator('#btn-baixar-previa')).toBeDisabled();
  await expect(page.locator('#estado-visualizacao')).toHaveText('Nenhum documento aberto');
});

test('viewer workers stay bounded across previews and are released on removal', async ({ page }) => {
  await page.goto('/');
  await page.locator('#file-input').setInputFiles(fixture);
  await expect(page.locator('#span-page-count')).toHaveText('3');
  for (let i = 0; i < 4; i++) {
    await page.locator('#btn-executar-acao').click();
    await expect(page.locator('#btn-executar-acao')).toBeEnabled();
    await expect(page.locator('#estado-visualizacao')).toHaveText('Mostrando prévia');
    await expect.poll(() => page.workers().filter(worker => worker.url().includes('pdf.worker')).length).toBe(1);
  }
  await page.locator('#btn-remove-file').click();
  await expect.poll(() => page.workers().filter(worker => worker.url().includes('pdf.worker')).length).toBe(0);
});

test('local worker requests can be cancelled immediately', async ({ page }) => {
  await page.goto('/');
  const name = await page.evaluate(async () => {
    const body = new FormData(); body.append('arquivo', new File(['invalid'], 'test.pdf'));
    const controller = new AbortController();
    const request = window.localPdfRequest('/api/inspecionar', { body, signal: controller.signal });
    controller.abort();
    try { await request; return 'unexpected success'; } catch (error) { return error.name; }
  });
  expect(name).toBe('AbortError');
  await expect.poll(() => page.workers().filter(worker => worker.url().endsWith('/pdf-worker.js')).length).toBe(0);
  await expect(page.locator('#btn-open-file')).toHaveCount(0);
});

test('license and source links are available in the static distribution', async ({ page, request }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Licenças e fontes' }).click();
  await expect(page.getByRole('heading', { name: 'Licenças e código-fonte' })).toBeVisible();
  const links = await page.locator('a[href^="/"]').evaluateAll(anchors => anchors.map(anchor => anchor.getAttribute('href')));
  for (const link of links) {
    const response = await request.head(link);
    expect(response.status(), link).toBe(200);
  }
});

test('a late file read cannot replace a newer document', async ({ page }) => {
  const source = new Uint8Array(await readFile(fixture));
  const second = processPdf({ operation: 'paginas/extrair', fields: { paginas: '1,2' }, files: [{ bytes: source, name: 'original.pdf' }] }).bytes;
  await page.goto('/');
  await page.evaluate(() => {
    const read = File.prototype.arrayBuffer;
    const request = window.localPdfRequest;
    window.localPdfRequest = async (...args) => {
      const response = await request(...args);
      if (args[1].body.get('arquivo')?.name === 'old.pdf') window.oldInspectionFinished = true;
      return response;
    };
    window.releaseReads = [];
    File.prototype.arrayBuffer = async function () {
      if (this.name === 'old.pdf') await new Promise(resolve => window.releaseReads.push(resolve));
      return read.call(this);
    };
  });
  await page.locator('#file-input').setInputFiles({ name: 'old.pdf', mimeType: 'application/pdf', buffer: Buffer.from(source) });
  await page.waitForFunction(() => window.releaseReads.length === 2);
  await page.locator('#file-input').setInputFiles({ name: 'new.pdf', mimeType: 'application/pdf', buffer: Buffer.from(second) });
  await expect(page.locator('#span-page-count')).toHaveText('2');
  await page.evaluate(() => { for (const release of window.releaseReads) release(); });
  await page.waitForFunction(() => window.oldInspectionFinished);
  await expect(page.locator('#file-name')).toHaveText('new.pdf');
  await expect(page.locator('#file-meta')).toContainText('Páginas: 2');
  await expect(page.locator('#span-page-count')).toHaveText('2');
});

test('switching tools while a preview is loading restores the original viewer', async ({ page }) => {
  // Install the delayed dependency before the viewer captures its PDF.js instance.
  await page.addInitScript(() => {
    let pdfjs;
    window.viewerLoadCount = 0;
    Object.defineProperty(window, 'pdfjsLib', {
      configurable: true,
      get: () => pdfjs,
      set(viewer) {
        pdfjs = { ...viewer, getDocument(options) {
          window.viewerLoadCount++;
          const task = viewer.getDocument(options);
          if (!window.holdViewerLoad) return task;
          window.holdViewerLoad = false;
          return { destroy: () => task.destroy(), promise: task.promise.then(doc => new Promise(resolve => {
            window.releaseViewer = () => { window.oldViewerReleased = true; resolve(doc); };
          })) };
        } };
      },
    });
  });
  await page.goto('/');
  await page.locator('#file-input').setInputFiles(fixture);
  await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.evaluate(() => { window.viewerLoadCount = 0; window.holdViewerLoad = true; });
  await page.locator('#btn-executar-acao').click();
  await page.waitForFunction(() => typeof window.releaseViewer === 'function');
  await page.locator('[data-tab="tab-anotacoes"]').click();
  await expect.poll(() => page.evaluate(() => window.viewerLoadCount)).toBe(2);
  await page.evaluate(() => window.releaseViewer());
  await expect(page.locator('#estado-visualizacao')).toHaveText('Mostrando original');
  await expect(page.locator('#span-page-count')).toHaveText('3');
  await expect.poll(() => page.workers().filter(worker => worker.url().includes('pdf.worker')).length).toBe(1);
});

async function drawSignature(page) {
  await page.locator('#signature-create').click();
  await page.locator('#signature-confirm').click();
  await expect(page.locator('#signature-draw-error')).toContainText('Desenhe');
  const pad = await page.locator('#signature-pad').boundingBox();
  await page.mouse.move(pad.x + 30, pad.y + 70); await page.mouse.down();
  await page.mouse.move(pad.x + 100, pad.y + 35, {steps: 8}); await page.mouse.up();
  await page.locator('#signature-clear').click(); await page.locator('#signature-confirm').click();
  await expect(page.locator('#signature-draw-error')).toContainText('Desenhe');
  await page.mouse.move(pad.x + 30, pad.y + 70); await page.mouse.down();
  await page.mouse.move(pad.x + 100, pad.y + 35, {steps: 8});
  await page.mouse.move(pad.x + 170, pad.y + 100, {steps: 8}); await page.mouse.up();
  await page.locator('#signature-confirm').click();
  await expect(page.locator('.signature-placement')).toBeVisible();
}

test('draw, clear, move, resize and export a signature at the chosen page coordinates', async ({ page }) => {
  await page.goto('/');
  await page.locator('#file-input').setInputFiles(fixture);
  await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.locator('[data-tab="tab-anotacoes"]').click();
  await page.getByRole('button', {name:'Adicionar assinatura',exact:true}).click();
  await drawSignature(page);
  await page.locator('#signature-remove').click();
  await expect(page.locator('.signature-placement')).toHaveCount(0);
  await drawSignature(page);
  await page.locator('#signature-page').fill('2'); await page.locator('#signature-page').press('Tab');
  await expect(page.locator('#input-page-num')).toHaveValue('2');
  const signature = page.locator('.signature-placement');
  const beforeZoom = await signature.evaluate(element => ({ width: element.getBoundingClientRect().width, pageWidth: document.getElementById('pdf-canvas').getBoundingClientRect().width }));
  await page.locator('#btn-zoom-in').click();
  // The old overlay remains visible while PDF.js renders. Wait for the new
  // viewport geometry, not just visibility, before resolving a bounding box.
  await expect.poll(() => page.locator('#pdf-canvas').evaluate(canvas => canvas.getBoundingClientRect().width)).toBeCloseTo(beforeZoom.pageWidth * 1.25, 1);
  await expect.poll(() => signature.evaluate((element, beforeZoom) => {
    const pageWidth = document.getElementById('pdf-canvas').getBoundingClientRect().width;
    return Math.abs(element.getBoundingClientRect().width - beforeZoom.width * pageWidth / beforeZoom.pageWidth);
  }, beforeZoom)).toBeLessThan(.01);
  await expect(page.locator('#span-zoom-level')).toHaveText('125%');
  await expect(signature).toBeVisible();
  const box = await signature.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box.x + 10, box.y + 10); await page.mouse.down(); await page.mouse.move(box.x + 50, box.y + 40, {steps:5}); await page.mouse.up();
  const handle = await page.locator('.signature-resize').boundingBox();
  await page.mouse.move(handle.x + 12, handle.y + 12); await page.mouse.down(); await page.mouse.move(handle.x + 40, handle.y + 28,{steps:5}); await page.mouse.up();
  const expected = await page.evaluate(() => {
    const canvas = document.getElementById('pdf-canvas').getBoundingClientRect(), box = document.querySelector('.signature-placement').getBoundingClientRect();
    return { x:(box.x-canvas.x)/canvas.width, y:(box.y-canvas.y)/canvas.height, w:box.width/canvas.width, h:box.height/canvas.height };
  });
  const requests=[];page.on('request',r=>requests.push(r.method()));
  await page.locator('#btn-executar-acao').click();
  await expect(page.locator('#estado-visualizacao')).toHaveText('Mostrando prévia');
  await expect(page.locator('.signature-placement')).toHaveCount(0);
  const downloaded = page.waitForEvent('download'); await page.locator('#btn-baixar-previa').click();
  const download=await downloaded, bytes=new Uint8Array(await readFile(await download.path()));
  const m=await import('../perfectdf/web/static/vendor/mupdf/mupdf.js');
  const doc=m.Document.openDocument(bytes,'application/pdf'), p=doc.loadPage(1), pix=p.toPixmap(m.Matrix.identity,m.ColorSpace.DeviceRGB,false);
  const pixels=pix.getPixels();let xs=[],ys=[];
  // The signature is the only non-white content below the sample's first text line.
  for(let y=100;y<pix.getHeight();y++) for(let x=0;x<pix.getWidth();x++) {const i=(y*pix.getWidth()+x)*3;if(pixels[i]<150){xs.push(x);ys.push(y);}}
  expect(xs.length).toBeGreaterThan(30);
  expect(Math.min(...xs)/595).toBeGreaterThanOrEqual(expected.x-.01);
  expect(Math.max(...xs)/595).toBeLessThanOrEqual(expected.x+expected.w+.01);
  expect(Math.min(...ys)/842).toBeGreaterThanOrEqual(expected.y-.01);
  expect(Math.max(...ys)/842).toBeLessThanOrEqual(expected.y+expected.h+.01);
  pix.destroy();p.destroy();doc.destroy();expect(requests.every(method=>method==='GET')).toBe(true);
  await page.locator('#signature-remove').click();
  await expect(page.locator('#btn-baixar-previa')).toBeDisabled();
  await expect(page.locator('#btn-executar-acao')).toBeDisabled();
});

test('signature drawing and placement accept touch pointer events on mobile', async ({ page }) => {
  await page.setViewportSize({width:390,height:844}); await page.goto('/');
  await page.locator('#file-input').setInputFiles(fixture); await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.locator('[data-tab="tab-anotacoes"]').click();
  await page.getByRole('button',{name:'Adicionar assinatura',exact:true}).click();
  await page.locator('#signature-create').click();
  const pad = await page.locator('#signature-pad').boundingBox();
  const touch = await page.context().newCDPSession(page);
  await touch.send('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[{x:pad.x+30,y:pad.y+60}]});
  await touch.send('Input.dispatchTouchEvent', {type:'touchMove',touchPoints:[{x:pad.x+90,y:pad.y+30}]});
  await touch.send('Input.dispatchTouchEvent', {type:'touchMove',touchPoints:[{x:pad.x+170,y:pad.y+90}]});
  await touch.send('Input.dispatchTouchEvent', {type:'touchEnd',touchPoints:[]});
  await page.locator('#signature-confirm').click(); await expect(page.locator('.signature-placement')).toBeVisible();
  await page.locator('.signature-placement').scrollIntoViewIfNeeded();
  const position = await page.locator('.signature-placement').boundingBox();
  await touch.send('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[{x:position.x+10,y:position.y+10}]});
  await touch.send('Input.dispatchTouchEvent', {type:'touchMove',touchPoints:[{x:position.x+30,y:position.y+20}]});
  await touch.send('Input.dispatchTouchEvent', {type:'touchEnd',touchPoints:[]});
  await expect.poll(async () => (await page.locator('.signature-placement').boundingBox()).x).toBeGreaterThan(position.x+10);
  await page.locator('.signature-placement').focus(); await page.keyboard.press('ArrowRight');
  await page.locator('#btn-executar-acao').click(); await expect(page.locator('#estado-visualizacao')).toHaveText('Mostrando prévia');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('a narrow vertical signature stays inside a mobile page when moved and enlarged', async ({ page }) => {
  await page.setViewportSize({width:390,height:844}); await page.goto('/');
  await page.locator('#file-input').setInputFiles(fixture);
  await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.locator('[data-tab="tab-anotacoes"]').click();
  await page.locator('#signature-create').click();
  const pad = await page.locator('#signature-pad').boundingBox();
  await page.mouse.move(pad.x+60,pad.y+10); await page.mouse.down();
  await page.mouse.move(pad.x+60,pad.y+175,{steps:15}); await page.mouse.up();
  await page.locator('#signature-confirm').click();
  const box = page.locator('.signature-placement');
  await expect(box).toBeVisible();
  const initial = await box.boundingBox(); expect(initial.width).toBeLessThan(24);
  await box.focus(); await page.keyboard.press('ArrowRight');
  expect((await box.boundingBox()).width).toBeCloseTo(initial.width,1);
  await box.scrollIntoViewIfNeeded();
  const position = await box.boundingBox(), touch = await page.context().newCDPSession(page);
  await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:position.x+3,y:position.y+30}]});
  await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:position.x+35,y:position.y+60}]});
  await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  expect((await box.boundingBox()).width).toBeCloseTo(initial.width,1);
  const handle = page.locator('.signature-resize'); await handle.scrollIntoViewIfNeeded();
  const corner = await handle.boundingBox();
  await page.mouse.move(corner.x+12,corner.y+12); await page.mouse.down();
  await page.mouse.move(corner.x+700,corner.y+700,{steps:5}); await page.mouse.up();
  const bounds = await page.evaluate(() => {
    const a=document.querySelector('.signature-placement').getBoundingClientRect(), p=document.getElementById('pdf-canvas').getBoundingClientRect();
    return {left:a.left-p.left,top:a.top-p.top,right:a.right-p.right,bottom:a.bottom-p.bottom};
  });
  expect(bounds.left).toBeGreaterThanOrEqual(-.1);expect(bounds.top).toBeGreaterThanOrEqual(-.1);
  expect(bounds.right).toBeLessThanOrEqual(.1);expect(bounds.bottom).toBeLessThanOrEqual(.1);
  await page.locator('#btn-executar-acao').click();
  await expect(page.locator('#estado-visualizacao')).toHaveText('Mostrando prévia');
  const downloaded=page.waitForEvent('download');await page.locator('#btn-baixar-previa').click();
  const bytes = new Uint8Array(await readFile(await (await downloaded).path()));
  expect(processPdf({operation:'inspecionar',files:[{bytes,name:'signed.pdf'}]}).json.total_paginas).toBe(3);
});

test('preview download requires current edits and the current document', async ({ page }) => {
  let downloads=0; page.on('download',()=>downloads++);
  await page.goto('/'); await page.locator('#file-input').setInputFiles(fixture);
  await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.locator('#btn-executar-acao').click();
  await expect(page.locator('#btn-baixar-previa')).toBeEnabled();
  await page.locator('#input-paginas-lista').fill('2');
  await expect(page.locator('#btn-baixar-previa')).toBeDisabled();
  await expect(page.locator('#aviso-previa-desatualizada')).toContainText('Gere uma nova prévia antes de baixar');
  // The handler must also enforce freshness, independently of the disabled attribute.
  await page.locator('#btn-baixar-previa').evaluate(button=>{button.disabled=false;button.click();});
  await expect(page.locator('#feedback-message')).toContainText('Gere uma nova prévia');
  expect(downloads).toBe(0);
  await page.locator('#btn-executar-acao').click(); await expect(page.locator('#btn-baixar-previa')).toBeEnabled();
  await expect(page.locator('#aviso-previa-desatualizada')).toBeHidden();
  const downloaded=page.waitForEvent('download'); await page.locator('#btn-baixar-previa').click(); await downloaded;
  await page.locator('#file-input').setInputFiles({name:'new.pdf',mimeType:'application/pdf',buffer:await readFile(fixture)});
  await expect(page.locator('#file-name')).toHaveText('new.pdf');
  await expect(page.locator('#btn-baixar-previa')).toBeDisabled();
  await page.locator('#btn-executar-acao').click(); await expect(page.locator('#btn-baixar-previa')).toBeEnabled();
});

test('edits made while a preview is pending require another generation', async ({ page }) => {
  await page.goto('/');await page.locator('#file-input').setInputFiles(fixture);
  await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.locator('#btn-executar-acao').click(); await expect(page.locator('#btn-baixar-previa')).toBeEnabled();
  await page.evaluate(()=>{
    const request=window.localPdfRequest;
    window.localPdfRequest=async (...args)=>{
      const response=await request(...args);
      if(args[0]==='/api/paginas/girar'&&!window.holdUsed){window.holdUsed=true;await new Promise(resolve=>window.releaseCurrentPreview=resolve);}
      return response;
    };
  });
  await page.locator('#btn-executar-acao').click();
  await expect(page.locator('#btn-baixar-previa')).toBeDisabled();
  await page.waitForFunction(()=>typeof window.releaseCurrentPreview==='function');
  await page.locator('#input-paginas-lista').fill('1');
  await page.evaluate(()=>window.releaseCurrentPreview());
  await expect(page.locator('#btn-executar-acao')).toBeEnabled();
  await expect(page.locator('#btn-baixar-previa')).toBeDisabled();
  await expect(page.locator('#aviso-previa-desatualizada')).toBeVisible();
  await page.locator('#btn-executar-acao').click();await expect(page.locator('#btn-baixar-previa')).toBeEnabled();
});

for (const width of [1366, 320]) {
  test(`header uses the correct transparent logo and an icon-only theme action at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 860 });
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await page.goto('/');
    for (const theme of ['light', 'dark', 'light']) {
      await expectTheme(page, theme);
      const visible = page.locator(theme === 'dark' ? '.brand-logo-on-dark' : '.brand-logo-on-light');
      const hidden = page.locator(theme === 'dark' ? '.brand-logo-on-light' : '.brand-logo-on-dark');
      await expect(visible).toBeVisible();
      await expect(hidden).toBeHidden();
      await expect(visible).toHaveCSS('filter', 'none');
      await expect(page.locator('.brand-mark')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      expect(await visible.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
      expect((await themeButton(page).innerText()).trim()).toBe('');
      const button = await themeButton(page).boundingBox();
      expect(button.width).toBe(44); expect(button.height).toBe(44);
      const mark = await page.locator('.brand-mark').boundingBox();
      expect(Math.abs(mark.y + mark.height / 2 - button.y - button.height / 2)).toBeLessThan(1);
      await page.getByRole('link', { name: 'PerfectDF, início' }).focus();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      // Reload must preserve the manual theme and the corresponding logo/icon.
      await page.reload();
      await expectTheme(page, theme);
      await expect(visible).toBeVisible(); await expect(hidden).toBeHidden();
      await themeButton(page).click();
    }
    const darkSVG = await (await page.request.get('/static/img/monogram-on-dark.svg')).text();
    const favicon = await (await page.request.get('/static/img/favicon.svg')).text();
    expect(await page.evaluate(({ darkSVG, favicon }) => {
      const parse = text => new DOMParser().parseFromString(text, 'image/svg+xml');
      const dark = parse(darkSVG), original = parse(favicon);
      return dark.querySelector('rect,image,filter') === null &&
        dark.querySelectorAll('path')[0].getAttribute('fill') === '#fff' &&
        dark.querySelectorAll('path')[1].outerHTML === original.querySelectorAll('path')[1].outerHTML;
    }, { darkSVG, favicon })).toBe(true);
  });
}

test('signature zoom waits for the new viewport and keeps its PDF-relative placement', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    let pdfjs;
    Object.defineProperty(window, 'pdfjsLib', { configurable: true, get: () => pdfjs, set(viewer) {
    pdfjs = { ...viewer, getDocument(options) {
      const task = viewer.getDocument(options);
      return { destroy: () => task.destroy(), promise: task.promise.then(doc => {
        const getPage = doc.getPage.bind(doc);
        doc.getPage = async number => {
          const pdfPage = await getPage(number);
          if (!pdfPage.signatureZoomWrapped) {
            pdfPage.signatureZoomWrapped = true;
            const render = pdfPage.render.bind(pdfPage);
            pdfPage.render = options => {
              const rendering = render(options);
              if (!window.holdSignatureZoom) return rendering;
              window.holdSignatureZoom = false;
              return { cancel: () => rendering.cancel(), promise: rendering.promise.then(() => new Promise(resolve => { window.releaseSignatureZoom = resolve; })) };
            };
          }
          return pdfPage;
        };
        return doc;
      }) };
    } };
    } });
  });
  await page.goto('/');
  await page.locator('#file-input').setInputFiles(fixture);
  await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.locator('[data-tab="tab-anotacoes"]').click();
  await page.getByRole('button', { name: 'Adicionar assinatura', exact: true }).click();
  await drawSignature(page);
  await page.locator('#signature-page').fill('2');
  await page.locator('#signature-page').press('Tab');
  await expect(page.locator('#input-page-num')).toHaveValue('2');
  const signature = page.locator('.signature-placement');
  await expect(signature).toBeVisible();
  const geometry = () => page.evaluate(() => {
    const box = document.querySelector('.signature-placement'), canvas = document.getElementById('pdf-canvas').getBoundingClientRect();
    if (!box) return null;
    const r = box.getBoundingClientRect();
    return { width: r.width, canvasWidth: canvas.width, x: (r.x-canvas.x)/canvas.width, y: (r.y-canvas.y)/canvas.height, w: r.width/canvas.width, h: r.height/canvas.height, page: document.getElementById('input-page-num').value, view: document.getElementById('estado-visualizacao').textContent, tool: document.body.dataset.tool };
  });
  const before = await geometry(), oldElement = await signature.elementHandle();
  await page.evaluate(() => { window.holdSignatureZoom = true; });
  await page.locator('#btn-zoom-in').click();
  await page.waitForFunction(() => typeof window.releaseSignatureZoom === 'function');
  // Visibility alone is insufficient: the PDF canvas has grown but the old
  // signature still uses the previous viewport until the render completes.
  await expect(signature).toBeVisible();
  const pending = await geometry();
  expect(pending.canvasWidth).toBeCloseTo(before.canvasWidth * 1.25, 1);
  expect(pending.width).toBeCloseTo(before.width, 1);
  expect(await oldElement.evaluate(element => element.isConnected)).toBe(true);
  await page.evaluate(() => window.releaseSignatureZoom());
  await expect.poll(async () => (await geometry())?.width).toBeCloseTo(before.width * 1.25, 1);
  const after = await geometry();
  const oldElementDetached = !(await oldElement.evaluate(element => element.isConnected));
  expect(await signature.boundingBox()).not.toBeNull();
  for (const key of ['x', 'y', 'w', 'h']) expect(after[key], key).toBeCloseTo(before[key], 3);
  expect(after.page).toBe('2'); expect(after.view).toBe('Mostrando original'); expect(after.tool).toBe('tab-anotacoes');
  await testInfo.attach('signature-zoom-states', { body: JSON.stringify({ before, pending, after, oldElementDetached }, null, 2), contentType: 'application/json' });
});

test('watermark preview stays centered at different zooms and downloads the same PDF', async ({ page }) => {
  const mupdf = await import('../perfectdf/web/static/vendor/mupdf/mupdf.js');
  const doc = new mupdf.PDFDocument();
  doc.insertPage(-1, doc.addPage([0, 0, 595, 842], 0, {}, ''));
  const buffer = doc.saveToBuffer(), input = Buffer.from(buffer.asUint8Array());
  buffer.destroy(); doc.destroy();
  await page.goto('/');
  await page.locator('#file-input').setInputFiles({ name: 'watermark-test.pdf', mimeType: 'application/pdf', buffer: input });
  await expect(page.locator('#file-meta')).toContainText('Páginas: 1');
  await page.locator('[data-tab="tab-anotacoes"]').click();
  await page.getByRole('button', { name: 'Marca d’água', exact: true }).click();
  await page.evaluate(() => {
    const request = window.localPdfRequest;
    window.localPdfRequest = async (...args) => {
      const response = await request(...args);
      if (args[0] === '/api/anotacoes/marca-dagua') window.watermarkPreviewBytes = Array.from(new Uint8Array(await response.clone().arrayBuffer()));
      return response;
    };
  });
  await page.locator('#btn-executar-acao').click();
  await expect(page.locator('#estado-visualizacao')).toHaveText('Mostrando prévia');
  const measure = () => page.locator('#pdf-canvas').evaluate(canvas => {
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
      if (data[(y * canvas.width + x) * 4] < 245) {
        left = Math.min(left, x); right = Math.max(right, x + 1);
        top = Math.min(top, y); bottom = Math.max(bottom, y + 1);
      }
    }
    return { width: canvas.width, dx: Math.abs(left + right - canvas.width) / 2, dy: Math.abs(top + bottom - canvas.height) / 2 };
  });
  // Two canvas pixels accommodate PDF.js antialiasing and integer canvas edges.
  for (const zoom of [100, 75, 100, 125]) {
    const current = Number((await page.locator('#span-zoom-level').textContent()).replace('%', ''));
    if (current !== zoom) await page.locator(zoom > current ? '#btn-zoom-in' : '#btn-zoom-out').click();
    await expect(page.locator('#span-zoom-level')).toHaveText(`${zoom}%`);
    await expect.poll(async () => {
      const result = await measure();
      return Math.abs(result.width - Math.floor(595 * zoom / 100)) <= 1 && result.dx <= 2 && result.dy <= 2;
    }).toBe(true);
  }
  const pending = page.waitForEvent('download');
  await page.locator('#btn-baixar-previa').click();
  const download = await pending;
  const downloaded = await readFile(await download.path());
  expect(Array.from(downloaded)).toEqual(await page.evaluate(() => window.watermarkPreviewBytes));
  const opened = mupdf.Document.openDocument(downloaded, 'application/pdf');
  expect(opened.countPages()).toBe(1); opened.destroy();
});


for (const width of [320, 768, 1440]) {
test(`tool cards expose every category and preserve the selected operation at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.goto('/');
  await expect(page.locator('.tool-sidebar')).toHaveCount(0);
  await expect(page.locator('.tool-card')).toHaveCount(8);
  await page.locator('[data-tab="tab-formularios"]').click();
  await expect(page.locator('[data-operation="preencher"]')).toBeVisible();
  await page.locator('[data-tab="tab-anotacoes"]').click();
  await expect(page.locator('[data-operation="assinatura"]')).toBeVisible();
  await expect(page.locator('[data-operation="preencher"]')).toBeHidden();
  await page.locator('[data-tab="tab-juntar"]').click();
  await expect(page.locator('#input-multiplos-pdfs')).toBeVisible();
  await page.locator('[data-tab="tab-seguranca"]').click();
  await page.locator('[data-operation="comprimir"]').click();
  await page.locator('#file-input').setInputFiles(fixture);
  await expect(page.locator('#span-page-count')).toHaveText('3');
  await expect(page.locator('.tool-gallery')).toBeVisible();
  await expect(page.locator('#active-tool-title')).toHaveText('Comprimir PDF');
  await expect(page.locator('#btn-executar-acao')).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (width <= 800) {
    const controls = await page.locator('.tool-area').boundingBox();
    const viewer = await page.locator('.viewer-workspace').boundingBox();
    expect(controls.y + controls.height).toBeLessThanOrEqual(viewer.y);
  }
  await page.locator('[data-tab="tab-texto"]').click();
  await expect(page.locator('[data-operation="editar-texto"]')).toBeVisible();
});
}

test('committed edits compose and history restores page counts', async ({ page }) => {
  await page.goto('/');
  await page.locator('#file-input').setInputFiles(fixture);
  await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.getByRole('button', { name: 'Reordenar páginas', exact: true }).click();
  await expect(page.locator('#page-organizer img[src]')).toHaveCount(3);
  await page.getByRole('button', { name: 'Duplicar: página 1, posição 1', exact: true }).click();
  await expect(page.locator('#input-paginas-ordem')).toHaveValue('1, 1, 2, 3');
  await page.locator('#btn-executar-acao').click();
  await expect(page.locator('#btn-aplicar-previa')).toBeEnabled();
  await expect(page.locator('#span-page-count')).toHaveText('4');
  await page.locator('#btn-aplicar-previa').click();
  await expect(page.locator('#btn-desfazer')).toBeEnabled();
  await page.getByRole('button', { name: 'Excluir páginas', exact: true }).click();
  await page.locator('#input-paginas-lista').fill('4');
  await page.locator('#btn-executar-acao').click();
  await expect(page.locator('#btn-aplicar-previa')).toBeEnabled();
  await page.locator('#btn-aplicar-previa').click();
  await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.locator('#btn-desfazer').click();
  await expect(page.locator('#span-page-count')).toHaveText('4');
  await page.locator('#btn-refazer').click();
  await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.locator('#btn-restaurar').click();
  await expect(page.locator('#btn-restaurar')).toBeDisabled();
  await expect(page.locator('#span-page-count')).toHaveText('3');
});

test('explicit cancellation discards a delayed result', async ({ page }) => {
  await page.goto('/');
  await page.locator('#file-input').setInputFiles(fixture);
  await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.evaluate(() => {
    const original = window.localPdfRequest;
    window.localPdfRequest = async (url, options) => {
      const response = await original(url, options);
      await new Promise(resolve => { window.releaseOperation = resolve; });
      return response;
    };
  });
  await page.locator('#btn-executar-acao').click();
  await expect(page.locator('#btn-cancelar')).toBeEnabled();
  await expect.poll(() => page.evaluate(() => typeof window.releaseOperation)).toBe('function');
  await page.locator('#btn-cancelar').click();
  await page.evaluate(() => window.releaseOperation());
  await expect(page.locator('#btn-aplicar-previa')).toBeDisabled();
  await expect(page.locator('#btn-executar-acao')).toBeEnabled();
  await expect(page.locator('#span-page-count')).toHaveText('3');
});

test('PDF conversions download ZIP and UTF-8 TXT locally without changing the document', async ({ page }) => {
  const uploads = [];
  page.on('request', request => { if (request.method() === 'POST' || request.url().includes('/api/')) uploads.push(request.url()); });
  await page.goto('/');
  await page.locator('#file-input').setInputFiles(fixture);
  await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.getByRole('button', { name: /^Converter arquivos(?:\s|$)/ }).click();
  await page.locator('#conversion-pages').fill('3,1');
  await page.locator('#conversion-dpi').fill('72');
  const zipDownload = page.waitForEvent('download');
  await page.locator('#btn-executar-acao').click();
  const zip = await zipDownload;
  expect(zip.suggestedFilename()).toBe('paginas.zip');
  const zipBytes = await readFile(await zip.path());
  expect(zipBytes.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 3, 4]));
  await page.getByRole('button', { name: 'PDF para TXT', exact: true }).click();
  await page.locator('#conversion-pages').fill('2');
  const textDownload = page.waitForEvent('download');
  await page.locator('#btn-executar-acao').click();
  const text = await textDownload;
  expect(text.suggestedFilename()).toBe('texto.txt');
  const content = await readFile(await text.path(), 'utf8');
  expect(content).toContain('Página 2'); expect(content).not.toContain('Página 1');
  await expect(page.locator('#file-name')).toHaveText('browser.pdf');
  await expect(page.locator('#span-page-count')).toHaveText('3');
  expect(uploads).toEqual([]);
});

test('images can be ordered and converted into an editable PDF without an initial PDF on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/');
  const image = await page.screenshot();
  await page.getByRole('button', { name: /^Converter arquivos(?:\s|$)/ }).click();
  await page.getByRole('button', { name: 'Imagens para PDF', exact: true }).click();
  await page.locator('#conversion-images').setInputFiles([
    { name: 'primeira.png', mimeType: 'image/png', buffer: image },
    { name: 'segunda.png', mimeType: 'image/png', buffer: image },
  ]);
  await page.getByRole('button', { name: 'Subir imagem 2: segunda.png', exact: true }).click();
  await expect(page.locator('#conversion-image-list .join-file-name').first()).toHaveText('1. segunda.png');
  await page.locator('#conversion-paper').selectOption('carta');
  await page.locator('#conversion-orientation').selectOption('paisagem');
  const download = page.waitForEvent('download');
  await page.locator('#btn-executar-acao').click();
  expect((await download).suggestedFilename()).toBe('imagens.pdf');
  await expect(page.locator('#span-page-count')).toHaveText('2');
  await expect(page.locator('#file-name')).toHaveText('imagens.pdf');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: /^Páginas(?:\s|$)/ }).click();
  await page.locator('#btn-executar-acao').click();
  await expect(page.locator('#btn-aplicar-previa')).toBeEnabled();
});

test('real Portuguese and English OCR creates searchable text while preserving scanned page appearance', async ({ page }) => {
  test.setTimeout(120000);
  const external = [], uploads = [];
  page.on('request', request => {
    if (!request.url().startsWith('http://127.0.0.1:8765') && !request.url().startsWith('blob:')) external.push(request.url());
    if (request.method() === 'POST') uploads.push(request.url());
  });
  await page.goto('/');
  await page.locator('#file-input').setInputFiles({ name: 'digitalizado.pdf', mimeType: 'application/pdf', buffer: Buffer.from(scannedPDF()) });
  await expect(page.locator('#span-page-count')).toHaveText('1');
  await page.getByRole('button', { name: /^Converter arquivos(?:\s|$)/ }).click();
  await page.getByRole('button', { name: 'Reconhecer texto (OCR)', exact: true }).click();
  await page.locator('#ocr-language').selectOption('por+eng');
  await page.locator('#btn-executar-acao').click();
  await expect(page.locator('#btn-aplicar-previa')).toBeEnabled({ timeout: 90000 });
  const downloaded = page.waitForEvent('download'); await page.locator('#btn-baixar-previa').click();
  const bytes = new Uint8Array(await readFile(await (await downloaded).path()));
  const text = processPdf({ operation: 'texto/extrair', files: [{ bytes }] }).json.texto;
  expect(text).toMatch(/Relatorio de vendas/i); expect(text).toMatch(/Cafe/i); expect(text).toMatch(/S[aã]o Paulo/i);
  const table = processPdf({ operation: 'tabelas/extrair', fields: { area: '0,25,100,80', colunas: '30,65' }, files: [{ bytes }] }).json.tables[0];
  expect(table.rows.some(row => row[0].includes('Cafe') && row[1].includes('12'))).toBe(true);
  await page.locator('#btn-aplicar-previa').click();
  await expect(page.locator('#btn-desfazer')).toBeEnabled();
  await page.locator('#ocr-format').selectOption('txt');
  const txtDownload = page.waitForEvent('download'); await page.locator('#btn-executar-acao').click();
  expect(await readFile(await (await txtDownload).path(), 'utf8')).toMatch(/Cafe/i);
  expect(external).toEqual([]); expect(uploads).toEqual([]);
});

test('table preview permits corrections before XLSX and CSV downloads', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/');
  await page.locator('#file-input').setInputFiles({ name: 'tabelas.pdf', mimeType: 'application/pdf', buffer: Buffer.from(tablePDF()) });
  await expect(page.locator('#span-page-count')).toHaveText('1');
  await page.getByRole('button', { name: /^Converter arquivos(?:\s|$)/ }).click();
  await page.getByRole('button', { name: 'Extrair tabelas', exact: true }).click();
  await page.locator('#table-area').fill('0,25,100,80'); await page.locator('#table-columns').fill('30,65');
  await page.locator('#btn-executar-acao').click();
  const cell = page.getByRole('textbox', { name: 'Página 1, linha 2, coluna 1', exact: true });
  await expect(cell).toHaveValue('Cafe'); await cell.fill('Café revisado');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.locator('#table-format').selectOption('csv');
  let download = page.waitForEvent('download'); await page.locator('#table-export').click();
  let file = await download; expect(file.suggestedFilename()).toBe('tabela.csv');
  expect(await readFile(await file.path(), 'utf8')).toContain('Café revisado');
  await page.locator('#table-format').selectOption('xlsx');
  download = page.waitForEvent('download'); await page.locator('#table-export').click();
  file = await download; expect(file.suggestedFilename()).toBe('tabelas.xlsx');
  expect((await readFile(await file.path())).subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 3, 4]));
  await page.locator('#table-columns').fill('40');
  await expect(page.locator('#table-review')).toBeHidden();
});

test('embedded images download separately from pages', async ({ page }) => {
  await page.goto('/');
  await page.locator('#file-input').setInputFiles({ name: 'scan.pdf', mimeType: 'application/pdf', buffer: Buffer.from(scannedPDF()) });
  await expect(page.locator('#span-page-count')).toHaveText('1');
  await page.getByRole('button', { name: /^Converter arquivos(?:\s|$)/ }).click();
  await page.getByRole('button', { name: 'Extrair imagens incorporadas', exact: true }).click();
  const download = page.waitForEvent('download'); await page.locator('#btn-executar-acao').click();
  expect((await download).suggestedFilename()).toBe('imagens_extraidas.zip');
  await expect(page.locator('#file-name')).toHaveText('scan.pdf');
});

test('cancelling OCR during initialization releases nested workers and permits retry', async ({ page, context }) => {
  const cdp = await context.newCDPSession(page);
  const workers = async () => (await cdp.send('Target.getTargets')).targetInfos.filter(target => target.type === 'worker').length;
  await page.goto('/');
  await page.locator('#file-input').setInputFiles({ name: 'scan.pdf', mimeType: 'application/pdf', buffer: Buffer.from(scannedPDF()) });
  await expect(page.locator('#span-page-count')).toHaveText('1');
  await page.getByRole('button', { name: /^Converter arquivos(?:\s|$)/ }).click();
  await page.getByRole('button', { name: 'Reconhecer texto (OCR)', exact: true }).click();
  const before = await workers();
  let release, reached = false;
  await context.route('**/vendor/ocr/core/**', route => new Promise(resolve => { reached = true; release = () => route.abort().catch(() => {}).then(resolve); }));
  await page.locator('#btn-executar-acao').click();
  await expect.poll(() => reached).toBe(true);
  await page.locator('#btn-cancelar').click(); await release();
  await expect(page.locator('#btn-executar-acao')).toBeEnabled();
  await expect(page.locator('#btn-aplicar-previa')).toBeDisabled();
  await expect.poll(workers).toBeLessThanOrEqual(before);
  await context.unroute('**/vendor/ocr/core/**');
  await page.locator('#ocr-format').selectOption('txt');
  const download = page.waitForEvent('download'); await page.locator('#btn-executar-acao').click();
  expect((await download).suggestedFilename()).toBe('texto_ocr.txt');
});


for (const [filename, pages, text] of [
  ['office-documento.docx', '2', 'Segunda página preservada'],
  ['office-planilha.xlsx', '2', '35.00'],
  ['office-apresentacao.pptx', '2', 'Segundo slide com ação'],
]) {
  test(`Office ${filename} converts locally, opens for review and downloads as PDF`, async ({ page }) => {
    test.setTimeout(120000);
    const uploads = [], external = [];
    page.on('request', request => {
      if (request.method() === 'POST') uploads.push(request.url());
      if (/^https?:/.test(request.url()) && !request.url().startsWith('http://127.0.0.1:8765/')) external.push(request.url());
    });
    await page.goto('/');
    await page.getByRole('button', { name: /^Converter arquivos(?:\s|$)/ }).click();
    await page.getByRole('button', { name: 'Office para PDF', exact: true }).click();
    await page.locator('#office-file').setInputFiles(new URL(`./fixtures/${filename}`, import.meta.url).pathname);
    await page.locator('#btn-executar-acao').click();
    await expect(page.locator('#office-result')).toBeVisible({ timeout: 90000 });
    await expect(page.locator('#span-page-count')).toHaveText(pages);
    const download = page.waitForEvent('download'); await page.locator('#office-download').click();
    const file = await download; expect(file.suggestedFilename()).toBe(filename.replace(/\.[^.]+$/, '.pdf'));
    const bytes = new Uint8Array(await readFile(await file.path()));
    const extracted = processPdf({ operation: 'texto/extrair', files: [{ bytes }] }).json.texto;
    expect(extracted).toContain(text);
    expect(uploads).toEqual([]); expect(external).toEqual([]);
    await page.getByRole('button', { name: /^Páginas(?:\s|$)/ }).click();
    await page.locator('#btn-executar-acao').click();
    await expect(page.locator('#btn-aplicar-previa')).toBeEnabled();
  });
}

test('PDF to editable DOCX round-trips text and actual tables through Office', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('/');
  await page.locator('#file-input').setInputFiles({ name: 'tabelas.pdf', mimeType: 'application/pdf', buffer: Buffer.from(tablePDF()) });
  await expect(page.locator('#span-page-count')).toHaveText('1');
  await page.getByRole('button', { name: /^Converter arquivos(?:\s|$)/ }).click();
  await page.getByRole('button', { name: 'PDF para Word (DOCX)', exact: true }).click();
  await page.locator('#docx-tables').check();
  const download = page.waitForEvent('download'); await page.locator('#btn-executar-acao').click();
  const result = await download; expect(result.suggestedFilename()).toBe('documento.docx');
  await page.getByRole('button', { name: 'Office para PDF', exact: true }).click();
  await page.locator('#office-file').setInputFiles({ name: 'resultado.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: await readFile(await result.path()) });
  await page.locator('#btn-executar-acao').click();
  await expect(page.locator('#office-result')).toBeVisible({ timeout: 90000 });
  const pdfDownload = page.waitForEvent('download'); await page.locator('#office-download').click();
  const bytes = new Uint8Array(await readFile(await (await pdfDownload).path()));
  const text = processPdf({ operation: 'texto/extrair', files: [{ bytes }] }).json.texto;
  expect(text).toContain('Relatorio de vendas'); expect(text).toContain('São Paulo'); expect(text).toContain('35,00');
  expect((text.match(/Produto/g) || []).length).toBe(1);
});

test('DOCX visual mode retains selected pages as images when reopened through Office', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('/');
  await page.locator('#file-input').setInputFiles(fixture);
  await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.getByRole('button', { name: /^Converter arquivos(?:\s|$)/ }).click();
  await page.getByRole('button', { name: 'PDF para Word (DOCX)', exact: true }).click();
  await page.locator('#conversion-pages').fill('3,1'); await page.locator('#docx-mode').selectOption('visual');
  const download = page.waitForEvent('download'); await page.locator('#btn-executar-acao').click();
  const docx = await readFile(await (await download).path());
  await page.getByRole('button', { name: 'Office para PDF', exact: true }).click();
  await page.locator('#office-file').setInputFiles({ name: 'visual.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: docx });
  await page.locator('#btn-executar-acao').click();
  await expect(page.locator('#office-result')).toBeVisible({ timeout: 90000 });
  await expect(page.locator('#span-page-count')).toHaveText('2');
});

test('Office cancellation preserves the open PDF and removes the converter frame', async ({ page, context }) => {
  await page.goto('/'); await page.locator('#file-input').setInputFiles(fixture);
  await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.getByRole('button', { name: /^Converter arquivos(?:\s|$)/ }).click();
  await page.getByRole('button', { name: 'Office para PDF', exact: true }).click();
  await page.locator('#office-file').setInputFiles(new URL('./fixtures/office-documento.docx', import.meta.url).pathname);
  let release, reached = false;
  await context.route('**/soffice.wasm.gz?*', route => new Promise(resolve => { reached = true; release = () => route.abort().catch(() => {}).then(resolve); }));
  await page.locator('#btn-executar-acao').click(); await expect.poll(() => reached).toBe(true);
  await page.locator('#btn-cancelar').click(); await release();
  await expect(page.locator('iframe[title="Conversor Office local"]')).toHaveCount(0);
  await expect(page.locator('#office-result')).toBeHidden();
  await expect(page.locator('#file-name')).toHaveText('browser.pdf'); await expect(page.locator('#span-page-count')).toHaveText('3');
  await expect(page.locator('#btn-executar-acao')).toBeEnabled();
});

test('Office compatibility and invalid files are explained before downloading the runtime', async ({ page }) => {
  await page.addInitScript(() => { WebAssembly.Suspending = undefined; });
  await page.goto('/');
  await page.getByRole('button', { name: /^Converter arquivos(?:\s|$)/ }).click();
  await page.getByRole('button', { name: 'Office para PDF', exact: true }).click();
  await expect(page.locator('#office-requirements')).toContainText('Chrome ou Edge');
  await page.locator('#office-file').setInputFiles(new URL('./fixtures/office-documento.docx', import.meta.url).pathname);
  await expect(page.locator('#btn-executar-acao')).toBeDisabled();
  await expect(page.locator('iframe[title="Conversor Office local"]')).toHaveCount(0);
});

test('fake Office input fails before loading runtime and keeps the current PDF', async ({ page }) => {
  const runtime = [];
  page.on('request', request => { if (request.url().includes('/vendor/office/')) runtime.push(request.url()); });
  await page.goto('/'); await page.locator('#file-input').setInputFiles(fixture);
  await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.getByRole('button', { name: /^Converter arquivos(?:\s|$)/ }).click();
  await page.getByRole('button', { name: 'Office para PDF', exact: true }).click();
  await page.locator('#office-file').setInputFiles({ name: 'falso.docx', mimeType: 'application/octet-stream', buffer: Buffer.from('PK falso') });
  await page.locator('#btn-executar-acao').click();
  await expect(page.locator('#feedback-message')).toContainText('inválido');
  await expect(page.locator('#file-name')).toHaveText('browser.pdf');
  expect(runtime).toEqual([]);
});

test('permanent content removal previews, applies and can restore the session original', async ({ page }) => {
  await page.goto('/'); await page.locator('#file-input').setInputFiles(fixture);
  await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.getByRole('button', { name: /^Proteção e tamanho(?:\s|$)/ }).click();
  await page.getByRole('button', { name: 'Remover conteúdo definitivamente', exact: true }).click();
  await page.locator('#redact-mode').selectOption('termos'); await page.locator('#redact-terms').fill('Pagina 1');
  await page.locator('#btn-executar-acao').click(); await expect(page.locator('#btn-aplicar-previa')).toBeEnabled();
  const download = page.waitForEvent('download'); await page.locator('#btn-baixar-previa').click();
  const bytes = new Uint8Array(await readFile(await (await download).path()));
  const text = processPdf({ operation: 'texto/extrair', files: [{ bytes }] }).json.texto;
  expect(text).not.toContain('Pagina 1'); expect(text).toContain('Pagina 2');
  expect(processPdf({ operation: 'formularios/listar', files: [{ bytes }] }).json.total).toBe(0);
  await page.locator('#btn-aplicar-previa').click(); await expect(page.locator('#btn-desfazer')).toBeEnabled();
  await page.locator('#btn-desfazer').click(); await expect(page.locator('#btn-refazer')).toBeEnabled();
  await expect(page.locator('#file-name')).toHaveText('browser.pdf');
});

test('form creator draws on a rotated viewport and supports filling created field types', async ({ page }) => {
  const rotated = processPdf({ operation: 'paginas/girar', fields: { graus: '90', paginas: '1' }, files: [{ bytes: new Uint8Array(await readFile(fixture)) }] }).bytes;
  await page.goto('/'); await page.locator('#file-input').setInputFiles({ name: 'girado.pdf', mimeType: 'application/pdf', buffer: Buffer.from(rotated) });
  await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.getByRole('button', { name: /^Formulários(?:\s|$)/ }).click(); await page.getByRole('button', { name: 'Criar campos', exact: true }).click();
  await page.locator('#btn-rotate').click(); await page.locator('#field-draw').click();
  await expect(page.locator('#region-layer')).toHaveClass(/drawing/);
  const box = await page.locator('#pdf-canvas').boundingBox();
  await page.mouse.move(box.x + box.width * .1, box.y + box.height * .2); await page.mouse.down();
  await page.mouse.move(box.x + box.width * .5, box.y + box.height * .3); await page.mouse.up();
  const rect = await Promise.all(['x', 'y', 'width', 'height'].map(name => page.locator('#field-' + name).inputValue().then(Number)));
  await page.locator('#field-name').fill('contato_email'); await page.locator('#field-add').click();
  await page.locator('#field-name').fill('novo_aceite'); await page.locator('#field-type').selectOption('checkbox'); await page.locator('#field-x').fill('10'); await page.locator('#field-width').fill('5'); await page.locator('#field-height').fill('5'); await page.locator('#field-y').fill('50'); await page.locator('#field-add').click();
  await page.locator('#field-name').fill('nova_cidade'); await page.locator('#field-type').selectOption('lista'); await page.locator('#field-choices').fill('Fortaleza\nSão Paulo'); await page.locator('#field-y').fill('70'); await page.locator('#field-add').click();
  await page.locator('#btn-executar-acao').click(); await expect(page.locator('#btn-aplicar-previa')).toBeEnabled();
  const download = page.waitForEvent('download'); await page.locator('#btn-baixar-previa').click();
  const created = new Uint8Array(await readFile(await (await download).path()));
  const mupdf = await import('../perfectdf/web/static/vendor/mupdf/mupdf.js');
  const doc = mupdf.Document.openDocument(created, 'application/pdf').asPDF(), pdfPage = doc.loadPage(0);
  try { const field = pdfPage.getWidgets().find(field => field.getName() === 'contato_email'), bounds = pdfPage.getBounds(), expectedX = bounds[0] + (bounds[2] - bounds[0]) * rect[0] / 100; expect(Math.abs(field.getBounds()[0] - expectedX)).toBeLessThan(1); }
  finally { pdfPage.destroy(); doc.destroy(); }
  await page.locator('#btn-aplicar-previa').click(); await page.getByRole('button', { name: 'Preencher formulário', exact: true }).click();
  await page.getByLabel('contato_email', { exact: true }).fill('contato@exemplo.com'); await page.getByLabel('novo_aceite', { exact: true }).check(); await page.getByLabel('nova_cidade', { exact: true }).selectOption('São Paulo');
  await page.locator('#btn-executar-acao').click(); await expect(page.locator('#btn-aplicar-previa')).toBeEnabled();
});

test('comparison shows visual and text differences and exports a self-contained report', async ({ page }) => {
  const modified = processPdf({ operation: 'texto/adicionar', fields: { pagina: '2', texto: 'ALTERACAO NOVA' }, files: [{ bytes: new Uint8Array(await readFile(fixture)) }] }).bytes;
  await page.goto('/'); await page.locator('#file-input').setInputFiles(fixture); await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.getByRole('button', { name: /^Comparar e processar em lote(?:\s|$)/ }).click();
  await page.locator('#compare-file').setInputFiles({ name: 'novo.pdf', mimeType: 'application/pdf', buffer: Buffer.from(modified) });
  await page.locator('#btn-executar-acao').click(); await expect(page.locator('#compare-result')).toBeVisible();
  await expect(page.locator('#compare-summary')).toContainText('1 de 3'); await page.locator('#compare-page').selectOption('1');
  await expect(page.locator('#compare-text ins').filter({ hasText: 'ALTERACAO NOVA' })).toBeVisible(); await expect(page.locator('#compare-images img')).toHaveCount(3);
  const download = page.waitForEvent('download'); await page.locator('#compare-export').click();
  const html = await readFile(await (await download).path(), 'utf8'); expect(html).toContain('ALTERACAO NOVA'); expect(html).toContain('data:image/png;base64,');
  await expect(page.locator('#file-name')).toHaveText('browser.pdf');
});

test('batch sequences process files individually and report errors while preserving successes', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 }); await page.goto('/');
  await page.getByRole('button', { name: /^Comparar e processar em lote(?:\s|$)/ }).click(); await page.getByRole('button', { name: 'Processar em lote', exact: true }).click();
  await page.locator('#batch-files').setInputFiles([
    { name: 'igual.pdf', mimeType: 'application/pdf', buffer: await readFile(fixture) },
    { name: 'invalido.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a PDF') },
    { name: 'igual.pdf', mimeType: 'application/pdf', buffer: await readFile(fixture) },
  ]);
  await page.locator('#batch-add-step').click(); await page.locator('#batch-operation').selectOption('anotacoes/numerar');
  await page.locator('#batch-param-formato').fill('LOTE {n}/{total}'); await page.locator('#batch-add-step').click();
  const saved = page.waitForEvent('download'); await page.locator('#batch-save-flow').click();
  const flow = JSON.parse(await readFile(await (await saved).path(), 'utf8')); expect(flow.steps).toHaveLength(2);
  await page.locator('#btn-executar-acao').click(); await expect(page.locator('#review-progress')).toContainText('2 arquivo(s) concluído(s)');
  await expect(page.locator('#batch-report')).toContainText('invalido.pdf: erro');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const downloaded = page.waitForEvent('download'); await page.locator('#batch-download').click(); const result = await downloaded;
  expect(result.suggestedFilename()).toBe('lote_processado.zip');
  const { spawnSync } = await import('node:child_process');
  const checked = spawnSync('python3', ['-c', 'import sys,zipfile,io,json; z=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())); assert z.testzip() is None; p=[n for n in z.namelist() if n.endswith(".pdf")]; assert p==["01_igual.pdf","02_igual.pdf"]; r=json.loads(z.read("relatorio.json")); assert [x["estado"] for x in r]==["concluído","erro","concluído"]; sys.stdout.buffer.write(z.read(p[0]))'], { input: await readFile(await result.path()) });
  expect(checked.status, checked.stderr?.toString()).toBe(0);
  expect(processPdf({ operation: 'texto/extrair', files: [{ bytes: new Uint8Array(checked.stdout) }] }).json.texto).toContain('LOTE 1/3');
});

test('cancelling a batch keeps completed files and marks unfinished entries in the downloadable report', async ({ page }) => {
  await page.goto('/'); await page.getByRole('button', { name: /^Comparar e processar em lote(?:\s|$)/ }).click(); await page.getByRole('button', { name: 'Processar em lote', exact: true }).click();
  await page.locator('#batch-files').setInputFiles([fixture, fixture, fixture]); await page.locator('#batch-add-step').click();
  await page.evaluate(() => {
    const original = window.localPdfRequest; let count = 0;
    window.localPdfRequest = async (path, options) => { const response = await original(path, options); if (path === '/api/automacao/processar' && ++count === 2) await new Promise(resolve => { window.releaseBatch = resolve; }); return response; };
  });
  await page.locator('#btn-executar-acao').click(); await expect.poll(() => page.evaluate(() => typeof window.releaseBatch)).toBe('function');
  await page.locator('#btn-cancelar').click();
  await expect(page.locator('#batch-report')).toContainText('cancelado'); await expect(page.locator('#batch-report')).toContainText('não processado');
  const download = page.waitForEvent('download'); await page.locator('#batch-download').click(); const result = await download;
  const { spawnSync } = await import('node:child_process');
  const checked = spawnSync('python3', ['-c', 'import io,json,sys,zipfile; z=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())); assert len([n for n in z.namelist() if n.endswith(".pdf")])==1; r=json.loads(z.read("relatorio.json")); assert [x["estado"] for x in r]==["concluído","cancelado","não processado"]'], { input: await readFile(await result.path()) });
  expect(checked.status, checked.stderr?.toString()).toBe(0);
  await page.evaluate(() => window.releaseBatch());
  await expect(page.locator('#btn-executar-acao')).toBeEnabled();
});

test('form geometry can be edited by keyboard on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 }); await page.goto('/'); await page.locator('#file-input').setInputFiles(fixture);
  await expect(page.locator('#span-page-count')).toHaveText('3'); await page.getByRole('button', { name: /^Formulários(?:\s|$)/ }).click(); await page.getByRole('button', { name: 'Criar campos', exact: true }).click();
  await page.locator('#field-name').fill('telefone'); await page.locator('#field-x').fill('15'); await page.locator('#field-y').fill('30');
  await page.locator('#field-add').click(); await expect(page.locator('#field-list')).toContainText('telefone');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.locator('#btn-executar-acao').click(); await expect(page.locator('#btn-aplicar-previa')).toBeEnabled();
});

test('organizer selects multiple pages by keyboard and applies rotations independently', async ({ page }) => {
  await page.goto('/'); await page.locator('#file-input').setInputFiles(fixture); await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.getByRole('button', { name: 'Reordenar páginas', exact: true }).click(); await expect(page.locator('#page-organizer img[src]')).toHaveCount(3);
  const first = page.getByRole('checkbox', { name: 'Selecionar Página 1, posição 1', exact: true }); await first.focus(); await page.keyboard.press('Space');
  await page.getByRole('checkbox', { name: 'Selecionar Página 3, posição 3', exact: true }).check();
  await expect(page.locator('#organizer-status')).toContainText('2 de 3'); await page.locator('#organizer-rotate').click();
  await page.locator('#btn-executar-acao').click(); await expect(page.locator('#btn-aplicar-previa')).toBeEnabled();
  // Selection alone must not invalidate an already generated result.
  await page.locator('#organizer-clear-selection').click(); await expect(page.locator('#btn-baixar-previa')).toBeEnabled();
  const download = page.waitForEvent('download'); await page.locator('#btn-baixar-previa').click();
  const bytes = new Uint8Array(await readFile(await (await download).path())); const mupdf = await import('../perfectdf/web/static/vendor/mupdf/mupdf.js');
  const doc = mupdf.Document.openDocument(bytes, 'application/pdf').asPDF();
  try { expect([0, 1, 2].map(i => doc.findPage(i).getInheritable('Rotate').asNumber())).toEqual([90, 0, 90]); } finally { doc.destroy(); }
});

test('organizer bulk duplication, movement, extraction and deletion use page occurrences', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 }); await page.goto('/'); await page.locator('#file-input').setInputFiles(fixture);
  await expect(page.locator('#span-page-count')).toHaveText('3'); await page.getByRole('button', { name: 'Reordenar páginas', exact: true }).click();
  await expect(page.locator('#page-organizer .page-thumbnail')).toHaveCount(3);
  await page.getByRole('checkbox', { name: 'Selecionar Página 1, posição 1', exact: true }).check(); await page.getByRole('checkbox', { name: 'Selecionar Página 3, posição 3', exact: true }).check();
  await page.locator('#organizer-duplicate').click(); await expect(page.locator('#input-paginas-ordem')).toHaveValue('1, 2, 3, 1, 3');
  await page.locator('#organizer-move-up').click(); await expect(page.locator('#input-paginas-ordem')).toHaveValue('1, 2, 1, 3, 3');
  await page.locator('#organizer-extract').click(); await expect(page.locator('#input-paginas-ordem')).toHaveValue('1, 3'); await expect(page.locator('#organizer-delete')).toBeDisabled();
  await page.locator('#organizer-clear-selection').click(); await page.getByRole('checkbox', { name: 'Selecionar Página 1, posição 1', exact: true }).check();
  await page.locator('#organizer-delete').click(); await expect(page.locator('#input-paginas-ordem')).toHaveValue('3');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.locator('#btn-executar-acao').click(); await expect(page.locator('#btn-aplicar-previa')).toBeEnabled(); await expect(page.locator('#span-page-count')).toHaveText('1');
});

test('organizer inserts blank and external PDF pages and integrates with undo', async ({ page }) => {
  await page.goto('/'); await page.locator('#file-input').setInputFiles(fixture); await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.getByRole('button', { name: 'Reordenar páginas', exact: true }).click(); await expect(page.locator('#page-organizer .page-thumbnail')).toHaveCount(3);
  await page.locator('#organizer-insert-position').fill('0'); await page.locator('#organizer-blank-size').selectOption('letter'); await page.locator('#organizer-add-blank').click();
  await expect(page.locator('#input-paginas-ordem')).toHaveValue('4, 1, 2, 3');
  await page.locator('#organizer-insert-position').fill('2'); await page.locator('#organizer-import-pages').fill('3,1'); await page.locator('#organizer-insert-pdf').setInputFiles(fixture);
  await expect(page.locator('#page-organizer .page-thumbnail')).toHaveCount(6); await expect(page.locator('#input-paginas-ordem')).toHaveValue('4, 1, 5, 6, 2, 3');
  await page.locator('#btn-executar-acao').click(); await expect(page.locator('#btn-aplicar-previa')).toBeEnabled();
  const download = page.waitForEvent('download'); await page.locator('#btn-baixar-previa').click(); const bytes = new Uint8Array(await readFile(await (await download).path()));
  const mupdf = await import('../perfectdf/web/static/vendor/mupdf/mupdf.js'), doc = mupdf.Document.openDocument(bytes, 'application/pdf').asPDF();
  try { expect(doc.countPages()).toBe(6); const p = doc.loadPage(0); try { expect(p.getBounds()).toEqual([0, 0, 612, 792]); } finally { p.destroy(); } const p2 = doc.loadPage(2), text = p2.toStructuredText(); try { expect(text.asText()).toContain('Pagina 3'); } finally { text.destroy(); p2.destroy(); } } finally { doc.destroy(); }
  await page.locator('#btn-aplicar-previa').click(); await expect(page.locator('#span-page-count')).toHaveText('6'); await page.locator('#btn-desfazer').click(); await expect(page.locator('#span-page-count')).toHaveText('3');
});

test('organizer rejects invalid imports and typed ranges without corrupting the current order', async ({ page }) => {
  await page.goto('/'); await page.locator('#file-input').setInputFiles(fixture); await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.getByRole('button', { name: 'Reordenar páginas', exact: true }).click(); await expect(page.locator('#page-organizer .page-thumbnail')).toHaveCount(3);
  await page.locator('#organizer-insert-pdf').setInputFiles({ name: 'invalido.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not pdf') });
  await expect(page.locator('#feedback-message')).toContainText('Não foi possível inserir'); await expect(page.locator('#page-organizer .page-thumbnail')).toHaveCount(3);
  await page.locator('#input-paginas-ordem').fill('99'); await page.locator('#btn-executar-acao').click();
  await expect(page.locator('#feedback-message')).toContainText('Escolha páginas entre'); await expect(page.locator('#btn-cancelar')).toBeDisabled();
  await page.locator('#input-paginas-ordem').fill('3,1-2'); await page.locator('#btn-executar-acao').click(); await expect(page.locator('#btn-aplicar-previa')).toBeEnabled();
});

test('organizer drags a multi-page selection as an ordered group', async ({ page }) => {
  await page.goto('/'); await page.locator('#file-input').setInputFiles(fixture); await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.getByRole('button', { name: 'Reordenar páginas', exact: true }).click(); await expect(page.locator('#page-organizer img[src]')).toHaveCount(3);
  await page.getByRole('checkbox', { name: 'Selecionar Página 1, posição 1', exact: true }).check(); await page.getByRole('checkbox', { name: 'Selecionar Página 3, posição 3', exact: true }).check();
  const cards = page.locator('#page-organizer .page-thumbnail'); await cards.nth(0).dragTo(cards.nth(1));
  await expect(page.locator('#input-paginas-ordem')).toHaveValue('1, 3, 2');
  await expect(page.locator('#organizer-status')).toContainText('2 de 3');
});

test('visual text placement follows drag, keyboard, zoom and view rotation and stays selectable', async ({ page }) => {
  await page.goto('/'); await page.locator('#file-input').setInputFiles(fixture); await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.getByRole('button', { name: /^Texto(?:\s|$)/ }).click(); await page.getByRole('button', { name: 'Adicionar texto', exact: true }).click();
  await page.locator('#input-add-texto-conteudo').fill('Texto visual São Paulo\nSegunda linha'); await page.locator('#add-text-size').fill('20');
  await page.locator('#select-add-texto-cor').selectOption('azul');
  await expect(page.locator('#btn-executar-acao')).toBeEnabled(); await expect(page.locator('.content-placement')).toBeVisible();
  await page.locator('#btn-zoom-in').click(); await page.locator('#btn-rotate').click();
  const element = page.locator('.content-placement');
  await expect.poll(() => page.locator('#pdf-canvas').evaluate(canvas => canvas.clientWidth > canvas.clientHeight)).toBe(true);
  await expect(element).toBeVisible(); let box = await element.boundingBox();
  await page.mouse.move(box.x + box.width * .4, box.y + box.height * .3); await page.mouse.down(); await page.mouse.move(box.x + box.width * .4 + 25, box.y + box.height * .3 + 15); await page.mouse.up();
  await element.focus(); box = await element.boundingBox(); await page.keyboard.press('ArrowRight'); const moved = await element.boundingBox(); expect(moved.x).toBeGreaterThan(box.x); expect(Math.abs(moved.y - box.y)).toBeLessThan(1);
  await page.keyboard.press('+'); await expect(page.locator('#btn-executar-acao')).toBeEnabled();
  const rect = await Promise.all(['x', 'y', 'width', 'height'].map(name => page.locator('#add-text-' + name).inputValue().then(Number))), size = Number(await page.locator('#add-text-size').inputValue());
  await page.locator('#btn-executar-acao').click(); await expect(page.locator('#btn-aplicar-previa')).toBeEnabled();
  const download = page.waitForEvent('download'); await page.locator('#btn-baixar-previa').click(); const bytes = new Uint8Array(await readFile(await (await download).path()));
  const mupdf = await import('../perfectdf/web/static/vendor/mupdf/mupdf.js'), doc = mupdf.Document.openDocument(bytes, 'application/pdf').asPDF(), pdfPage = doc.loadPage(0);
  try { const text = pdfPage.toStructuredText(); try { expect(text.asText()).toContain('Texto visual São Paulo'); } finally { text.destroy(); } const bounds = pdfPage.getBounds(), hit = pdfPage.search('Texto visual')[0][0]; expect(Math.abs(Math.min(hit[0], hit[2], hit[4], hit[6]) - ((bounds[2] - bounds[0]) * rect[0] / 100 + size * .25))).toBeLessThan(1); } finally { pdfPage.destroy(); doc.destroy(); }
});

test('visual image placement preserves alpha, resizes independently and exports at the selected position', async ({ page }) => {
  const mupdf = await import('../perfectdf/web/static/vendor/mupdf/mupdf.js'); const pix = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, 40, 20], true);
  const pixels = pix.getPixels(); pixels.fill(0); for (let y = 0; y < 20; y++) for (let x = 0; x < 20; x++) pixels.set(y < 10 ? [255, 0, 0, 255] : [0, 0, 255, 255], (y * 40 + x) * 4);
  const image = pix.asPNG().slice(); pix.destroy();
  await page.goto('/'); await page.locator('#file-input').setInputFiles(fixture); await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.getByRole('button', { name: /^Texto(?:\s|$)/ }).click(); await page.getByRole('button', { name: 'Adicionar imagem', exact: true }).click();
  await page.locator('#input-add-imagem-arquivo').setInputFiles({ name: 'marcador.png', mimeType: 'image/png', buffer: Buffer.from(image) });
  await expect(page.locator('.content-placement')).toBeVisible(); await page.locator('#add-image-width').fill('35'); await expect(page.locator('#add-image-height')).toBeDisabled();
  await page.locator('#add-image-lock').uncheck(); await page.locator('#add-image-height').fill('20');
  const handle = await page.locator('.content-resize').boundingBox(); await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2); await page.mouse.down(); await page.mouse.move(handle.x + handle.width / 2 + 15, handle.y + handle.height / 2 + 10); await page.mouse.up();
  await page.getByRole('button', { name: 'Alinhar imagem: centro horizontal', exact: true }).click();
  const rect = await Promise.all(['x', 'y', 'width', 'height'].map(name => page.locator('#add-image-' + name).inputValue().then(Number)));
  await page.locator('#btn-executar-acao').click(); await expect(page.locator('#btn-aplicar-previa')).toBeEnabled();
  const download = page.waitForEvent('download'); await page.locator('#btn-baixar-previa').click(); const bytes = new Uint8Array(await readFile(await (await download).path()));
  const doc = mupdf.Document.openDocument(bytes, 'application/pdf'), p = doc.loadPage(0), raster = p.toPixmap([1, 0, 0, 1, 0, 0], mupdf.ColorSpace.DeviceRGB, false, true);
  try { const bounds = p.getBounds(), w = bounds[2] - bounds[0], h = bounds[3] - bounds[1], sample = (u, v) => { const x = Math.floor(w * (rect[0] + rect[2] * u) / 100), y = Math.floor(h * (rect[1] + rect[3] * v) / 100), offset = (y * raster.getWidth() + x) * 3; return [...raster.getPixels().slice(offset, offset + 3)]; }; expect(sample(.25, .25)).toEqual([255, 0, 0]); expect(sample(.25, .75)).toEqual([0, 0, 255]); expect(sample(.75, .25)).toEqual([255, 255, 255]); } finally { raster.destroy(); p.destroy(); doc.destroy(); }
});

test('text placement numeric controls work on mobile and invalidate stale downloads', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 }); await page.goto('/'); await page.locator('#file-input').setInputFiles(fixture); await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.getByRole('button', { name: /^Texto(?:\s|$)/ }).click(); await page.getByRole('button', { name: 'Adicionar texto', exact: true }).click();
  await page.locator('#input-add-texto-conteudo').fill('Texto no celular'); await expect(page.locator('#btn-executar-acao')).toBeEnabled();
  await page.locator('#add-text-x').fill('15'); await page.locator('#add-text-y').fill('30'); await page.locator('#add-text-width').fill('60'); await page.locator('#input-add-texto-pagina').fill('2'); await page.locator('#input-add-texto-pagina').blur();
  await expect(page.locator('#input-page-num')).toHaveValue('2'); await expect(page.locator('#btn-executar-acao')).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.locator('#btn-executar-acao').click(); await expect(page.locator('#btn-aplicar-previa')).toBeEnabled();
  await page.locator('#add-text-size').fill('24'); await expect(page.locator('#btn-baixar-previa')).toBeDisabled();
  await expect(page.locator('#btn-executar-acao')).toBeEnabled(); await page.locator('#btn-executar-acao').click(); await expect(page.locator('#btn-aplicar-previa')).toBeEnabled();
  await page.locator('#btn-aplicar-previa').click(); await expect(page.locator('#btn-desfazer')).toBeEnabled(); await expect(page.locator('#input-add-texto-conteudo')).toHaveValue('');
});

test('late text measurements cannot replace the newest placement preview', async ({ page }) => {
  await page.goto('/'); await page.locator('#file-input').setInputFiles(fixture); await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.getByRole('button', { name: /^Texto(?:\s|$)/ }).click(); await page.getByRole('button', { name: 'Adicionar texto', exact: true }).click();
  await page.evaluate(() => { const original = window.localPdfRequest; window.localPdfRequest = async (path, options) => { const response = await original(path, options); if (path === '/api/conteudo/medir-texto' && JSON.parse(options.body.get('elemento')).texto === 'PRIMEIRO') { await new Promise(resolve => { window.releaseTextMeasure = resolve; }); window.oldMeasureReleased = true; } return response; }; });
  await page.locator('#input-add-texto-conteudo').fill('PRIMEIRO'); await expect.poll(() => page.evaluate(() => typeof window.releaseTextMeasure)).toBe('function');
  await page.locator('#input-add-texto-conteudo').fill('SEGUNDO '.repeat(25)); await expect(page.locator('#btn-executar-acao')).toBeEnabled();
  const source = await page.locator('.content-placement img').getAttribute('src'), height = await page.locator('#add-text-height').inputValue();
  await page.evaluate(() => window.releaseTextMeasure()); await expect.poll(() => page.evaluate(() => window.oldMeasureReleased)).toBe(true);
  await expect(page.locator('.content-placement img')).toHaveAttribute('src', source); await expect(page.locator('#add-text-height')).toHaveValue(height);
});

test('image placement supports touch resizing and transfer between different page sizes', async ({ page }) => {
  const mupdf = await import('../perfectdf/web/static/vendor/mupdf/mupdf.js'), doc = new mupdf.PDFDocument();
  for (const [w, h] of [[500, 350], [350, 500]]) { const p = doc.addPage([0, 0, w, h], 0, {}, ''); doc.insertPage(-1, p); p.destroy(); }
  const buffer = doc.saveToBuffer({ compress: true }), bytes = buffer.asUint8Array().slice(); buffer.destroy(); doc.destroy();
  const pix = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, 100, 50], false); pix.clear(150); const image = pix.asPNG().slice(); pix.destroy();
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto('/'); await page.locator('#file-input').setInputFiles({ name: 'tamanhos.pdf', mimeType: 'application/pdf', buffer: Buffer.from(bytes) }); await expect(page.locator('#span-page-count')).toHaveText('2');
  await page.getByRole('button', { name: /^Texto(?:\s|$)/ }).click(); await page.getByRole('button', { name: 'Adicionar imagem', exact: true }).click();
  await page.locator('#input-add-imagem-arquivo').setInputFiles({ name: 'imagem.png', mimeType: 'image/png', buffer: Buffer.from(image) }); await expect(page.locator('.content-placement')).toBeVisible(); await page.locator('.content-placement').scrollIntoViewIfNeeded();
  const touch = await page.context().newCDPSession(page), before = await page.locator('.content-placement').boundingBox();
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: before.x + 10, y: before.y + 10 }] });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: before.x + 25, y: before.y + 20 }] }); await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(async () => (await page.locator('.content-placement').boundingBox()).x).toBeGreaterThan(before.x + 10);
  const handle = await page.locator('.content-resize').boundingBox(); expect(handle.width).toBeGreaterThanOrEqual(31);
  const oldWidth = Number(await page.locator('#add-image-width').inputValue());
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 }] });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: handle.x + handle.width / 2 + 10, y: handle.y + handle.height / 2 + 8 }] }); await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  expect(Number(await page.locator('#add-image-width').inputValue())).toBeGreaterThan(oldWidth);
  await page.locator('#input-add-imagem-pagina').fill('2'); await page.locator('#input-add-imagem-pagina').blur(); await expect(page.locator('#input-page-num')).toHaveValue('2'); await expect(page.locator('#btn-executar-acao')).toBeEnabled();
  const placement = await page.locator('.content-placement').boundingBox(); expect(Math.abs(placement.width / placement.height - 2)).toBeLessThan(.01);
  await page.locator('#btn-executar-acao').click(); await expect(page.locator('#btn-aplicar-previa')).toBeEnabled();
  const download = page.waitForEvent('download'); await page.locator('#btn-baixar-previa').click(); const result = mupdf.Document.openDocument(new Uint8Array(await readFile(await (await download).path())), 'application/pdf').asPDF();
  try { const counts = []; for (let index = 0; index < 2; index++) { const p = result.loadPage(index), text = p.toStructuredText('preserve-images'); let count = 0; try { text.walk({ onImageBlock(_bounds, _matrix, image) { count++; image.destroy(); } }); counts.push(count); } finally { text.destroy(); p.destroy(); } } expect(counts).toEqual([0, 1]); } finally { result.destroy(); }
});

test('changing PDFs discards a pending image load and prevents late placement', async ({ page }) => {
  await page.goto('/'); await page.locator('#file-input').setInputFiles(fixture); await expect(page.locator('#span-page-count')).toHaveText('3');
  const image = await page.screenshot();
  await page.getByRole('button', { name: /^Texto(?:\s|$)/ }).click(); await page.getByRole('button', { name: 'Adicionar imagem', exact: true }).click();
  await page.evaluate(() => { const original = window.localPdfRequest; let count = 0; window.localPdfRequest = async (path, options) => { const response = await original(path, options); if (path === '/api/conteudo/inspecionar-imagem' && ++count === 1) { await new Promise(resolve => { window.releaseImageInspect = resolve; }); window.imageInspectReleased = true; } return response; }; });
  await page.locator('#input-add-imagem-arquivo').setInputFiles({ name: 'pendente.png', mimeType: 'image/png', buffer: image }); await expect.poll(() => page.evaluate(() => typeof window.releaseImageInspect)).toBe('function');
  await page.locator('#file-input').setInputFiles({ name: 'outro.pdf', mimeType: 'application/pdf', buffer: await readFile(fixture) }); await expect(page.locator('#file-name')).toHaveText('outro.pdf');
  await page.evaluate(() => window.releaseImageInspect()); await expect.poll(() => page.evaluate(() => window.imageInspectReleased)).toBe(true);
  await expect(page.locator('.content-placement')).toHaveCount(0); await expect(page.locator('#btn-executar-acao')).toBeDisabled();
  await page.locator('#input-add-imagem-arquivo').setInputFiles({ name: 'nova.png', mimeType: 'image/png', buffer: image }); await expect(page.locator('.content-placement')).toBeVisible(); await expect(page.locator('#btn-executar-acao')).toBeEnabled();
});

for (const width of [1280, 390]) test(`image compression previews quality, invalidates changed settings and supports history at ${width}px`, async ({ page }) => {
  const { compressionFixture } = await import('./compression-fixtures.mjs'), original = compressionFixture(), errors = [], requests = [];
  page.on('pageerror', error => errors.push(error.message)); page.on('request', req => { if (req.method() !== 'GET') requests.push(req.url()); });
  await page.setViewportSize({ width, height: 900 }); await page.goto('/');
  await page.locator('#file-input').setInputFiles({ name: 'fotos.pdf', mimeType: 'application/pdf', buffer: Buffer.from(original) }); await expect(page.locator('#span-page-count')).toHaveText('2');
  await page.locator('[data-tab="tab-seguranca"]').click(); await page.locator('[data-operation="comprimir"]').click();
  await expect(page.locator('#compression-image-options')).toBeHidden(); await page.locator('#compression-images').check();
  await page.locator('#compression-quality').fill('60'); await page.locator('#compression-resolution').selectOption('1200');
  await page.locator('#btn-executar-acao').click(); await expect(page.locator('#estado-visualizacao')).toHaveText('Mostrando prévia');
  await expect(page.locator('#compression-size-detail')).toContainText('% menor');
  await page.locator('#btn-mostrar-original').click(); await expect(page.locator('#estado-visualizacao')).toHaveText('Mostrando original');
  await page.locator('#btn-mostrar-previa').click(); await expect(page.locator('#estado-visualizacao')).toHaveText('Mostrando prévia');
  await page.locator('#compression-quality').fill('50'); await expect(page.locator('#btn-baixar-previa')).toBeDisabled(); await expect(page.locator('#btn-aplicar-previa')).toBeDisabled();
  await page.locator('#btn-executar-acao').click(); await expect(page.locator('#btn-baixar-previa')).toBeEnabled();
  const download = page.waitForEvent('download'); await page.locator('#btn-baixar-previa').click(); const bytes = new Uint8Array(await readFile(await (await download).path()));
  expect(bytes.length).toBeLessThan(original.length / 2);
  expect(processPdf({ operation: 'texto/extrair', fields: {}, files: [{ bytes }] }).json.texto).toContain('Texto preservado');
  await page.locator('#btn-aplicar-previa').click(); await expect(page.locator('#btn-desfazer')).toBeEnabled();
  await page.locator('#btn-desfazer').click(); await expect(page.locator('#btn-refazer')).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]); expect(requests).toEqual([]);
});

for (const width of [1280, 390]) test(`advanced split previews a chosen group and downloads all groups at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 }); await page.goto('/'); await page.locator('#file-input').setInputFiles(fixture); await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.locator('[data-operation="dividir"]').click(); await expect(page.locator('#split-part')).toHaveValue('1'); await page.locator('#split-size').fill('2');
  await expect(page.locator('#split-summary')).toContainText('2 arquivo(s)'); await page.locator('#split-part').selectOption('2');
  await page.locator('#btn-executar-acao').click(); await expect(page.locator('#estado-visualizacao')).toHaveText('Mostrando prévia'); await expect(page.locator('#span-page-count')).toHaveText('1');
  await expect(page.locator('#split-part option')).toHaveCount(2);
  await page.locator('#split-mode').selectOption('intervalos'); await page.locator('#split-ranges').fill('3,1; 2');
  await expect(page.locator('#btn-baixar-previa')).toBeDisabled(); await page.locator('#split-part').selectOption('1');
  await page.locator('#btn-executar-acao').click(); await expect(page.locator('#span-page-count')).toHaveText('2');
  const downloaded = page.waitForEvent('download'); await page.locator('#split-download').click(); const file = await downloaded; expect(file.suggestedFilename()).toBe('pdf_dividido.zip');
  const bytes = new Uint8Array(await readFile(await file.path())), data = new DataView(bytes.buffer); let offset = 0; const entries = new Map();
  while (data.getUint32(offset, true) === 0x04034b50) { const size = data.getUint32(offset + 18, true), names = data.getUint16(offset + 26, true), extra = data.getUint16(offset + 28, true), start = offset + 30 + names + extra; entries.set(new TextDecoder().decode(bytes.slice(offset + 30, offset + 30 + names)), bytes.slice(start, start + size)); offset = start + size; }
  expect(JSON.parse(new TextDecoder().decode(entries.get('indice.json')))[0].paginas).toEqual([3, 1]);
  expect(processPdf({ operation: 'inspecionar', files: [{ bytes: entries.get('parte_001.pdf') }] }).json.total_paginas).toBe(2);
  await page.locator('#split-ranges').fill('1;'); await expect(page.locator('#btn-executar-acao')).toBeDisabled(); await expect(page.locator('#split-download')).toBeDisabled();
  await page.locator('#split-mode').selectOption('paginas'); await expect(page.locator('#split-part option')).toHaveCount(3);
  await page.locator('#split-part').selectOption('3'); await page.locator('#btn-executar-acao').click(); await expect(page.locator('#btn-aplicar-previa')).toBeEnabled();
  await page.locator('#btn-aplicar-previa').click(); await expect(page.locator('#split-part option')).toHaveCount(1); await expect(page.locator('#btn-desfazer')).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('crop can be drawn after view rotation and applied to selected pages with undo', async ({ page }) => {
  await page.goto('/'); await page.locator('#file-input').setInputFiles(fixture); await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.locator('[data-operation="recortar"]').click(); await page.locator('#input-paginas-lista').fill('2');
  await page.locator('#crop-page').fill('2'); await page.locator('#crop-page').blur(); await expect(page.locator('#input-page-num')).toHaveValue('2');
  await page.locator('#btn-rotate').click(); await expect.poll(() => page.locator('#pdf-canvas').evaluate(el => el.clientWidth > el.clientHeight)).toBe(true);
  await page.locator('#crop-draw').click(); const area = await page.locator('#region-layer').boundingBox();
  await page.mouse.move(area.x + area.width * .2, area.y + area.height * .2); await page.mouse.down(); await page.mouse.move(area.x + area.width * .8, area.y + area.height * .8, { steps: 4 }); await page.mouse.up();
  await expect.poll(async () => Number(await page.locator('#crop-width').inputValue())).toBeCloseTo(60, 0);
  await expect.poll(async () => Number(await page.locator('#crop-height').inputValue())).toBeCloseTo(60, 0);
  await page.locator('#btn-executar-acao').click(); await expect(page.locator('#btn-baixar-previa')).toBeEnabled();
  const downloaded = page.waitForEvent('download'); await page.locator('#btn-baixar-previa').click(); const bytes = new Uint8Array(await readFile(await (await downloaded).path())), mupdf = await import('../perfectdf/web/static/vendor/mupdf/mupdf.js'), source = mupdf.Document.openDocument(await readFile(fixture), 'application/pdf').asPDF(), output = mupdf.Document.openDocument(bytes, 'application/pdf').asPDF();
  try { const a = source.loadPage(1), b = output.loadPage(1), untouched = output.loadPage(0), originalFirst = source.loadPage(0); expect(b.getBounds()[2] / a.getBounds()[2]).toBeCloseTo(.6, 2); expect(b.getBounds()[3] / a.getBounds()[3]).toBeCloseTo(.6, 2); expect(untouched.getBounds()).toEqual(originalFirst.getBounds()); [a, b, untouched, originalFirst].forEach(p => p.destroy()); } finally { source.destroy(); output.destroy(); }
  await page.locator('#crop-width').fill('50'); await expect(page.locator('#btn-baixar-previa')).toBeDisabled();
  await page.locator('#btn-executar-acao').click(); await expect(page.locator('#btn-aplicar-previa')).toBeEnabled(); await page.locator('#btn-aplicar-previa').click(); await expect(page.locator('#btn-desfazer')).toBeEnabled();
  await page.locator('#btn-desfazer').click(); await expect(page.locator('#btn-refazer')).toBeEnabled();
});

test('mobile crop supports touch and resize keeps selectable text at the requested paper size', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 }); await page.goto('/'); await page.locator('#file-input').setInputFiles(fixture); await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.locator('[data-operation="recortar"]').click(); await page.locator('#crop-draw').click(); await page.locator('#pdf-canvas').scrollIntoViewIfNeeded();
  const area = await page.locator('#region-layer').boundingBox(), touch = await page.context().newCDPSession(page);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: area.x + 30, y: area.y + 30 }] }); await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: area.x + 180, y: area.y + 220 }] }); await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  expect(Number(await page.locator('#crop-width').inputValue())).toBeGreaterThan(10); await expect(page.locator('#region-layer .draft')).toBeVisible();
  await page.locator('[data-operation="redimensionar"]').click(); await page.locator('#input-paginas-lista').fill('');
  await page.locator('#resize-paper').selectOption('personalizado'); await page.locator('#resize-width').fill('210'); await page.locator('#resize-height').fill('297'); await page.locator('#resize-orientation').selectOption('paisagem'); await page.locator('#resize-margin').fill('10');
  await page.locator('#btn-executar-acao').click(); await expect(page.locator('#btn-baixar-previa')).toBeEnabled();
  const downloaded = page.waitForEvent('download'); await page.locator('#btn-baixar-previa').click(); const bytes = new Uint8Array(await readFile(await (await downloaded).path())), mupdf = await import('../perfectdf/web/static/vendor/mupdf/mupdf.js'), doc = mupdf.Document.openDocument(bytes, 'application/pdf').asPDF();
  try { const p = doc.loadPage(0); expect(p.getBounds()[2]).toBeCloseTo(297 * 72 / 25.4, 2); expect(p.getBounds()[3]).toBeCloseTo(210 * 72 / 25.4, 2); expect(p.search('Pagina').length).toBeGreaterThan(0); p.destroy(); } finally { doc.destroy(); }
  await page.locator('#resize-margin').fill('200'); await expect(page.locator('#btn-baixar-previa')).toBeDisabled(); await page.locator('#btn-executar-acao').click(); await expect(page.locator('#feedback-message')).toContainText('margem');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('changing split settings cancels a pending ZIP and prevents a late download', async ({ page }) => {
  await page.goto('/'); await page.locator('#file-input').setInputFiles(fixture); await expect(page.locator('#span-page-count')).toHaveText('3'); await page.locator('[data-operation="dividir"]').click();
  await page.evaluate(() => { const original = window.localPdfRequest; window.localPdfRequest = async (path, options) => { const response = await original(path, options); if (path === '/api/paginas/dividir' && options.body.get('zip') === 'true') { await new Promise(resolve => { window.releaseSplitZIP = resolve; }); window.splitReleased = true; } return response; }; });
  let downloads = 0; page.on('download', () => downloads++); await page.locator('#split-download').click(); await expect.poll(() => page.evaluate(() => typeof window.releaseSplitZIP)).toBe('function');
  await page.locator('#split-size').fill('2'); await expect(page.locator('#split-download')).toBeEnabled(); await page.evaluate(() => window.releaseSplitZIP()); await expect.poll(() => page.evaluate(() => window.splitReleased)).toBe(true); expect(downloads).toBe(0);
});

for (const borderless of [false, true]) test(`DOCX tables round-trip through Office without lost text or artificial cells (${borderless ? 'borderless' : 'ruled'})`, async ({ page }) => {
  test.setTimeout(120000);
  const { complexTablePDF } = await import('./docx-table-fixtures.mjs');
  await page.goto('/'); await page.locator('#file-input').setInputFiles({ name: 'tabelas-complexas.pdf', mimeType: 'application/pdf', buffer: Buffer.from(complexTablePDF({ borderless })) }); await expect(page.locator('#span-page-count')).toHaveText('1');
  await page.getByRole('button', { name: /^Converter arquivos(?:\s|$)/ }).click(); await page.getByRole('button', { name: 'PDF para Word (DOCX)', exact: true }).click(); await page.locator('#docx-tables').check();
  const download = page.waitForEvent('download'); await page.locator('#btn-executar-acao').click(); const docx = await readFile(await (await download).path());
  await page.getByRole('button', { name: 'Office para PDF', exact: true }).click(); await page.locator('#office-file').setInputFiles({ name: 'tabelas.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: docx });
  await page.locator('#btn-executar-acao').click(); await expect(page.locator('#office-result')).toBeVisible({ timeout: 90000 });
  const pdfDownload = page.waitForEvent('download'); await page.locator('#office-download').click(); const bytes = new Uint8Array(await readFile(await (await pdfDownload).path()));
  const extracted = processPdf({ operation: 'texto/extrair', files: [{ bytes }] }).json.texto;
  const expected = borderless ? ['Lista principal', 'Produto', 'Quantidade', 'Cafe', 'Cha', 'Texto entre tabelas', 'Servico', 'Prazo', 'Total', 'Entrega', 'Hoje', '99,00', 'Seguro', 'Amanha', '8,00'] : ['Relatorio de itens', 'Descricao', 'Qtd', 'Valor', 'Produto com texto', 'em duas linhas', '12,50', 'Servico', '5,00', 'Nota lateral', 'Resumo independente', 'Resumo mesclado', 'Grupo unico', 'Primeiro', 'Segundo', 'Rodape preservado'];
  for (const token of expected) expect(extracted.split(token).length - 1, `${token}\n${extracted}`).toBe(1);
  const mupdf = await import('../perfectdf/web/static/vendor/mupdf/mupdf.js'), doc = mupdf.Document.openDocument(bytes, 'application/pdf').asPDF();
  try {
    expect(doc.countPages()).toBe(1);
    const p = doc.loadPage(0);
    try {
      if (!borderless) {
        const desc = p.search('Descricao')[0][0], qty = p.search('Qtd')[0][0], value = p.search('Valor')[0][0];
        expect(desc[0]).toBeLessThan(qty[0]); expect(qty[0]).toBeLessThan(value[0]); expect(Math.abs(desc[1] - qty[1])).toBeLessThan(2);
        const amount = p.search('12,50')[0][0], service = p.search('Servico')[0][0], blankValue = p.search('5,00')[0][0];
        expect(amount[0]).toBeGreaterThan(qty[0]); expect(blankValue[0]).toBeGreaterThan(qty[0]); expect(Math.abs(service[1] - blankValue[1])).toBeLessThan(2);
        expect(p.search('em duas linhas')[0][0][1]).toBeGreaterThan(p.search('Produto com texto')[0][0][1]);
      }
    } finally { p.destroy(); }
  } finally { doc.destroy(); }
});
