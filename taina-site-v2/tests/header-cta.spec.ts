import { test, expect } from '@playwright/test';

// Кнопка оффера в шапке должна вести к блоку «Решения» с любой страницы:
// на главной это якорь #packages, на внутренних — /#packages.
test.describe('Шапка: кнопка оффера на всех страницах', () => {
  const pages = ['/', '/portfolio', '/checklist', '/sample'];

  for (const path of pages) {
    test(`оффер ведёт к #packages: ${path}`, async ({ page }) => {
      await page.goto(path);
      const cta = page.locator('#site-header a', { hasText: '5 000 ₽' }).first();
      const href = await cta.getAttribute('href');
      expect(href).toBe(path === '/' ? '#packages' : '/#packages');

      if (path !== '/') {
        // На внутренней странице такого якоря быть не должно — только на главной.
        await expect(page.locator('#packages')).toHaveCount(0);
      }
    });
  }
});
