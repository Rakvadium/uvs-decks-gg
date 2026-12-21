"use client";

import { useEffect } from "react";
import { useQuery } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useGameId } from "@/games/game-context";
import { useCardCatalog } from "@/lib/universus/card-data-provider";
import type { CachedCard } from "@/lib/universus/card-store";
import { useCollection } from "@/providers/CollectionProvider";
import { CardArt } from "./card-art";
import { QuantityStepper } from "./quantity-stepper";

/** Every printing of one card (base art and alt arts) with how many copies of each the user owns. */
export function PrintingsDialog({ card, onClose }: { card: CachedCard | null; onClose: () => void }) {
  const game = useGameId();
  const collection = useCollection();
  const { registerCards } = useCardCatalog();
  const printings = useQuery(
    api.cards.getCardVariants,
    card?.oracleId ? { game, oracleId: card.oracleId } : "skip",
  );

  // Alt arts are outside the gallery catalog; register them so the collection can show what was added.
  useEffect(() => {
    if (printings && printings.length > 0) registerCards(printings);
  }, [printings, registerCards]);

  // A card with no oracle id has a single printing: itself.
  const list = card?.oracleId ? printings : card ? [card] : [];

  return (
    <Dialog open={card !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent size="content-lg">
        <DialogHeader>
          <DialogTitle>{card?.name ?? "Printings"}</DialogTitle>
          <DialogDescription>Track the copies you own of each art variant separately.</DialogDescription>
        </DialogHeader>
        {list === undefined ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            {Array.from({ length: 3 }).map((_, index) => (
              <Skeleton key={index} className="aspect-[2.5/3.5] w-full" />
            ))}
          </div>
        ) : (
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            {list.map((printing) => (
              <li key={printing._id} className="flex flex-col gap-2">
                <CardArt card={printing} sizes="(max-width: 640px) 45vw, 200px" />
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs text-muted-foreground">
                    {[printing.setCode, printing.collectorNumber].filter(Boolean).join(" · ") || "Printing"}
                  </span>
                  {printing.isVariant === true ? (
                    <Badge size="sm" tone="warning">
                      Alt art
                    </Badge>
                  ) : null}
                </div>
                <QuantityStepper
                  value={collection.getPrintingQuantity(printing._id)}
                  onChange={(next) => collection.setQuantity(printing._id, next)}
                  label={`${printing.name} ${printing.setCode ?? ""} copies owned`}
                />
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
