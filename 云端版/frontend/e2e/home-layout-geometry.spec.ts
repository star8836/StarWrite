import { expect, test, type Locator } from '@playwright/test';

type Box = { top: number; right: number; bottom: number; left: number; width: number; height: number };
type Geometry = {
  card: Box;
  media: Box | null;
  viewport: Box | null;
  title: Box | null;
  excerpt: Box | null;
  footer: Box | null;
  lineHeight: number;
  lineClamp: number;
  textLength: number;
};

const layouts = [
  { index: 0, name: 'grid', container: '.article-grid', card: '.article-card-grid' },
  { index: 1, name: 'list', container: '.article-list', card: '.article-card-list' },
  { index: 2, name: 'double', container: '.article-double', card: '.article-card-grid' },
] as const;

function expectInside(inner: Box, outer: Box, label: string) {
  expect(inner.top, `${label} top`).toBeGreaterThanOrEqual(outer.top - 1);
  expect(inner.left, `${label} left`).toBeGreaterThanOrEqual(outer.left - 1);
  expect(inner.right, `${label} right`).toBeLessThanOrEqual(outer.right + 1);
  expect(inner.bottom, `${label} bottom`).toBeLessThanOrEqual(outer.bottom + 1);
}

async function readGeometry(cards: Locator): Promise<Geometry[]> {
  return cards.evaluateAll(elements => {
    const box = (element: Element | null) => {
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      return { top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left, width: rect.width, height: rect.height };
    };
    return elements.map(element => {
      const excerpt = element.querySelector('.article-card-body:not(.article-version-underlay) .article-card-excerpt');
      const lineHeight = excerpt ? Number.parseFloat(getComputedStyle(excerpt).lineHeight) : 0;
      const lineClamp = excerpt ? Number.parseInt(getComputedStyle(excerpt).webkitLineClamp, 10) || 0 : 0;
      return {
        card: box(element)!,
        media: box(element.querySelector(':scope > .article-media-carousel')),
        viewport: box(element.querySelector(':scope > .article-card-version-viewport')),
        title: box(element.querySelector('.article-card-body:not(.article-version-underlay) .article-card-title-row')),
        excerpt: box(excerpt),
        footer: box(element.querySelector(':scope > footer.article-card-meta-stack') || element.querySelector('footer.article-card-meta-stack')),
        lineHeight,
        lineClamp,
        textLength: excerpt?.textContent?.length || 0,
      };
    });
  });
}

test('desktop and mobile keep every home layout inside its card frame', async ({ page }, testInfo) => {
  await page.addInitScript(() => sessionStorage.removeItem('starwrite:home-feed-cache'));
  await page.goto('/');

  for (const layout of layouts) {
    await page.locator('[data-tutorial="home-layout"] button').nth(layout.index).click();
    const container = page.locator(layout.container);
    await expect(container).toBeVisible();
    const cards = container.locator(`:scope > ${layout.card}`);
    await expect(cards.first()).toBeVisible();

    const geometries = await readGeometry(cards);
    expect(geometries.length).toBeGreaterThan(3);
    for (const [index, geometry] of geometries.entries()) {
      if (layout.name === 'grid') {
        const expectedHeight = testInfo.project.name === 'mobile-edge' ? 440 : 355;
        expect(geometry.card.height, `grid card ${index} height`).toBeCloseTo(expectedHeight, 0);
      } else if (layout.name === 'double') {
        const expectedHeight = testInfo.project.name === 'mobile-edge' ? 245 : 465;
        expect(geometry.card.height, `double card ${index} height`).toBeCloseTo(expectedHeight, 0);
      } else {
        const expectedHeight = testInfo.project.name === 'mobile-edge' ? 120 : 138;
        expect(geometry.card.height, `list card ${index} uses the shared two-line frame`).toBeCloseTo(expectedHeight, 0);
      }

      if (geometry.media) expectInside(geometry.media, geometry.card, `${layout.name} card ${index} media`);
      if (geometry.viewport) expectInside(geometry.viewport, geometry.card, `${layout.name} card ${index} viewport`);
      if (geometry.footer) expectInside(geometry.footer, geometry.card, `${layout.name} card ${index} footer`);
      if (geometry.title) expectInside(geometry.title, geometry.card, `${layout.name} card ${index} title`);
      if (geometry.excerpt) expectInside(geometry.excerpt, geometry.card, `${layout.name} card ${index} excerpt`);
      if (geometry.media && geometry.excerpt && geometry.textLength > 0) {
        expect(geometry.lineClamp, `${layout.name} media card ${index} must allow at least two excerpt lines`).toBeGreaterThanOrEqual(2);
        const availableExcerptHeight = geometry.footer!.top - geometry.excerpt.top;
        expect(availableExcerptHeight, `${layout.name} media card ${index} reserves two lines plus breathing room`).toBeGreaterThanOrEqual(geometry.lineHeight * 2 + 6);
      }

      if (layout.name === 'list' && geometry.media) {
        const topGap = geometry.media.top - geometry.card.top;
        const bottomGap = geometry.card.bottom - geometry.media.bottom;
        expect(Math.abs(topGap - bottomGap), `list card ${index} cover is vertically centered`).toBeLessThanOrEqual(1);
      }

      if (layout.name !== 'list' && geometry.footer) {
        if (geometry.media) {
          expect(geometry.media.bottom, `${layout.name} card ${index} media must finish above metadata`).toBeLessThanOrEqual(geometry.footer.top + 1);
          if (geometry.viewport) expect(geometry.viewport.top, `${layout.name} card ${index} text starts below media`).toBeGreaterThanOrEqual(geometry.media.bottom - 1);
        }
        if (geometry.excerpt) expect(geometry.excerpt.bottom, `${layout.name} card ${index} text must finish above metadata`).toBeLessThanOrEqual(geometry.footer.top + 1);
        if (!geometry.media && geometry.textLength > 300 && geometry.lineHeight > 0) {
          const unusedSpace = geometry.footer.top - geometry.excerpt!.bottom;
          const maximumUnusedSpace = geometry.lineHeight;
          expect(unusedSpace, `${layout.name} long text must not touch the metadata divider`).toBeGreaterThanOrEqual(7);
          expect(unusedSpace, `${layout.name} long text should use every complete line available`).toBeLessThan(maximumUnusedSpace);
        }
      }
    }

    if (layout.name === 'list') {
      expect(Math.max(...geometries.map(geometry => geometry.textLength)), 'list view must let CSS use the available width instead of truncating at 150 characters').toBeGreaterThan(150);
    }

    const versionedCard = cards.filter({ has: page.locator('.article-history-picker i:nth-child(2)') }).first();
    if (await versionedCard.count()) {
      const before = await versionedCard.boundingBox();
      await versionedCard.locator('.article-history-picker i').nth(1).click();
      await page.waitForTimeout(220);
      const after = await versionedCard.boundingBox();
      expect(before).not.toBeNull();
      expect(after).not.toBeNull();
      expect(Math.abs(after!.width - before!.width), `${layout.name} version width`).toBeLessThanOrEqual(1);
      expect(Math.abs(after!.height - before!.height), `${layout.name} version height`).toBeLessThanOrEqual(1);
    }

    await testInfo.attach(`${testInfo.project.name}-${layout.name}`, {
      body: await page.screenshot({ fullPage: false }),
      contentType: 'image/png',
    });
  }
});
