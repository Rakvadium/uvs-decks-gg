const STRIPE_API_BASE = "https://api.stripe.com/v1";

export interface StripeConfigStatus {
  checkoutConfigured: boolean;
  portalConfigured: boolean;
}

export function getStripeConfigStatus(): StripeConfigStatus {
  const hasSecret = Boolean(process.env.STRIPE_SECRET_KEY?.trim());
  const hasPrice = Boolean(process.env.STRIPE_PRO_PRICE_ID?.trim());
  return {
    checkoutConfigured: hasSecret && hasPrice,
    portalConfigured: hasSecret,
  };
}

export function resolveBillingReturnOrigin(request: Request): string {
  const url = new URL(request.url);
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || request.headers.get("host") || url.host;
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const isLocal =
    host.startsWith("localhost") ||
    host.startsWith("127.0.0.1") ||
    host.includes(".localhost");
  const protocol = forwardedProto || (isLocal ? url.protocol.replace(/:$/, "") : "https");
  return `${protocol}://${host}`;
}

async function stripePostForm<T>(
  path: string,
  params: Record<string, string>,
): Promise<T> {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) {
    throw new Error("Stripe billing is not configured on this server.");
  }

  const body = new URLSearchParams(params);
  const response = await fetch(`${STRIPE_API_BASE}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  });

  const payload = (await response.json().catch(() => null)) as
    | (T & { error?: { message?: string } })
    | null;

  if (!response.ok || !payload) {
    const detail = payload?.error?.message ?? `Stripe API error (${response.status})`;
    throw new Error(detail);
  }

  return payload;
}

export async function createStripeCheckoutSession(input: {
  userId: string;
  email?: string;
  stripeCustomerId?: string;
  origin: string;
}): Promise<{ id: string; url: string }> {
  const priceId = process.env.STRIPE_PRO_PRICE_ID?.trim();
  if (!priceId) {
    throw new Error("Stripe Pro price is not configured on this server.");
  }

  const params: Record<string, string> = {
    mode: "subscription",
    "line_items[0][price]": priceId,
    "line_items[0][quantity]": "1",
    allow_promotion_codes: "true",
    client_reference_id: input.userId,
    "metadata[userId]": input.userId,
    "subscription_data[metadata][userId]": input.userId,
    success_url: `${input.origin}/billing?checkout=success`,
    cancel_url: `${input.origin}/billing?checkout=canceled`,
  };

  if (input.stripeCustomerId) {
    params.customer = input.stripeCustomerId;
  } else if (input.email) {
    params.customer_email = input.email;
  }

  const session = await stripePostForm<{ id: string; url: string | null }>(
    "/checkout/sessions",
    params,
  );
  if (!session.url) {
    throw new Error("Stripe did not return a checkout URL.");
  }
  return { id: session.id, url: session.url };
}

export async function createStripeBillingPortalSession(input: {
  stripeCustomerId: string;
  origin: string;
}): Promise<{ id: string; url: string }> {
  const session = await stripePostForm<{ id: string; url: string }>(
    "/billing_portal/sessions",
    {
      customer: input.stripeCustomerId,
      return_url: `${input.origin}/billing`,
    },
  );
  if (!session.url) {
    throw new Error("Stripe did not return a billing portal URL.");
  }
  return { id: session.id, url: session.url };
}
