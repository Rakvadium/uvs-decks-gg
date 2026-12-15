# Remote MCP Server, OAuth 2.1 & Pro Billing

Public, stateless Streamable HTTP MCP server for `tcgdecks.gg` allowing AI clients (Claude Code, Codex, Claude Desktop, MCP Inspector) to act as an authenticated headless client with Free read-only access and Stripe Pro write access.

## Architecture

- **MCP Transport:** `POST /api/mcp` ([`src/app/api/mcp/route.ts`](../../src/app/api/mcp/route.ts)) uses `@modelcontextprotocol/sdk`'s `WebStandardStreamableHTTPServerTransport` in stateless mode (`sessionIdGenerator: undefined`, `enableJsonResponse: true`) for Vercel serverless compatibility.
- **OAuth 2.1 + PKCE (`S256`) + DCR:**
  - Discovery: `GET /.well-known/oauth-protected-resource`, `GET /.well-known/oauth-protected-resource/api/mcp`, `GET /.well-known/oauth-authorization-server`
  - Registration: `POST /api/oauth/register` (RFC 7591)
  - Consent UI: `GET /oauth/authorize` ([`src/app/oauth/authorize/`](../../src/app/oauth/authorize/authorize-client.tsx)) — stays on the apex host (`tcgdecks.gg`) via [`src/lib/routing/route-request.ts`](../../src/lib/routing/route-request.ts)
  - Token & Revocation: `POST /api/oauth/token` (`authorization_code` + rotating `refresh_token`), `POST /api/oauth/revoke` (RFC 7009)
  - All authorization codes, access tokens, refresh tokens, and client secrets are stored as SHA-256 hashes in Convex (`oauthClients`, `oauthAuthCodes`, `oauthTokens`).
- **Convex Identity Bridge:** [`convex/auth.ts`](../../convex/auth.ts) registers a server-only `ConvexCredentials` provider (`mcp-bridge`) gated by `MCP_INTERNAL_SECRET`. After `/api/mcp` verifies the OAuth Bearer token and live entitlement, it mints a short-lived `@convex-dev/auth` JWT (cached in memory for 5 minutes) and calls existing public Convex functions as that user. Zero permission logic is duplicated, and admin functions are never registered.
- **Billing & Entitlements:** [`convex/lib/billingEntitlements.ts`](../../convex/lib/billingEntitlements.ts), [`convex/billing.ts`](../../convex/billing.ts), [`convex/billingHttp.ts`](../../convex/billingHttp.ts), and `/api/billing/*` sync Stripe subscriptions into `subscriptions` and evaluate Free vs Pro access live on every MCP call.
- **Card Catalog Search:** [`src/lib/mcp/catalog-cache.ts`](../../src/lib/mcp/catalog-cache.ts) caches the static R2 catalog (`cardDataVersion.catalogUrl`) per warm serverless instance keyed by `version`, running [`src/lib/search-syntax.ts`](../../src/lib/search-syntax.ts) + structured UVS/Cyberpunk filters with automatic fallback to Convex queries when no static catalog URL is present.
- **Missing-Feature Routing (`feature_request`):** [`convex/mcpFeatureRequests.ts`](../../convex/mcpFeatureRequests.ts) stores requests in `mcpFeatureRequests` (rate-limited to 5/day per user) and schedules `deliverToGrokBot` to notify via `GROK_BOT_WEBHOOK_URL` (optional signed JSON) or Resend email (`GROK_BOT_FEATURE_REQUEST_EMAIL` + `AUTH_RESEND_KEY`), sanitizing headers and delimiting untrusted user input.

## Freemium Tier Boundary (43 Tools + 6 Resources)

Every tool is registered through `registerGatedTool` ([`src/lib/mcp/types.ts`](../../src/lib/mcp/types.ts)) with an explicit `tier: "free" | "pro"`, OAuth scope (`mcp:read` vs `mcp:write`), and per-user rate limit ([`convex/rateLimit.ts`](../../convex/rateLimit.ts): 60 reads/min, 20 writes/min, 5 feature requests/day).

