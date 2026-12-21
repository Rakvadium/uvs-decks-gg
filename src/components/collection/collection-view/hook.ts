import { useEffect, useMemo, useState } from "react";
import { useConvexAuth, useQuery } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { useGameId } from "@/games/game-context";
import { useCardCatalog } from "@/lib/universus/card-data-provider";
import type { CachedCard } from "@/lib/universus/card-store";
import { useCollection } from "@/providers/CollectionProvider";
import { buildPriceTiers, type PriceTier } from "@/lib/collection/price";
import { buildShoppingList, computeSurplus, type NeedsMode } from "@/lib/collection/needs";

export type CollectionTab = "cards" | "binder" | "needs";
export type CollectionSort = "name" | "quantity" | "value" | "set";

export interface CollectionItem {
  cardId: string;
  card: CachedCard;
  quantity: number;
  tradeQuantity: number;
  /** Unit market price in cents; undefined when no price is loaded for this printing. */
  unitCents?: number;
  tier: PriceTier | null;
}

function compareText(a: string | undefined, b: string | undefined) {
  return (a ?? "").localeCompare(b ?? "", undefined, { numeric: true, sensitivity: "base" });
}

export function useCollectionViewModel() {
  const { isAuthenticated, isLoading: authLoading } = useConvexAuth();
  const game = useGameId();
  const collection = useCollection();
  const catalog = useCardCatalog();

  const [tab, setTab] = useState<CollectionTab>("cards");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<CollectionSort>("name");
  const [needsMode, setNeedsMode] = useState<NeedsMode>("sequential");

  const prices = useQuery(api.cardPrices.listOwnedPrices, collection.enabled ? { game } : "skip");
  const deckNeeds = useQuery(api.collections.getDeckNeeds, collection.enabled ? { game } : "skip");

  const byId = catalog.index?.byId;
  const { ensureCards } = catalog;
  const rows = collection.rows;

  // Printings outside the gallery catalog (alt arts) load on demand.
  useEffect(() => {
    if (!byId) return;
    const missing = rows.filter((row) => !byId.has(row.cardId)).map((row) => row.cardId);
    if (missing.length > 0) ensureCards(missing);
  }, [rows, byId, ensureCards]);

  const priceByCard = useMemo(() => new Map((prices ?? []).map((p) => [p.cardId as string, p.marketCents])), [prices]);
  const tierOf = useMemo(() => buildPriceTiers([...priceByCard.values()]), [priceByCard]);

  const allItems = useMemo<CollectionItem[]>(() => {
    if (!byId) return [];
    const items: CollectionItem[] = [];
    for (const row of rows) {
      const card = byId.get(row.cardId);
      if (!card) continue;
      const unitCents = priceByCard.get(row.cardId);
      items.push({
        cardId: row.cardId,
        card,
        quantity: row.quantity,
        tradeQuantity: row.tradeQuantity,
        unitCents,
        tier: tierOf(unitCents),
      });
    }
    return items;
  }, [rows, byId, priceByCard, tierOf]);

  const items = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const filtered = needle
      ? allItems.filter(
          ({ card }) =>
            card.name.toLowerCase().includes(needle) ||
            (card.setCode ?? "").toLowerCase().includes(needle) ||
            (card.setName ?? "").toLowerCase().includes(needle),
        )
      : allItems;

    return [...filtered].sort((a, b) => {
      switch (sort) {
        case "quantity":
          return b.quantity - a.quantity || compareText(a.card.name, b.card.name);
        case "value":
          return (b.unitCents ?? -1) * b.quantity - (a.unitCents ?? -1) * a.quantity || compareText(a.card.name, b.card.name);
        case "set":
          return (
            compareText(a.card.setCode, b.card.setCode) ||
            compareText(a.card.collectorNumber, b.card.collectorNumber) ||
            compareText(a.card.name, b.card.name)
          );
        default:
          return compareText(a.card.name, b.card.name);
      }
    });
  }, [allItems, search, sort]);

  const binderItems = useMemo(() => items.filter((item) => item.tradeQuantity > 0), [items]);

  const stats = useMemo(() => {
    let valueCents = 0;
    let pricedCopies = 0;
    let binderCopies = 0;
    let binderValueCents = 0;
    for (const item of allItems) {
      binderCopies += item.tradeQuantity;
      if (item.unitCents !== undefined) {
        valueCents += item.unitCents * item.quantity;
        pricedCopies += item.quantity;
        binderValueCents += item.unitCents * item.tradeQuantity;
      }
    }
    return {
      uniquePrintings: rows.length,
      totalCopies: collection.totalCopies,
      valueCents,
      pricedCopies,
      hasPrices: priceByCard.size > 0,
      binderCopies,
      binderValueCents,
    };
  }, [allItems, rows.length, collection.totalCopies, priceByCard]);

  const shoppingList = useMemo(() => buildShoppingList(deckNeeds ?? [], needsMode), [deckNeeds, needsMode]);

  // Cards the shopping list and the decks reference must resolve to names and art.
  useEffect(() => {
    if (!byId || !deckNeeds) return;
    const ids = deckNeeds.flatMap((deck) => deck.entries.map((entry) => entry.cardId));
    const missing = ids.filter((id) => !byId.has(id));
    if (missing.length > 0) ensureCards(missing);
  }, [deckNeeds, byId, ensureCards]);

  /** Copies of each card (any printing) beyond what the biggest deck uses. */
  const surplusByKey = useMemo(() => {
    const ownedByKey = new Map<string, number>();
    for (const row of rows) {
      const key = row.oracleId ?? row.cardId;
      ownedByKey.set(key, (ownedByKey.get(key) ?? 0) + row.quantity);
    }
    return computeSurplus(deckNeeds ?? [], ownedByKey);
  }, [rows, deckNeeds]);

  return {
    game,
    isAuthenticated,
    authLoading,
    collection,
    catalogReady: catalog.isCatalogIndexReady,
    getCardById: (id: string) => byId?.get(id),
    tab,
    setTab,
    search,
    setSearch,
    sort,
    setSort,
    needsMode,
    setNeedsMode,
    allItems,
    items,
    binderItems,
    stats,
    deckNeeds,
    shoppingList,
    surplusByKey,
  };
}

export type CollectionViewModel = ReturnType<typeof useCollectionViewModel>;
