import { describe, expect, test } from "bun:test";
import {
  mapStripeSubscriptionStatus,
  parseStripeWebhookEvent,
  resolveMcpEntitlement,
  verifyStripeWebhookSignature,
} from "../convex/lib/billingEntitlements";

async function signStripePayload(
  payload: string,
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
    encoder.encode(`${timestamp}.${payload}`),
  );
  const hex = Array.from(new Uint8Array(mac))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `t=${timestamp},v1=${hex}`;
}

describe("resolveMcpEntitlement", () => {
  const now = 1_800_000_000_000;

  test("defaults to Free read-only when no subscription exists", () => {
    const result = resolveMcpEntitlement(null, "active", now);
    expect(result.effectivePlan).toBe("free");
    expect(result.source).toBe("free");
    expect(result.canUseMcpRead).toBe(true);
    expect(result.canUseMcpWrite).toBe(false);
    expect(result.upgradeRequiredReason).toContain("Pro subscription");
  });

  test("grants Pro read+write for active Stripe Pro subscription", () => {
    const result = resolveMcpEntitlement(
      {
        plan: "pro",
        status: "active",
        currentPeriodEnd: now + 86_400_000,
        cancelAtPeriodEnd: false,
      },
      "active",
      now,
    );
    expect(result.effectivePlan).toBe("pro");
    expect(result.source).toBe("stripe");
    expect(result.canUseMcpRead).toBe(true);
    expect(result.canUseMcpWrite).toBe(true);
    expect(result.upgradeRequiredReason).toBeUndefined();
  });

  test("grants Pro read+write for trialing Stripe Pro subscription", () => {
    const result = resolveMcpEntitlement(
      {
        plan: "pro",
        status: "trialing",
        currentPeriodEnd: now + 3_600_000,
      },
      "active",
      now,
    );
    expect(result.effectivePlan).toBe("pro");
    expect(result.canUseMcpWrite).toBe(true);
  });

  test("revokes Pro write immediately once currentPeriodEnd passes", () => {
    const result = resolveMcpEntitlement(
      {
        plan: "pro",
        status: "active",
        currentPeriodEnd: now - 1,
      },
      "active",
      now,
    );
    expect(result.effectivePlan).toBe("free");
    expect(result.source).toBe("free");
    expect(result.canUseMcpRead).toBe(true);
    expect(result.canUseMcpWrite).toBe(false);
  });

  test("revokes Pro write for past_due or canceled subscriptions", () => {
    for (const status of ["past_due", "canceled", "unpaid", "incomplete", "paused"] as const) {
      const result = resolveMcpEntitlement(
        {
          plan: "pro",
          status,
          currentPeriodEnd: now + 86_400_000,
        },
        "active",
        now,
      );
      expect(result.effectivePlan).toBe("free");
      expect(result.canUseMcpWrite).toBe(false);
    }
  });

  test("honors admin pro override even without active Stripe subscription", () => {
    const result = resolveMcpEntitlement(
      {
        plan: "free",
        status: "canceled",
        entitlementOverride: "pro",
        overrideReason: "Owner access",
      },
      "active",
      now,
    );
    expect(result.effectivePlan).toBe("pro");
    expect(result.source).toBe("override");
    expect(result.canUseMcpWrite).toBe(true);
  });

  test("honors admin forced-free override even when Stripe Pro is active", () => {
    const result = resolveMcpEntitlement(
      {
        plan: "pro",
        status: "active",
        currentPeriodEnd: now + 86_400_000,
        entitlementOverride: "none",
      },
      "active",
      now,
    );
    expect(result.effectivePlan).toBe("free");
    expect(result.source).toBe("free");
    expect(result.canUseMcpRead).toBe(true);
    expect(result.canUseMcpWrite).toBe(false);
  });

  test("blocks MCP write for write_restricted accounts and blocks all access for suspended/banned", () => {
    const restricted = resolveMcpEntitlement(
      { plan: "pro", status: "active", currentPeriodEnd: now + 86_400_000 },
      "write_restricted",
      now,
    );
    expect(restricted.canUseMcpRead).toBe(true);
    expect(restricted.canUseMcpWrite).toBe(false);

    for (const status of ["suspended", "banned"] as const) {
      const blocked = resolveMcpEntitlement(
        { plan: "pro", status: "active", entitlementOverride: "pro" },
        status,
        now,
      );
      expect(blocked.canUseMcpRead).toBe(false);
      expect(blocked.canUseMcpWrite).toBe(false);
    }
  });
});

