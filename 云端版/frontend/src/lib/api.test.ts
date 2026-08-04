import { describe, expect, it } from 'vitest';
import { ApiError, decodeApiResponse } from './api';

describe('decodeApiResponse', () => {
  it('支持 204 空响应', () => {
    expect(decodeApiResponse(204, true, '')).toBeUndefined();
  });

  it('将 Nginx HTML 和 503 转换为可理解错误', () => {
    expect(() => decodeApiResponse(502, false, '<html>bad gateway</html>'))
      .toThrow('服务暂时不可用');
  });

  it('保留业务 code 和 HTTP status', () => {
    try {
      decodeApiResponse(403, false, JSON.stringify({ code: 403, message: '无权访问' }));
      throw new Error('expected failure');
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      expect((error as ApiError).code).toBe(403);
      expect((error as ApiError).status).toBe(403);
    }
  });
});
