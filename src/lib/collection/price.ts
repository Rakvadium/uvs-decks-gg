/** Prices are integer cents (USD), as stored in `cardPrices`. */
export function formatCents(cents: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: cents >= 10_000 ? 0 : 2,
  }).format(cents / 100);
}

export type PriceTier = "chase" | "high" | "mid" | "low";

export const PRICE_TIER_LABELS: Record<PriceTier, string> = {
  chase: "Chase",
  high: "High",
  mid: "Mid",
  low: "Low",
};

/** Fewer priced cards than this and a percentile says nothing, so no tier is shown. */
export const MIN_CARDS_FOR_TIERS = 8;

/**
 * Ranks a unit price against the other priced cards in the same collection, so the badge says
 * "worth a lot compared with the rest of your cards" without hard-coding a dollar scale that
 * differs per game. Returns a function; unpriced cards get `null`.
 */
export function buildPriceTiers(unitPrices: readonly number[]): (cents: number | undefined) => PriceTier | null {
  const sorted = [...unitPrices].sort((a, b) => a - b);
  if (sorted.length < MIN_CARDS_FOR_TIERS) return () => null;

  const percentile = (cents: number) => {
    // Share of priced cards worth strictly less, so ties land in the same tier.
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sorted[mid] < cents) lo = mid + 1;
      else hi = mid;
    }
    return lo / sorted.length;
  };

  return (cents) => {
    if (cents === undefined) return null;
    const p = percentile(cents);
    if (p >= 0.95) return "chase";
    if (p >= 0.75) return "high";
    if (p >= 0.25) return "mid";
    return "low";
  };
}
