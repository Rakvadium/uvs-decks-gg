"use client";

import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { useGameFeatures, useGameId } from "@/games/game-context";
import { toastConvexError } from "@/lib/convex-error-toast";

export type CollectionRow = FunctionReturnType<typeof api.collections.listOwned>[number];

/** The slice of a card the collection needs to match ownership across printings. */
export type CollectionCardRef = { _id: string; oracleId?: string };

export interface CollectionContextValue {
  /** The game's `collection` feature is on and the viewer is signed in. */
  enabled: boolean;
  isLoading: boolean;
  rows: readonly CollectionRow[];
  totalCopies: number;
  /** Copies of this exact printing. */
  getPrintingQuantity: (cardId: string) => number;
  /** Copies of the card across every printing (art variants count toward the same card). */
  getOwnedQuantity: (card: CollectionCardRef) => number;
  getTradeQuantity: (cardId: string) => number;
  ownsCard: (card: CollectionCardRef) => boolean;
  setQuantity: (cardId: string, quantity: number) => Promise<void>;
  adjustQuantity: (cardId: string, delta: number) => Promise<void>;
  setTradeQuantity: (cardId: string, quantity: number) => Promise<void>;
  removeCard: (cardId: string) => Promise<void>;
}

const EMPTY_ROWS: readonly CollectionRow[] = [];

const CollectionContext = createContext<CollectionContextValue | null>(null);

/** Per-game ownership of the signed-in user, shared by the collection page, gallery and deck builder. */
export function CollectionProvider({ children }: { children: ReactNode }) {
  const game = useGameId();
  const features = useGameFeatures();
  const { isAuthenticated } = useConvexAuth();
  const enabled = features.collection && isAuthenticated;

  const owned = useQuery(api.collections.listOwned, enabled ? { game } : "skip");
  const rows = owned ?? EMPTY_ROWS;

  const setQuantityMutation = useMutation(api.collections.setQuantity).withOptimisticUpdate(
    (store, args) => {
      const key = { game: args.game };
      const current = store.getQuery(api.collections.listOwned, key);
      if (!current) return;
      const quantity = Math.max(0, Math.floor(args.quantity));
      const next = current.flatMap((row) => {
        if (row.cardId !== args.cardId) return [row];
        if (quantity === 0) return [];
        return [{ ...row, quantity, tradeQuantity: Math.min(row.tradeQuantity, quantity) }];
      });
      store.setQuery(api.collections.listOwned, key, next);
    },
  );
  const adjustQuantityMutation = useMutation(api.collections.adjustQuantity).withOptimisticUpdate(
    (store, args) => {
      const key = { game: args.game };
      const current = store.getQuery(api.collections.listOwned, key);
      if (!current) return;
      const next = current.flatMap((row) => {
        if (row.cardId !== args.cardId) return [row];
        const quantity = row.quantity + Math.trunc(args.delta);
        if (quantity <= 0) return [];
        return [{ ...row, quantity, tradeQuantity: Math.min(row.tradeQuantity, quantity) }];
      });
      store.setQuery(api.collections.listOwned, key, next);
    },
  );
  const setTradeQuantityMutation = useMutation(api.collections.setTradeQuantity);
  const removeMutation = useMutation(api.collections.removeCard);

  const { byCard, byOracle, totalCopies } = useMemo(() => {
    const byCard = new Map<string, CollectionRow>();
    const byOracle = new Map<string, number>();
    let totalCopies = 0;
    for (const row of rows) {
      byCard.set(row.cardId, row);
      const key = row.oracleId ?? row.cardId;
      byOracle.set(key, (byOracle.get(key) ?? 0) + row.quantity);
      totalCopies += row.quantity;
    }
    return { byCard, byOracle, totalCopies };
  }, [rows]);

  const getPrintingQuantity = useCallback((cardId: string) => byCard.get(cardId)?.quantity ?? 0, [byCard]);
  const getOwnedQuantity = useCallback(
    (card: CollectionCardRef) => byOracle.get(card.oracleId ?? card._id) ?? 0,
    [byOracle],
  );
  const getTradeQuantity = useCallback((cardId: string) => byCard.get(cardId)?.tradeQuantity ?? 0, [byCard]);
  const ownsCard = useCallback((card: CollectionCardRef) => getOwnedQuantity(card) > 0, [getOwnedQuantity]);

  const guarded = useCallback(
    <Args extends unknown[]>(fallback: string, run: (...args: Args) => Promise<unknown>) =>
      async (...args: Args) => {
        try {
          await run(...args);
        } catch (error) {
          toastConvexError(error, fallback);
        }
      },
    [],
  );

  const actions = useMemo(
    () => ({
      setQuantity: guarded("Could not update your collection", (cardId: string, quantity: number) =>
        setQuantityMutation({ game, cardId: cardId as Id<"cards">, quantity }),
      ),
      adjustQuantity: guarded("Could not update your collection", (cardId: string, delta: number) =>
        adjustQuantityMutation({ game, cardId: cardId as Id<"cards">, delta }),
      ),
      setTradeQuantity: guarded("Could not update your trade binder", (cardId: string, quantity: number) =>
        setTradeQuantityMutation({ cardId: cardId as Id<"cards">, tradeQuantity: quantity }),
      ),
      removeCard: guarded("Could not remove the card", (cardId: string) =>
        removeMutation({ cardId: cardId as Id<"cards"> }),
      ),
    }),
    [guarded, game, setQuantityMutation, adjustQuantityMutation, setTradeQuantityMutation, removeMutation],
  );

  const value = useMemo(
    (): CollectionContextValue => ({
      enabled,
      isLoading: enabled && owned === undefined,
      rows,
      totalCopies,
      getPrintingQuantity,
      getOwnedQuantity,
      getTradeQuantity,
      ownsCard,
      ...actions,
    }),
    [enabled, owned, rows, totalCopies, getPrintingQuantity, getOwnedQuantity, getTradeQuantity, ownsCard, actions],
  );

  return <CollectionContext.Provider value={value}>{children}</CollectionContext.Provider>;
}

export function useCollection(): CollectionContextValue {
  const context = useContext(CollectionContext);
  if (!context) throw new Error("useCollection must be used within CollectionProvider");
  return context;
}

/** For shared components (gallery, deck builder) that also render where no provider is mounted. */
export function useCollectionOptional(): CollectionContextValue | null {
  return useContext(CollectionContext);
}
