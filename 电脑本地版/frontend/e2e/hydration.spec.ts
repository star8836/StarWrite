import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

type E2EState = { userId: number; articleId: number };

const forbiddenConsolePattern =
  /hydration|did not match|server rendered html|unhandled promise|each child.*unique.*key|\b401\b/i;

test.beforeEach(async ({ page }) => {
  const issues: string[] = [];
  page.on('console', message => {
    if (message.type() === 'error' || message.type() === 'warning') {
      const text = message.text();
      if (forbiddenConsolePattern.test(text)) issues.push(`${message.type()}: ${text}`);
    }
  });
  page.on('pageerror', error => issues.push(`pageerror: ${error.message}`));
  page.on('response', response => {
    if (response.status() === 401) issues.push(`401 response: ${response.url()}`);
  });
  (page as typeof page & { hydrationIssues?: string[] }).hydrationIssues = issues;
});

test.afterEach(async ({ page }) => {
  const issues = (page as typeof page & { hydrationIssues?: string[] }).hydrationIssues || [];
  expect(issues, 'browser console and requests must remain free of hydration/Promise/key/401 noise').toEqual([]);
});

test('dark broadcast surfaces remain readable', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('starwrite:theme', 'dark'));
  await page.goto('/');
  const colors = await page.evaluate(() => {
    const host = document.createElement('section');
    host.className = 'admin-broadcast-panel';
    host.innerHTML = '<header><span>7 位接收者</span></header><div class="broadcast-preview-dialog"><blockquote>测试广播内容</blockquote></div>';
    document.body.append(host);
    const pill = getComputedStyle(host.querySelector('span')!);
    const preview = getComputedStyle(host.querySelector('blockquote')!);
    return {
      pillBackground: pill.backgroundColor,
      pillColor: pill.color,
      previewBackground: preview.backgroundColor,
      previewColor: preview.color,
    };
  });
  expect(colors.pillBackground).toBe('rgb(57, 59, 61)');
  expect(colors.previewBackground).toBe('rgb(40, 43, 46)');
  expect(colors.pillColor).not.toBe(colors.pillBackground);
  expect(colors.previewColor).not.toBe(colors.previewBackground);
});

test('long editor content keeps an AI continuation reserve below the caret', async ({ page }) => {
  const state = JSON.parse(await readFile('.playwright/e2e-state.json', 'utf8')) as E2EState;
  await page.goto(`/editor/${state.articleId}`);
  const textarea = page.locator('.editor-writing-textarea');
  await expect(textarea).toBeVisible();
  await textarea.fill(Array.from({ length: 60 }, (_, index) => `第 ${index + 1} 行用于验证长文输入`).join('\n'));
  await page.waitForTimeout(100);
  const layout = await textarea.evaluate(element => {
    const textareaElement = element as HTMLTextAreaElement;
    return {
      paddingBottom: Number.parseFloat(getComputedStyle(textareaElement).paddingBottom),
      scrollTop: textareaElement.scrollTop,
      scrollRange: textareaElement.scrollHeight - textareaElement.clientHeight,
    };
  });
  expect(layout.paddingBottom).toBeGreaterThanOrEqual(180);
  expect(layout.scrollRange).toBeGreaterThan(100);
  expect(layout.scrollTop).toBeGreaterThan(0);
});

test('grid article previews show substantially more than two lines', async ({ page }, testInfo) => {
  await page.goto('/');
  const excerpt = page.locator('.article-card-grid .article-card-excerpt').first();
  await expect(excerpt).toBeVisible();
  const styles = await excerpt.evaluate(element => ({
    clamp: getComputedStyle(element).getPropertyValue('-webkit-line-clamp'),
    fontSize: Number.parseFloat(getComputedStyle(element).fontSize),
  }));
  expect(Number(styles.clamp)).toBeGreaterThanOrEqual(testInfo.project.name.startsWith('mobile') ? 12 : 9);
  expect(styles.fontSize).toBeGreaterThanOrEqual(testInfo.project.name.startsWith('mobile') ? 15 : 14);
});

