import { test, expect } from '@playwright/test';

// Кнопка в шапке ведёт к контактам с любой страницы:
// на главной это #contact, на внутренних — /#contact.
test.describe('Шапка: кнопка «Обсудить задачу» на всех страницах', () => {
  const pages = ['/', '/portfolio', '/checklist', '/sample', '/process-map'];

  for (const path of pages) {
    test(`ведёт к контактам: ${path}`, async ({ page }) => {
      await page.goto(path);
      const cta = page.locator('#site-header a', { hasText: 'Обсудить задачу' }).first();
      const href = await cta.getAttribute('href');
      expect(href).toBe(path === '/' ? '#contact' : '/#contact');

      if (path !== '/') {
        await expect(page.locator('#contact')).toHaveCount(0);
      }
    });
  }
});
