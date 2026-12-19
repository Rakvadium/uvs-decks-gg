# Refreshing the card catalogs

Use the deployment identified in [AGENTS.md](../AGENTS.md). Check the target explicitly for every read and write. The default checkout uses local Convex. Keep snapshots, signed URLs and generated batches under the ignored `data/` directory. A data refresh uses the deployed functions and requires no code deploy.

## Sources

- **Cyberpunk** — Run `bun scripts/import-cyberpunk-official.ts --dry-run --out data/<run>/cyberpunk/cards.json`. This fetches the [official database](https://cyberpunktcg.com/cards) and writes normalized English printings, sets, image sources and raw records. Resolve unknown set warnings in `scripts/lib/cyberpunk-official.ts` before importing. The full `--upload` mode rewrites existing printings and images. For additions, filter to the missing rows first. Download the signed images while fresh.
- **UniVersus** — The [Boss Stage gallery](https://bossstage.com/cards) exposes `data-gallery-root` and `data-gallery-index`. Fetch the index relative to that root. For card index `i`, fetch `detailsPath + Math.floor(i / chunkSize) + ".json"` under the root and read row `i % chunkSize`. Printing image paths are relative to the same root. Check the printed set and number against the scan. [UVS Ultra](https://uvsultra.online/) and [publisher reveals](https://bossstage.com/news) are useful cross-checks. Follow the [ability text rules](./universus/ability-text.md).

### UniVersus champion promos

File champion promos in the yearly promo set for the **printing year**. Use the printed set code even when the title names a different championship year. Jorge Rangel, 2025 World Champion bears `PROMO26 42`, so it belongs in Promo 2026 (`promo-2026`) as `042`.

## Additions only

1. Save each game's `cards:getCardDataVersion` and the affected sets and cards. Read all printings from the target database, including hidden variants, using a read-only Convex query with the game and set indexes. The public gallery omits variants. Compare by game, set code and collector number. Also check names, reprints, double faces and existing image keys.
2. Use the original `oracleId` for alternate art and publisher-linked reboots. Same-name alternate art uses `isVariant: true`. Distinctly named reboots remain searchable with `isVariant: false`. Give genuinely new cards a stable ID. Preserve the publisher card ID for Cyberpunk. Where numbers collide, keep the base number and distinguish the extra printing with a suffix such as `-cr` for chrome.
3. Use the target's `ADMIN_API_KEY` and Convex site origin. POST WebP bytes to `/admin/upload-card-image?setCode=<lowercase-set>&fileName=<lowercase-number>`. Verify the returned key and public bytes. This endpoint replaces existing images at the same key.
4. POST only new sets to `/admin/upsert-set`, then batches of missing cards to `/admin/upsert-cards-batch` with `{ game, cards }`. Check inserted, updated and failed counts. Re-read the rows before publishing. On a partial run, recompute the difference.
5. Run `catalogRelease:releaseCatalogInternal` once per changed game with `{ game: "uvs" }` or `{ game: "cyberpunk" }` on the same deployment. It rebuilds aggregates and publishes the versioned gallery. Verify the new public catalog, the count of new gallery entries and `cards:getCardVariants` for alternate printings. Existing clients pick up the version through `cards:getCardDataVersion`.
