import { describe, expect, it } from 'vitest';
import { ApiError } from './api';
import { describeLoadFailure, loadKeepingPrevious } from './load-state';

describe('user search failure', () => {
  it('keeps displayed search results after a network error', async () => {
    const current = [{ id: 1, username: 'writer' }];
    const result = await loadKeepingPrevious(current, async () => {
      throw new ApiError(0, 'offline', 0);
    });
    expect(result.data).toEqual(current);
    expect(result.error?.kind).toBe('network');
  });
});

describe('blocked-user list failure', () => {
  it('distinguishes forbidden from an empty blacklist', () => {
    expect(describeLoadFailure(new ApiError(403, 'forbidden', 403), '黑名单')).toEqual({
      kind: 'forbidden',
      message: '没有权限查看黑名单',
    });
  });
});

describe('group loading failure', () => {
  it('reports a server state instead of claiming there are no groups', () => {
    const failure = describeLoadFailure(new ApiError(500, 'server', 500), '群组');
    expect(failure.kind).toBe('server');
    expect(failure.message).toContain('服务暂时不可用');
  });
});
