import { test, expect } from '@playwright/test';

test.describe('Демо: локальный интерактивный макет', () => {
  test('клик по примеру показывает согласованный текущий оффер', async ({ page }) => {
    await page.goto('/');
    await page.locator('#demo-chat').scrollIntoViewIfNeeded();

    await page.locator('.chip', { hasText: 'Сколько стоит первый шаг?' }).click();
    await expect(page.locator('#demo-chat-input')).toHaveValue('Сколько стоит первый шаг?');

    const answer = page.locator('#demo-chat-answer .a');
    await expect(answer).toBeVisible({ timeout: 15_000 });
    await expect(answer).not.toHaveClass(/a--refusal/);
    await expect(answer).toContainText('5 000 ₽');
    await expect(page.locator('#demo-chat-answer .tag')).toHaveText('Текущий оффер TAINA');
  });

  test('вопрос вне локальных примеров получает честный ответ об отсутствии данных', async ({ page }) => {
    await page.goto('/');
    await page.locator('#demo-chat').scrollIntoViewIfNeeded();

    await page.fill('#demo-chat-input', 'Какая погода на Марсе?');
    await page.click('.chat-submit');

    const refusal = page.locator('#demo-chat-answer .a--refusal');
    await expect(refusal).toBeVisible({ timeout: 15_000 });
    await expect(refusal).toContainText('такого ответа нет');
  });

  test('весь сценарий работает с клавиатуры через Enter', async ({ page }) => {
    await page.goto('/');
    await page.locator('#demo-chat').scrollIntoViewIfNeeded();

    const input = page.locator('#demo-chat-input');
    await input.focus();
    await input.fill('Что происходит после разбора?');
    await page.keyboard.press('Enter');

    const answer = page.locator('#demo-chat-answer .a');
    await expect(answer).toBeVisible({ timeout: 15_000 });
    await expect(answer).not.toHaveClass(/a--refusal/);
    await expect(answer).toContainText('следующего этапа');
  });

  test('во время демонстрационного ответа повторная отправка блокируется', async ({ page }) => {
    await page.goto('/');
    await page.locator('#demo-chat').scrollIntoViewIfNeeded();

    await page.locator('.chip', { hasText: 'Сколько стоит первый шаг?' }).click();
    await expect(page.locator('.chat-submit')).toBeDisabled();
    await expect(page.locator('.chat-submit')).toBeEnabled({ timeout: 15_000 });
  });

  test('демо не отправляет запросы к внешним API', async ({ page }) => {
    const apiRequests: string[] = [];
    page.on('request', (request) => {
      if (/\/api\/|\/\.netlify\/functions\//.test(request.url())) apiRequests.push(request.url());
    });

    await page.goto('/');
    await page.locator('#demo-chat').scrollIntoViewIfNeeded();
    await page.locator('.chip', { hasText: 'Сколько стоит первый шаг?' }).click();
    await expect(page.locator('#demo-chat-answer .a')).toBeVisible({ timeout: 15_000 });

    expect(apiRequests).toEqual([]);
  });

  test('калькулятор пересчитывает время и деньги по введённым значениям', async ({ page }) => {
    await page.goto('/');
    await page.locator('#roi-people').evaluate((element) => {
      const input = element as HTMLInputElement;
      input.value = '1';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });

    await expect(page.locator('#roi-out-hours')).toHaveText(/25\s*ч\/мес/);
    await expect(page.locator('#roi-out-money')).toHaveText(/22\s*680\s*₽\/мес/);
    await expect(page.locator('.note')).toContainText('21 рабочий день в месяце');
    await expect(page.locator('.note')).toContainText('не прогноз экономии');
  });

});
