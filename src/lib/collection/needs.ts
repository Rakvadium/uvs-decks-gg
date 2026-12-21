/** Mirrors `collections.getDeckNeeds`. */
export interface DeckNeed {
  deckId: string;
  deckName: string;
  format?: string;
  entries: ReadonlyArray<{ cardId: string; oracleId?: string; required: number; owned: number }>;
}

/**
 * `sequential`: decks are built one at a time, so a card shared by several decks needs only as many
 * copies as the hungriest deck. `simultaneous`: every deck stays built, so copies add up.
 */
export type NeedsMode = "sequential" | "simultaneous";

export interface ShoppingListEntry {
  /** `oracleId ?? cardId`: any printing of the card fills the need. */
  key: string;
  /** A printing to show for the card. */
  cardId: string;
  required: number;
  owned: number;
  missing: number;
  deckNames: string[];
}

export function buildShoppingList(decks: readonly DeckNeed[], mode: NeedsMode): ShoppingListEntry[] {
  const byKey = new Map<string, ShoppingListEntry>();

  for (const deck of decks) {
    for (const entry of deck.entries) {
      const key = entry.oracleId ?? entry.cardId;
      const current = byKey.get(key);
      if (!current) {
        byKey.set(key, {
          key,
          cardId: entry.cardId,
          required: entry.required,
          owned: entry.owned,
          missing: 0,
          deckNames: [deck.deckName],
        });
        continue;
      }
      current.required =
        mode === "simultaneous" ? current.required + entry.required : Math.max(current.required, entry.required);
      current.deckNames.push(deck.deckName);
    }
  }

  const list = [...byKey.values()];
  for (const entry of list) entry.missing = Math.max(0, entry.required - entry.owned);
  return list.filter((entry) => entry.missing > 0);
}

/** Copies owned beyond what the hungriest deck uses, per card key: the natural trade-binder stock. */
export function computeSurplus(
  decks: readonly DeckNeed[],
  ownedByKey: ReadonlyMap<string, number>,
): Map<string, number> {
  const maxRequired = new Map<string, number>();
  for (const deck of decks) {
    for (const entry of deck.entries) {
      const key = entry.oracleId ?? entry.cardId;
      maxRequired.set(key, Math.max(maxRequired.get(key) ?? 0, entry.required));
    }
  }
  const surplus = new Map<string, number>();
  for (const [key, owned] of ownedByKey) {
    const extra = owned - (maxRequired.get(key) ?? 0);
    if (extra > 0) surplus.set(key, extra);
  }
  return surplus;
}

/** Plain-text list ("2x Card Name") for pasting into a message or a store's bulk-buy box. */
export function formatShoppingList(lines: ReadonlyArray<{ name: string; missing: number }>): string {
  return lines.map((line) => `${line.missing}x ${line.name}`).join("\n");
}
