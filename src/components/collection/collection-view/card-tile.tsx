"use client";

import { BookMarked, Layers } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { IconToolbarButton } from "@/components/ui/icon-toolbar-button";
import { formatCents, PRICE_TIER_LABELS, type PriceTier } from "@/lib/collection/price";
import { CardArt } from "./card-art";
import { QuantityStepper } from "./quantity-stepper";
import type { CollectionItem } from "./hook";

const TIER_TONE: Record<PriceTier, "warning" | "success" | "info" | "muted"> = {
  chase: "warning",
  high: "success",
  mid: "info",
  low: "muted",
};

const TILE_IMAGE_SIZES = "(max-width: 640px) 45vw, (max-width: 1024px) 25vw, 15vw";

export function CollectionCardTile({
  item,
  mode,
  onQuantityChange,
  onTradeQuantityChange,
  onOpenPrintings,
}: {
  item: CollectionItem;
  /** `collection` edits owned copies; `binder` edits copies offered for trade. */
  mode: "collection" | "binder";
  onQuantityChange: (next: number) => void;
  onTradeQuantityChange: (next: number) => void;
  onOpenPrintings: () => void;
}) {
  const { card, quantity, tradeQuantity, unitCents, tier } = item;
  const inBinder = tradeQuantity > 0;
  const printing = [card.setCode, card.collectorNumber].filter(Boolean).join(" · ");

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="relative">
        <CardArt card={card} sizes={TILE_IMAGE_SIZES} />
        <div className="absolute left-1.5 top-1.5 flex flex-wrap gap-1">
          {card.isVariant === true ? (
            <Badge size="sm" tone="warning">
              Alt art
            </Badge>
          ) : null}
          {tier ? (
            <Badge size="sm" tone={TIER_TONE[tier]}>
              {PRICE_TIER_LABELS[tier]}
            </Badge>
          ) : null}
        </div>
        {mode === "collection" ? (
          <div className="absolute right-1.5 top-1.5 flex flex-col gap-1">
            <IconToolbarButton
              label={inBinder ? "Remove from trade binder" : "Add to trade binder"}
              onClick={() => onTradeQuantityChange(inBinder ? 0 : 1)}
              active={inBinder}
              className="bg-scrim/45 text-on-scrim"
            >
              <BookMarked />
            </IconToolbarButton>
            <IconToolbarButton label="Art variants you own" onClick={onOpenPrintings} className="bg-scrim/45 text-on-scrim">
              <Layers />
            </IconToolbarButton>
          </div>
        ) : null}
      </div>

      <div className="min-w-0 px-0.5">
        <p className="truncate text-sm font-medium" title={card.name}>
          {card.name}
        </p>
        <p className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="truncate">{printing || card.setName || "Unknown set"}</span>
          {unitCents !== undefined ? <span className="shrink-0 tabular-nums">{formatCents(unitCents)}</span> : null}
        </p>
      </div>

      {mode === "collection" ? (
        <div className="flex items-center gap-2">
          <QuantityStepper value={quantity} onChange={onQuantityChange} label={`${card.name} copies owned`} className="flex-1" />
          {inBinder ? (
            <Badge size="sm" tone="info" title={`${tradeQuantity} offered for trade`}>
              {tradeQuantity} trade
            </Badge>
          ) : null}
        </div>
      ) : (
        <QuantityStepper
          value={tradeQuantity}
          max={quantity}
          onChange={onTradeQuantityChange}
          label={`${card.name} copies for trade (of ${quantity} owned)`}
        />
      )}
    </div>
  );
}
