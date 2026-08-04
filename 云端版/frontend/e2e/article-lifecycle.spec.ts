import { expect, test } from '@playwright/test';

test('creates, publishes, reads and removes an article through the real editor', async ({ page, request }, testInfo) => {
  test.setTimeout(90_000);
  const marker = `${testInfo.project.name}-${Date.now()}`;
  const title = `E2E 发布流程验证 ${marker}`;
  let createdId = 0;

  try {
    await page.addInitScript(() => {
      localStorage.removeItem('starwrite:skip-publish-mode-confirmation');
    });
    await page.goto('/editor/new');
    const titleInput = page.locator('input[placeholder*="文章标题"]');
    const bodyInput = page.locator('[data-tutorial="editor-body"]');
    await expect(titleInput).toBeVisible({ timeout:20_000 });
    await titleInput.fill(title);
    await bodyInput.fill('这是一篇用于验证文章创建、编辑、审核与发布流程的正常测试文章。');

    await page.locator('[data-tutorial="editor-publish"]').click();
    const targetDialog = page.locator('.publish-target-dialog');
    await expect(targetDialog).toBeVisible();
    await targetDialog.getByRole('button', { name:'确认发布' }).click();

    const finalDialog = page.locator('.publish-mode-confirm-dialog');
    await expect(finalDialog).toBeVisible();
    const publishResponse = page.waitForResponse(response => {
      const url = new URL(response.url());
      return /^\/api\/v1\/articles(?:\/\d+)?$/.test(url.pathname)
        && ['POST', 'PUT'].includes(response.request().method());
    }, { timeout:60_000 });
    await finalDialog.getByRole('button', { name:'确认发布' }).click();

    const response = await publishResponse;
    const payload = await response.json();
    expect(response.ok(), payload.message || response.statusText()).toBe(true);
    expect(payload.code, payload.message).toBe(200);
    createdId = Number(payload.data?.id || response.url().match(/\/articles\/(\d+)$/)?.[1]);
    expect(createdId).toBeGreaterThan(0);
    await expect(page).toHaveURL(/\/$/, { timeout:30_000 });

    const detailResponse = await request.get(`/api/v1/articles/${createdId}`);
    const detail = await detailResponse.json();
    expect(detailResponse.ok(), detail.message || detailResponse.statusText()).toBe(true);
    expect(detail.code).toBe(200);
    expect(detail.data.title).toBe(title);
    expect(detail.data.status).toBe('published');
    expect(detail.data.moderationStatus).toBe('approved');
  } finally {
    if (createdId) {
      const deleted = await request.delete(`/api/v1/articles/${createdId}`);
      const payload = await deleted.json().catch(() => null);
      expect(deleted.ok(), payload?.message || deleted.statusText()).toBe(true);
    }
  }
});
