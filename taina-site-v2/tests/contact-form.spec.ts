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

    await expect(page.locator('#packages a[href="#contact"]')).toBeVisible();
    await page.locator('#packages a[href="#contact"]').click();
    await expect(page.locator('#contact')).toBeInViewport();
  });
});
