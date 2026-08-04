import { expect, request as playwrightRequest, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

type E2EState = { userId: number; articleId: number };

test('article media signatures protect Range requests and invalidate on article update', async ({ request, baseURL }) => {
  const state = JSON.parse(await readFile('.playwright/e2e-state.json', 'utf8')) as E2EState;
  const mediaPath = '/uploads/93da5ed4-3141-4834-8cde-ac1916d44d48.jpg';
  const articleBody = {
    title: 'Playwright hydration regression draft',
    content: 'This draft is retained for repeatable desktop and mobile editor regression checks.',
    coverImage: mediaPath,
    status: 'draft',
    visibility: 'private',
    publishScope: 'public',
    tagIds: [],
    groupIds: [],
  };

  const updated = await request.put(`/api/v1/articles/${state.articleId}`, { data: articleBody });
  expect(updated.ok()).toBe(true);
  expect((await updated.json()).code).toBe(200);

  const article = await request.get(`/api/v1/articles/${state.articleId}`);
  const articlePayload = await article.json();
  expect(articlePayload.code).toBe(200);
  const signedPath = String(articlePayload.data.coverImage);
  expect(signedPath).toMatch(/^\/uploads\/.+[?&]version=\d+/);

  const signed = await request.get(signedPath);
  expect(signed.status()).toBe(200);
  expect(signed.headers()['cache-control']).toContain('no-store');

  const range = await request.get(signedPath, { headers: { Range: 'bytes=0-9' } });
  expect(range.status()).toBe(206);
  expect((await range.body()).length).toBe(10);
  expect(range.headers()['cache-control']).toContain('no-store');

  const forgedPath = signedPath.replace(/signature=[^&]+/, 'signature=forged');
  expect((await request.get(forgedPath)).status()).toBe(403);

  const anonymous = await playwrightRequest.newContext({
    baseURL,
    storageState: { cookies: [], origins: [] },
  });
  const anonymousSession = await anonymous.get('/api/v1/auth/session');
  expect((await anonymousSession.json()).data).toBeNull();
  expect((await anonymous.get(signedPath)).status()).toBe(403);
  await anonymous.dispose();

  const secondUpdate = await request.put(`/api/v1/articles/${state.articleId}`, {
    data: { ...articleBody, content: `${articleBody.content} Version invalidation check.` },
  });
  expect((await secondUpdate.json()).code).toBe(200);
  expect((await request.get(signedPath)).status()).toBe(403);

  const refreshed = await request.get(`/api/v1/articles/${state.articleId}`);
  const refreshedPath = String((await refreshed.json()).data.coverImage);
  expect(refreshedPath).not.toBe(signedPath);
  expect((await request.get(refreshedPath)).status()).toBe(200);
});

test('notification batch endpoints enforce ownership and size limits', async ({ request }) => {
  const oversizedIds = Array.from({ length: 101 }, (_, index) => index + 1);
  const oversized = await request.delete('/api/v1/notifications/batch', {
    data: { ids: oversizedIds },
  });
  expect(oversized.status()).toBe(400);
  expect((await oversized.json()).message).toContain('单次最多操作');

  const foreign = await request.delete('/api/v1/notifications/batch', {
    data: { ids: [1] },
  });
  expect(foreign.status()).toBe(403);
  expect((await foreign.json()).message).toContain('不属于当前用户');
});
