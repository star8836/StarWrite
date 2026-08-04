import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

type E2EState = { articleId: number };
type Box = { x: number; y: number; width: number; height: number };

function expectSameBox(actual: Box, expected: Box, label: string) {
  for (const key of ['x', 'y', 'width', 'height'] as const) {
    expect(Math.abs(actual[key] - expected[key]), `${label} ${key} should remain stable`).toBeLessThanOrEqual(1);
  }
}

test('version switching removes empty media slots while the card and picker stay stable', async ({ page }, testInfo) => {
  await page.addInitScript(() => sessionStorage.removeItem('starwrite:home-feed-cache'));
  await page.goto('/');

  const card = page.locator('article.article-card-shell').filter({
    has: page.locator('a[href^="/article/10"]'),
  }).first();
  await expect(card).toBeVisible();

  const picker = card.locator('.article-history-picker');
  await expect(picker.locator('i')).toHaveCount(3);
  const pickerBox = await picker.boundingBox();
  expect(pickerBox).not.toBeNull();

  const snapshots: Array<{ card: Box; media: Box | null; viewport: Box; footer: Box; picker: Box }> = [];
  for (let index = 0; index < 3; index += 1) {
    const versionControl = picker.locator('i').nth(index);
    if (testInfo.project.name === 'mobile-edge') await versionControl.tap();
    else await versionControl.click();
    await expect(picker).toHaveAttribute('aria-label', `文章版本 ${index + 1}/3`);
    await page.waitForTimeout(180);
    const mediaLocator = card.locator(':scope > .article-media-carousel');
    const [cardBox, mediaBox, viewportBox, footerBox, currentPickerBox] = await Promise.all([
      card.boundingBox(),
      mediaLocator.count().then(count => count ? mediaLocator.boundingBox() : null),
      card.locator(':scope > .article-card-version-viewport').boundingBox(),
      card.locator(':scope > footer.article-card-meta-stack').boundingBox(),
      picker.boundingBox(),
    ]);
    expect(cardBox).not.toBeNull();
    expect(viewportBox).not.toBeNull();
    expect(footerBox).not.toBeNull();
    expect(currentPickerBox).not.toBeNull();
    snapshots.push({
      card: cardBox!,
      media: mediaBox,
      viewport: viewportBox!,
      footer: footerBox!,
      picker: currentPickerBox!,
    });
  }

  expect(snapshots.some(snapshot => snapshot.media !== null), 'fixture should include a media version').toBe(true);
  expect(snapshots.some(snapshot => snapshot.media === null), 'fixture should include a text-only version').toBe(true);

  const expectedCardHeight = testInfo.project.name === 'mobile-edge' ? 440 : 355;
  expect(snapshots[0].card.height, 'home card must retain the established frame height').toBeCloseTo(expectedCardHeight, 0);

  for (const snapshot of snapshots.slice(1)) {
    expectSameBox(snapshot.card, snapshots[0].card, 'card');
    expectSameBox(snapshot.footer, snapshots[0].footer, 'footer');
    // The selected dot intentionally morphs into an ellipse, so the picker's
    // transient width may change. Its visual centre must remain anchored.
    const pickerCenter = snapshot.picker.x + snapshot.picker.width / 2;
    const initialPickerCenter = snapshots[0].picker.x + snapshots[0].picker.width / 2;
    expect(Math.abs(pickerCenter - initialPickerCenter), 'picker centre should remain stable').toBeLessThanOrEqual(1);
    expect(Math.abs(snapshot.picker.y - snapshots[0].picker.y), 'picker y should remain stable').toBeLessThanOrEqual(1);
  }


  const mediaVersion = snapshots.find(snapshot => snapshot.media)!;
  const textOnlyVersion = snapshots.find(snapshot => !snapshot.media)!;
  expect(textOnlyVersion.viewport.y - textOnlyVersion.card.y, 'text should start at the top without an empty media area').toBeLessThanOrEqual(2);
  expect(mediaVersion.viewport.y - textOnlyVersion.viewport.y, 'media versions should be the only versions reserving media height').toBeGreaterThan(80);
  await expect(card.locator('.media-empty-version')).toHaveCount(0);
});

test('dark publish choices keep readable hover colors', async ({ page }) => {
  const state = JSON.parse(await readFile('.playwright/e2e-state.json', 'utf8')) as E2EState;
  await page.addInitScript(() => localStorage.setItem('starwrite:theme', 'dark'));
  await page.goto(`/editor/${state.articleId}`);
  await expect(page.locator('[data-tutorial="editor-publish"]')).toBeVisible();
  await page.locator('[data-tutorial="editor-publish"]').click();

  const choice = page.locator('.publish-version-options > button:not(:disabled)').first();
  await expect(choice).toBeVisible();
  await choice.hover();

  const colors = await choice.evaluate(element => {
    const button = getComputedStyle(element);
    const small = getComputedStyle(element.querySelector('small')!);
    return {
      background: button.backgroundColor,
      foreground: button.color,
      secondary: small.color,
    };
  });
  expect(colors.background).toBe('rgb(68, 60, 51)');
  expect(colors.foreground).toBe('rgb(255, 255, 255)');
  expect(colors.secondary).toBe('rgb(223, 201, 173)');
});

test('large text preference does not enlarge the home frame or article cards', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    localStorage.setItem('starwrite:font-scale', 'large');
    sessionStorage.removeItem('starwrite:home-feed-cache');
  });
  await page.goto('/');
  const main = page.locator('main.max-w-6xl');
  const card = page.locator('.article-grid > .article-card-grid').first();
  await expect(card).toBeVisible();
  const [mainBox, cardBox] = await Promise.all([main.boundingBox(), card.boundingBox()]);
  expect(mainBox).not.toBeNull();
  expect(cardBox).not.toBeNull();
  expect(mainBox!.width).toBeLessThanOrEqual(1152);
  expect(cardBox!.height).toBeCloseTo(testInfo.project.name === 'mobile-edge' ? 440 : 355, 0);
});
