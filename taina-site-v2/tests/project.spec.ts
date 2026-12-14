import { test, expect } from '@playwright/test';

test.describe('Подход TAINA: от задачи к решению', () => {
  test('показывает четыре этапа и прямо обозначает рамки описания', async ({ page }) => {
    await page.goto('/');
    const project = page.locator('#project');
    await project.scrollIntoViewIfNeeded();

    await expect(project.getByRole('heading', {
      name: 'Сначала разбираем процесс, а не продаём технологию',
    })).toBeVisible();

    const labels = project.locator('.step .k');
    await expect(labels).toHaveCount(4);
    await expect(labels.nth(0)).toHaveText('Задача');
    await expect(labels.nth(1)).toHaveText('Разбор');
    await expect(labels.nth(2)).toHaveText('Проектирование');
    await expect(labels.nth(3)).toHaveText('Результат');

    await expect(project.locator('.fine')).toContainText(
      'Это описание подхода, не клиентский кейс и не обещание измеренного эффекта.',
    );
    await expect(project.locator('.reveal-art')).toHaveAttribute('aria-hidden', 'true');
  });

  test('декоративная сцена отключает анимацию при prefers-reduced-motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await page.locator('#project').scrollIntoViewIfNeeded();

    const animationName = await page.locator('.reveal-diamond').evaluate(
      (el) => getComputedStyle(el).animationName,
    );
    expect(animationName).toBe('none');
  });

  test('первый экран объясняет направление и ведёт на разбор', async ({ page }) => {
    await page.goto('/');

    await expect(page.locator('.hero .lead')).toContainText('рабочие системы');
    await expect(page.locator('.hero .clarify')).toContainText('Три направления');
    await expect(page.locator('.hero .clarify')).toContainText('60 минут');
    await expect(page.locator('.hero .lead')).not.toContainText('решит всё');
    await expect(page.locator('.hero .actions').getByRole('link').first()).toHaveText('Записаться на разбор');
    await expect(page.locator('.hero .assurance')).toContainText('5 000 ₽');
    await expect(page).toHaveTitle('TAINA — студия AI-продуктов и автоматизации');
  });

});
