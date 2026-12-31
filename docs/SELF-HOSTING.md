# Self-Hosting MixCraft

The hosted [mixcraft.app](https://mixcraft.app) deploy supports Apple Music
only. Spotify's developer program restricts apps to an allowlist that cannot
be expanded for general public distribution, so we cannot offer Spotify in
the hosted product. If you want Spotify (for yourself and a few friends), or
you simply want to run the entire stack on your own AWS account, this guide
walks through it.

## What you get with self-hosting

- The same MCP server, portal, and CLI as `mixcraft.app`
- Optional Spotify integration — gated behind a single CDK context flag
  (`-c enableSpotify=true`)
- Your own custom domain (the stack assumes you have a Route 53 hosted zone
  for it)
- Your own Clerk tenant for authentication
- Full control of monitoring and secrets

## Prerequisites

- AWS account with `cdk bootstrap` already run
- A domain in Route 53 (e.g. `your.domain`), and the ID of its hosted zone.
  Find the ID in the Route 53 console under **Hosted zones**, or with
  `aws route53 list-hosted-zones-by-name --dns-name your.domain`. Use the part
  after `/hostedzone/`, such as `Z0123456789ABCDEFGHIJ`. The command lists
  zones starting from that name, so check that `Name` is your domain.
- Node 20+, pnpm 9+
- A Clerk account (`https://clerk.com`) and a tenant configured for your domain — Step 2 lists the parameters you need to seed
- Optional, only if you want Spotify: a Spotify dev app (see below)

## Step 1: Spotify dev app (optional, only if enabling Spotify)

1. Register an app at <https://developer.spotify.com/dashboard>.
2. Add the redirect URI for your portal API:
   `https://api.<your-domain>/api/spotify/callback`.
3. Add the users you want to grant access to under **Users and Access**.
   Spotify caps non-extended-quota apps at 25 users; users not on this
   allowlist will get a 403 from Spotify when they try to authorize.
4. Note the **Client ID** and **Client Secret** — you'll seed them into AWS SSM Parameter Store next.

## Step 2: Seed secrets in SSM Parameter Store

The stack reads its secrets from SSM Parameter Store `SecureString` parameters at `/mixcraft/<env>/<name>`, where `<env>` is the environment you pass via `-c environment=<env>`. The environment is required: `cdk synth` and `cdk deploy` fail without it. The CDK only references the parameters by name; it does not create them, so seed them before you deploy:

| Parameter name | Required when | Contents |
| --- | --- | --- |
| `/mixcraft/<env>/apple-team-id` | always | Apple Developer Team ID |
| `/mixcraft/<env>/apple-key-id` | always | Apple MusicKit Key ID |
| `/mixcraft/<env>/apple-private-key` | always | Apple MusicKit `.p8` contents |
| `/mixcraft/<env>/clerk-secret-key` | always | Clerk backend secret key |
| `/mixcraft/<env>/clerk-webhook-secret` | always | Clerk webhook signing secret |
| `/mixcraft/<env>/spotify-client-id` | only with `enableSpotify=true` | Spotify Client ID |
| `/mixcraft/<env>/spotify-client-secret` | only with `enableSpotify=true` | Spotify Client Secret |

`scripts/upload-secrets.ts` writes each value you pass as a `SecureString` parameter at these paths (`PutParameter` with `Overwrite`, so rerunning it updates a value). The Spotify flags are optional; add `--dry-run` to preview the names without writing:

```bash
AWS_PROFILE=<your-profile> npx tsx scripts/upload-secrets.ts \
  --env dev --region us-east-1 \
  --apple-team-id TEAMID \
  --apple-key-id KEYID \
  --apple-private-key-file ./AuthKey.p8 \
  --clerk-secret-key sk_live_... \
  --clerk-webhook-secret whsec_... \
  --spotify-client-id ... \
  --spotify-client-secret ...
```

Parameters are encrypted with the account's default `aws/ssm` KMS key; the stack grants its Lambdas `kms:Decrypt` through Parameter Store only. If you deploy without `enableSpotify=true`, the Spotify parameters are never looked up and don't need to exist.

## Step 3: Build the workspace

```bash
pnpm install
pnpm -r build
```

## Step 4: Deploy

Pass your domain and its hosted zone ID together. `packages/infra/cdk.json`
holds the ones for `mixcraft.app`, so the stack stops if you pass your own
domain without its zone ID. If you edit `cdk.json` instead of passing them each
time, change both: nothing checks that pair for you.

### Apple Music only (matches hosted mixcraft.app)

```bash
cd packages/infra
AWS_PROFILE=<your-profile> npx cdk deploy --all \
  -c environment=dev \
  -c domainName=your.domain \
  -c hostedZoneId=<your-hosted-zone-id> \
  -c clerkPublishableKey=pk_live_...
```

### With Spotify enabled

```bash
cd packages/infra
AWS_PROFILE=<your-profile> npx cdk deploy --all \
  -c environment=dev \
  -c domainName=your.domain \
  -c hostedZoneId=<your-hosted-zone-id> \
  -c clerkPublishableKey=pk_live_... \
  -c enableSpotify=true
```

The `-c enableSpotify=true` flag toggles three things in one go:

- The MCP server Lambda registers the Spotify adapter at request time, so
  Spotify tools appear in the MCP tool list.
- The portal API Lambda accepts `/api/spotify/auth-url` and
  `/api/spotify/callback`, and the `connect/disconnect/status` endpoints
  accept `provider: spotify`.
- The portal's runtime `config.json` (baked into S3 at deploy) carries
  `enableSpotify: true`, so the React app shows the **Connect Spotify**
  card.

## Step 5: Smoke test

After deploy:

- Visit `https://your.domain/setup` — Apple Music card always appears;
  Spotify card appears only if you deployed with `enableSpotify=true`.
- `curl https://api.your.domain/api/spotify/auth-url` —
  - 401 if Spotify is enabled (auth required)
  - 404 if Spotify is disabled
- Hit your MCP server with a connected user and confirm the tool list
  matches what you expect.

## Switching the flag later

Spotify is a deploy-time flag, not a runtime toggle — flipping it requires
another `cdk deploy`. If you turn Spotify off after users have already
connected, their stored tokens stay encrypted in DynamoDB. The portal will
hide the Spotify UI and the MCP server will not expose Spotify tools, but
nothing is destructively changed; flipping back on re-activates everything.

## Operations: MCP auth alarms

Two alarms watch MCP sign-in, and they point at different culprits:

- `mixcraft-<env>-mcp-auth-failures` counts only real credential rejections (Clerk 401/403). When it fires, suspect clients: a token-validation regression or a broad expired-token storm.
- `mixcraft-<env>-mcp-upstream-auth` counts Clerk being unreachable (429, 5xx, network errors). The MCP server returns 503 with `Retry-After: 30` for these, so clients keep their tokens. When it fires, suspect Clerk.

## Caveats

- **Two steps on the setup page still belong to mixcraft.app.** The OAuth
  Client ID it shows is the hosted site's, so use the ID of an OAuth
  application in your own Clerk tenant instead. The steps for Claude Code and
  Claude Desktop run the `mixcraft-app` command, which always connects to
  `mcp.mixcraft.app`: don't use them with your own install, because they would
  send your API key there. Connect Claude with your own MCP address instead.
- **Spotify allowlist is hard-capped.** If you outgrow your dev app's user
  cap, you'd need to apply for Spotify's extended quota mode. Approval is
  not guaranteed and is the entire reason hosted `mixcraft.app` is
  Apple-only.
- **Clerk OAuth callback URLs.** When you change domains or add Spotify,
  update the redirect/origin lists in your Clerk dashboard.
- **You own the secrets.** Rotation, audit, and access policies are on you. The CDK only references the Parameter Store parameters by name — it does not create them.
