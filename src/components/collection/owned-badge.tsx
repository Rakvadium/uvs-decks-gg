"use client";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { useCollectionOptional, type CollectionCardRef } from "@/providers/CollectionProvider";

/**
 * How many copies of a card the viewer owns (any printing). Pass `needed` where a deck wants copies
 * of it, and the badge turns into "owned / needed" so a shortfall stands out while building.
 * Renders nothing when the game has no collection or the viewer is signed out.
 */
export function OwnedBadge({
  card,
  needed,
  className,
}: {
  card: CollectionCardRef;
  needed?: number;
  className?: string;
}) {
  const collection = useCollectionOptional();
  if (!collection?.enabled || collection.isLoading) return null;

  const owned = collection.getOwnedQuantity(card);
  const hasNeed = needed !== undefined && needed > 0;
  if (owned === 0 && !hasNeed) return null;

  const short = hasNeed && owned < needed;
  return (
    <Badge
      size="sm"
      tone={short ? "warning" : hasNeed ? "success" : "info"}
      className={cn("tabular-nums", className)}
      title={
        short
          ? `You own ${owned} of the ${needed} this deck uses`
          : `You own ${owned} cop${owned === 1 ? "y" : "ies"} across all printings`
      }
    >
      {hasNeed ? `Own ${owned}/${needed}` : `Own ${owned}`}
    </Badge>
  );
}
