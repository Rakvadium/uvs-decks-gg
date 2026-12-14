"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Check,
  CreditCard,
  ExternalLink,
  KeyRound,
  Lock,
  Shield,
  Sparkles,
  Terminal,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { Badge } from "@/components/ui/badge";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { LoadingState } from "@/components/ui/loading-state";
import { Panel } from "@/components/ui/panel";
import { Spinner } from "@/components/ui/spinner";
import { PageHeading } from "@/components/ui/typography-headings";
import {
  FloatingBackPill,
  FloatingPageBar,
  FloatingPageLayout,
  FloatingPageTitle,
} from "@/components/shell/floating-page-bar";
import { useStartAuth } from "@/components/auth/use-start-auth";

interface StripeStatusResponse {
  checkoutConfigured: boolean;
  portalConfigured: boolean;
}

const FREE_CAPABILITIES = [
  "OAuth 2.1 connection from Claude Code, Codex, and MCP clients",
  "Search cards, sets, formats, characters, and legalities across games",
  "Read your own decks, hydrated decklists, legality checks, and curve stats",
  "Read your collection, team hubs, announcements, events, chat, and community rankings",
  "Submit missing-feature requests and product feedback directly from your agent",
] as const;

const PRO_CAPABILITIES = [
  "Everything in Free read-only access",
  "Create, edit, duplicate, delete, share, and import decks from your agent",
  "Live-update your active deck, theme, chrome, and custom palette colors",
  "Update your card collection quantities and manage tier lists",
  "Post team chat messages, announcements, events, invites, and social likes/follows",
] as const;

