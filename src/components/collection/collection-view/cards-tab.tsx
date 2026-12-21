"use client";

import { useState } from "react";
import { Library, Plus, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { CollectionCardTile } from "./card-tile";
import { useCollectionViewContext } from "./context";
import { useCollectionDialogs } from "./dialogs";

const PAGE_SIZE = 120;

export const COLLECTION_GRID_CLASS =
  "grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6";

export function CollectionCardsTab() {
  const { items, allItems, search, collection, catalogReady } = useCollectionViewContext();
  const dialogs = useCollectionDialogs();
  const [limit, setLimit] = useState(PAGE_SIZE);

  if (collection.isLoading || !catalogReady) return null;

  if (allItems.length === 0) {
    return (
      <EmptyState
        variant="page"
        icon={Library}
        title="Your collection is empty"
        description="Search the catalog to add cards, or scan a stack with your phone camera."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={dialogs.openAdd}>
              <Plus /> Add cards
            </Button>
            <Button variant="outline" onClick={dialogs.openScan}>
              <ScanLine /> Scan cards
            </Button>
          </div>
        }
      />
    );
  }

  if (items.length === 0) {
    return <EmptyState title="No cards match" description={`Nothing in your collection matches "${search.trim()}".`} />;
  }

  const visible = items.slice(0, limit);
  return (
    <div className="space-y-6">
      <div className={COLLECTION_GRID_CLASS}>
        {visible.map((item) => (
          <CollectionCardTile
            key={item.cardId}
            item={item}
            mode="collection"
            onQuantityChange={(next) => collection.setQuantity(item.cardId, next)}
            onTradeQuantityChange={(next) => collection.setTradeQuantity(item.cardId, next)}
            onOpenPrintings={() => dialogs.openPrintings(item.card)}
          />
        ))}
      </div>
      {items.length > visible.length ? (
        <div className="flex justify-center">
          <Button variant="outline" onClick={() => setLimit((current) => current + PAGE_SIZE)}>
            Show more ({items.length - visible.length} left)
          </Button>
        </div>
      ) : null}
    </div>
  );
}
