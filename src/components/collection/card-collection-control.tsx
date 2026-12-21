"use client";

import { Library } from "lucide-react";
import { QuantityStepper } from "@/components/collection/collection-view/quantity-stepper";
import { cn } from "@/lib/utils";
import { useCollectionOptional } from "@/providers/CollectionProvider";

/**
 * "In your collection" stepper for the printing a card dialog is showing. Hidden when the game has
 * no collection or the viewer is signed out. Other printings of the same card count in the total.
 */
export function CardCollectionControl({
  card,
  className,
}: {
  card: { _id: string; name: string; oracleId?: string };
  className?: string;
}) {
  const collection = useCollectionOptional();
  if (!collection?.enabled) return null;

  const printingCount = collection.getPrintingQuantity(card._id);
  const totalCount = collection.getOwnedQuantity(card);
  const otherPrintings = totalCount - printingCount;

  return (
    <div className={cn("flex w-full max-w-[340px] flex-col gap-1.5", className)}>
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="chrome-label-case flex items-center gap-1.5">
          <Library className="size-3.5" /> In your collection
        </span>
        {otherPrintings > 0 ? <span>+{otherPrintings} other printing{otherPrintings === 1 ? "" : "s"}</span> : null}
      </div>
      <QuantityStepper
        value={printingCount}
        onChange={(next) => collection.setQuantity(card._id, next)}
        label={`${card.name} copies of this printing owned`}
      />
    </div>
  );
}
