import AxeBuilder from '@axe-core/playwright';
import { test, expect } from '@playwright/test';
const fixture = new URL('./fixtures/browser.pdf', import.meta.url).pathname;

// Audit last in an isolated page per state. Functional keyboard checks live in
// compatibility.spec.mjs, so audit failures cannot conceal interaction regressions.
for (const theme of ['light', 'dark']) for (const state of ['welcome', 'document', 'form', 'text-result']) {
  test(`accessible ${state} in ${theme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme }); await page.goto('/');
    if (state !== 'welcome') {
      await page.locator('#file-input').setInputFiles(fixture);
      await expect(page.locator('#span-page-count')).toHaveText('3');
    }
    if (state === 'form') {
      await page.getByRole('button', { name: /^Formulários(?:\s|$)/ }).click();
      await page.getByRole('button', { name: 'Preencher formulário', exact: true }).click();
      await expect(page.getByLabel('nome', { exact: true })).toBeVisible();
    }
    if (state === 'text-result') {
      await page.getByRole('button', { name: /^Texto(?:\s|$)/ }).click();
      await page.getByRole('button', { name: 'Extrair texto', exact: true }).click();
      await page.locator('#btn-executar-acao').click();
      await expect(page.locator('#text-result-box')).toBeFocused();
    }
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map(node => node.target) }))).toEqual([]);
  });
}
