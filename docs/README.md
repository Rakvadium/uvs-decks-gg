# Reference documentation

Lean, code-referenced contracts for `tcgdecks.gg`. Agent safety rules and commands live in [`AGENTS.md`](../AGENTS.md).

| Doc | Scope |
| --- | --- |
| [local-convex.md](./local-convex.md) | Local Convex backend, multi-game `*.tcgdecks.localhost` URLs, test seeding, snapshot refresh, worktrees |
| [multi-game.md](./multi-game.md) | Game modules, host routing, auth handoff, game-scoped schema/indexes, storage keys |
| [collection.md](./collection.md) | Collection, trade binder, prices, deck needs, camera scan, ownership in the deck builder |
| [games/cyberpunk.md](./games/cyberpunk.md) | Cyberpunk TCG rules, card schema extensions, deck setup, gallery filters, UI |
| [card-refresh.md](./card-refresh.md) | Check both publishers for new cards, import missing printings, and verify a catalog release |
| [UI_UX_DESIGN.md](./UI_UX_DESIGN.md) | Design tokens, ladders, shared primitives, and `design/*` ESLint rules |
| [universus/ability-text.md](./universus/ability-text.md) | UniVersus `cards.text` normalization rules (reminders vs abilities, colons) |
| [implementation/notes/legality-dates.md](./implementation/notes/legality-dates.md) | `setLegality.rotatesOutAt` vs `cardLegality.effectiveDate` timestamp semantics |
| [implementation/mcp-server.md](./implementation/mcp-server.md) | Remote Streamable HTTP MCP server, OAuth 2.1 + PKCE + DCR, Stripe Pro billing, and `feature_request` routing |
