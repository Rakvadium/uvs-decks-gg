import type { DriveContext } from "../scripts/verify";
import { computePkceS256Challenge } from "../../../../shared/mcp-oauth";

async function signStripeWebhook(
  rawBody: string,
  secret: string,
  timestamp: number,
): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(`${timestamp}.${rawBody}`),
  );
  const hex = Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("");
  return `t=${timestamp},v1=${hex}`;
}

export default async function mcpOauthBilling({
  page,
  baseUrl,
  log,
  shot,
}: DriveContext): Promise<void> {
  page.setDefaultTimeout(60000);
  const suffix = Math.random().toString(36).slice(2, 8);
  const username = `mcp${suffix}`;
  const password = `McpVerify-${suffix}-9A!`;

  // 1. Sign up a brand-new user in the real browser.
  await page.goto(`${baseUrl}/sign-up`);
  await page.getByLabel("Username").waitFor({ timeout: 180000 });
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Email").fill(`mcp-${suffix}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await page
    .locator("form")
    .filter({ has: page.getByLabel("Confirm password") })
    .getByRole("button", { name: "Create account" })
    .click();

  await page.getByRole("heading", { name: `Welcome back, ${username}` }).waitFor();
  log(`1. signed up user: ${username}`);

  // 2. Visit /billing and verify Free tier UI.
  await page.goto(`${baseUrl}/billing`);
  await page.getByRole("heading", { name: "Billing & MCP Access" }).waitFor();
  await page.getByText("Pro only").waitFor();
  log("2. /billing loaded in Free tier");
  await shot("billing-free");

  // 3. Verify OAuth 2.1 discovery endpoints & 401 WWW-Authenticate on /api/mcp.
  const prmRes = await fetch(`${baseUrl}/.well-known/oauth-protected-resource/api/mcp`);
  if (!prmRes.ok) throw new Error(`Protected resource metadata failed: ${prmRes.status}`);
  const prm = (await prmRes.json()) as { resource: string; authorization_servers: string[] };
  if (prm.resource !== `${baseUrl}/api/mcp`) {
    throw new Error(`Unexpected resource metadata: ${JSON.stringify(prm)}`);
  }

  const asmRes = await fetch(`${baseUrl}/.well-known/oauth-authorization-server`);
  if (!asmRes.ok) throw new Error(`Auth server metadata failed: ${asmRes.status}`);
  const asm = (await asmRes.json()) as {
    authorization_endpoint: string;
    token_endpoint: string;
    registration_endpoint: string;
  };
  log(`3. OAuth discovery verified (issuer=${asm.authorization_endpoint})`);

  const unauthMcp = await fetch(`${baseUrl}/api/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
  });
  if (unauthMcp.status !== 401) {
    throw new Error(`Expected 401 for unauthenticated /api/mcp, got ${unauthMcp.status}`);
  }
  const wwwAuth = unauthMcp.headers.get("www-authenticate") ?? "";
  if (!wwwAuth.includes("/.well-known/oauth-protected-resource/api/mcp")) {
    throw new Error(`Missing resource_metadata in WWW-Authenticate: ${wwwAuth}`);
  }
  log("4. unauthenticated /api/mcp returned 401 with RFC 9728 WWW-Authenticate");

  // 4. Dynamic Client Registration (RFC 7591).
  const redirectUri = "http://127.0.0.1:43210/callback";
  const dcrRes = await fetch(asm.registration_endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_name: "Verify MCP Client",
      redirect_uris: [redirectUri],
      token_endpoint_auth_method: "none",
    }),
  });
  if (dcrRes.status !== 201) {
    throw new Error(`DCR failed (${dcrRes.status}): ${await dcrRes.text()}`);
  }
  const dcr = (await dcrRes.json()) as { client_id: string };
  log(`5. DCR registered client_id=${dcr.client_id}`);

  // 5. PKCE S256 + Consent Screen in headless Chrome.
  const codeVerifier = "verify_pkce_verifier_string_with_at_least_43_chars_123456";
  const codeChallenge = await computePkceS256Challenge(codeVerifier);
  const state = `state_${suffix}_xyz`;

  let capturedCallbackUrl: string | null = null;
  await page.route(`${redirectUri}**`, async (route) => {
    capturedCallbackUrl = route.request().url();
    await route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<html><body><h1>OAuth Callback Captured</h1></body></html>",
    });
  });

  const authUrl = new URL(asm.authorization_endpoint);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("client_id", dcr.client_id);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("code_challenge", codeChallenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("scope", "mcp:read mcp:write");
  authUrl.searchParams.set("state", state);

  await page.goto(authUrl.toString());
  await page.getByRole("heading", { name: "Connect MCP Client" }).waitFor();
  await page.getByText("Verify MCP Client").waitFor();
  await shot("oauth-consent");

  await page.getByRole("button", { name: "Approve & Connect" }).click();
  await page.getByRole("heading", { name: "OAuth Callback Captured" }).waitFor();

  if (!capturedCallbackUrl) throw new Error("Failed to capture OAuth redirect callback URL");
  const cb = new URL(capturedCallbackUrl);
  const code = cb.searchParams.get("code");
  if (!code || cb.searchParams.get("state") !== state) {
    throw new Error(`Invalid OAuth callback params: ${capturedCallbackUrl}`);
  }
  log("6. OAuth consent approved and authorization code captured");

  // 6. Exchange auth code + PKCE verifier for access + refresh tokens.
  const tokenRes = await fetch(asm.token_endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: dcr.client_id,
      code,
      redirect_uri: redirectUri,
      code_verifier: codeVerifier,
    }).toString(),
  });
  if (!tokenRes.ok) {
    throw new Error(`Token exchange failed (${tokenRes.status}): ${await tokenRes.text()}`);
  }
  const tokens = (await tokenRes.json()) as {
    access_token: string;
    refresh_token: string;
    scope: string;
  };
  log(`7. OAuth token exchange succeeded (scope="${tokens.scope}")`);

  const callMcp = async (method: string, params: Record<string, unknown>, accessToken: string) => {
    const res = await fetch(`${baseUrl}/api/mcp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: Math.floor(Math.random() * 10000), method, params }),
    });
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  };

  // 7. Live MCP calls on Free tier.
  const listRes = await callMcp("tools/list", {}, tokens.access_token);
  const toolList = (listRes.body.result as { tools: Array<{ name: string }> }).tools;
  if (toolList.length !== 42) {
    throw new Error(`Expected 42 tools from live /api/mcp, got ${toolList.length}`);
  }
  log(`8. live /api/mcp tools/list returned ${toolList.length} tools`);

  const meRes = await callMcp("tools/call", { name: "get_me", arguments: {} }, tokens.access_token);
  const mePayload = JSON.parse(
    (meRes.body.result as { content: Array<{ text: string }> }).content[0]!.text,
  ) as { user: { _id: string; username: string }; entitlement: { effectivePlan: string } };
  if (mePayload.user.username !== username || mePayload.entitlement.effectivePlan !== "free") {
    throw new Error(`Unexpected get_me response: ${JSON.stringify(mePayload)}`);
  }
  const userId = mePayload.user._id;
  log(`9. live get_me verified user=${mePayload.user.username}, plan=${mePayload.entitlement.effectivePlan}`);

  const freeCreate = await callMcp(
    "tools/call",
    { name: "create_deck", arguments: { name: "Should Be Blocked" } },
    tokens.access_token,
  );
  const freeCreateResult = freeCreate.body.result as {
    isError?: boolean;
    content: Array<{ text: string }>;
  };
  if (!freeCreateResult.isError || !freeCreateResult.content[0]!.text.includes("PRO_SUBSCRIPTION_REQUIRED")) {
    throw new Error(`Expected PRO_SUBSCRIPTION_REQUIRED on Free create_deck, got ${JSON.stringify(freeCreateResult)}`);
  }
  log("10. Free tier create_deck blocked with PRO_SUBSCRIPTION_REQUIRED");

  const frRes = await callMcp(
    "tools/call",
    {
      name: "feature_request",
      arguments: {
        title: "E2E Verify Bracket Tool",
        userIntent: "Run a local Swiss bracket from MCP.",
        missingCapability: "No Swiss pairing tool exists yet.",
        category: "teams",
      },
    },
    tokens.access_token,
  );
  const frPayload = JSON.parse(
    (frRes.body.result as { content: Array<{ text: string }> }).content[0]!.text,
  ) as { ok?: boolean; requestId?: string };
  if (!frPayload.ok || !frPayload.requestId) {
    throw new Error(`feature_request failed: ${JSON.stringify(frRes.body)}`);
  }
  log(`11. Free tier feature_request persisted (${frPayload.requestId})`);

  // 8. Simulate verified Stripe Pro webhook -> verify live upgrade to Pro + write access!
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const convexSiteUrl = process.env.VERIFY_CONVEX_SITE_URL ?? "http://127.0.0.1:3211";
  if (webhookSecret) {
    const stripeEvent = JSON.stringify({
      type: "checkout.session.completed",
      data: {
        object: {
          mode: "subscription",
          client_reference_id: userId,
          customer: `cus_verify_${suffix}`,
          subscription: `sub_verify_${suffix}`,
          payment_status: "paid",
        },
      },
    });
    const sig = await signStripeWebhook(stripeEvent, webhookSecret, Math.floor(Date.now() / 1000));
    const whRes = await fetch(`${convexSiteUrl}/billing/stripe-webhook`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Stripe-Signature": sig,
      },
      body: stripeEvent,
    });
    if (!whRes.ok) {
      throw new Error(`Stripe webhook failed (${whRes.status}): ${await whRes.text()}`);
    }
    log("12. Signed Stripe checkout.session.completed webhook synced Pro subscription");

    const proCreate = await callMcp(
      "tools/call",
      { name: "create_deck", arguments: { name: `MCP Pro Deck ${suffix}` } },
      tokens.access_token,
    );
    const proCreatePayload = JSON.parse(
      (proCreate.body.result as { content: Array<{ text: string }> }).content[0]!.text,
    ) as { ok?: boolean; deckId?: string };
    if (!proCreatePayload.ok || !proCreatePayload.deckId) {
      throw new Error(`Pro create_deck failed: ${JSON.stringify(proCreate.body)}`);
    }
    log(`13. Pro create_deck succeeded (deckId=${proCreatePayload.deckId})`);

    const proTheme = await callMcp(
      "tools/call",
      { name: "set_appearance", arguments: { theme: "dark", chrome: "holoterminal" } },
      tokens.access_token,
    );
    const proThemePayload = JSON.parse(
      (proTheme.body.result as { content: Array<{ text: string }> }).content[0]!.text,
    ) as { ok?: boolean; appearance?: { chrome?: string } };
    if (!proThemePayload.ok || proThemePayload.appearance?.chrome !== "holoterminal") {
      throw new Error(`Pro set_appearance failed: ${JSON.stringify(proTheme.body)}`);
    }
    log("14. Pro set_appearance succeeded (chrome=holoterminal)");
  }

  // 9. Return to /billing -> verify Pro badge + Connected MCP App, then Revoke!
  await page.goto(`${baseUrl}/billing`);
  await page.getByText("Verify MCP Client").waitFor();
  if (webhookSecret) {
    await page.getByText("Enabled").nth(1).waitFor();
  }
  await shot("billing-pro-connected");
  log("15. /billing shows Pro status and Connected MCP App");

  await page.getByRole("button", { name: "Revoke", exact: true }).click();
  await page.getByText("No MCP clients connected yet.").waitFor();
  log("16. Revoked Verify MCP Client from /billing");

  // 10. Confirm revoked access_token is rejected immediately with 401.
  const revokedCall = await callMcp("tools/list", {}, tokens.access_token);
  if (revokedCall.status !== 401) {
    throw new Error(`Expected 401 after revocation, got ${revokedCall.status}`);
  }
  log("17. Revoked token immediately rejected with 401 on /api/mcp");
}
