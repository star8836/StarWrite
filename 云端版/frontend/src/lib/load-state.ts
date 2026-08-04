import { ApiError } from './api';

export type LoadErrorKind = 'network' | 'forbidden' | 'unauthorized' | 'server' | 'unknown';

export interface LoadFailure {
  kind: LoadErrorKind;
  message: string;
}

export function describeLoadFailure(error: unknown, subject: string): LoadFailure {
  const apiError = error instanceof ApiError ? error : null;
  const status = apiError?.status ?? 0;
  if (status === 401) return { kind: 'unauthorized', message: `登录状态已失效，无法加载${subject}` };
  if (status === 403) return { kind: 'forbidden', message: `没有权限查看${subject}` };
  if (status >= 500) return { kind: 'server', message: `${subject}服务暂时不可用，请稍后重试` };
  if (status === 0 || status === 408) return { kind: 'network', message: `${subject}加载失败，请检查网络后重试` };
  const message = error instanceof Error && error.message ? error.message : `${subject}加载失败，请重试`;
  return { kind: 'unknown', message };
}

/**
 * A failed refresh never replaces already rendered records with an empty list.
 */
export async function loadKeepingPrevious<T>(
  previous: T,
  loader: () => Promise<T>,
): Promise<{ data: T; error: LoadFailure | null }> {
  try {
    return { data: await loader(), error: null };
  } catch (error) {
    return { data: previous, error: describeLoadFailure(error, '数据') };
  }
}
