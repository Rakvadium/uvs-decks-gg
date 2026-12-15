import { convexAuthNextjsToken } from "@convex-dev/auth/nextjs/server";
import { fetchQuery } from "convex/nextjs";
import { NextResponse } from "next/server";
import { api } from "../../../../../convex/_generated/api";
import {
  createStripeBillingPortalSession,
  getStripeConfigStatus,
  resolveBillingReturnOrigin,
} from "@/lib/billing/stripe";

export async function POST(request: Request) {
  const { portalConfigured } = getStripeConfigStatus();
  if (!portalConfigured) {
    return NextResponse.json(
      { error: "Stripe billing portal is not configured on this environment." },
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

  if (!billing.stripeCustomerId) {
    return NextResponse.json(
      { error: "No Stripe billing customer exists for this account yet." },
      { status: 400 },
    );
  }

  const origin = resolveBillingReturnOrigin(request);

  try {
    const portal = await createStripeBillingPortalSession({
      stripeCustomerId: billing.stripeCustomerId,
      origin,
    });
    return NextResponse.json({ url: portal.url });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not open billing portal." },
      { status: 502 },
    );
  }
}
