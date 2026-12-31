// @vitest-environment jsdom

import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const useAuth = vi.hoisted(() => vi.fn(() => ({ isSignedIn: true })));

vi.mock('@clerk/clerk-react', () => ({
  ClerkProvider: ({ children }: { children: unknown }) => children,
  SignedIn: ({ children }: { children: unknown }) => children,
  SignedOut: () => null,
  RedirectToSignIn: () => null,
  AuthenticateWithRedirectCallback: () => null,
  useAuth,
}));
vi.mock('./config', () => ({
  loadConfig: async () => ({ clerkPublishableKey: 'pk_test_x' }),
}));
vi.mock('./pages/Login', () => ({ Login: () => null, Register: () => null }));
vi.mock('./pages/Setup', () => ({ default: () => null }));
vi.mock('./pages/Dashboard', () => ({ default: () => null }));
vi.mock('./pages/SharePage', () => ({ default: () => null }));

import App from './App';

// Opens the portal at `page`, signed in, with a redirect_url. Returns where
// the browser is sent, or null when it stays.
async function sentTo(page: string, redirectUrl: string): Promise<string | null> {
  const { protocol, hostname, origin, pathname } = new URL(page);
  const search = `?redirect_url=${encodeURIComponent(redirectUrl)}`;
  const location = { protocol, hostname, origin, pathname, search, hash: '', href: page };
  vi.stubGlobal('location', location);
  await act(async () => {
    render(<App />);
  });
  expect(useAuth).toHaveBeenCalled();
  return location.href === page ? null : location.href;
}

describe('redirect after sign-in', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it.each([
    // The hosted site: every address it allowed before, and its own.
    ['https://mixcraft.app/', 'https://clerk.mixcraft.app/oauth/authorize?client_id=x'],
    ['https://mixcraft.app/', 'https://api.mixcraft.app/x'],
    ['https://mixcraft.app/', 'https://mcp.mixcraft.app/mcp'],
    ['https://mixcraft.app/', 'https://mixcraft.app/setup'],
    ['https://mixcraft.app/', 'https://saving-tuna-47.clerk.accounts.dev/oauth/authorize'],
    // Someone else's install.
    ['https://example.org/', 'https://example.org/setup'],
    ['https://example.org/', 'https://clerk.example.org/oauth/authorize'],
    // Local development.
    ['http://localhost:5173/', 'http://localhost:5173/setup'],
    ['http://localhost:5173/', 'https://saving-tuna-47.clerk.accounts.dev/oauth/authorize'],
  ])('from %s goes to %s', async (page, redirectUrl) => {
    expect(await sentTo(page, redirectUrl)).toBe(redirectUrl);
  });

  it.each([
    ['https://example.org/', 'https://notexample.org/'],
    ['https://example.org/', 'https://example.org.evil.test/'],
    ['https://example.org/', 'https://clerk.mixcraft.app/oauth/authorize'],
    ['https://mixcraft.app/', 'https://notmixcraft.app/'],
    ['https://mixcraft.app/', 'http://mixcraft.app/'],
    ['https://mixcraft.app/', 'javascript:alert(1)'],
    ['https://mixcraft.app/', 'javascript://mixcraft.app/%0aalert(1)'],
    ['https://mixcraft.app/', 'javascript://x.mixcraft.app/%0aalert(1)'],
    ['https://mixcraft.app/', '/setup'],
  ])('from %s does not go to %s', async (page, redirectUrl) => {
    expect(await sentTo(page, redirectUrl)).toBeNull();
  });
});
