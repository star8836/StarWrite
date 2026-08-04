import { describe, expect, it } from 'vitest';
import { hasOfflineConflict, offlineDraftKey } from './offline-drafts';

describe('offline writing queue', () => {
  it('isolates local drafts by account', () => {
    expect(offlineDraftKey(1, 'new', 0)).not.toBe(offlineDraftKey(2, 'new', 0));
  });

  it('detects concurrent local and cloud edits', () => {
    expect(hasOfflineConflict(
      '2026-01-01T00:00:00', '2026-01-02T00:00:00',
      { title: 'local', content: 'local body' },
      { title: 'cloud', content: 'cloud body' },
    )).toBe(true);
  });

  it('does not report a conflict when the cloud revision is unchanged', () => {
    expect(hasOfflineConflict(
      '2026-01-01T00:00:00', '2026-01-01T00:00:00',
      { title: 'local', content: 'body' },
      { title: 'cloud', content: 'other' },
    )).toBe(false);
  });
});