test('published mobile toolbar fills both rows without an empty cell', async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.startsWith('mobile'), 'mobile toolbar regression');
  await page.goto('/editor/new');
  const boxes = await page.evaluate(() => {
    const toolbar = document.createElement('div');
    toolbar.className = 'editor-topbar';
    toolbar.innerHTML = [
      '<div class="editor-visibility-select">公开</div>',
      '<div class="editor-tools-menu"><button class="editor-tools-menu-trigger">工具</button><div class="editor-tools-menu-content"></div></div>',
      '<button class="editor-save-action">已保存</button>',
      '<span class="editor-topbar-save-status">本机草稿已就绪</span>',
      '<button class="editor-publish-action">发布</button>',
    ].join('');
    document.body.append(toolbar);
    const box = (selector: string) => {
      const rect = toolbar.querySelector(selector)!.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    };
    return {
      toolbar: toolbar.getBoundingClientRect().width,
      visibility: box('.editor-visibility-select'),
      saved: box('.editor-save-action'),
      status: box('.editor-topbar-save-status'),
      tools: box('.editor-tools-menu-trigger'),
      publish: box('.editor-publish-action'),
    };
  });
  const centerY = (box: { y: number; height: number }) => box.y + box.height / 2;
  expect(Math.abs(centerY(boxes.visibility) - centerY(boxes.saved))).toBeLessThanOrEqual(1);
  expect(Math.abs(centerY(boxes.status) - centerY(boxes.tools))).toBeLessThanOrEqual(1);
  expect(Math.abs(centerY(boxes.tools) - centerY(boxes.publish))).toBeLessThanOrEqual(1);
  expect(boxes.status.x).toBeLessThan(boxes.tools.x);
  expect(boxes.tools.x).toBeLessThan(boxes.publish.x);
  expect(boxes.status.width + boxes.tools.width + boxes.publish.width).toBeGreaterThan(boxes.toolbar * 0.85);
});

test('dark appearance is applied before a large editor route finishes loading', async ({ page }) => {
  const state = JSON.parse(await readFile('.playwright/e2e-state.json', 'utf8')) as E2EState;
  let releaseArticleRequest!: () => void;
  const articleRequestGate = new Promise<void>(resolve => { releaseArticleRequest = resolve; });

  await page.addInitScript(() => localStorage.setItem('starwrite:theme', 'dark'));
  await page.route(`**/api/v1/articles/${state.articleId}**`, async route => {
    await articleRequestGate;
    await route.continue();
  });

  await page.goto(`/editor/${state.articleId}`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('.animate-spin')).toBeVisible();
  await expect.poll(() => page.evaluate(() => {
    const html = getComputedStyle(document.documentElement).backgroundColor;
    const body = getComputedStyle(document.body).backgroundColor;
    const channels = body.match(/\d+/g)?.slice(0, 3).map(Number) || [255, 255, 255];
    return { sameCanvas: html === body, isDark: Math.max(...channels) < 80 };
  })).toEqual({ sameCanvas: true, isDark: true });

  releaseArticleRequest();
  await expect(page.locator('main input[type="text"].text-2xl')).toBeVisible();
});

test('chat and both editor entry paths hydrate cleanly', async ({ page }) => {
  const state = JSON.parse(await readFile('.playwright/e2e-state.json', 'utf8')) as E2EState;

  await page.goto('/chats');
  await expect(page).toHaveURL(/\/chats$/);
  await expect(page.locator('body')).toContainText(/聊天|会话/);

  await page.goto('/editor/new');
  await expect(page.getByPlaceholder('输入文章标题...')).toBeVisible();
  await expect(page.getByPlaceholder(/开始写作/)).toBeVisible();

  await page.goto(`/editor/${state.articleId}`);
  await expect(page.getByPlaceholder('输入文章标题...')).toHaveValue(/Playwright hydration regression draft/);
  await expect(page.getByPlaceholder(/开始写作/)).toContainText(/repeatable desktop and mobile/);
});

