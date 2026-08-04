import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

type E2EState = { articleId: number };

const fixtureDir = path.join(process.cwd(), '.playwright', 'media-fixtures');

test('uploads images and transcodes common video containers', async ({ request }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-edge', 'API upload matrix only needs one browser project');
  test.setTimeout(120_000);
  const fixtures = [
    { name: 'sample.png', mimeType: 'image/png', output: /\.png$/, servedAs: 'image/png' },
    { name: 'sample.jpg', mimeType: 'image/jpeg', output: /\.jpg$/, servedAs: 'image/jpeg' },
    { name: 'sample.gif', mimeType: 'image/gif', output: /\.gif$/, servedAs: 'image/gif' },
    { name: 'sample.webp', mimeType: 'image/webp', output: /\.webp$/, servedAs: 'image/webp' },
    { name: 'sample.bmp', mimeType: 'image/bmp', output: /\.bmp$/, servedAs: 'image/bmp' },
    { name: 'sample.flv', mimeType: 'video/x-flv', output: /\.mp4$/, servedAs: 'video/mp4' },
    { name: 'sample.wmv', mimeType: 'video/x-ms-wmv', output: /\.mp4$/, servedAs: 'video/mp4' },
    { name: 'sample.ts', mimeType: 'video/mp2t', output: /\.mp4$/, servedAs: 'video/mp4' },
    { name: 'sample.3gp', mimeType: 'video/3gpp', output: /\.mp4$/, servedAs: 'video/mp4' },
  ];

  let posterUrl = '';
  let videoUrl = '';
  for (const fixture of fixtures) {
    const response = await request.post('/api/v1/upload', {
      multipart: {
        file: {
          name: fixture.name,
          mimeType: fixture.mimeType,
          buffer: await readFile(path.join(fixtureDir, fixture.name)),
        },
      },
    });
    const payload = await response.json();
    expect(response.ok(), `${fixture.name}: ${payload.message || response.statusText()}`).toBe(true);
    expect(payload.code).toBe(200);
    expect(String(payload.data)).toMatch(fixture.output);
    if (fixture.name === 'sample.jpg') posterUrl = String(payload.data);
    if (fixture.name === 'sample.flv') videoUrl = String(payload.data);

    const media = await request.get(String(payload.data));
    expect(media.status(), `${fixture.name} should be previewable by its uploader`).toBe(200);
    expect(media.headers()['content-type']).toContain(fixture.servedAs);
  }

  expect(videoUrl).toMatch(/\.mp4$/);
  expect(posterUrl).toMatch(/\.jpg$/);
  const published = await request.post('/api/v1/articles', {
    data: {
      title: '一',
      content: `[[video:${videoUrl}|poster:${posterUrl}]]`,
      status: 'published',
      visibility: 'private',
      publishScope: 'public',
      tagIds: [],
      groupIds: [],
    },
  });
  const publishedPayload = await published.json();
  expect(published.ok(), publishedPayload.message || published.statusText()).toBe(true);
  expect(publishedPayload.code, publishedPayload.message).toBe(200);
  expect(publishedPayload.data.status).toBe('published');
  expect(publishedPayload.data.moderationStatus).toBe('approved');

  const detailResponse = await request.get(`/api/v1/articles/${publishedPayload.data.id}`);
  const detailPayload = await detailResponse.json();
  expect(detailResponse.ok(), detailPayload.message || detailResponse.statusText()).toBe(true);
  expect(detailPayload.code).toBe(200);
  const marker = String(detailPayload.data.content).match(/\[\[video:([^|\]]+)\|poster:([^\]]+)\]\]/);
  expect(marker, 'published article should preserve signed video and poster URLs').not.toBeNull();

  const streamedVideo = await request.get(marker![1], { headers: { Range: 'bytes=0-63' } });
  expect(streamedVideo.status()).toBe(206);
  expect(streamedVideo.headers()['content-type']).toContain('video/mp4');
  expect(streamedVideo.headers()['content-range']).toMatch(/^bytes 0-63\//);
  const poster = await request.get(marker![2]);
  expect(poster.status()).toBe(200);
  expect(poster.headers()['content-type']).toContain('image/jpeg');

  const deleted = await request.delete(`/api/v1/articles/${publishedPayload.data.id}`);
  const deletedPayload = await deleted.json();
  expect(deletedPayload.code).toBe(200);
});

