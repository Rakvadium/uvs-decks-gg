import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/ui/loading-state";
import { OAuthAuthorizeClient } from "./authorize-client";

export const metadata: Metadata = {
  title: "Authorize MCP Client",
  description: "Approve an AI assistant or MCP client to connect to your TCGDecks.gg account.",
};

export default function OAuthAuthorizePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background p-4">
          <LoadingState label="Loading authorization request..." />
        </div>
      }
    >
      <OAuthAuthorizeClient />
    </Suspense>
  );
}
