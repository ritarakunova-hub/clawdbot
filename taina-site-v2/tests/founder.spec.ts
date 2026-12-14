import { test, expect } from '@playwright/test';

test.describe('Страница основателя', () => {
  test('раскрывает имя, роль, опыт и проекты', async ({ page }) => {
    await page.goto('/founder');

    await expect(page.locator('h1')).toContainText('технологии приносили реальную пользу');
    await expect(page.locator('.name')).toHaveText('Маргарита Ракунова');
    await expect(page.locator('.role')).toContainText('Основатель TAINA Studio');

    // Опыт: образование, AI-разработка, хакатон и победа — отдельными карточками.
    const experience = page.locator('.experience li');
    await expect(experience).toHaveCount(6);
    await expect(experience.filter({ hasText: 'СПбГИК' })).toHaveCount(1);
    await expect(experience.filter({ hasText: 'EmbeddingsGigaR' })).toHaveCount(1);
    await expect(experience.filter({ hasText: 'Меганом' })).toHaveCount(1);
    await expect(experience.filter({ hasText: 'Лучшее творческое решение' })).toHaveCount(1);

    // Проекты со статусами, а не как готовые продукты.
    const projects = page.locator('.project');
    await expect(projects).toHaveCount(3);
    await expect(projects.nth(0)).toContainText('TAINA Knowledge Map');
    await expect(projects.nth(0)).toContainText('Ранний доступ готовится');
    await expect(projects.nth(1)).toContainText('Внутренний инструмент');
    await expect(projects.nth(2)).toContainText('RAG Knowledge Search');
    await expect(projects.nth(2)).toContainText('Прототип');

    // Принципы и блок прозрачности.
    await expect(page.locator('.principles li')).toHaveCount(3);
    await expect(page.locator('.transparency')).toContainText('не обещаю универсальную автоматизацию');
  });

  test('ссылки на проекты ведут в портфолио, страница доступна с главной', async ({ page }) => {
    await page.goto('/founder');
    const links = page.locator('.project-link');
    await expect(links).toHaveCount(3);
    for (let i = 0; i < 3; i += 1) {
      await expect(links.nth(i)).toHaveAttribute('href', '/portfolio');
    }

    await page.goto('/');
    await expect(page.locator('a[href="/founder"]').first()).toBeVisible();
  });

  test('нет форм и полей ввода', async ({ page }) => {
    await page.goto('/founder');
    await expect(page.locator('form')).toHaveCount(0);
    await expect(page.locator('input, textarea')).toHaveCount(0);
  });
});
