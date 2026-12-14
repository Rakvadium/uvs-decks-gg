import { convexAuthNextjsToken } from "@convex-dev/auth/nextjs/server";
import { fetchQuery } from "convex/nextjs";
import { NextResponse } from "next/server";
import { api } from "../../../../../convex/_generated/api";
import {
  createStripeBillingPortalSession,
  createStripeCheckoutSession,
  getStripeConfigStatus,
  resolveBillingReturnOrigin,
} from "@/lib/billing/stripe";

export async function POST(request: Request) {
  const { checkoutConfigured } = getStripeConfigStatus();
  if (!checkoutConfigured) {
    return NextResponse.json(
      { error: "Stripe checkout is not configured on this environment." },
      { status: 503 },
    );
  }

  const token = await convexAuthNextjsToken();
  if (!token) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }

  const billing = await fetchQuery(api.billing.getMyBilling, {}, { token });
  if (!billing) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }

  const origin = resolveBillingReturnOrigin(request);

  // Prevent double-subscribing if the user already has an active Stripe Pro subscription.
  if (billing.entitlement.source === "stripe" && billing.stripeCustomerId) {
    try {
      const portal = await createStripeBillingPortalSession({
        stripeCustomerId: billing.stripeCustomerId,
        origin,
      });
      return NextResponse.json({ url: portal.url, kind: "portal" });
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof Error ? error.message : "Could not open billing portal." },
        { status: 502 },
      );
    }
  }

  try {
    const session = await createStripeCheckoutSession({
      userId: billing.userId,
      email: billing.email,
      stripeCustomerId: billing.stripeCustomerId,
      origin,
    });
    return NextResponse.json({ url: session.url, kind: "checkout" });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not start checkout." },
      { status: 502 },
    );
  }
}
