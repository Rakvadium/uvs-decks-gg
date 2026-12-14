import type {
  EntitlementOverride,
  McpEntitlement,
  SubscriptionPlan,
  SubscriptionStatus,
} from "../validators";

export type AccountStatusValue = "active" | "suspended" | "banned" | "write_restricted";

export interface SubscriptionSnapshot {
  plan: SubscriptionPlan;
  status: SubscriptionStatus;
  currentPeriodEnd?: number;
  expiresAt?: number;
  cancelAtPeriodEnd?: boolean;
  entitlementOverride?: EntitlementOverride;
  overrideReason?: string;
}

export const STRIPE_WEBHOOK_TOLERANCE_SECONDS = 300;

const ACTIVE_STRIPE_STATUSES = new Set<SubscriptionStatus>(["active", "trialing"]);

export function mapStripeSubscriptionStatus(raw: unknown): SubscriptionStatus {
  switch (raw) {
    case "active":
    case "trialing":
    case "past_due":
    case "canceled":
    case "incomplete":
    case "unpaid":
    case "paused":
      return raw;
    case "incomplete_expired":
      return "canceled";
    default:
      return "canceled";
  }
}

/**
 * Pure MCP entitlement resolver shared by Convex queries, OAuth token exchange, and unit tests.
 * - Free tier: read-only MCP access for active (or write_restricted) accounts.
 * - Pro tier: read + write MCP access for active accounts with an active/trialing Stripe Pro
 *   subscription (not past `currentPeriodEnd`) OR an admin `"pro"` override.
 */
export function resolveMcpEntitlement(
  subscription: SubscriptionSnapshot | null | undefined,
  accountStatus: AccountStatusValue,
  now: number = Date.now(),
): McpEntitlement {
  const override = subscription?.entitlementOverride;
  const hasProOverride = override === "pro";
  const hasForcedFreeOverride = override === "none";

  const effectivePeriodEnd = subscription?.currentPeriodEnd ?? subscription?.expiresAt;
  const stripePeriodValid =
    effectivePeriodEnd === undefined || effectivePeriodEnd > now;
  const hasActiveStripePro =
    !hasForcedFreeOverride &&
    subscription?.plan === "pro" &&
    ACTIVE_STRIPE_STATUSES.has(subscription.status) &&
    stripePeriodValid;

  let effectivePlan: SubscriptionPlan = "free";
  let source: McpEntitlement["source"] = "free";

  if (hasProOverride) {
    effectivePlan = "pro";
    source = "override";
  } else if (hasActiveStripePro) {
    effectivePlan = "pro";
    source = "stripe";
  }

  const canUseMcpRead = accountStatus === "active" || accountStatus === "write_restricted";
  const canUseMcpWrite = accountStatus === "active" && effectivePlan === "pro";

  let upgradeRequiredReason: string | undefined;
  if (accountStatus === "banned" || accountStatus === "suspended") {
    upgradeRequiredReason = "Your account is not active and cannot access MCP.";
  } else if (accountStatus === "write_restricted") {
    upgradeRequiredReason = "Your account is currently restricted from making edits.";
  } else if (!canUseMcpWrite) {
    upgradeRequiredReason =
      "Editing via MCP requires a TCGDecks.gg Pro subscription. Read access is free; upgrade anytime at /billing.";
  }

  return {
    effectivePlan,
    canUseMcpRead,
    canUseMcpWrite,
    source,
    status: subscription?.status,
    currentPeriodEnd: effectivePeriodEnd,
    cancelAtPeriodEnd: subscription?.cancelAtPeriodEnd ?? false,
    entitlementOverride: subscription?.entitlementOverride,
    overrideReason: subscription?.overrideReason,
    upgradeRequiredReason,
  };
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i]!.toString(16).padStart(2, "0");
  }
  return out;
}

/**
 * Verifies a Stripe `Stripe-Signature` header (`t=<unix>,v1=<hmac_hex>`) using Web Crypto
 * HMAC-SHA256 so it runs identically in Convex V8 isolates and Bun tests without Node-only SDKs.
 */
export async function verifyStripeWebhookSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  webhookSecret: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
  toleranceSeconds: number = STRIPE_WEBHOOK_TOLERANCE_SECONDS,
): Promise<{ valid: boolean; reason?: string }> {
  if (!webhookSecret) {
    return { valid: false, reason: "Missing STRIPE_WEBHOOK_SECRET" };
  }
  if (!signatureHeader) {
    return { valid: false, reason: "Missing Stripe-Signature header" };
  }

  let timestamp: number | null = null;
  const signatures: string[] = [];

  for (const part of signatureHeader.split(",")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key === "t") {
      const parsed = Number.parseInt(val, 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        timestamp = parsed;
      }
    } else if (key === "v1" && /^[0-9a-fA-F]{64}$/.test(val)) {
      signatures.push(val.toLowerCase());
    }
  }

  if (timestamp === null || signatures.length === 0) {
    return { valid: false, reason: "Malformed Stripe-Signature header" };
  }

  if (Math.abs(nowSeconds - timestamp) > toleranceSeconds) {
    return { valid: false, reason: "Stripe-Signature timestamp outside tolerance" };
  }

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(webhookSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(`${timestamp}.${rawBody}`),
  );
  const expectedHex = bytesToHex(new Uint8Array(mac));

  for (const sig of signatures) {
    if (timingSafeEqualHex(sig, expectedHex)) {
      return { valid: true };
    }
  }
  return { valid: false, reason: "Stripe-Signature digest mismatch" };
}

