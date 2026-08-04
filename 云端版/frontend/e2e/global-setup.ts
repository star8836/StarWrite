import { request, type APIRequestContext, type APIResponse, type FullConfig } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const AUTH_FILE = '.playwright/auth.json';
const ACTOR_AUTH_FILE = '.playwright/actor-auth.json';
const STATE_FILE = '.playwright/e2e-state.json';
const DEVICE_ID = 'starwrite-playwright-edge';
const USERNAME = 'starwritee2e2026';
const PASSWORD = 'StarWrite-E2E-2026!';
const EMAIL = 'starwrite-e2e-2026@example.test';
const ACTOR_USERNAME = 'starwriteactor2026';
const ACTOR_PASSWORD = 'StarWrite-Actor-2026!';
const ACTOR_EMAIL = 'starwrite-actor-2026@example.test';

type PersistedState = { userId?: number; articleId?: number };

async function saveBrowserState(api: APIRequestContext, authFile: string, baseURL: string, deviceId: string) {
  const state = await api.storageState();
  const origin = new URL(baseURL).origin;
  const existing = state.origins.find(item => item.origin === origin);
  const localStorage = (existing?.localStorage || []).filter(item => item.name !== 'starwrite_device_id');
  state.origins = [
    ...state.origins.filter(item => item.origin !== origin),
    { origin, localStorage: [...localStorage, { name: 'starwrite_device_id', value: deviceId }] },
  ];
  await writeFile(authFile, JSON.stringify(state, null, 2), 'utf8');
}

async function json(response: APIResponse) {
  const payload = await response.json();
  if (!response.ok() || payload?.code !== 200) {
    throw new Error(`E2E API ${response.status()}: ${payload?.message || response.statusText()}`);
  }
  return payload.data;
}

async function readPersistedState(): Promise<PersistedState> {
  try {
    return JSON.parse(await readFile(STATE_FILE, 'utf8')) as PersistedState;
  } catch {
    return {};
  }
}

async function authenticatedApi(
  baseURL: string,
  authFile: string,
  credentials: { username: string; password: string; email: string; nickname: string; deviceId: string },
): Promise<APIRequestContext> {
  let api: APIRequestContext | undefined;
  try {
    await readFile(authFile);
    api = await request.newContext({
      baseURL,
      storageState: authFile,
      extraHTTPHeaders: { 'X-Device-Id': credentials.deviceId },
    });
    const session = await api.get('/api/v1/auth/session');
    const payload = await session.json().catch(() => null);
    if (!session.ok() || payload?.code !== 200 || !payload?.data) {
      await api.dispose();
      api = undefined;
    }
  } catch {
    api = undefined;
  }

  if (!api) {
    api = await request.newContext({
      baseURL,
      extraHTTPHeaders: { 'X-Device-Id': credentials.deviceId },
    });
    const firstLogin = await api.post('/api/v1/auth/login', {
      data: { username: credentials.username, password: credentials.password },
    });
    const firstLoginPayload = await firstLogin.json();

    if (firstLoginPayload?.code === 401) {
      const issued = await json(await api.post('/api/v1/auth/email-codes/register', {
        data: { email: credentials.email },
      }));
      if (!issued?.developmentCode) {
        throw new Error('E2E registration requires local console email delivery mode');
      }
      await json(await api.post('/api/v1/auth/register', {
        data: {
          username: credentials.username,
          password: credentials.password,
          nickname: credentials.nickname,
          email: credentials.email,
          emailCode: issued.developmentCode,
        },
      }));
    } else {
      if (!firstLogin.ok() || firstLoginPayload?.code !== 200) {
        throw new Error(`E2E login ${firstLogin.status()}: ${firstLoginPayload?.message || firstLogin.statusText()}`);
      }
      const login = firstLoginPayload.data;
      if (login?.verificationRequired) {
        if (!login.developmentCode) {
          throw new Error('E2E login requires local console email delivery mode');
        }
        await json(await api.post('/api/v1/auth/login', {
          data: {
            username: credentials.username,
            password: credentials.password,
            emailCode: login.developmentCode,
          },
        }));
      }
    }
  }
  const verifiedSession = await json(await api.get('/api/v1/auth/session'));
  if (!verifiedSession?.id) throw new Error(`E2E login did not establish a session for ${credentials.username}`);
  await saveBrowserState(api, authFile, baseURL, credentials.deviceId);
  return api;
}

export default async function globalSetup(config: FullConfig) {
  await mkdir('.playwright', { recursive: true });
  // Keep the API setup origin identical to the browser project's configured
  // origin so its HttpOnly cookie is actually available to page requests.
  const baseURL = process.env.E2E_BASE_URL || 'http://127.0.0.1:3000';
  const api = await authenticatedApi(baseURL, AUTH_FILE, {
    username: USERNAME,
    password: PASSWORD,
    email: EMAIL,
    nickname: 'StarWrite E2E',
    deviceId: DEVICE_ID,
  });
  const session = await json(await api.get('/api/v1/auth/session'));
  const persisted = await readPersistedState();
  let articleId = persisted.articleId;
  if (articleId) {
    const article = await api.get(`/api/v1/articles/${articleId}`);
    if (!article.ok()) articleId = undefined;
  }
  if (!articleId) {
    const article = await json(await api.post('/api/v1/articles', {
      data: {
        title: 'Playwright hydration regression draft',
        content: 'This draft is retained for repeatable desktop and mobile editor regression checks.',
        status: 'draft',
        visibility: 'private',
        publishScope: 'public',
        tagIds: [],
        groupIds: [],
      },
    }));
    articleId = Number(article.id);
  }
  await writeFile(STATE_FILE, JSON.stringify({ userId: session.id, articleId }, null, 2), 'utf8');
  await saveBrowserState(api, AUTH_FILE, baseURL, DEVICE_ID);

  const actor = await authenticatedApi(baseURL, ACTOR_AUTH_FILE, {
    username: ACTOR_USERNAME,
    password: ACTOR_PASSWORD,
    email: ACTOR_EMAIL,
    nickname: 'StarWrite E2E Actor',
    deviceId: `${DEVICE_ID}-actor`,
  });
  await json(await actor.post(`/api/v1/users/${session.id}/unfollow`));
  await json(await actor.post(`/api/v1/users/${session.id}/follow`));
  await saveBrowserState(actor, ACTOR_AUTH_FILE, baseURL, `${DEVICE_ID}-actor`);
  await actor.dispose();
  await api.dispose();
}
