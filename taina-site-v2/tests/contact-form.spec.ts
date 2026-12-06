import { test, expect } from '@playwright/test';

test.describe('Контакт: прозрачный переход в официальное сообщество', () => {
  test('нет формы сбора персональных данных или скрытых полей', async ({ page }) => {
    await page.goto('/');
    const contact = page.locator('#contact');
    await contact.scrollIntoViewIfNeeded();

    await expect(contact.locator('form')).toHaveCount(0);
    await expect(contact.locator('input, textarea, select')).toHaveCount(0);
    await expect(contact.locator('a[href="https://vk.ru/tainastudio"]')).toBeVisible();
    await expect(contact.locator('a[href="https://vk.ru/tainastudio"]')).toContainText('Написать во VK');
    await expect(contact).toContainText('На сайте нет формы сбора персональных данных и онлайн-оплаты.');
  });

  test('кнопка первого оффера ведёт к контактам', async ({ page }) => {
    await page.goto('/');
    await page.locator('#packages').scrollIntoViewIfNeeded();

    await expect(page.getByRole('link', { name: 'Обсудить AI-разбор', exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Обсудить AI-разбор', exact: true }).click();
    await expect(page.locator('#contact')).toBeInViewport();
  });

  test('мобильное меню открывается, закрывается по Escape и после выбора раздела', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');

    const toggle = page.locator('#site-header .menu-toggle');
    const nav = page.locator('#primary-nav');
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(nav).toBeVisible();
    await expect(nav.locator('a')).toHaveCount(5);

    await page.keyboard.press('Escape');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(nav).toBeHidden();

    await toggle.click();
    await nav.getByRole('link', { name: 'Демо и калькулятор' }).click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page).toHaveURL(/#demo$/);
  });

});
