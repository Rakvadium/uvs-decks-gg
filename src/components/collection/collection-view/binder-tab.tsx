"use client";

import { useMemo } from "react";
import { BookMarked, ClipboardCopy, PackagePlus } from "lucide-react";
import { toast } from "sonner";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { formatCents } from "@/lib/collection/price";
import { CollectionCardTile } from "./card-tile";
import { COLLECTION_GRID_CLASS } from "./cards-tab";
import { useCollectionViewContext } from "./context";
import { useCollectionDialogs } from "./dialogs";

export function CollectionBinderTab() {
  const { binderItems, allItems, collection, surplusByKey, deckNeeds, stats, catalogReady } = useCollectionViewContext();
  const dialogs = useCollectionDialogs();

  /** Spreads each card's surplus across the printings the user owns, never beyond copies owned. */
  const surplusPlan = useMemo(() => {
    const remaining = new Map(surplusByKey);
    const plan: Array<{ cardId: string; tradeQuantity: number }> = [];
    for (const item of allItems) {
      const key = item.card.oracleId ?? item.cardId;
      const left = remaining.get(key) ?? 0;
      if (left <= 0) continue;
      const take = Math.min(left, item.quantity);
      remaining.set(key, left - take);
      if (take > item.tradeQuantity) plan.push({ cardId: item.cardId, tradeQuantity: take });
    }
    return plan;
  }, [allItems, surplusByKey]);

  const stockFromSurplus = async () => {
    await Promise.all(surplusPlan.map((entry) => collection.setTradeQuantity(entry.cardId, entry.tradeQuantity)));
    toast.success(`Added ${surplusPlan.length} cards from your spare copies`);
  };

  const copyTradeList = async () => {
    const lines = binderItems.map((item) => {
      const printing = [item.card.setCode, item.card.collectorNumber].filter(Boolean).join(" ");
      return `${item.tradeQuantity}x ${item.card.name}${printing ? ` (${printing})` : ""}`;
    });
    await navigator.clipboard.writeText(lines.join("\n"));
    toast.success("Trade list copied");
  };

  if (!catalogReady || collection.isLoading) return null;

  return (
    <div className="space-y-5">
      <Banner className="justify-between">
        <span>
          {stats.binderCopies > 0
            ? `${stats.binderCopies} cards offered for trade${stats.binderValueCents > 0 ? ` · about ${formatCents(stats.binderValueCents)}` : ""}`
            : "Your trade binder lists the copies you are happy to trade away."}
        </span>
        <span className="flex flex-wrap gap-2">
          <Button
            size="xs"
            variant="outline"
            onClick={stockFromSurplus}
            disabled={surplusPlan.length === 0}
            title={
              deckNeeds && deckNeeds.length > 0
                ? "Offer copies beyond what your biggest deck uses"
                : "Build a deck first so spare copies can be worked out"
            }
          >
            <PackagePlus /> Add spare copies
          </Button>
          <Button size="xs" variant="outline" onClick={copyTradeList} disabled={binderItems.length === 0}>
            <ClipboardCopy /> Copy trade list
          </Button>
        </span>
      </Banner>

      {binderItems.length === 0 ? (
        <EmptyState
          variant="page"
          icon={BookMarked}
          title="Nothing in your binder"
          description="Use the bookmark on a card in your collection to offer it for trade, or add every spare copy beyond what your decks use."
          action={
            <Button variant="outline" onClick={dialogs.openAdd}>
              Add cards to your collection
            </Button>
          }
        />
      ) : (
        <div className={COLLECTION_GRID_CLASS}>
          {binderItems.map((item) => (
            <CollectionCardTile
              key={item.cardId}
              item={item}
              mode="binder"
              onQuantityChange={(next) => collection.setQuantity(item.cardId, next)}
              onTradeQuantityChange={(next) => collection.setTradeQuantity(item.cardId, next)}
              onOpenPrintings={() => dialogs.openPrintings(item.card)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