test('desktop style cascade stays open while hovering through each level', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-edge', 'Mouse-hover cascade is desktop-only');
  const state = JSON.parse(await readFile('.playwright/e2e-state.json', 'utf8')) as E2EState;
  await page.goto(`/editor/${state.articleId}`);
  await expect(page.locator('[data-tutorial="editor-body"]')).toBeVisible();
  const styleArea = page.locator('.editor-style-action');
  await styleArea.hover();
  const menu = page.locator('.editor-style-menu');
  await expect(menu).toBeVisible();
  await menu.locator('.editor-style-author-button').first().hover();
  await expect(menu.locator('.editor-style-work-column')).toBeVisible();
  await menu.locator('.editor-style-work-main').first().hover();
  await expect(menu.locator('.editor-style-scope-column')).toBeVisible();
  await menu.locator('.editor-style-scope-button').first().hover();
  await page.waitForTimeout(300);
  await expect(menu).toBeVisible();
});

test('mobile editor keeps secondary actions in a compact tools menu', async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.startsWith('mobile'), 'Phone-only editor layout');
  const state = JSON.parse(await readFile('.playwright/e2e-state.json', 'utf8')) as E2EState;
  await page.goto(`/editor/${state.articleId}`);
  await expect(page.locator('[data-tutorial="editor-body"]')).toBeVisible();
  await expect(page.locator('.editor-tools-menu-trigger')).toBeVisible();
  await expect(page.locator('.editor-cover-tools > .editor-utility-actions')).toBeHidden();
  const topbar = await page.locator('.editor-topbar').boundingBox();
  expect(topbar).not.toBeNull();
  expect(topbar!.height).toBeLessThan(70);
  await page.locator('.editor-tools-menu-trigger').click();
  await expect(page.locator('.editor-tools-menu-content')).toBeVisible();
  await expect(page.locator('.editor-mobile-utility-actions')).toBeVisible();
  const [openTopbar, toolsPanel] = await Promise.all([
    page.locator('.editor-topbar').boundingBox(),
    page.locator('.editor-tools-menu-content').boundingBox(),
  ]);
  expect(openTopbar).not.toBeNull();
  expect(toolsPanel).not.toBeNull();
  expect(Math.abs(openTopbar!.y + openTopbar!.height - (toolsPanel!.y + toolsPanel!.height + 6))).toBeLessThanOrEqual(4);
  const styleButton = page.locator('.editor-style-action > button');
  const focusButton = page.locator('.editor-focus-action');
  const [styleBox, focusBox] = await Promise.all([styleButton.boundingBox(), focusButton.boundingBox()]);
  expect(styleBox).not.toBeNull();
  expect(focusBox).not.toBeNull();
  expect(styleBox!.x).toBeLessThan(focusBox!.x);
  await styleButton.click();
  const styleMenu = page.locator('.editor-style-menu');
  await expect(styleMenu).toBeVisible();
  await styleMenu.locator('.editor-style-author-button').first().click();
  await expect(styleMenu.locator('.editor-style-work-column')).toBeVisible();
  await styleMenu.locator('.editor-style-work-main').first().click();
  await expect(styleMenu.locator('.editor-style-scope-column')).toBeVisible();
  const [authorColumn, workColumn, scopeColumn] = await Promise.all([
    styleMenu.locator('.editor-style-author-column').boundingBox(),
    styleMenu.locator('.editor-style-work-column').boundingBox(),
    styleMenu.locator('.editor-style-scope-column').boundingBox(),
  ]);
  expect(authorColumn).not.toBeNull();
  expect(workColumn).not.toBeNull();
  expect(scopeColumn).not.toBeNull();
  expect(authorColumn!.x).toBeLessThan(workColumn!.x);
  expect(workColumn!.x).toBeLessThan(scopeColumn!.x);
  const styleMenuBox = await styleMenu.boundingBox();
  expect(styleMenuBox).not.toBeNull();
  expect(Math.abs(styleMenuBox!.y - (styleBox!.y + styleBox!.height + 7))).toBeLessThanOrEqual(5);
  expect(styleMenuBox!.x).toBeGreaterThanOrEqual(0);
  expect(styleMenuBox!.x + styleMenuBox!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test('mobile word-count settings can set and display a target', async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.startsWith('mobile'), 'Phone-only word-count entry');
  const state = JSON.parse(await readFile('.playwright/e2e-state.json', 'utf8')) as E2EState;
  await page.goto(`/editor/${state.articleId}`);
  await expect(page.locator('[data-tutorial="editor-body"]')).toBeVisible();
  await page.locator('.editor-tools-menu-trigger').click();
  await page.locator('.editor-mobile-utility-actions > button').last().click();
  const dialog = page.locator('.editor-goal-dialog');
  await expect(dialog).toBeVisible();
  await dialog.locator('.editor-count-mode-options button').nth(1).click();
  await dialog.locator('.editor-goal-presets button').first().click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('.editor-target-display')).toBeVisible();
  await expect.poll(() => page.evaluate(() => ({
    goal:localStorage.getItem('starwrite:word-goal'),
    mode:localStorage.getItem('starwrite:word-count-mode'),
  }))).toEqual({ goal:'500', mode:'goal' });
});

