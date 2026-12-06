import { test, expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import { nativeDocument, scannedDocument, imageHeavyDocument } from '../scripts/performance-fixtures.mjs';

test('record reference timings, main thread heap and worker cleanup', async ({ page, browser }) => {
  const repetitions = Number(process.env.PERFECTDF_BENCH_REPETITIONS || 3);
  if (!Number.isInteger(repetitions) || repetitions < 1 || repetitions > 20) throw new Error('Repetições devem estar entre 1 e 20.');
  const fixtures = [
    { name: 'small', pages: 3, bytes: nativeDocument(3) },
    { name: 'many-pages', pages: 250, bytes: nativeDocument(250) },
    { name: 'image-heavy', pages: 4, bytes: imageHeavyDocument() },
    { name: 'scanned', pages: 1, bytes: scannedDocument() },
  ];
  const samples = [];
  for (const fixture of fixtures) {
    await page.goto('/');
    for (let iteration = 0; iteration <= repetitions; iteration++) {
      const previous = await page.locator('#pdf-canvas').getAttribute('data-render-generation');
      const started = performance.now();
      await page.locator('#file-input').setInputFiles({ name: `${fixture.name}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(fixture.bytes) });
      await expect(page.locator('#file-meta')).toContainText(`Páginas: ${fixture.pages}`);
      await expect.poll(() => page.locator('#pdf-canvas').getAttribute('data-render-generation')).not.toBe(previous);
      const heap = await page.evaluate(() => performance.memory?.usedJSHeapSize ?? null);
      if (iteration) samples.push({ fixture: fixture.name, operation: 'open', iteration, elapsedMs: performance.now() - started, inputBytes: fixture.bytes.length, mainThreadHeapBytes: heap });
    }
    const operations = fixture.name === 'scanned'
      ? [['ocr/reconhecer', { idioma: 'por', formato: 'pdf', dpi: '150' }]]
      : [['paginas/girar', { graus: '90' }], ['compressao/comprimir', { nivel: 'medio' }],
        ...(fixture.name === 'small' ? [['conversao/exportar', { formato: 'png', paginas: '1', dpi: '100' }]] : [])];
    for (const [operation, fields] of operations) for (let iteration = 0; iteration <= repetitions; iteration++) {
      const result = await page.evaluate(async ({ operation, fields }) => {
        const body = new FormData(); body.append('arquivo', document.getElementById('file-input').files[0]);
        for (const [key, value] of Object.entries(fields)) body.append(key, value);
        const started = performance.now();
        const response = await window.localPdfRequest(`/api/${operation}`, { body });
        if (!response.ok) throw new Error(JSON.stringify(await response.json()));
        const output = await response.blob();
        return { elapsedMs: performance.now() - started, outputBytes: output.size, mainThreadHeapBytes: performance.memory?.usedJSHeapSize ?? null };
      }, { operation, fields });
      await expect.poll(() => page.workers().filter(worker => /\/(pdf-worker|ocr-worker)\.js$/.test(worker.url())).length).toBe(0);
      if (iteration) samples.push({ fixture: fixture.name, operation, iteration, inputBytes: fixture.bytes.length, ...result, processingWorkersAfter: 0 });
    }
    await page.locator('#btn-remove-file').click();
    await expect.poll(() => page.workers().length).toBe(0);
  }
  const summary = [];
  for (const key of new Set(samples.map(sample => `${sample.fixture}:${sample.operation}`))) {
    const group = samples.filter(sample => `${sample.fixture}:${sample.operation}` === key);
    const times = group.map(sample => sample.elapsedMs).sort((a, b) => a - b);
    const middle = Math.floor(times.length / 2);
    summary.push({ fixture: group[0].fixture, operation: group[0].operation, medianMs: times.length % 2 ? times[middle] : (times[middle - 1] + times[middle]) / 2 });
  }
  const report = {
    recordedAt: new Date().toISOString(), repetitions, warmupsPerCase: 1,
    environment: { node: process.version, browser: browser.version(), platform: os.platform(), architecture: os.arch(), cpu: os.cpus()[0]?.model, hostMemoryBytes: os.totalmem() },
    memoryScope: 'mainThreadHeapBytes measures only main-thread JavaScript heap after each case. It excludes PDF.js workers, WASM memory, canvases and total browser RSS.',
    fixtures: fixtures.map(({ name, pages, bytes }) => ({ name, pages, inputBytes: bytes.length })), summary, samples,
  };
  await mkdir('.cache/perfectdf', { recursive: true });
  await writeFile('.cache/perfectdf/benchmark.json', JSON.stringify(report, null, 2) + '\n');
  console.table(summary);
});
