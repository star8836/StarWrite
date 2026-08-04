import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

type E2EState = { userId:number };

const steps = [
  { selector:'[data-tutorial="nav-home"]', action:'click' },
  { selector:'[data-tutorial="home-tabs"]', click:'[data-tutorial="home-tabs"] [data-segment="recommend"]', action:'click' },
  { selector:'[data-tutorial="home-layout"]', action:'click' },
  { selector:'[data-tutorial="article-card"]', action:'next' },
  { selector:'[data-tutorial="home-tags"]', action:'click' },
  { selector:'[data-tutorial="tag-panel"]', action:'next' },
  { selector:'[data-tutorial="nav-users"]', action:'click' },
  { selector:'[data-tutorial="user-search"]', click:'[data-tutorial="user-search"] input', action:'click' },
  { selector:'[data-tutorial="nav-chats"]', action:'click' },
  { selector:'[data-tutorial="new-chat"]', action:'click' },
  { selector:'[data-tutorial="nav-groups"]', action:'click' },
  { selector:'[data-tutorial="create-group"]', action:'click' },
  { selector:'[data-tutorial="group-form"]', action:'next' },
  { selector:'[data-tutorial="home-tabs"]', click:'[data-tutorial="home-tabs"] [data-segment="create"]', action:'click' },
  { selector:'[data-tutorial="new-article"]', action:'click' },
  { selector:'[data-tutorial="word-count"]', action:'click' },
  { selector:'[data-tutorial="word-goal-dialog"]', action:'next' },
  { selector:'[data-tutorial="word-goal-dialog"] header button', action:'click' },
  { selector:'[data-tutorial="editor-style"]', action:'next' },
  { selector:'[data-tutorial="editor-proofread"]', action:'next' },
  { selector:'[data-tutorial="editor-body"]', action:'click' },
  { selector:'[data-tutorial="editor-body"]', action:'next' },
  { selector:'[data-tutorial="editor-tools"]', action:'next' },
  { selector:'[data-tutorial="editor-publish"]', action:'next' },
  { selector:'[data-tutorial="nav-account"]', action:'click' },
  { selector:'[data-tutorial="profile-link"]', action:'click' },
  { selector:'[data-tutorial="profile-tools"], [data-tutorial="profile-menu-trigger"]', action:'click' },
  { selector:'[data-tutorial="tutorial-entry"]', action:'next' },
] as const;

test('live tutorial completes every real-control step', async ({ page }) => {
  test.setTimeout(180_000);
  const state = JSON.parse(await readFile('.playwright/e2e-state.json', 'utf8')) as E2EState;
  await page.addInitScript(({ userId }) => {
    localStorage.setItem(`starwrite:onboarding:v3:${userId}`, 'skipped');
    localStorage.removeItem('starwrite:live-tutorial:v1');
  }, state);

  // Warm every cross-page route so the tutorial is testing interaction and
  // target recovery rather than development-server compilation latency.
  for (const route of ['/', '/users', '/chats', '/groups', '/editor/new', '/my']) {
    const response = await page.request.get(route);
    expect(response.ok(), `route warm-up failed: ${route}`).toBe(true);
  }

  await page.goto('/?liveTutorial=1');
  const coach = page.locator('.live-coach');
  await expect(coach).toBeVisible();

  for (let index = 0; index < steps.length; index += 1) {
    const step = steps[index];
    await expect(coach.locator('header b')).toHaveText(`${index + 1} / ${steps.length}`, { timeout:20_000 });
    await expect(coach).toHaveClass(/is-ready/, { timeout:20_000 });
    const target = page.locator(step.selector).filter({ visible:true }).first();
    await expect(target, `tutorial target missing at step ${index + 1}: ${step.selector}`).toBeVisible({ timeout:20_000 });

    if (step.action === 'next') {
      await coach.locator('button.primary').click();
    } else {
      const actionSelector = 'click' in step ? step.click : step.selector;
      const action = page.locator(actionSelector).filter({ visible:true }).first();
      await expect(action).toBeVisible();
      await action.click();
    }
  }

  await expect(page.locator('.live-tutorial-layer')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('starwrite:live-tutorial:v1'))).toBe('completed');
});