test('editor uploads a video, previews the converted stream and saves a poster frame', async ({ page }, testInfo) => {
  const state = JSON.parse(await readFile('.playwright/e2e-state.json', 'utf8')) as E2EState;
  const videoFixture = await readFile(path.join(fixtureDir, 'sample.mp4'));
  let uploadNumber = 0;
  await page.route('**/api/v1/upload', async route => {
    uploadNumber += 1;
    await route.fulfill({ contentType:'application/json', body:JSON.stringify({ code:200, message:'ok', data:uploadNumber === 1 ? '/uploads/e2e-crop-video.mp4' : '/uploads/e2e-crop-poster.jpg' }) });
  });
  await page.route('**/uploads/e2e-crop-video.mp4', async route => {
    await route.fulfill({ status:200, contentType:'video/mp4', body:videoFixture });
  });
  await page.goto(`/editor/${state.articleId}`);
  await expect(page.locator('[data-tutorial="editor-body"]')).not.toHaveValue('', { timeout: 20_000 });

  const videoInput = page.locator('input[type="file"][accept*=".mp4"]');
  await videoInput.setInputFiles(path.join(fixtureDir, 'sample.mp4'));

  const picker = page.locator('.video-frame-card');
  await expect(picker).toBeVisible({ timeout: 30_000 });
  if (testInfo.project.name === 'mobile-edge') {
    const cardBox = await picker.boundingBox();
    const viewport = page.viewportSize();
    expect(cardBox).not.toBeNull();
    expect(viewport).not.toBeNull();
    expect(Math.abs(cardBox!.y + cardBox!.height / 2 - viewport!.height / 2)).toBeLessThanOrEqual(10);
  }
  await picker.locator('.video-frame-crop-tools button').nth(1).click();
  await expect(picker.locator('.video-frame-crop-tools button').nth(1)).toHaveClass(/active/);
  await picker.getByLabel('视频画面缩放').fill('1.5');
  const confirm = picker.locator('button.primary');
  await expect(confirm).toBeEnabled({ timeout: 15_000 });
  await confirm.click();
  await expect(picker).toBeHidden({ timeout: 30_000 });

  await expect(page.locator('[data-tutorial="editor-body"]')).toHaveValue(
    /\[\[video:\/uploads\/e2e-crop-video\.mp4\|poster:\/uploads\/e2e-crop-poster\.jpg\|crop:1\.3333,50\.0,50\.0,1\.50\]\]/,
  );
  const marker = String(await page.locator('[data-tutorial="editor-body"]').inputValue()).match(/\[\[video:[^\]]+\]\]/)?.[0];
  expect(marker).toBeTruthy();
  await page.locator('input[placeholder*="文章标题"]').fill('一');
  await page.locator('[data-tutorial="editor-body"]').fill(marker!);
  await page.locator('[data-tutorial="editor-publish"]').click();
  await expect(page.locator('.publish-target-dialog')).toBeVisible();
});

test('editor crops and uploads an inline image', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-edge', 'Upload interaction is covered on desktop');
  const state = JSON.parse(await readFile('.playwright/e2e-state.json', 'utf8')) as E2EState;
  await page.goto(`/editor/${state.articleId}`);
  await expect(page.locator('[data-tutorial="editor-body"]')).not.toHaveValue('', { timeout: 20_000 });

  const imageInput = page.locator('input[type="file"][accept^="image/png"]').last();
  await imageInput.setInputFiles(path.join(fixtureDir, 'sample.png'));
  const cropper = page.locator('.cropper-card');
  await expect(cropper).toBeVisible();
  await cropper.locator('button.primary').click();
  await expect(cropper).toBeHidden({ timeout: 30_000 });
  await expect(page.locator('[data-tutorial="editor-body"]')).toHaveValue(/\[\[image:\/uploads\/.+\.png\]\]/);
});
