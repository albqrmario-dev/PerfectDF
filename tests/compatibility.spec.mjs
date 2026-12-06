import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { processPdf } from '../perfectdf/web/static/pdf-engine.js';
const fixture = new URL('./fixtures/browser.pdf', import.meta.url).pathname;

test('open, preview, download and undo stay local across browsers', async ({ page }) => {
  const uploads = [], errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (request.method() === 'POST') uploads.push(request.url()); });
  await page.goto('/'); await page.locator('#file-input').setInputFiles(fixture);
  await expect(page.locator('#span-page-count')).toHaveText('3');
  await page.locator('#btn-executar-acao').click();
  await expect(page.locator('#btn-aplicar-previa')).toBeEnabled();
  const download = page.waitForEvent('download'); await page.locator('#btn-baixar-previa').click();
  const bytes = new Uint8Array(await readFile(await (await download).path()));
  expect(processPdf({ operation: 'inspecionar', files: [{ name: 'result.pdf', bytes }] }).json.total_paginas).toBe(3);
  await page.locator('#btn-aplicar-previa').click();
  await expect(page.locator('#btn-desfazer')).toBeEnabled(); await page.locator('#btn-desfazer').click();
  await expect(page.locator('#btn-restaurar')).toBeDisabled();
  await page.getByRole('button', { name: 'Remover arquivo', exact: true }).click();
  await expect(page.locator('#viewer-section')).toBeHidden();
  expect(uploads).toEqual([]); expect(errors).toEqual([]);
});

test('form values survive export across browsers', async ({ page }) => {
  await page.goto('/'); await page.locator('#file-input').setInputFiles(fixture);
  await expect(page.locator('#file-meta')).toContainText('Páginas: 3');
  await page.getByRole('button', { name: /^Formulários(?:\s|$)/ }).click();
  await page.getByRole('button', { name: 'Preencher formulário', exact: true }).click();
  await page.getByLabel('nome', { exact: true }).fill('João Ação');
  await page.getByLabel('aceito', { exact: true }).check();
  await page.locator('#btn-executar-acao').click(); await expect(page.locator('#btn-baixar-previa')).toBeEnabled();
  const download = page.waitForEvent('download'); await page.locator('#btn-baixar-previa').click();
  const bytes = new Uint8Array(await readFile(await (await download).path()));
  const result = processPdf({ operation: 'formularios/listar', files: [{ bytes }] });
  expect(result.json.campos.map(field => field.valor)).toEqual(['João Ação', 'Yes']);
});

test('mobile keyboard controls and invalid input preserve the document', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/'); await page.locator('#file-input').setInputFiles(fixture);
  await expect(page.locator('#span-page-count')).toHaveText('3');
  const category = page.getByRole('button', { name: /^Texto(?:\s|$)/ });
  await category.focus(); await page.keyboard.press('Enter');
  await expect(category).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: /^Páginas(?:\s|$)/ }).click();
  await page.locator('#input-paginas-lista').fill('abc');
  await page.locator('#btn-executar-acao').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#feedback-message')).toContainText('Erro');
  await expect(page.locator('#btn-baixar-previa')).toBeDisabled();
  await expect(page.locator('#span-page-count')).toHaveText('3');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: /^Texto(?:\s|$)/ }).click();
  await page.getByRole('button', { name: 'Extrair texto', exact: true }).click();
  await page.locator('#btn-executar-acao').click();
  await expect(page.locator('#text-result-box')).toBeFocused();
  await page.getByRole('button', { name: 'Fechar resultado', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#text-result-box')).toBeHidden();
  await expect(page.locator('#btn-executar-acao')).toBeFocused();
});

test('Office reports actual browser capabilities before loading its runtime', async ({ page }) => {
  const runtime = [];
  page.on('request', request => { if (request.url().includes('/vendor/office/')) runtime.push(request.url()); });
  await page.goto('/');
  const supported = await page.evaluate(() => typeof WebAssembly.Suspending === 'function' && typeof WebAssembly.promising === 'function' && typeof DecompressionStream === 'function');
  await page.getByRole('button', { name: /^Converter arquivos(?:\s|$)/ }).click();
  await page.getByRole('button', { name: 'Office para PDF', exact: true }).click();
  await expect(page.locator('#office-requirements')).toContainText(supported ? 'Navegador compatível' : 'Chrome ou Edge');
  await page.locator('#office-file').setInputFiles(new URL('./fixtures/office-documento.docx', import.meta.url).pathname);
  if (supported) await expect(page.locator('#btn-executar-acao')).toBeEnabled();
  else await expect(page.locator('#btn-executar-acao')).toBeDisabled();
  expect(runtime).toEqual([]);
});
