import { afterEach, expect, it, vi } from 'vitest';
import { loadConfig } from './config';

afterEach(() => {
  vi.unstubAllGlobals();
});

// Without this, a returning browser can pair a new page with the config.json
// it cached before the deploy, which lacks any setting added since.
it('checks for a newer config.json instead of trusting the browser cache', async () => {
  const fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }));
  vi.stubGlobal('fetch', fetch);
  await loadConfig();
  expect(fetch).toHaveBeenCalledWith('/config.json', { cache: 'no-cache' });
});
