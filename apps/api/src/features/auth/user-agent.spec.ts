import { describe, expect, it } from 'vitest';

import { describeUserAgent, truncateUserAgent } from './user-agent.js';

describe('describeUserAgent', () => {
  it('identifies a Chromium browser on Linux', () => {
    expect(
      describeUserAgent(
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      ),
    ).toBe('Google Chrome 131 on Linux');
  });

  describe('truncateUserAgent', () => {
    it('respects the database length constraint without splitting Unicode characters', () => {
      const userAgent = `${'a'.repeat(511)}😀tail`;

      expect(truncateUserAgent(userAgent)).toBe(`${'a'.repeat(511)}😀`);
      expect(Array.from(truncateUserAgent(userAgent) ?? '')).toHaveLength(512);
    });

    it('preserves null and empty values', () => {
      expect(truncateUserAgent(null)).toBeNull();
      expect(truncateUserAgent('')).toBeNull();
    });
  });

  it('identifies Edge before its Chromium engine', () => {
    expect(
      describeUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
      ),
    ).toBe('Microsoft Edge 131 on Windows 10/11');
  });

  it('returns null when the user-agent is absent or unrecognized', () => {
    expect(describeUserAgent(null)).toBeNull();
    expect(describeUserAgent('some unknown client')).toBeNull();
  });
});
