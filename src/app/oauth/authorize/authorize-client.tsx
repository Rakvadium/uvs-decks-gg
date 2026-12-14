"use client";

import { useEffect, useMemo, useState } from "react";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Check, ExternalLink, ShieldAlert, Terminal } from "lucide-react";
import { api } from "../../../../convex/_generated/api";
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
import {
  isValidPkceCodeChallenge,
  parseAndValidateMcpScope,
  scopeIncludes,
} from "@shared/mcp-oauth";

function formatRedirectHost(uri: string): string {
  try {
    const parsed = new URL(uri);
    return parsed.protocol === "http:" || parsed.protocol === "https:"
      ? parsed.host
      : `${parsed.protocol}//${parsed.host}`;
  } catch {
    return uri;
  }
}

export function OAuthAuthorizeClient() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { isLoading: authLoading, isAuthenticated } = useConvexAuth();

  const responseType = searchParams.get("response_type") ?? "";
  const clientId = searchParams.get("client_id") ?? "";
  const redirectUri = searchParams.get("redirect_uri") ?? "";
  const codeChallenge = searchParams.get("code_challenge") ?? "";
  const codeChallengeMethod = searchParams.get("code_challenge_method") ?? "";
  const rawScope = searchParams.get("scope");
  const state = searchParams.get("state");
  const resource = searchParams.get("resource") ?? undefined;

  const normalizedScope = useMemo(() => parseAndValidateMcpScope(rawScope), [rawScope]);

  const billing = useQuery(api.billing.getMyBilling, isAuthenticated ? {} : "skip");
  const client = useQuery(
    api.mcpOAuth.getClientForConsent,
    isAuthenticated && clientId ? { clientId } : "skip",
  );
  const approveAuthorization = useMutation(api.mcpOAuth.approveAuthorization);

  const [submitting, setSubmitting] = useState<"approve" | "deny" | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading || isAuthenticated) return;
    const query = searchParams.toString();
    const nextPath = query ? `${pathname}?${query}` : pathname;
    router.replace(`/sign-in?next=${encodeURIComponent(nextPath)}`);
  }, [authLoading, isAuthenticated, pathname, router, searchParams]);

  if (authLoading || !isAuthenticated || billing === undefined || (clientId && client === undefined)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-4">
        <LoadingState label="Preparing authorization request..." />
      </div>
    );
  }

  // OAuth 2.1 §4.1.2.1: NEVER redirect when client_id or redirect_uri is invalid/unregistered.
  const requestError = (() => {
    if (!clientId) return "Missing required client_id parameter.";
    if (!client) return "This OAuth client is not registered with TCGDecks.gg.";
    if (!redirectUri || !client.redirectUris.includes(redirectUri)) {
      return "The redirect_uri does not match this registered client.";
    }
    if (responseType !== "code") {
      return 'Only response_type="code" is supported.';
    }
    if (codeChallengeMethod !== "S256" || !isValidPkceCodeChallenge(codeChallenge)) {
      return "A valid PKCE S256 code_challenge is required.";
    }
    if (!normalizedScope) {
      return "Requested OAuth scope is not supported.";
    }
    return null;
  })();

  if (requestError || !client || !normalizedScope) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-4">
        <Card className="w-full max-w-md">
          <CardHeader>
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-destructive" />
              <CardTitle>
                <h1>Invalid Authorization Request</h1>
              </CardTitle>
            </div>
            <CardDescription>
              This connection request could not be verified and was blocked for your security.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Banner>{requestError ?? "Invalid OAuth parameters."}</Banner>
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={() => router.push("/")}
            >
              Return to TCGDecks.gg
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const wantsRead = scopeIncludes(normalizedScope, "mcp:read");
  const wantsWrite = scopeIncludes(normalizedScope, "mcp:write");
  const isPro = billing?.entitlement.effectivePlan === "pro";

  const handleApprove = async () => {
    setSubmitting("approve");
    setSubmitError(null);
    try {
      const result = await approveAuthorization({
        clientId: client.clientId,
        redirectUri,
        codeChallenge,
        codeChallengeMethod: "S256",
        scope: normalizedScope,
        resource,
      });
      const target = new URL(redirectUri);
      target.searchParams.set("code", result.code);
      if (state) target.searchParams.set("state", state);
      window.location.assign(target.toString());
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : "Could not complete authorization.",
      );
      setSubmitting(null);
    }
  };

  const handleDeny = () => {
    setSubmitting("deny");
    const target = new URL(redirectUri);
    target.searchParams.set("error", "access_denied");
    target.searchParams.set("error_description", "The user denied the authorization request.");
    if (state) target.searchParams.set("state", state);
    window.location.assign(target.toString());
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Terminal className="h-5 w-5 text-primary" />
              <CardTitle>
                <h1>Connect MCP Client</h1>
              </CardTitle>
            </div>
            <Badge tone={isPro ? "success" : "secondary"}>
              {isPro ? "Pro Plan" : "Free Plan"}
            </Badge>
          </div>
          <CardDescription>
            <span className="font-medium text-foreground">{client.clientName}</span> wants to
            connect to your TCGDecks.gg account
            {billing?.username ? ` (@${billing.username})` : ""}.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          <Panel className="space-y-3 p-4">
            <p className="chrome-label-case text-xs text-muted-foreground">
              Requested permissions
            </p>
            <ul className="space-y-2.5 text-sm">
              {wantsRead ? (
                <li className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                  <div>
                    <p className="font-medium text-foreground">Read access (mcp:read)</p>
                    <p className="text-xs text-muted-foreground">
                      Search cards, sets, and formats; inspect your decks, stats, collection, and teams.
                    </p>
                  </div>
                </li>
              ) : null}
              {wantsWrite ? (
                <li className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium text-foreground">Write access (mcp:write)</p>
                      {!isPro ? <Badge tone="warning" size="sm">Requires Pro</Badge> : null}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Edit decks, update appearance/theming, manage collection, and post in team hubs.
                    </p>
                  </div>
                </li>
              ) : null}
            </ul>
          </Panel>

          {!isPro && wantsWrite ? (
            <Banner className="justify-between">
              <span>
                You can connect now with Free read-only access. Upgrade anytime to unlock writes.
              </span>
              <a
                href="/billing"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline"
              >
                View Pro
                <ExternalLink className="h-3 w-3" />
              </a>
            </Banner>
          ) : null}

          <p className="text-xs text-muted-foreground">
            Redirecting back to{" "}
            <span className="font-medium text-foreground">{formatRedirectHost(redirectUri)}</span>.
            You can revoke access anytime from{" "}
            <span className="font-medium text-foreground">Billing &amp; MCP Access</span>.
          </p>

          {submitError ? <Banner>{submitError}</Banner> : null}

          <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
            <Button
              type="button"
              variant="outline"
              disabled={submitting !== null}
              onClick={handleDeny}
            >
              Deny
            </Button>
            <Button
              type="button"
              disabled={submitting !== null}
              onClick={() => void handleApprove()}
              className="gap-2"
            >
              {submitting === "approve" ? <Spinner size="sm" /> : null}
              Approve &amp; Connect
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
