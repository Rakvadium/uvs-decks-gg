import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Billing & MCP Access",
  description:
    "Manage your TCGDecks.gg subscription and MCP server read/write access.",
};

export default function BillingLayout({ children }: { children: ReactNode }) {
  return children;
}
