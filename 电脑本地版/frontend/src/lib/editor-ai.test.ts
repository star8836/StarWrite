import { describe, expect, it, vi } from 'vitest';
import { buildWritingContext, rewriteByScope, validateStyleReferenceFile } from './editor-ai';

describe('buildWritingContext', () => {
  it('includes every unique historical version and the full current article', () => {
    const result = buildWritingContext('旅程', ['第一版全文', '第二版全文', '第一版全文'], '当前完整正文');
    expect(result).toContain('【文章标题】\n旅程');
    expect(result).toContain('【历史版本 1】\n第一版全文');
    expect(result).toContain('【历史版本 2】\n第二版全文');
    expect(result.match(/第一版全文/g)).toHaveLength(1);
    expect(result).toContain('【当前正在编辑的正文】\n当前完整正文');
  });

  it('does not repeat the current body when it is already a returned version', () => {
    const result = buildWritingContext('', ['旧稿', '当前稿'], '当前稿');
    expect(result.match(/当前稿/g)).toHaveLength(1);
    expect(result).toContain('未命名文章');
  });
});

describe('rewriteByScope', () => {
  const rewrite = vi.fn(async (value: string) => `改写:${value}`);

  it('只改标题', async () => {
    const result = await rewriteByScope({ scope: 'title', title: '标题', content: '正文', rewrite });
    expect(result).toMatchObject({ title: '改写:标题', failures: [] });
    expect(result.content).toBeUndefined();
  });

  it('只改正文', async () => {
    const result = await rewriteByScope({ scope: 'body', title: '标题', content: '正文', rewrite });
    expect(result).toMatchObject({ content: '改写:正文', failures: [] });
    expect(result.title).toBeUndefined();
  });

  it('分别改写标题和正文并保留部分失败', async () => {
    const partial = vi.fn(async (value: string) => {
      if (value === '正文') throw new Error('不可用');
      return `改写:${value}`;
    });
    const result = await rewriteByScope({ scope: 'both', title: '标题', content: '正文', rewrite: partial });
    expect(result.title).toBe('改写:标题');
    expect(result.content).toBeUndefined();
    expect(result.failures).toEqual(['正文']);
  });
});

describe('validateStyleReferenceFile', () => {
  it('拒绝过大和错误扩展名文件', () => {
    expect(validateStyleReferenceFile({ name: 'style.pdf', type: 'application/pdf', size: 10 })).toContain('.txt');
    expect(validateStyleReferenceFile({ name: 'style.md', type: 'text/markdown', size: 1024 * 1024 + 1 })).toContain('1MB');
  });
});
