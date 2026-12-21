"use client";

import { useEffect, useMemo } from "react";
import Image from "next/image";
import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { CachedCard } from "@/lib/universus/card-store";
import { cn } from "@/lib/utils";
import { useGameId } from "@/games/game-context";
import { useCardCatalog } from "@/lib/universus/card-data-provider";
import { Skeleton } from "@/components/ui/skeleton";
import { useCollectionOptional } from "@/providers/CollectionProvider";

interface OraclePrintingsCarouselProps {
  oracleId: string | undefined;
  selectedCardId: string;
  onSelectPrinting: (card: CachedCard) => void;
  className?: string;
}

export function OraclePrintingsCarousel({
  oracleId,
  selectedCardId,
  onSelectPrinting,
  className,
}: OraclePrintingsCarouselProps) {
  const game = useGameId();
  const collection = useCollectionOptional();
  const printings = useQuery(
    api.cards.getCardVariants,
    oracleId ? { game, oracleId } : "skip"
  );

  const items = useMemo(() => printings ?? [], [printings]);
  // Variant printings aren't in the catalog; register them so deck controls can resolve the pick.
  const { registerCards } = useCardCatalog();
  useEffect(() => {
    if (printings && printings.length > 1) registerCards(printings);
  }, [printings, registerCards]);

  if (!oracleId || items.length <= 1) {
    return null;
  }

  return (
    <div
      className={cn("w-full max-w-[340px]", className)}
      role="region"
      aria-label="Card printings"
    >
      <div className="flex w-full justify-center">
        <div className="flex w-max max-w-full gap-2 overflow-x-auto overflow-y-hidden pb-1 [scrollbar-width:thin]">
          {printings === undefined
            ? Array.from({ length: 4 }).map((_, i) => (
                <Skeleton
                  key={i}
                  className="h-[72px] w-[52px] shrink-0 rounded-lg"
                />
              ))
            : items.map((c) => {
                const selected = c._id === selectedCardId;
                const printingLabel = [c.setCode, c.collectorNumber].filter(Boolean).join(" · ") || "printing";
                const ariaLabel = [
                  "Select printing",
                  c.name,
                  printingLabel !== "printing" ? printingLabel : null,
                  c.isVariant === true ? "alt art" : null,
                ]
                  .filter(Boolean)
                  .join(", ");
                return (
                  <button
                    key={c._id}
                    type="button"
                    aria-label={ariaLabel}
                    onClick={() => onSelectPrinting(c)}
                    className="group flex w-[52px] shrink-0 flex-col gap-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  >
                    <div
                      className={cn(
                        "relative aspect-[2.5/3.5] w-full overflow-hidden rounded-lg border-2 bg-muted/20 transition-colors",
                        selected ? "border-primary" : "border-border/50 hover:border-primary/40"
                      )}
                    >
                      {c.imageUrl ? (
                        <Image
                          src={c.imageUrl}
                          alt=""
                          fill
                          sizes="52px"
                          className="object-cover"
                        />
                      ) : null}
                    </div>
                    {c.isVariant === true ? (
                      <span className="chrome-label-case text-center text-[10px] text-warning">
                        Alt
                      </span>
                    ) : null}
                    {collection?.enabled && collection.getPrintingQuantity(c._id) > 0 ? (
                      <span className="text-center text-[10px] font-semibold tabular-nums text-primary">
                        Own {collection.getPrintingQuantity(c._id)}
                      </span>
                    ) : null}
                  </button>
                );
              })}
        </div>
      </div>
    </div>
  );
}