- **Free Tier (Authenticated Read-Only + Feedback — 24 tools):**
  - Account: `get_me`
  - Catalog: `search_cards`, `get_card`, `get_cards` *(batch lookup up to 80 by IDs/names with direct public `imageUrl`)*, `list_characters`, `list_sets`, `list_formats`
  - Decks: `list_decks` (`mine`, `teams`, `public`, `tournament`, `user`), `get_deck` (hydrated cards + legality + curves + social stats), `preview_deck` (single-view visual preview for proposed/draft decks up to 100 unique cards with quantities & sections), `export_deck`
  - Collection: `get_collection`
  - Teams: `list_my_teams`, `get_team_hub`, `list_team_announcements`, `list_team_events`, `list_team_chat`
  - Community & Social: `get_user_profile`, `list_liked_decks`, `list_tier_lists`, `get_community_rankings`, `get_community_media`
  - Feedback: `feature_request`, `submit_feedback`
- **Pro Tier (Stripe Active/Trialing or Admin Override — 19 tools):**
  - Account & Live Theming: `update_profile`, `set_appearance`, `set_active_deck`
  - Decks: `create_deck`, `update_deck`, `edit_deck_cards`, `duplicate_deck`, `delete_deck`, `manage_deck_shares`, `import_deck`
  - Collection: `update_collection`
  - Teams: `manage_team`, `manage_team_invites`, `manage_team_announcement`, `manage_team_event`, `send_team_chat_message`, `manage_team_chat_message`
  - Community & Social: `social_actions`, `manage_tier_list`
- **MCP Resources ([`src/lib/mcp/resources.ts`](../../src/lib/mcp/resources.ts)):**
  - Data: `tcgdecks://games`, `tcgdecks://search-syntax`, `tcgdecks://appearance-options`, `tcgdecks://deck/{game}/{deckId}`
  - MCP Apps UI Views ([`src/lib/mcp/ui/apps.ts`](../../src/lib/mcp/ui/apps.ts), `text/html;profile=mcp-app`, allowlisting R2 card art in `_meta.ui.csp.resourceDomains`):
    - `ui://tcgdecks/card-gallery.html` — linked from `get_cards`, `get_card`, and `get_collection` (`search_cards` and `list_characters` remain silent research tools so browsing doesn't open extra galleries)
    - `ui://tcgdecks/deck-viewer.html` — linked from `get_deck` and `preview_deck`

When a Free user calls a Pro tool, the server returns `PRO_SUBSCRIPTION_REQUIRED` with `upgradeUrl` pointing to `/billing` and instructs the client not to file a `feature_request`.

## Environment Variables (Names Only)

| Variable | Where | Purpose |
| --- | --- | --- |
| `MCP_INTERNAL_SECRET` | Next.js (Vercel / `.env.local`) **and** Convex | Shared secret for `/mcp-internal/*` HTTP actions and the `mcp-bridge` auth provider |
| `STRIPE_SECRET_KEY` | Next.js (Vercel / `.env.local`) | Stripe API key for `/api/billing/checkout` and `/api/billing/portal` |
| `STRIPE_PRO_PRICE_ID` | Next.js (Vercel / `.env.local`) | Recurring Stripe Price ID for the Pro subscription |
| `STRIPE_WEBHOOK_SECRET` | Convex | Signing secret verifying `POST <CONVEX_SITE_URL>/billing/stripe-webhook` |
| `GROK_BOT_FEATURE_REQUEST_EMAIL` | Convex | Destination email for `feature_request` notifications via Resend |
| `AUTH_RESEND_KEY` | Convex | Existing Resend API key (sends from `no-reply@uvsdecks.gg`) |
| `GROK_BOT_WEBHOOK_URL` | Convex *(optional)* | If set, takes priority over email and receives JSON feature requests |
| `GROK_BOT_WEBHOOK_SECRET` | Convex *(optional)* | If set with `GROK_BOT_WEBHOOK_URL`, adds `X-TCGDecks-Signature: sha256=...` |

## Stripe Webhook Setup

Point a Stripe webhook endpoint to `<CONVEX_SITE_URL>/billing/stripe-webhook` subscribed to:
- `checkout.session.completed`
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`
- `invoice.payment_failed`

## Connecting MCP Clients

- **Claude Code:**
  ```bash
  claude mcp add --transport http tcgdecks https://tcgdecks.gg/api/mcp
  ```
- **Local dev (apex host):**
  ```bash
  claude mcp add --transport http tcgdecks-local http://tcgdecks.localhost:8090/api/mcp
  ```

Users can manage subscriptions, view active OAuth connections, and revoke clients at `/billing` (admins also see a local Free/Pro override control on `/billing`).
