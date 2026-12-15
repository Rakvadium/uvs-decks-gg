import { NextResponse } from "next/server";
import { getStripeConfigStatus } from "@/lib/billing/stripe";

export async function GET() {
  return NextResponse.json(getStripeConfigStatus());
}