test('local recovery draft survives reload and can be restored', async ({ page }, testInfo) => {
  const state = JSON.parse(await readFile('.playwright/e2e-state.json', 'utf8')) as E2EState;
  await page.goto('/editor/new');
  await expect(page.getByPlaceholder('输入文章标题...')).toBeVisible();
  await page.evaluate(({ userId }) => {
    for (let index = localStorage.length - 1; index >= 0; index -= 1) {
      const key = localStorage.key(index);
      if (key?.startsWith(`starwrite:editor-draft:${userId}:new:`)) localStorage.removeItem(key);
    }
  }, state);

  await page.getByPlaceholder('输入文章标题...').fill('浏览器本机恢复稿');
  await page.getByPlaceholder(/开始写作/).fill('离线或刷新后仍应恢复的正文。');
  await expect.poll(() => page.evaluate(({ userId }) =>
    Boolean(localStorage.getItem(`starwrite:editor-draft:${userId}:new:0`)), state)).toBe(true);

  await page.reload();
  await expect(page.locator('.editor-recovery-dialog')).toBeVisible();
  if (testInfo.project.name.startsWith('mobile')) {
    const dialogBox = await page.locator('.editor-recovery-dialog').boundingBox();
    const viewport = page.viewportSize();
    expect(dialogBox).not.toBeNull();
    expect(viewport).not.toBeNull();
    expect(Math.abs(dialogBox!.y + dialogBox!.height / 2 - viewport!.height / 2)).toBeLessThanOrEqual(10);
  }
  await expect(page.getByText('发现本机恢复稿')).toBeVisible();
  await page.getByRole('button', { name: '恢复并继续编辑' }).click();
  await expect(page.getByPlaceholder('输入文章标题...')).toHaveValue('浏览器本机恢复稿');
  await expect(page.getByPlaceholder(/开始写作/)).toHaveValue('离线或刷新后仍应恢复的正文。');
});

test('leaving a new article can discard the local recovery draft', async ({ page }) => {
  const state = JSON.parse(await readFile('.playwright/e2e-state.json', 'utf8')) as E2EState;
  await page.addInitScript(({ userId }) => {
    for (let index = localStorage.length - 1; index >= 0; index -= 1) {
      const key = localStorage.key(index);
      if (key?.startsWith(`starwrite:editor-draft:${userId}:new:`)) localStorage.removeItem(key);
    }
  }, state);
  await page.goto('/editor/new');
  await expect(page.getByPlaceholder('输入文章标题...')).toBeVisible();
  const previousRecovery = page.locator('.editor-recovery-dialog');
  if (await previousRecovery.isVisible().catch(() => false)) {
    await previousRecovery.getByRole('button', { name: '放弃本机稿' }).click();
  }
  await page.getByPlaceholder('输入文章标题...').fill('准备丢弃的本机草稿');
  await page.getByPlaceholder(/开始写作/).fill('退出后不应再次出现恢复提示。');
  await page.getByRole('link', { name: '首页' }).click();

  const dialog = page.locator('.editor-leave-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: '丢弃修改并离开' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: '保存草稿并离开' })).toBeVisible();
  await dialog.getByRole('button', { name: '丢弃修改并离开' }).click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto('/editor/new');
  await expect(page.getByPlaceholder('输入文章标题...')).toHaveValue('');
  await expect(page.locator('.editor-recovery-dialog')).toHaveCount(0);
});

test('leaving uses one save action and navigates after the cloud draft succeeds', async ({ page }) => {
  let savedDraft = false;
  await page.route('**/api/v1/articles', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    savedDraft = true;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ code: 200, message: 'success', data: { id: 987654, status: 'draft', updatedAt: new Date().toISOString() } }),
    });
  });
  await page.goto('/editor/new');
  const recovery = page.locator('.editor-recovery-dialog');
  if (await recovery.isVisible().catch(() => false)) {
    await recovery.getByRole('button', { name: '放弃本机稿' }).click();
  }
  await page.getByPlaceholder('输入文章标题...').fill('统一保存入口');
  await page.getByPlaceholder(/开始写作/).fill('联网时保存到云端后离开。');
  await page.getByRole('link', { name: '首页' }).click();
  await page.locator('.editor-leave-dialog').getByRole('button', { name: '保存草稿并离开' }).click();
  await expect(page).toHaveURL(/\/$/);
  expect(savedDraft).toBe(true);
});

