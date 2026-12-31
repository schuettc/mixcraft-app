export interface AppConfig {
  portalApiUrl: string;
  clerkPublishableKey: string;
  // The address people give Claude. Missing for a moment during a deploy, when
  // a browser can get this page with the config.json from before it.
  mcpUrl?: string;
  // Whether this deployment exposes Spotify integration. Spotify's developer
  // program restricts apps to an allowlist that cannot be expanded for
  // public distribution, so the hosted mixcraft.app deploy ships with this
  // off. Self-hosted forks set CDK context `enableSpotify=true` to enable.
  enableSpotify: boolean;
}

let configPromise: Promise<AppConfig> | null = null;

export function loadConfig(): Promise<AppConfig> {
  if (!configPromise) {
    // no-cache asks the server for a newer copy, so a new page isn't paired
    // with a config.json the browser kept from an earlier deploy.
    configPromise = fetch('/config.json', { cache: 'no-cache' }).then((res) => {
      if (!res.ok) throw new Error('Failed to load config.json');
      return res.json() as Promise<AppConfig>;
    });
  }
  return configPromise;
}