export interface ParsedStripeWebhookUpdate {
  eventType: string;
  userId?: string;
  stripeCustomerId?: string;
  stripeSubscriptionId?: string;
  stripePriceId?: string;
  plan?: SubscriptionPlan;
  status?: SubscriptionStatus;
  currentPeriodEnd?: number;
  cancelAtPeriodEnd?: boolean;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function extractStripeId(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim().length > 0) return value.trim();
  const rec = asRecord(value);
  return rec ? asString(rec.id) : undefined;
}

function extractSubscriptionPeriodEndMs(sub: Record<string, unknown>): number | undefined {
  // Stripe API 2025+ moves `current_period_end` onto `items.data[0]`, older versions keep it top-level.
  if (typeof sub.current_period_end === "number" && Number.isFinite(sub.current_period_end)) {
    return sub.current_period_end * 1000;
  }
  const items = asRecord(sub.items);
  const data = Array.isArray(items?.data) ? items.data : [];
  let maxEnd: number | undefined;
  for (const rawItem of data) {
    const item = asRecord(rawItem);
    if (item && typeof item.current_period_end === "number" && Number.isFinite(item.current_period_end)) {
      const ms = item.current_period_end * 1000;
      if (maxEnd === undefined || ms > maxEnd) maxEnd = ms;
    }
  }
  return maxEnd;
}

function extractSubscriptionPriceId(sub: Record<string, unknown>): string | undefined {
  const items = asRecord(sub.items);
  const data = Array.isArray(items?.data) ? items.data : [];
  const first = asRecord(data[0]);
  const price = asRecord(first?.price);
  return asString(price?.id);
}

/**
 * Extracts normalized subscription fields from supported Stripe webhook events.
 * Returns `null` for event types we intentionally ignore.
 */
export function parseStripeWebhookEvent(event: unknown): ParsedStripeWebhookUpdate | null {
  const root = asRecord(event);
  const eventType = asString(root?.type);
  const data = asRecord(root?.data);
  const obj = asRecord(data?.object);
  if (!eventType || !obj) return null;

  const metadata = asRecord(obj.metadata);

  if (eventType === "checkout.session.completed") {
    if (obj.mode !== "subscription") return null;
    const userId = asString(metadata?.userId) ?? asString(obj.client_reference_id);
    const stripeCustomerId = extractStripeId(obj.customer);
    const stripeSubscriptionId = extractStripeId(obj.subscription);
    const paymentStatus = asString(obj.payment_status);
    const status: SubscriptionStatus =
      paymentStatus === "paid" || paymentStatus === "no_payment_required"
        ? "active"
        : "incomplete";
    return {
      eventType,
      userId,
      stripeCustomerId,
      stripeSubscriptionId,
      plan: "pro",
      status,
    };
  }

  if (
    eventType === "customer.subscription.created" ||
    eventType === "customer.subscription.updated" ||
    eventType === "customer.subscription.deleted"
  ) {
    const userId = asString(metadata?.userId);
    const stripeCustomerId = extractStripeId(obj.customer);
    const stripeSubscriptionId = asString(obj.id);
    const stripePriceId = extractSubscriptionPriceId(obj);
    const status =
      eventType === "customer.subscription.deleted"
        ? "canceled"
        : mapStripeSubscriptionStatus(obj.status);
    const plan: SubscriptionPlan = ACTIVE_STRIPE_STATUSES.has(status) ? "pro" : "free";
    const currentPeriodEnd = extractSubscriptionPeriodEndMs(obj);
    const cancelAtPeriodEnd =
      typeof obj.cancel_at_period_end === "boolean" ? obj.cancel_at_period_end : undefined;

    return {
      eventType,
      userId,
      stripeCustomerId,
      stripeSubscriptionId,
      stripePriceId,
      plan,
      status,
      currentPeriodEnd,
      cancelAtPeriodEnd,
    };
  }

  if (eventType === "invoice.payment_failed") {
    const stripeCustomerId = extractStripeId(obj.customer);
    const parent = asRecord(obj.parent);
    const subDetails = asRecord(parent?.subscription_details);
    const stripeSubscriptionId =
      extractStripeId(obj.subscription) ?? extractStripeId(subDetails?.subscription);
    const subMeta = asRecord(subDetails?.metadata);
    const userId = asString(subMeta?.userId) ?? asString(metadata?.userId);
    if (!stripeCustomerId && !stripeSubscriptionId && !userId) return null;
    return {
      eventType,
      userId,
      stripeCustomerId,
      stripeSubscriptionId,
      status: "past_due",
    };
  }

  return null;
}
