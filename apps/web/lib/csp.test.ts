import { expect, it } from 'vitest';
import { contentPolicy } from './csp';

it('video serverə qoşulmağa icazə var, başqa ünvana yoxdur', () => {
  const policy = contentPolicy('wss://video.sehne.az/');
  expect(policy).toContain("connect-src 'self' data: blob: wss://video.sehne.az https://video.sehne.az;");
  expect(policy).toContain("frame-ancestors 'none'");
  expect(policy).not.toMatch(/ \*|unsafe-eval'(?<!wasm-unsafe-eval')/);
  expect(contentPolicy('wss://sehne.livekit.cloud')).toContain('https://*.livekit.cloud');
  expect(contentPolicy()).toContain("connect-src 'self' data: blob:;");
});
