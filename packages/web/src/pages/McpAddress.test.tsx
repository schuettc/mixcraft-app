// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

const state = vi.hoisted(() => ({
  config: {} as { mcpUrl?: string },
  connected: false,
}));

vi.mock('../components/Header', () => ({ default: () => null }));
vi.mock('../hooks/useAppConfig', () => ({ useAppConfig: () => state.config }));
vi.mock('../hooks/useAppleMusic', () => ({
  useAppleMusic: () => ({ isAuthorized: state.connected, isLoading: false, error: null }),
}));
vi.mock('../hooks/useServices', () => ({
  useServices: () => ({ services: { spotify: { connected: false } }, isLoading: false, error: null }),
}));
vi.mock('../hooks/useServiceSync', () => ({ useServiceSync: () => ({ syncFailures: [] }) }));
vi.mock('../hooks/useSpotifyConnect', () => ({ useSpotifyConnect: () => ({}) }));
vi.mock('../hooks/useApiKeys', () => ({
  useApiKeys: () => ({
    keys: state.connected ? [{ keyHash: 'h', prefix: 'mx_1', createdAt: '2026-01-01T00:00:00Z' }] : [],
    isLoading: false,
    error: null,
  }),
}));
vi.mock('../hooks/useSharedPlaylists', () => ({
  useSharedPlaylists: () => ({ shares: [], isLoading: false, error: null }),
}));

import Dashboard from './Dashboard';
import Setup from './Setup';

const writeText = vi.fn();

function renderPage(name: string) {
  // Setup shows until a service is connected; Dashboard shows after.
  state.connected = name === 'Dashboard';
  render(<MemoryRouter>{name === 'Dashboard' ? <Dashboard /> : <Setup />}</MemoryRouter>);
  const row = screen.getByText('Remote MCP server URL').parentElement!;
  return {
    shown: row.querySelector('code')!.textContent,
    copy: row.querySelector('button')!,
  };
}

describe.each(['Setup', 'Dashboard'])('MCP address on %s', (name) => {
  beforeEach(() => {
    writeText.mockClear();
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  });
  afterEach(cleanup);

  it.each(['https://mcp.mixcraft.app/mcp', 'https://mcp.example.org/mcp'])(
    'shows and copies %s from config.json',
    (mcpUrl) => {
      state.config = { mcpUrl };
      const { shown, copy } = renderPage(name);
      expect(shown).toBe(mcpUrl);
      fireEvent.click(copy);
      expect(writeText).toHaveBeenCalledWith(mcpUrl);
    },
  );

  // During a deploy a browser can get the new page with the old config.json.
  it('still renders, with nothing to copy, when config.json has no mcpUrl', () => {
    state.config = {};
    const { shown, copy } = renderPage(name);
    expect(shown).toBe('');
    expect(copy.disabled).toBe(true);
  });
});
