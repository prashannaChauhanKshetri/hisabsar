import { describe, expect, it } from 'vitest';

import { isTikTokUrl } from './tiktok';

describe('TikTok links', () => {
  it('takes links on TikTok’s own site, over https', () => {
    expect(isTikTokUrl('https://www.tiktok.com/@femina')).toBe(true);
    expect(isTikTokUrl(' https://vm.tiktok.com/ZS1/ ')).toBe(true);
    expect(isTikTokUrl('https://tiktok.com/@femina/video/1')).toBe(true);
  });

  it('refuses anything else', () => {
    expect(isTikTokUrl('http://www.tiktok.com/@femina')).toBe(false);
    expect(isTikTokUrl('https://www.tiktok.com.evil.test/@femina')).toBe(false);
    expect(isTikTokUrl('https://instagram.com/femina')).toBe(false);
    expect(isTikTokUrl('tiktok.com/@femina')).toBe(false);
    expect(isTikTokUrl('')).toBe(false);
  });
});