describe("verifyStripeWebhookSignature", () => {
  const secret = "whsec_test_secret_value_12345";
  const body = JSON.stringify({ id: "evt_123", type: "customer.subscription.updated" });
  const nowSec = 1_800_000_000;

  test("accepts a valid signature within tolerance", async () => {
    const header = await signStripePayload(body, secret, nowSec - 10);
    const res = await verifyStripeWebhookSignature(body, header, secret, nowSec);
    expect(res.valid).toBe(true);
  });

  test("accepts rotated header with multiple v1 signatures", async () => {
    const validHeader = await signStripePayload(body, secret, nowSec);
    const validSig = validHeader.split(",v1=")[1];
    const rotated = `t=${nowSec},v1=${"0".repeat(64)},v1=${validSig}`;
    const res = await verifyStripeWebhookSignature(body, rotated, secret, nowSec);
    expect(res.valid).toBe(true);
  });

  test("rejects tampered payload, stale timestamp, and missing headers", async () => {
    const header = await signStripePayload(body, secret, nowSec);
    expect(
      (await verifyStripeWebhookSignature(`${body} `, header, secret, nowSec)).valid,
    ).toBe(false);

    const stale = await signStripePayload(body, secret, nowSec - 600);
    expect((await verifyStripeWebhookSignature(body, stale, secret, nowSec)).valid).toBe(false);

    expect((await verifyStripeWebhookSignature(body, null, secret, nowSec)).valid).toBe(false);
    expect((await verifyStripeWebhookSignature(body, "t=123", secret, nowSec)).valid).toBe(false);
  });
});

describe("parseStripeWebhookEvent", () => {
  test("parses checkout.session.completed for subscription mode", () => {
    const parsed = parseStripeWebhookEvent({
      type: "checkout.session.completed",
      data: {
        object: {
          mode: "subscription",
          client_reference_id: "user_abc",
          customer: "cus_123",
          subscription: "sub_456",
          payment_status: "paid",
        },
      },
    });
    expect(parsed).toEqual({
      eventType: "checkout.session.completed",
      userId: "user_abc",
      stripeCustomerId: "cus_123",
      stripeSubscriptionId: "sub_456",
      plan: "pro",
      status: "active",
    });

    const nonSub = parseStripeWebhookEvent({
      type: "checkout.session.completed",
      data: { object: { mode: "payment" } },
    });
    expect(nonSub).toBeNull();
  });

  test("parses customer.subscription.updated with Stripe 2025 item-level current_period_end", () => {
    const parsed = parseStripeWebhookEvent({
      type: "customer.subscription.updated",
      data: {
        object: {
          id: "sub_789",
          customer: "cus_789",
          status: "active",
          cancel_at_period_end: true,
          metadata: { userId: "user_xyz" },
          items: {
            data: [
              {
                current_period_end: 1_900_000_000,
                price: { id: "price_pro_monthly" },
              },
            ],
          },
        },
      },
    });
    expect(parsed).toEqual({
      eventType: "customer.subscription.updated",
      userId: "user_xyz",
      stripeCustomerId: "cus_789",
      stripeSubscriptionId: "sub_789",
      stripePriceId: "price_pro_monthly",
      plan: "pro",
      status: "active",
      currentPeriodEnd: 1_900_000_000_000,
      cancelAtPeriodEnd: true,
    });
  });

  test("parses customer.subscription.deleted as canceled/free", () => {
    const parsed = parseStripeWebhookEvent({
      type: "customer.subscription.deleted",
      data: {
        object: {
          id: "sub_789",
          customer: "cus_789",
          status: "canceled",
        },
      },
    });
    expect(parsed?.plan).toBe("free");
    expect(parsed?.status).toBe("canceled");
  });

  test("parses invoice.payment_failed and maps incomplete_expired to canceled", () => {
    const failed = parseStripeWebhookEvent({
      type: "invoice.payment_failed",
      data: {
        object: {
          customer: "cus_fail",
          parent: {
            subscription_details: {
              subscription: "sub_fail",
              metadata: { userId: "user_fail" },
            },
          },
        },
      },
    });
    expect(failed).toEqual({
      eventType: "invoice.payment_failed",
      userId: "user_fail",
      stripeCustomerId: "cus_fail",
      stripeSubscriptionId: "sub_fail",
      status: "past_due",
    });

    expect(mapStripeSubscriptionStatus("incomplete_expired")).toBe("canceled");
    expect(parseStripeWebhookEvent({ type: "charge.succeeded", data: { object: {} } })).toBeNull();
  });
});
