# Collection

Per-user, per-game card ownership. Every game with `features.collection` (`shared/games/features.ts`) gets it; nothing in it is UniVersus-specific.

## Data

| Table | Key | Notes |
| --- | --- | --- |
| `collections` | one row per (user, printing `cardId`) | `quantity`, `tradeQuantity` (binder, never above `quantity`), `oracleId` copied from the card, `game`. Art variants are separate `cards` rows sharing an `oracleId`, so per-printing ownership needs no extra model. |
| `cardPrices` | one row per printing | Integer USD cents (`marketCents`, `lowCents`), `source`, `updatedAt`. Filled by the admin mutation `cardPrices.importPrices` (keyed by `setCode` + `collectorNumber`). No price feed is wired in; without rows the UI shows "No prices yet". |

## Backend (`convex/`)

- `collections.ts`: `listOwned`, `setQuantity`, `adjustQuantity`, `addMany` (scan commit), `setTradeQuantity`, `removeFromCollection`, `getDeckNeeds`. All take `game` and go through `withResolvedGame`.
- `cardPrices.ts`: `listOwnedPrices`, `importPrices`.
- `collectionScan.ts`: `identifyCard` reads one camera frame with a vision model (needs `OPENAI_API_KEY`, rate limited per user by `collectionScanUser`) and only transcribes name / set code / collector number; matching against the catalog happens in `matchCandidates`, scoped to the game.

## Ownership rules

- A deck's need for a card is `main + side` copies; reference cards never count.
- Any owned printing of a card (same `oracleId`, else same `cardId`) satisfies a need.
- "One deck at a time" takes the largest need across decks; "All decks built" sums them (`src/lib/collection/needs.ts`).
- Relative price tiers rank a printing against the user's other priced cards (`src/lib/collection/price.ts`), so no per-game dollar scale is hard-coded.

## Client

- `CollectionProvider` (mounted once in `src/app/(app)/layout.tsx`) subscribes to `listOwned` and exposes ownership helpers. Use `useCollectionOptional()` in shared components that may render outside it.
- Collection page: `src/components/collection/` (Cards, Trade binder, Needs tabs; add-cards, printings and scan dialogs).
- Deck building: `OwnedBadge` on gallery tiles, list rows and deck rows (shows `owned/needed` against a deck); `CardCollectionControl` in the card detail dialogs; the gallery "My collection" mode is the `ownedOnly` filter, applied in `GalleryFiltersProvider`.
