export type RewriteScope = 'title' | 'body' | 'both';

export interface RewriteInput {
  scope: RewriteScope;
  title: string;
  content: string;
  rewrite: (value: string) => Promise<string>;
}

export function buildWritingContext(title: string, historicalContents: string[], currentContent: string): string {
  const sections = historicalContents
    .map(value => value?.trim())
    .filter((value): value is string => Boolean(value))
    .filter((value, index, values) => value !== currentContent.trim() && values.indexOf(value) === index)
    .map((value, index) => `【历史版本 ${index + 1}】\n${value}`);
  sections.push(`【当前正在编辑的正文】\n${currentContent}`);
  return `【文章标题】\n${title.trim() || '未命名文章'}\n\n${sections.join('\n\n')}`;
}

export async function rewriteByScope(input: RewriteInput) {
  const result: { title?: string; content?: string; failures: string[] } = { failures: [] };
  if ((input.scope === 'title' || input.scope === 'both') && input.title.trim()) {
    try { result.title = await input.rewrite(input.title); } catch { result.failures.push('标题'); }
  }
  if ((input.scope === 'body' || input.scope === 'both') && input.content.trim()) {
    try { result.content = await input.rewrite(input.content); } catch { result.failures.push('正文'); }
  }
  return result;
}

export function validateStyleReferenceFile(file: Pick<File, 'name' | 'type' | 'size'>): string | null {
  if (!/\.(txt|md)$/i.test(file.name)) return '仅支持 .txt 和 .md 文件';
  if (file.type && !['text/plain', 'text/markdown'].includes(file.type)) return '文件类型不是纯文本或 Markdown';
  if (file.size === 0) return '上传的文风文件为空';
  if (file.size > 1024 * 1024) return '文风参考文件不能超过 1MB';
  return null;
}
