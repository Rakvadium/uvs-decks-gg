import { internal } from "./_generated/api";
import { httpAction } from "./_generated/server";
import { jsonError, jsonOk } from "./lib/adminApiAuth";
import {
  parseStripeWebhookEvent,
  verifyStripeWebhookSignature,
} from "./lib/billingEntitlements";

/**
 * Stripe webhook receiver (`POST /billing/stripe-webhook`).
 * Verifies the `Stripe-Signature` HMAC-SHA256 header against `STRIPE_WEBHOOK_SECRET`
 * and syncs subscription lifecycle updates into the `subscriptions` table.
 */
export const stripeWebhook = httpAction(async (ctx, req) => {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!webhookSecret) {
    return jsonError(503, "Stripe webhook secret is not configured");
  }

  const rawBody = await req.text();
  const verification = await verifyStripeWebhookSignature(
    rawBody,
    req.headers.get("stripe-signature"),
    webhookSecret,
  );
  if (!verification.valid) {
    return jsonError(400, verification.reason ?? "Invalid Stripe signature");
  }

  let event: unknown;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return jsonError(400, "Invalid JSON payload");
  }

  const parsed = parseStripeWebhookEvent(event);
  if (!parsed) {
    return jsonOk({ received: true, ignored: true });
  }

  const result = await ctx.runMutation(internal.billing.upsertFromStripeWebhook, {
    userId: parsed.userId,
    stripeCustomerId: parsed.stripeCustomerId,
    stripeSubscriptionId: parsed.stripeSubscriptionId,
    stripePriceId: parsed.stripePriceId,
    plan: parsed.plan,
    status: parsed.status,
    currentPeriodEnd: parsed.currentPeriodEnd,
    cancelAtPeriodEnd: parsed.cancelAtPeriodEnd,
  });

  return jsonOk({
    received: true,
    eventType: parsed.eventType,
    matched: result.matched,
  });
});
