"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { Layers } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { IconToolbarButton } from "@/components/ui/icon-toolbar-button";
import { SearchField } from "@/components/ui/search-field";
import { useCardCatalog } from "@/lib/universus/card-data-provider";
import type { CachedCard } from "@/lib/universus/card-store";
import { useCollection } from "@/providers/CollectionProvider";
import { CardArt } from "./card-art";
import { QuantityStepper } from "./quantity-stepper";

const MAX_RESULTS = 40;

export function AddCardsDialog({
  open,
  onOpenChange,
  onOpenPrintings,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenPrintings: (card: CachedCard) => void;
}) {
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search.trim());
  const { getFilteredCards } = useCardCatalog();
  const collection = useCollection();

  const results = useMemo(() => {
    if (deferredSearch.length < 2) return [];
    return getFilteredCards({ search: deferredSearch, searchMode: "name" }).slice(0, MAX_RESULTS);
  }, [getFilteredCards, deferredSearch]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="content-lg">
        <DialogHeader>
          <DialogTitle>Add cards</DialogTitle>
          <DialogDescription>Search by name and set how many copies you own.</DialogDescription>
        </DialogHeader>
        <SearchField value={search} onValueChange={setSearch} placeholder="Search cards…" aria-label="Search cards to add" autoFocus />
        <div className="mt-3 min-h-40">
          {deferredSearch.length < 2 ? (
            <EmptyState variant="inline" title="Type at least two letters" />
          ) : results.length === 0 ? (
            <EmptyState variant="inline" title="No cards found" />
          ) : (
            <ul className="divide-y divide-hairline">
              {results.map((card) => (
                <li key={card._id} className="flex items-center gap-3 py-2">
                  <div className="w-12 shrink-0">
                    <CardArt card={card} sizes="48px" className="rounded-md" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{card.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {[card.setName ?? card.setCode, card.rarity].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <IconToolbarButton label={`Art variants of ${card.name}`} onClick={() => onOpenPrintings(card)}>
                    <Layers />
                  </IconToolbarButton>
                  <QuantityStepper
                    className="w-32"
                    value={collection.getPrintingQuantity(card._id)}
                    onChange={(next) => collection.setQuantity(card._id, next)}
                    label={`${card.name} copies owned`}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