test('offline save queues locally and reconnects without losing content', async ({ page, context }, testInfo) => {
  await page.goto('/editor/new');
  await expect(page.getByPlaceholder('输入文章标题...')).toBeVisible();
  await page.getByPlaceholder('输入文章标题...').fill('断网同步回归稿');
  await page.getByPlaceholder(/开始写作/).fill('断网保存后恢复联网，正文不得丢失。');

  await context.setOffline(true);
  if (testInfo.project.name.startsWith('mobile')) {
    await page.locator('.editor-tools-menu-trigger').click();
  }
  await page.getByRole('button', { name: /保存草稿/ }).click();
  await expect(page.locator('body')).toContainText(/等待同步|仅保存在本机/);

  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByPlaceholder('输入文章标题...')).toHaveValue('断网同步回归稿');
  await expect(page.getByPlaceholder(/开始写作/)).toHaveValue('断网保存后恢复联网，正文不得丢失。');
  await expect(page.locator('body')).toContainText(/同步成功|已同步|已保存/);
});

test('dark-mode notification multi-select uses real batch APIs and system confirmation', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    localStorage.setItem('starwrite:theme', 'dark');
  });
  await page.goto('/my');
  await expect(page.locator('.profile-page')).toBeVisible();
  const dismissTutorial = page.getByRole('button', { name: '不再提醒' });
  if (await dismissTutorial.isVisible().catch(() => false)) await dismissTutorial.click();
  if (testInfo.project.name.startsWith('mobile')) {
    await page.getByRole('button', { name: '打开个人中心菜单' }).click();
    await page.getByRole('button', { name: /系统通知/ }).click();
  } else {
    await page.getByRole('tab', { name: /系统通知/ }).click();
  }
  await expect(page.getByPlaceholder('搜索通知内容')).toBeVisible();
  await expect(page.locator('.notification-row').first()).toBeVisible();
  if (testInfo.project.name.startsWith('mobile')) {
    const selectBox = await page.locator('.notification-actions > button').first().boundingBox();
    const moreBox = await page.locator('.notification-more > summary').boundingBox();
    expect(selectBox).not.toBeNull();
    expect(moreBox).not.toBeNull();
    expect(Math.abs(selectBox!.y - moreBox!.y)).toBeLessThanOrEqual(2);
    expect(moreBox!.x).toBeGreaterThan(selectBox!.x);
  }

  await page.getByRole('button', { name: '多选' }).click();
  const checkbox = page.locator('.notification-row input[type="checkbox"]').first();
  await checkbox.check();
  const selectedRow = page.locator('.notification-row.selected').first();
  await expect(selectedRow).toBeVisible();
  const selectedBackground = await selectedRow.evaluate(element => getComputedStyle(element).backgroundColor);
  expect(selectedBackground).not.toBe('rgba(0, 0, 0, 0)');
  await page.getByRole('button', { name: '批量已读' }).click();
  await expect(page.getByRole('button', { name: '多选' })).toBeVisible();

  await page.locator('.notification-more summary').click();
  await page.getByRole('button', { name: '清空已读' }).click();
  const confirmation = page.getByRole('alertdialog');
  await expect(confirmation).toContainText('清空已读');
  await confirmation.getByRole('button', { name: '取消' }).click();
  await expect(confirmation).toHaveCount(0);
});
