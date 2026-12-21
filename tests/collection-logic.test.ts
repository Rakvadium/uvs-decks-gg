import { describe, expect, test } from "bun:test";
import { buildPriceTiers, formatCents } from "../src/lib/collection/price";
import { buildShoppingList, computeSurplus, formatShoppingList, type DeckNeed } from "../src/lib/collection/needs";

const decks: DeckNeed[] = [
  {
    deckId: "d1",
    deckName: "Aggro",
    entries: [
      { cardId: "a1", oracleId: "A", required: 3, owned: 1 },
      { cardId: "b1", oracleId: "B", required: 2, owned: 2 },
    ],
  },
  {
    deckId: "d2",
    deckName: "Control",
    entries: [
      { cardId: "a2", oracleId: "A", required: 2, owned: 1 },
      { cardId: "c1", required: 1, owned: 0 },
    ],
  },
];

describe("buildShoppingList", () => {
  test("sequential takes the hungriest deck per card", () => {
    const list = buildShoppingList(decks, "sequential");
    const a = list.find((e) => e.key === "A");
    expect(a?.required).toBe(3);
    expect(a?.missing).toBe(2);
    expect(list.find((e) => e.key === "B")).toBeUndefined();
    expect(list.find((e) => e.key === "c1")?.missing).toBe(1);
  });

  test("simultaneous adds copies across decks", () => {
    const a = buildShoppingList(decks, "simultaneous").find((e) => e.key === "A");
    expect(a?.required).toBe(5);
    expect(a?.missing).toBe(4);
    expect(a?.deckNames).toEqual(["Aggro", "Control"]);
  });

  test("formats a pasteable list", () => {
    expect(formatShoppingList([{ name: "Sword", missing: 2 }])).toBe("2x Sword");
  });
});

describe("computeSurplus", () => {
  test("is owned copies beyond the largest deck need", () => {
    const surplus = computeSurplus(decks, new Map([["A", 5], ["B", 2], ["Z", 3]]));
    expect(surplus.get("A")).toBe(2);
    expect(surplus.has("B")).toBe(false);
    expect(surplus.get("Z")).toBe(3);
  });
});

describe("buildPriceTiers", () => {
  test("shows no tier for small collections", () => {
    expect(buildPriceTiers([1, 2, 3])(2)).toBeNull();
  });

  test("ranks a price against the rest of the collection", () => {
    const prices = Array.from({ length: 20 }, (_, i) => (i + 1) * 100);
    const tierOf = buildPriceTiers(prices);
    expect(tierOf(2000)).toBe("chase");
    expect(tierOf(1700)).toBe("high");
    expect(tierOf(1000)).toBe("mid");
    expect(tierOf(100)).toBe("low");
    expect(tierOf(undefined)).toBeNull();
  });
});

test("formatCents", () => {
  expect(formatCents(1999)).toBe("$19.99");
});