function formatPeriodDate(timestampMs: number): string {
  return new Date(timestampMs).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function BillingAuthRequiredState() {
  const startAuth = useStartAuth();

  return (
    <div className="flex min-h-[40vh] items-center justify-center px-4">
      <div className="space-y-4 text-center">
        <div
          className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-lg border border-primary-soft"
          style={{ boxShadow: "var(--chrome-deck-state-icon-shadow)" }}
        >
          <Lock className="h-10 w-10 text-primary" />
        </div>
        <p className="chrome-label-case text-muted-foreground">
          Sign in to manage billing &amp; MCP access
        </p>
        <p className="mx-auto max-w-sm text-sm text-muted-foreground">
          Check your Free or Pro MCP entitlement, upgrade via Stripe, or manage an existing subscription.
        </p>
        <Button variant="default" className="mt-4" onClick={() => startAuth()}>
          Sign In
        </Button>
      </div>
    </div>
  );
}

export default function BillingPageClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const billing = useQuery(api.billing.getMyBilling);
  const connectedApps = useQuery(api.mcpOAuth.listMyConnectedApps);
  const setEntitlementOverride = useMutation(api.billing.setEntitlementOverride);
  const revokeMyToken = useMutation(api.mcpOAuth.revokeMyToken);
  const revokeAllMyTokens = useMutation(api.mcpOAuth.revokeAllMyTokens);

  const [stripeStatus, setStripeStatus] = useState<StripeStatusResponse | null>(null);
  const [busyAction, setBusyAction] = useState<
    "checkout" | "portal" | "override" | "revoke" | null
  >(null);

  useEffect(() => {
    let active = true;
    fetch("/api/billing/status")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: StripeStatusResponse | null) => {
        if (active && data) setStripeStatus(data);
      })
      .catch(() => {
        if (active) setStripeStatus({ checkoutConfigured: false, portalConfigured: false });
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const checkout = searchParams.get("checkout");
    if (checkout === "success") {
      toast.success("Checkout completed! Your Pro MCP access will activate as soon as Stripe confirms.");
    } else if (checkout === "canceled") {
      toast.info("Checkout canceled. No charge was made.");
    }
  }, [searchParams]);

  const handleCheckout = async () => {
    setBusyAction("checkout");
    try {
      const response = await fetch("/api/billing/checkout", { method: "POST" });
      const data = (await response.json().catch(() => null)) as
        | { url?: string; error?: string }
        | null;
      if (!response.ok || !data?.url) {
        toast.error(data?.error ?? "Could not start Stripe checkout.");
        return;
      }
      window.location.assign(data.url);
    } catch {
      toast.error("Could not connect to checkout. Please try again.");
    } finally {
      setBusyAction(null);
    }
  };

  const handlePortal = async () => {
    setBusyAction("portal");
    try {
      const response = await fetch("/api/billing/portal", { method: "POST" });
      const data = (await response.json().catch(() => null)) as
        | { url?: string; error?: string }
        | null;
      if (!response.ok || !data?.url) {
        toast.error(data?.error ?? "Could not open Stripe billing portal.");
        return;
      }
      window.location.assign(data.url);
    } catch {
      toast.error("Could not open billing portal. Please try again.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleAdminOverride = async (override: "pro" | "none" | null) => {
    setBusyAction("override");
    try {
      await setEntitlementOverride({
        override,
        reason: override ? "Admin self-override via /billing" : undefined,
      });
      toast.success(
        override === "pro"
          ? "Pro MCP override enabled for your account."
          : override === "none"
            ? "Forced Free override enabled for testing."
            : "Entitlement override cleared.",
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update override.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleRevokeToken = async (tokenId: Id<"oauthTokens">, clientName: string) => {
    setBusyAction("revoke");
    try {
      await revokeMyToken({ tokenId });
      toast.success(`Disconnected ${clientName}.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not revoke connection.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleRevokeAll = async () => {
    setBusyAction("revoke");
    try {
      const count = await revokeAllMyTokens({});
      toast.success(
        count > 0
          ? `Revoked ${count} MCP connection${count === 1 ? "" : "s"}.`
          : "No active MCP connections to revoke.",
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not revoke connections.");
    } finally {
      setBusyAction(null);
    }
  };

  const headerBar = (
    <FloatingPageBar
      left={
        <>
          <FloatingBackPill onClick={() => router.push("/settings")} label="Settings" />
          <FloatingPageTitle>Billing</FloatingPageTitle>
        </>
      }
    />
  );

  if (billing === undefined) {
    return (
      <FloatingPageLayout bar={headerBar} pageWash="fade">
        <div className="container mx-auto max-w-4xl px-4 pb-8">
          <LoadingState label="Loading subscription details..." />
        </div>
      </FloatingPageLayout>
    );
  }

  if (billing === null) {
    return (
      <FloatingPageLayout bar={headerBar} pageWash="fade">
        <div className="container mx-auto max-w-4xl px-4 pb-8">
          <BillingAuthRequiredState />
        </div>
      </FloatingPageLayout>
    );
  }

  const { entitlement } = billing;
  const isPro = entitlement.effectivePlan === "pro";

  return (
    <FloatingPageLayout bar={headerBar} pageWash="fade">
      <div className="container mx-auto max-w-4xl px-4 pb-8">
        <div className="mb-8">
          <PageHeading>Billing &amp; MCP Access</PageHeading>
          <p className="mt-1 text-muted-foreground">
            Connect Claude Code, Codex, or other MCP clients to your TCGDecks.gg account.
          </p>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Terminal className="h-5 w-5 text-primary" />
                  <CardTitle>Current Plan</CardTitle>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={isPro ? "success" : "secondary"}>
                    {isPro ? "Pro" : "Free"}
                  </Badge>
                  {entitlement.source === "override" ? (
                    <Badge tone="info">Admin Override</Badge>
                  ) : null}
                  {entitlement.cancelAtPeriodEnd ? (
                    <Badge tone="warning">Cancels at period end</Badge>
                  ) : null}
                </div>
              </div>
              <CardDescription>
                {isPro
                  ? "Full read and write access across TCGDecks.gg MCP tools."
                  : "Free read-only MCP access is active. Upgrade to Pro to unlock deck edits, live theming, and team writes."}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Panel className="flex items-center justify-between p-4">
                  <div>
                    <p className="text-sm font-medium">MCP Read Access</p>
                    <p className="text-xs text-muted-foreground">
                      Catalog, your decks, stats, teams, collection
                    </p>
                  </div>
                  <Badge tone={entitlement.canUseMcpRead ? "success" : "destructive"}>
                    {entitlement.canUseMcpRead ? "Enabled" : "Disabled"}
                  </Badge>
                </Panel>
                <Panel className="flex items-center justify-between p-4">
                  <div>
                    <p className="text-sm font-medium">MCP Write Access</p>
                    <p className="text-xs text-muted-foreground">
                      Deck edits, imports, theming, team actions
                    </p>
                  </div>
                  <Badge tone={entitlement.canUseMcpWrite ? "success" : "muted"}>
                    {entitlement.canUseMcpWrite ? "Enabled" : "Pro only"}
                  </Badge>
                </Panel>
              </div>

              {entitlement.currentPeriodEnd ? (
                <p className="text-xs text-muted-foreground">
                  {entitlement.cancelAtPeriodEnd ? "Access ends on " : "Current billing period renews on "}
                  <span className="font-medium text-foreground">
                    {formatPeriodDate(entitlement.currentPeriodEnd)}
                  </span>
                  .
                </p>
              ) : null}

              {stripeStatus && !stripeStatus.checkoutConfigured ? (
                <Banner>
                  <CreditCard className="h-4 w-4 text-muted-foreground" />
                  <span>
                    Stripe checkout env vars are not configured on this environment yet. Subscriptions will activate here once configured.
                  </span>
                </Banner>
              ) : null}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                {!isPro || entitlement.source !== "stripe" ? (
                  <Button
                    type="button"
                    onClick={() => void handleCheckout()}
                    disabled={
                      busyAction !== null ||
                      stripeStatus === null ||
                      !stripeStatus.checkoutConfigured
                    }
                    className="gap-2"
                  >
                    {busyAction === "checkout" ? (
                      <Spinner size="sm" />
                    ) : (
                      <Sparkles className="h-4 w-4" />
                    )}
                    Upgrade to Pro
                  </Button>
                ) : null}

                {billing.hasStripeCustomer ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void handlePortal()}
                    disabled={
                      busyAction !== null ||
                      stripeStatus === null ||
                      !stripeStatus.portalConfigured
                    }
                    className="gap-2"
                  >
                    {busyAction === "portal" ? (
                      <Spinner size="sm" />
                    ) : (
                      <ExternalLink className="h-4 w-4" />
                    )}
                    Manage Subscription
                  </Button>
                ) : null}
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-6 md:grid-cols-2">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle>Free Tier</CardTitle>
                  <Badge tone="secondary">Included</Badge>
                </div>
                <CardDescription>
                  Read-only MCP access for every signed-in account.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2.5 text-sm text-muted-foreground">
                  {FREE_CAPABILITIES.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle>Pro Subscription</CardTitle>
                  <Badge tone="default">Read + Write</Badge>
                </div>
                <CardDescription>
                  Full headless deckbuilder, live theming, and team tools.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2.5 text-sm text-muted-foreground">
                  {PRO_CAPABILITIES.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          </div>

            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-5 w-5 text-primary" />
                    <CardTitle>Connected MCP Apps</CardTitle>
                  </div>
                  {connectedApps && connectedApps.length > 0 ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busyAction !== null}
                      onClick={() => void handleRevokeAll()}
                    >
                      Revoke All
                    </Button>
                  ) : null}
                </div>
                <CardDescription>
                  AI assistants and clients currently authorized via OAuth 2.1.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {connectedApps === undefined ? (
                  <LoadingState label="Loading connected apps..." />
                ) : connectedApps.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No MCP clients connected yet. Add{" "}
                    <span className="font-medium text-foreground">/api/mcp</span> in Claude Code,
                    Codex, or any OAuth-compatible MCP client to connect.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {connectedApps.map((app) => (
                      <Panel
                        key={app._id}
                        className="flex flex-wrap items-center justify-between gap-3 p-4"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-medium text-foreground">{app.clientName}</p>
                            <Badge tone="outline" size="sm">
                              {app.scope}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            Connected {formatPeriodDate(app.createdAt)}
                            {app.lastUsedAt
                              ? ` · Last used ${formatPeriodDate(app.lastUsedAt)}`
                              : ""}
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busyAction !== null}
                          onClick={() => void handleRevokeToken(app._id, app.clientName)}
                          className="gap-1.5"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Revoke
                        </Button>
                      </Panel>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

          {billing.isAdmin ? (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Shield className="h-5 w-5 text-primary" />
                  <CardTitle>Admin Entitlement Override</CardTitle>
                </div>
                <CardDescription>
                  Test Free vs Pro MCP behavior locally without going through Stripe.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  size="sm"
                  variant={entitlement.entitlementOverride === "pro" ? "default" : "outline"}
                  disabled={busyAction !== null}
                  onClick={() => void handleAdminOverride("pro")}
                >
                  Force Pro
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={entitlement.entitlementOverride === "none" ? "default" : "outline"}
                  disabled={busyAction !== null}
                  onClick={() => void handleAdminOverride("none")}
                >
                  Force Free
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busyAction !== null || !entitlement.entitlementOverride}
                  onClick={() => void handleAdminOverride(null)}
                >
                  Clear Override
                </Button>
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </FloatingPageLayout>
  );
}
