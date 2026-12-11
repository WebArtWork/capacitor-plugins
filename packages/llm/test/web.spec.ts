import { describe, expect, it } from 'vitest';

import { statusOf } from '../src/web';

describe('statusOf', () => {
  it('maps Chrome availability, old names included', () => {
    expect(statusOf('available')).toBe('available');
    expect(statusOf('readily')).toBe('available');
    expect(statusOf('downloadable')).toBe('downloadable');
    expect(statusOf('after-download')).toBe('downloadable');
    expect(statusOf('downloading')).toBe('downloading');
    expect(statusOf('no')).toBe('unavailable');
  });
});
