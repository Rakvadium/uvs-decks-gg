import dynamic from "next/dynamic";
import { RouteChunkFallback } from "@/components/shell/route-chunk-fallback";

const BillingPageClient = dynamic(() => import("./billing-page-client"), {
  loading: () => <RouteChunkFallback />,
  ssr: true,
});

export default function BillingPage() {
  return <BillingPageClient />;
}
