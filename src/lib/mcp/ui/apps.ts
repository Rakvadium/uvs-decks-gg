import { PUBLIC_R2_BASE_URL } from "../../../../convex/publicCardUrls";

/** Official MCP Apps (SEP-1865) extension capability identifier. */
export const MCP_APP_EXTENSION_ID = "io.modelcontextprotocol/ui";

/** Official MCP Apps (SEP-1865) resource MIME type. */
export const MCP_APP_RESOURCE_MIME_TYPE = "text/html;profile=mcp-app";

/** Legacy tool metadata key populated alongside `_meta.ui.resourceUri` for older hosts. */
export const MCP_APP_RESOURCE_URI_META_KEY = "ui/resourceUri";

/** Latest MCP Apps iframe JSON-RPC protocol version supported by Claude. */
export const MCP_APP_PROTOCOL_VERSION = "2026-01-26";

export const CARD_GALLERY_APP_URI = "ui://tcgdecks/card-gallery.html";
export const DECK_VIEWER_APP_URI = "ui://tcgdecks/deck-viewer.html";

export const MCP_APP_ALLOWED_IMAGE_ORIGINS = [
  PUBLIC_R2_BASE_URL,
  "https://tcgdecks.gg",
] as const;

/**
 * Builds the standard `_meta` block attached to visual MCP tools so MCP Apps hosts
 * (Claude.ai, Claude Desktop, ChatGPT, etc.) render the linked `ui://` resource.
 */
export function buildMcpAppToolMeta(resourceUri: string): Record<string, unknown> {
  return {
    ui: {
      resourceUri,
      visibility: ["model", "app"],
    },
    [MCP_APP_RESOURCE_URI_META_KEY]: resourceUri,
  };
}

/**
 * Builds the `_meta` block attached to both `resources/list` entries and `resources/read`
 * content items so the host sandbox CSP allows direct `<img>` loading from TCGDecks R2.
 */
export function buildMcpAppResourceMeta(): Record<string, unknown> {
  return {
    ui: {
      csp: {
        resourceDomains: [...MCP_APP_ALLOWED_IMAGE_ORIGINS],
      },
      prefersBorder: true,
    },
  };
}

const SHARED_BASE_CSS = `
:root {
  color-scheme: light dark;
  --bg: var(--color-background-primary, #ffffff);
  --bg-subtle: var(--color-background-secondary, #f5f5f7);
  --bg-elevated: var(--color-background-tertiary, #eceef2);
  --fg: var(--color-text-primary, #14151a);
  --fg-muted: var(--color-text-secondary, #5a6070);
  --fg-faint: var(--color-text-tertiary, #808699);
  --border: var(--color-border-primary, rgba(20, 21, 26, 0.12));
  --border-strong: var(--color-border-secondary, rgba(20, 21, 26, 0.22));
  --accent: #3b82f6;
  --accent-soft: rgba(59, 130, 246, 0.12);
  --success: #16a34a;
  --success-soft: rgba(22, 163, 74, 0.14);
  --danger: #dc2626;
  --danger-soft: rgba(220, 38, 38, 0.14);
  --radius-sm: var(--border-radius-sm, 6px);
  --radius-md: var(--border-radius-md, 10px);
  --radius-lg: var(--border-radius-lg, 14px);
  --font-sans-stack: var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
}

:root[data-theme="dark"] {
  --bg: var(--color-background-primary, #16171d);
  --bg-subtle: var(--color-background-secondary, #1f2129);
  --bg-elevated: var(--color-background-tertiary, #282b36);
  --fg: var(--color-text-primary, #f3f4f6);
  --fg-muted: var(--color-text-secondary, #a1a7b8);
  --fg-faint: var(--color-text-tertiary, #7a8194);
  --border: var(--color-border-primary, rgba(255, 255, 255, 0.12));
  --border-strong: var(--color-border-secondary, rgba(255, 255, 255, 0.22));
  --accent: #60a5fa;
  --accent-soft: rgba(96, 165, 250, 0.18);
  --success: #4ade80;
  --success-soft: rgba(74, 222, 128, 0.16);
  --danger: #f87171;
  --danger-soft: rgba(248, 113, 113, 0.16);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    --bg: var(--color-background-primary, #16171d);
    --bg-subtle: var(--color-background-secondary, #1f2129);
    --bg-elevated: var(--color-background-tertiary, #282b36);
    --fg: var(--color-text-primary, #f3f4f6);
    --fg-muted: var(--color-text-secondary, #a1a7b8);
    --fg-faint: var(--color-text-tertiary, #7a8194);
    --border: var(--color-border-primary, rgba(255, 255, 255, 0.12));
    --border-strong: var(--color-border-secondary, rgba(255, 255, 255, 0.22));
    --accent: #60a5fa;
    --accent-soft: rgba(96, 165, 250, 0.18);
    --success: #4ade80;
    --success-soft: rgba(74, 222, 128, 0.16);
    --danger: #f87171;
    --danger-soft: rgba(248, 113, 113, 0.16);
  }
}

* {
  box-sizing: border-box;
}

html, body {
  margin: 0;
  padding: 0;
  background: var(--bg);
  color: var(--fg);
  font-family: var(--font-sans-stack);
  font-size: 13px;
  line-height: 1.45;
  -webkit-font-smoothing: antialiased;
}

.app-root {
  padding: 12px 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.header-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.header-title-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.app-title {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  letter-spacing: -0.01em;
}

.header-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  background: var(--bg-subtle);
  color: var(--fg-muted);
  border: 1px solid var(--border);
  white-space: nowrap;
}

.pill-accent {
  background: var(--accent-soft);
  color: var(--accent);
  border-color: transparent;
}

.pill-success {
  background: var(--success-soft);
  color: var(--success);
  border-color: transparent;
}

.pill-danger {
  background: var(--danger-soft);
  color: var(--danger);
  border-color: transparent;
}

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 5px 10px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--bg-subtle);
  color: var(--fg);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: background 120ms ease, border-color 120ms ease;
}

.btn:hover {
  background: var(--bg-elevated);
  border-color: var(--border-strong);
}

.btn-active {
  background: var(--accent-soft);
  color: var(--accent);
  border-color: var(--accent);
}

.search-input {
  padding: 5px 10px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--bg-subtle);
  color: var(--fg);
  font: inherit;
  font-size: 12px;
  min-width: 150px;
}

.search-input:focus {
  outline: 2px solid var(--accent);
  outline-offset: -1px;
}

.card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(136px, 1fr));
  gap: 10px;
}

.card-tile {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--bg-subtle);
  color: var(--fg);
  text-align: left;
  cursor: pointer;
  overflow: hidden;
  transition: transform 140ms ease, border-color 140ms ease, box-shadow 140ms ease;
}

.card-tile:hover {
  transform: translateY(-2px);
  border-color: var(--accent);
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.14);
}

.card-tile.selected {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px var(--accent-soft);
}

.card-art-frame {
  position: relative;
  width: 100%;
  aspect-ratio: 63 / 88;
  background: var(--bg-elevated);
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
}

.card-art-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.card-art-fallback {
  padding: 10px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  color: var(--fg-muted);
  font-size: 11px;
}

.card-art-fallback strong {
  color: var(--fg);
  font-size: 12px;
}

.qty-badge {
  position: absolute;
  top: 6px;
  left: 6px;
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(12, 13, 18, 0.86);
  color: #ffffff;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.01em;
  border: 1px solid rgba(255, 255, 255, 0.2);
}

.corner-badge {
  position: absolute;
  top: 6px;
  right: 6px;
  padding: 2px 6px;
  border-radius: 999px;
  background: rgba(12, 13, 18, 0.82);
  color: #ffffff;
  font-size: 10px;
  font-weight: 600;
  border: 1px solid rgba(255, 255, 255, 0.18);
}

.card-tile-meta {
  padding: 0 8px 8px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.card-tile-name {
  font-size: 12px;
  font-weight: 600;
  line-height: 1.25;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card-tile-sub {
  font-size: 11px;
  color: var(--fg-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.card-list-row {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  padding: 6px 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--bg-subtle);
  color: var(--fg);
  text-align: left;
  cursor: pointer;
}

.card-list-row:hover {
  border-color: var(--accent);
}

.card-list-thumb {
  width: 44px;
  aspect-ratio: 63 / 88;
  border-radius: 4px;
  object-fit: cover;
  background: var(--bg-elevated);
}

.inspector {
  display: grid;
  grid-template-columns: minmax(150px, 210px) minmax(0, 1fr);
  gap: 14px;
  padding: 12px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-lg);
  background: var(--bg-subtle);
}

@media (max-width: 520px) {
  .inspector {
    grid-template-columns: 1fr;
  }
  .inspector-art-col {
    max-width: 220px;
    margin: 0 auto;
    width: 100%;
  }
}

.inspector-art-col {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.inspector-art-frame {
  width: 100%;
  aspect-ratio: 63 / 88;
  border-radius: var(--radius-md);
  overflow: hidden;
  background: var(--bg-elevated);
  border: 1px solid var(--border);
  display: flex;
  align-items: center;
  justify-content: center;
}

.inspector-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.inspector-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.inspector-title {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.2;
}

.inspector-subname {
  font-size: 12px;
  color: var(--fg-muted);
  margin-top: 2px;
}

.stat-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.ability-box {
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  background: var(--bg);
  border: 1px solid var(--border);
  white-space: pre-wrap;
  font-size: 12px;
  line-height: 1.5;
}

.state-box {
  padding: 22px 16px;
  border-radius: var(--radius-md);
  border: 1px dashed var(--border-strong);
  background: var(--bg-subtle);
  text-align: center;
  color: var(--fg-muted);
}

.muted-note {
  font-size: 11px;
  color: var(--fg-faint);
}
`;

function buildMcpAppBridgeScript(appName: string): string {
  return `
(function () {
  var PROTOCOL_VERSION = ${JSON.stringify(MCP_APP_PROTOCOL_VERSION)};
  var APP_NAME = ${JSON.stringify(appName)};
  var ALLOWED_IMG_ORIGINS = ${JSON.stringify(MCP_APP_ALLOWED_IMAGE_ORIGINS)};
  var nextId = 2;
  var initSent = false;
  var resizeQueued = false;
  var lastWidth = 0;
  var lastHeight = 0;
  var handlers = {
    onToolInput: null,
    onToolResult: null,
    onToolCancelled: null
  };

  function post(msg) {
    try {
      window.parent.postMessage(msg, "*");
    } catch (_err) {
      // Ignore postMessage failures when previewed standalone.
    }
  }

  function applyHostContext(ctx) {
    if (!ctx || typeof ctx !== "object") return;
    if (ctx.theme === "dark" || ctx.theme === "light") {
      document.documentElement.setAttribute("data-theme", ctx.theme);
      document.documentElement.style.colorScheme = ctx.theme;
    }
    if (ctx.styles && ctx.styles.variables && typeof ctx.styles.variables === "object") {
      var vars = ctx.styles.variables;
      for (var key in vars) {
        if (Object.prototype.hasOwnProperty.call(vars, key) && typeof vars[key] === "string") {
          document.documentElement.style.setProperty(key, vars[key]);
        }
      }
    }
    if (ctx.styles && ctx.styles.css && typeof ctx.styles.css.fonts === "string") {
      if (!document.getElementById("__mcp-host-fonts")) {
        var styleEl = document.createElement("style");
        styleEl.id = "__mcp-host-fonts";
        styleEl.textContent = ctx.styles.css.fonts;
        document.head.appendChild(styleEl);
      }
    }
  }

  function reportSize() {
    if (resizeQueued) return;
    resizeQueued = true;
    requestAnimationFrame(function () {
      resizeQueued = false;
      var root = document.documentElement;
      var prev = root.style.height;
      root.style.height = "max-content";
      var h = Math.max(Math.ceil(root.getBoundingClientRect().height), 120);
      root.style.height = prev;
      var w = Math.ceil(window.innerWidth);
      if (w !== lastWidth || h !== lastHeight) {
        lastWidth = w;
        lastHeight = h;
        post({
          jsonrpc: "2.0",
          method: "ui/notifications/size-changed",
          params: { width: w, height: h }
        });
      }
    });
  }

  function startAutoResize() {
    reportSize();
    if (typeof ResizeObserver === "function") {
      var ro = new ResizeObserver(reportSize);
      ro.observe(document.documentElement);
      if (document.body) ro.observe(document.body);
    }
  }

  function parseToolResult(params) {
    if (!params || typeof params !== "object") return null;
    if (params.structuredContent && typeof params.structuredContent === "object") {
      return params.structuredContent;
    }
    if (Array.isArray(params.content)) {
      for (var i = 0; i < params.content.length; i++) {
        var block = params.content[i];
        if (block && block.type === "text" && typeof block.text === "string") {
          try {
            return JSON.parse(block.text);
          } catch (_err) {
            return { rawText: block.text };
          }
        }
      }
    }
    return null;
  }

  window.addEventListener("message", function (event) {
    var msg = event.data;
    if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0") return;

    if (msg.id === 1 && Object.prototype.hasOwnProperty.call(msg, "result")) {
      if (msg.result && msg.result.hostContext) {
        applyHostContext(msg.result.hostContext);
      }
      post({
        jsonrpc: "2.0",
        method: "ui/notifications/initialized",
        params: {}
      });
      startAutoResize();
      return;
    }

    if (msg.method === "ping" && msg.id !== undefined) {
      post({ jsonrpc: "2.0", id: msg.id, result: {} });
      return;
    }

    if (msg.method === "ui/resource-teardown" && msg.id !== undefined) {
      post({ jsonrpc: "2.0", id: msg.id, result: {} });
      return;
    }

    if (msg.method === "ui/notifications/host-context-changed") {
      applyHostContext(msg.params);
      return;
    }

    if (msg.method === "ui/notifications/tool-input") {
      if (handlers.onToolInput) handlers.onToolInput(msg.params && msg.params.arguments);
      reportSize();
      return;
    }

    if (msg.method === "ui/notifications/tool-result") {
      var parsed = parseToolResult(msg.params);
      if (handlers.onToolResult) {
        handlers.onToolResult(parsed, Boolean(msg.params && msg.params.isError));
      }
      reportSize();
      return;
    }

    if (msg.method === "ui/notifications/tool-cancelled") {
      if (handlers.onToolCancelled) handlers.onToolCancelled(msg.params && msg.params.reason);
      reportSize();
    }
  });

  function isSafeImageUrl(url) {
    if (typeof url !== "string" || !url) return false;
    try {
      var parsed = new URL(url);
      if (parsed.protocol !== "https:") return false;
      for (var i = 0; i < ALLOWED_IMG_ORIGINS.length; i++) {
        if (parsed.origin === ALLOWED_IMG_ORIGINS[i]) return true;
      }
      return false;
    } catch (_err) {
      return false;
    }
  }

  function openExternalLink(url) {
    if (typeof url !== "string") return;
    try {
      var parsed = new URL(url);
      if (parsed.protocol !== "https:") return;
    } catch (_err) {
      return;
    }
    post({
      jsonrpc: "2.0",
      id: nextId++,
      method: "ui/open-link",
      params: { url: url }
    });
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function createCardImageNode(card, imageUrlOverride, altSuffix) {
    var src = imageUrlOverride || (card && card.imageUrl);
    var frame = el("div", "card-art-frame");
    if (isSafeImageUrl(src)) {
      var img = document.createElement("img");
      img.className = "card-art-img";
      img.src = src;
      img.alt = (card && card.name ? card.name : "Card") + (altSuffix ? " (" + altSuffix + ")" : "");
      img.loading = "lazy";
      img.decoding = "async";
      img.addEventListener("load", reportSize);
      img.addEventListener("error", function () {
        frame.textContent = "";
        frame.appendChild(createFallback(card));
        reportSize();
      });
      frame.appendChild(img);
    } else {
      frame.appendChild(createFallback(card));
    }
    return frame;
  }

  function createFallback(card) {
    var box = el("div", "card-art-fallback");
    box.appendChild(el("strong", "", card && card.name ? card.name : "Card"));
    if (card && card.type) box.appendChild(el("span", "", card.type));
    if (card && card.setCode) box.appendChild(el("span", "", card.setCode));
    return box;
  }

  function buildStatPills(card) {
    var pills = [];
    if (!card) return pills;
    if (card.type) pills.push({ label: card.type, cls: "pill pill-accent" });
    if (card.rarity) pills.push({ label: card.rarity, cls: "pill" });
    if (card.setCode) {
      var setLabel = card.collectorNumber ? card.setCode + " #" + card.collectorNumber : card.setCode;
      pills.push({ label: setLabel, cls: "pill" });
    }
    if (card.difficulty !== undefined) pills.push({ label: "Diff " + card.difficulty, cls: "pill" });
    if (card.control !== undefined) pills.push({ label: "Chk " + card.control, cls: "pill" });
    if (card.speed !== undefined || card.damage !== undefined) {
      var atk = (card.speed !== undefined ? card.speed : "?") + " " + (card.attackZone || "") + " / " + (card.damage !== undefined ? card.damage : "?") + " dmg";
      pills.push({ label: atk.replace(/\\s+/g, " ").trim(), cls: "pill" });
    }
    if (card.blockModifier !== undefined) {
      var blk = "+" + card.blockModifier + (card.blockZone ? " " + card.blockZone : "") + " blk";
      pills.push({ label: blk, cls: "pill" });
    }
    if (card.handSize !== undefined || card.health !== undefined) {
      pills.push({
        label: "Hand " + (card.handSize !== undefined ? card.handSize : "?") + " / HP " + (card.health !== undefined ? card.health : "?"),
        cls: "pill"
      });
    }
    if (card.color) pills.push({ label: card.color, cls: "pill" });
    if (card.cost !== undefined) pills.push({ label: "Cost " + card.cost, cls: "pill" });
    if (card.power !== undefined) pills.push({ label: "Power " + card.power, cls: "pill" });
    if (card.ram !== undefined) pills.push({ label: "RAM " + card.ram, cls: "pill" });
    return pills;
  }

  function compactCardSubtitle(card) {
    if (!card) return "";
    var parts = [];
    if (card.type) parts.push(card.type);
    if (card.difficulty !== undefined && card.control !== undefined) {
      parts.push("D" + card.difficulty + " / C" + card.control);
    } else if (card.cost !== undefined) {
      parts.push("Cost " + card.cost + (card.power !== undefined ? " · P" + card.power : ""));
    }
    if (card.setCode) parts.push(card.setCode);
    return parts.join(" · ");
  }

  function splitPipeList(val) {
    if (typeof val !== "string" || !val.trim()) return [];
    return val.split("|").map(function (s) { return s.trim(); }).filter(Boolean);
  }

  function connect(opts) {
    handlers.onToolInput = opts.onToolInput || null;
    handlers.onToolResult = opts.onToolResult || null;
    handlers.onToolCancelled = opts.onToolCancelled || null;
    if (initSent) return;
    initSent = true;
    post({
      jsonrpc: "2.0",
      id: 1,
      method: "ui/initialize",
      params: {
        appInfo: { name: APP_NAME, version: "1.0.0" },
        appCapabilities: { availableDisplayModes: ["inline"] },
        protocolVersion: PROTOCOL_VERSION
      }
    });
  }

  window.__tcgDecksMcp = {
    connect: connect,
    reportSize: reportSize,
    openExternalLink: openExternalLink,
    isSafeImageUrl: isSafeImageUrl,
    el: el,
    createCardImageNode: createCardImageNode,
    buildStatPills: buildStatPills,
    compactCardSubtitle: compactCardSubtitle,
    splitPipeList: splitPipeList
  };
})();
`;
}

/**
 * Renders the self-contained MCP App HTML view for `search_cards`, `get_cards`,
 * `get_card`, `list_characters`, and `get_collection`.
 */
export function renderCardGalleryAppHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>TCGDecks.gg Card Gallery</title>
<style>${SHARED_BASE_CSS}
.variant-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
.variant-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  width: 78px;
  padding: 4px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--fg);
  cursor: pointer;
  font-size: 10px;
}
.variant-btn:hover {
  border-color: var(--accent);
}
.variant-btn .card-art-frame {
  border-radius: 4px;
}
</style>
</head>
<body>
<div id="root" class="app-root">
  <div class="state-box">Loading cards from TCGDecks.gg...</div>
</div>
<script>${buildMcpAppBridgeScript("tcgdecks-card-gallery")}</script>
<script>
(function () {
  var mcp = window.__tcgDecksMcp;
  var root = document.getElementById("root");
  var state = {
    mode: "loading",
    title: "TCGDecks.gg Cards",
    subtitle: "",
    items: [],
    singleDetail: null,
    selectedCardId: null,
    showingBack: false,
    viewMode: "grid",
    filterText: "",
    errorMessage: null
  };

  function normalizePayload(data, isError) {
    state.errorMessage = null;
    state.selectedCardId = null;
    state.showingBack = false;
    state.filterText = "";
    state.singleDetail = null;

    if (isError || (data && data.error)) {
      state.mode = "error";
      state.errorMessage = (data && data.error && data.error.message) || (data && data.rawText) || "Tool returned an error.";
      return;
    }

    if (!data || typeof data !== "object") {
      state.mode = "empty";
      return;
    }

    if (data.card && typeof data.card === "object") {
      state.mode = "single";
      state.singleDetail = {
        card: data.card,
        backCard: data.backCard || null,
        frontCard: data.frontCard || null,
        variants: Array.isArray(data.variants) ? data.variants : [],
        legalities: Array.isArray(data.legalities) ? data.legalities : []
      };
      return;
    }

    var items = [];
    if (Array.isArray(data.cards)) {
      state.title = data.totalMatches !== undefined ? "Card Search Results" : "Cards";
      state.subtitle = data.totalMatches !== undefined
        ? "Showing " + data.cards.length + " of " + data.totalMatches
        : data.cards.length + " card" + (data.cards.length === 1 ? "" : "s");
      for (var i = 0; i < data.cards.length; i++) {
        items.push({ card: data.cards[i] });
      }
    } else if (Array.isArray(data.characters)) {
      state.title = "Characters & Leaders";
      state.subtitle = data.characters.length + " shown";
      for (var j = 0; j < data.characters.length; j++) {
        items.push({ card: data.characters[j] });
      }
    } else if (Array.isArray(data.entries)) {
      state.title = "My Collection";
      state.subtitle = data.totalEntries !== undefined
        ? data.entries.length + " of " + data.totalEntries + " entries"
        : data.entries.length + " entries";
      for (var k = 0; k < data.entries.length; k++) {
        var entry = data.entries[k];
        if (entry && entry.card) {
          items.push({
            card: entry.card,
            quantity: entry.quantity,
            badge: entry.isFoil ? "Foil" : (entry.condition || "")
          });
        }
      }
    }

    state.items = items;
    state.mode = items.length > 0 ? "gallery" : "empty";
    if (items.length === 1 && items[0].card) {
      state.selectedCardId = items[0].card._id || items[0].card.name || "0";
    }
  }

  function itemKey(entry, fallbackIndex) {
    return (entry && entry.card && (entry.card._id || entry.card.name)) || String(fallbackIndex);
  }

  function renderInspector(card, opts) {
    var options = opts || {};
    var showingBack = Boolean(state.showingBack);
    var backObj = options.backCard || null;
    var frontObj = options.frontCard || null;
    var backImageUrl = (backObj && backObj.imageUrl) || (card && card.backCardImageUrl) || (frontObj && frontObj.imageUrl) || null;
    var activeCard = showingBack && backObj ? backObj : (showingBack && frontObj ? frontObj : card);
    var activeImage = showingBack && backImageUrl ? backImageUrl : (activeCard && activeCard.imageUrl);

    var box = mcp.el("div", "inspector");
    var artCol = mcp.el("div", "inspector-art-col");
    var frameWrap = mcp.createCardImageNode(activeCard, activeImage, showingBack ? "Back" : "");
    frameWrap.className = "inspector-art-frame";
    artCol.appendChild(frameWrap);

    if (backImageUrl) {
      var flipBtn = mcp.el("button", "btn", showingBack ? "Show Front Face" : "Flip Card");
      flipBtn.type = "button";
      flipBtn.addEventListener("click", function () {
        state.showingBack = !state.showingBack;
        if (state.mode === "gallery") renderGalleryBody();
        else render();
      });
      artCol.appendChild(flipBtn);
    }
    box.appendChild(artCol);

    var body = mcp.el("div", "inspector-body");
    var head = mcp.el("div", "inspector-header");
    var titleWrap = mcp.el("div");
    titleWrap.appendChild(mcp.el("h3", "inspector-title", activeCard.name || "Card"));
    if (activeCard.subname) {
      titleWrap.appendChild(mcp.el("div", "inspector-subname", activeCard.subname));
    }
    head.appendChild(titleWrap);

    if (options.closable) {
      var closeBtn = mcp.el("button", "btn", "Close");
      closeBtn.type = "button";
      closeBtn.addEventListener("click", function () {
        state.selectedCardId = null;
        state.showingBack = false;
        renderGalleryBody();
      });
      head.appendChild(closeBtn);
    }
    body.appendChild(head);

    var statRow = mcp.el("div", "stat-row");
    var pills = mcp.buildStatPills(activeCard);
    for (var i = 0; i < pills.length; i++) {
      statRow.appendChild(mcp.el("span", pills[i].cls, pills[i].label));
    }
    body.appendChild(statRow);

    var symbols = mcp.splitPipeList(activeCard.symbols);
    var keywords = mcp.splitPipeList(activeCard.keywords);
    var tags = mcp.splitPipeList(activeCard.tags);
    if (symbols.length > 0 || keywords.length > 0 || tags.length > 0) {
      var traitRow = mcp.el("div", "stat-row");
      for (var s = 0; s < symbols.length; s++) {
        traitRow.appendChild(mcp.el("span", "pill", symbols[s]));
      }
      for (var kw = 0; kw < keywords.length; kw++) {
        traitRow.appendChild(mcp.el("span", "pill", keywords[kw]));
      }
      for (var t = 0; t < tags.length; t++) {
        traitRow.appendChild(mcp.el("span", "pill", "#" + tags[t]));
      }
      body.appendChild(traitRow);
    }

    if (activeCard.text) {
      body.appendChild(mcp.el("div", "ability-box", activeCard.text));
    }

    if (Array.isArray(options.legalities) && options.legalities.length > 0) {
      var legRow = mcp.el("div", "stat-row");
      for (var l = 0; l < options.legalities.length; l++) {
        var item = options.legalities[l];
        if (!item) continue;
        var status = (item.legality && item.legality.status) || "legal";
        var cls = status === "banned" ? "pill pill-danger" : (status === "legal" ? "pill pill-success" : "pill");
        legRow.appendChild(mcp.el("span", cls, (item.formatName || item.formatKey) + ": " + status));
      }
      body.appendChild(legRow);
    }

    if (Array.isArray(options.variants) && options.variants.length > 1) {
      body.appendChild(mcp.el("div", "muted-note", "Printings & Variants (" + options.variants.length + ")"));
      var strip = mcp.el("div", "variant-strip");
      for (var v = 0; v < options.variants.length; v++) {
        (function (variant) {
          var vBtn = mcp.el("button", "variant-btn");
          vBtn.type = "button";
          vBtn.appendChild(mcp.createCardImageNode(variant));
          vBtn.appendChild(mcp.el("span", "", variant.setCode || variant.rarity || "Variant"));
          vBtn.addEventListener("click", function () {
            state.singleDetail.card = Object.assign({}, state.singleDetail.card, variant);
            state.showingBack = false;
            render();
          });
          strip.appendChild(vBtn);
        })(options.variants[v]);
      }
      body.appendChild(strip);
    }

    box.appendChild(body);
    return box;
  }

  var galleryBodyEl = null;

  function renderGalleryBody() {
    if (!galleryBodyEl) return;
    galleryBodyEl.textContent = "";

    var q = state.filterText.trim().toLowerCase();
    var filtered = [];
    var selectedEntry = null;
    for (var i = 0; i < state.items.length; i++) {
      var item = state.items[i];
      var key = itemKey(item, i);
      if (!q) {
        filtered.push({ key: key, entry: item });
      } else {
        var c = item.card || {};
        var hay = ((c.name || "") + " " + (c.type || "") + " " + (c.keywords || "") + " " + (c.setCode || "")).toLowerCase();
        if (hay.indexOf(q) !== -1) filtered.push({ key: key, entry: item });
      }
      if (state.selectedCardId && key === state.selectedCardId) {
        selectedEntry = item;
      }
    }

    if (selectedEntry) {
      galleryBodyEl.appendChild(renderInspector(selectedEntry.card, { closable: state.items.length > 1 }));
    }

    if (filtered.length === 0) {
      galleryBodyEl.appendChild(mcp.el("div", "state-box", "No cards match your filter."));
      mcp.reportSize();
      return;
    }

    if (state.viewMode === "list") {
      var list = mcp.el("div", "card-list");
      for (var r = 0; r < filtered.length; r++) {
        (function (rowKey, entry) {
          var card = entry.card;
          var row = mcp.el("button", "card-list-row");
          row.type = "button";
          if (mcp.isSafeImageUrl(card.imageUrl)) {
            var thumb = document.createElement("img");
            thumb.className = "card-list-thumb";
            thumb.src = card.imageUrl;
            thumb.alt = card.name || "Card";
            thumb.loading = "lazy";
            row.appendChild(thumb);
          } else {
            row.appendChild(mcp.el("div", "card-list-thumb"));
          }
          var mid = mcp.el("div");
          mid.appendChild(mcp.el("div", "card-tile-name", card.name || "Card"));
          mid.appendChild(mcp.el("div", "card-tile-sub", mcp.compactCardSubtitle(card)));
          row.appendChild(mid);
          if (entry.quantity !== undefined) {
            row.appendChild(mcp.el("span", "pill pill-accent", entry.quantity + "x"));
          } else if (card.rarity) {
            row.appendChild(mcp.el("span", "pill", card.rarity));
          }
          row.addEventListener("click", function () {
            state.selectedCardId = state.selectedCardId === rowKey ? null : rowKey;
            state.showingBack = false;
            renderGalleryBody();
          });
          list.appendChild(row);
        })(filtered[r].key, filtered[r].entry);
      }
      galleryBodyEl.appendChild(list);
    } else {
      var grid = mcp.el("div", "card-grid");
      for (var g = 0; g < filtered.length; g++) {
        (function (tileKey, entry) {
          var card = entry.card;
          var tile = mcp.el("button", state.selectedCardId === tileKey ? "card-tile selected" : "card-tile");
          tile.type = "button";
          var frame = mcp.createCardImageNode(card);
          if (entry.quantity !== undefined) {
            frame.appendChild(mcp.el("span", "qty-badge", entry.quantity + "x"));
          }
          if (entry.badge) {
            frame.appendChild(mcp.el("span", "corner-badge", entry.badge));
          } else if (card.backCardImageUrl || card.backCardId) {
            frame.appendChild(mcp.el("span", "corner-badge", "2-Sided"));
          }
          tile.appendChild(frame);
          var meta = mcp.el("div", "card-tile-meta");
          meta.appendChild(mcp.el("div", "card-tile-name", card.name || "Card"));
          meta.appendChild(mcp.el("div", "card-tile-sub", mcp.compactCardSubtitle(card)));
          tile.appendChild(meta);
          tile.addEventListener("click", function () {
            state.selectedCardId = state.selectedCardId === tileKey ? null : tileKey;
            state.showingBack = false;
            renderGalleryBody();
          });
          grid.appendChild(tile);
        })(filtered[g].key, filtered[g].entry);
      }
      galleryBodyEl.appendChild(grid);
    }

    mcp.reportSize();
  }

  function render() {
    root.textContent = "";
    galleryBodyEl = null;

    if (state.mode === "loading") {
      root.appendChild(mcp.el("div", "state-box", state.subtitle || "Loading cards from TCGDecks.gg..."));
      mcp.reportSize();
      return;
    }

    if (state.mode === "error") {
      root.appendChild(mcp.el("div", "state-box", state.errorMessage || "Unable to display cards."));
      mcp.reportSize();
      return;
    }

    if (state.mode === "empty") {
      root.appendChild(mcp.el("div", "state-box", "No cards matched this query."));
      mcp.reportSize();
      return;
    }

    if (state.mode === "single" && state.singleDetail) {
      root.appendChild(renderInspector(state.singleDetail.card, {
        backCard: state.singleDetail.backCard,
        frontCard: state.singleDetail.frontCard,
        variants: state.singleDetail.variants,
        legalities: state.singleDetail.legalities,
        closable: false
      }));
      mcp.reportSize();
      return;
    }

    var header = mcp.el("div", "header-bar");
    var titleGroup = mcp.el("div", "header-title-group");
    titleGroup.appendChild(mcp.el("h2", "app-title", state.title));
    if (state.subtitle) titleGroup.appendChild(mcp.el("span", "pill", state.subtitle));
    header.appendChild(titleGroup);

    var controls = mcp.el("div", "header-controls");
    if (state.items.length > 6) {
      var input = document.createElement("input");
      input.type = "search";
      input.className = "search-input";
      input.placeholder = "Filter results...";
      input.value = state.filterText;
      input.addEventListener("input", function (e) {
        state.filterText = e.target.value;
        renderGalleryBody();
      });
      controls.appendChild(input);
    }

    var gridBtn = mcp.el("button", state.viewMode === "grid" ? "btn btn-active" : "btn", "Grid");
    gridBtn.type = "button";
    var listBtn = mcp.el("button", state.viewMode === "list" ? "btn btn-active" : "btn", "List");
    listBtn.type = "button";
    gridBtn.addEventListener("click", function () {
      state.viewMode = "grid";
      gridBtn.className = "btn btn-active";
      listBtn.className = "btn";
      renderGalleryBody();
    });
    listBtn.addEventListener("click", function () {
      state.viewMode = "list";
      gridBtn.className = "btn";
      listBtn.className = "btn btn-active";
      renderGalleryBody();
    });
    controls.appendChild(gridBtn);
    controls.appendChild(listBtn);
    header.appendChild(controls);
    root.appendChild(header);

    galleryBodyEl = mcp.el("div");
    galleryBodyEl.style.display = "flex";
    galleryBodyEl.style.flexDirection = "column";
    galleryBodyEl.style.gap = "12px";
    root.appendChild(galleryBodyEl);
    renderGalleryBody();
  }

  mcp.connect({
    onToolInput: function (args) {
      if (state.mode === "loading" && args && typeof args === "object") {
        if (args.query) state.subtitle = 'Searching "' + args.query + '"...';
        render();
      }
    },
    onToolResult: function (data, isError) {
      normalizePayload(data, isError);
      render();
    },
    onToolCancelled: function (reason) {
      state.mode = "error";
      state.errorMessage = reason || "Request cancelled.";
      render();
    }
  });
})();
</script>
</body>
</html>`;
}

/**
 * Renders the self-contained MCP App HTML view for `get_deck` and `preview_deck`.
 */
export function renderDeckViewerAppHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>TCGDecks.gg Deck Viewer</title>
<style>${SHARED_BASE_CSS}
.deck-banner {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border-radius: var(--radius-lg);
  border: 1px solid var(--border);
  background: var(--bg-subtle);
}
.deck-desc {
  margin: 0;
  font-size: 12px;
  color: var(--fg-muted);
}
.setup-row {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.setup-card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px;
  border-radius: var(--radius-md);
  border: 1px solid var(--border);
  background: var(--bg);
  cursor: pointer;
  color: var(--fg);
  text-align: left;
}
.setup-card:hover {
  border-color: var(--accent);
}
.setup-thumb {
  width: 56px;
  flex-shrink: 0;
}
.setup-thumb .card-art-frame {
  border-radius: 6px;
}
.tabs-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.tab-group {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.stats-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}
.issue-list {
  margin: 4px 0 0;
  padding-left: 18px;
  font-size: 12px;
  color: var(--danger);
}
.deck-card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(108px, 1fr));
  gap: 8px;
}
.deck-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.deck-group-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-bottom: 4px;
  border-bottom: 1px solid var(--border);
}
.deck-group-title {
  margin: 0;
  font-size: 12px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--fg-muted);
}
.type-filter-pill {
  cursor: pointer;
}
.type-filter-pill.active {
  background: var(--accent-soft);
  color: var(--accent);
  border-color: var(--accent);
}
</style>
</head>
<body>
<div id="root" class="app-root">
  <div class="state-box">Loading deck from TCGDecks.gg...</div>
</div>
<script>${buildMcpAppBridgeScript("tcgdecks-deck-viewer")}</script>
<script>
(function () {
  var mcp = window.__tcgDecksMcp;
  var root = document.getElementById("root");
  var TYPE_ORDER = [
    "Character",
    "Legend",
    "Attack",
    "Foundation",
    "Action",
    "Asset",
    "Backup",
    "Unit",
    "Gear",
    "Program",
    "Event"
  ];
  var state = {
    mode: "loading",
    payload: null,
    activeSection: "main",
    groupByType: true,
    activeTypeFilter: null,
    selectedCard: null,
    showIssues: false,
    errorMessage: null
  };

  function deckUrl(deck) {
    if (!deck || !deck._id) return null;
    var host = deck.game === "cyberpunk" ? "cyberpunk.tcgdecks.gg" : "uvs.tcgdecks.gg";
    return "https://" + host + "/decks/" + encodeURIComponent(deck._id);
  }

  function typeRank(typeName) {
    var idx = TYPE_ORDER.indexOf(typeName);
    return idx === -1 ? 999 : idx;
  }

  function sortEntries(entries) {
    return entries.slice().sort(function (a, b) {
      var ca = a.card || {};
      var cb = b.card || {};
      var da = ca.difficulty !== undefined ? ca.difficulty : (ca.cost !== undefined ? ca.cost : 99);
      var db = cb.difficulty !== undefined ? cb.difficulty : (cb.cost !== undefined ? cb.cost : 99);
      if (da !== db) return da - db;
      return String(ca.name || "").localeCompare(String(cb.name || ""));
    });
  }

  function buildTile(entry) {
    var card = entry.card;
    var tile = mcp.el("button", state.selectedCard && state.selectedCard._id === card._id ? "card-tile selected" : "card-tile");
    tile.type = "button";
    var frame = mcp.createCardImageNode(card);
    frame.appendChild(mcp.el("span", "qty-badge", entry.count + "x"));
    tile.appendChild(frame);
    var meta = mcp.el("div", "card-tile-meta");
    meta.appendChild(mcp.el("div", "card-tile-name", card.name || "Card"));
    meta.appendChild(mcp.el("div", "card-tile-sub", mcp.compactCardSubtitle(card)));
    tile.appendChild(meta);
    tile.addEventListener("click", function () {
      state.selectedCard = state.selectedCard && state.selectedCard._id === card._id ? null : card;
      render();
    });
    return tile;
  }

  function renderSelectedCard(card) {
    var box = mcp.el("div", "inspector");
    var artCol = mcp.el("div", "inspector-art-col");
    var frame = mcp.createCardImageNode(card);
    frame.className = "inspector-art-frame";
    artCol.appendChild(frame);
    box.appendChild(artCol);

    var body = mcp.el("div", "inspector-body");
    var head = mcp.el("div", "inspector-header");
    var titleWrap = mcp.el("div");
    titleWrap.appendChild(mcp.el("h3", "inspector-title", card.name || "Card"));
    if (card.subname) titleWrap.appendChild(mcp.el("div", "inspector-subname", card.subname));
    head.appendChild(titleWrap);

    var closeBtn = mcp.el("button", "btn", "Close");
    closeBtn.type = "button";
    closeBtn.addEventListener("click", function () {
      state.selectedCard = null;
      render();
    });
    head.appendChild(closeBtn);
    body.appendChild(head);

    var statRow = mcp.el("div", "stat-row");
    var pills = mcp.buildStatPills(card);
    for (var i = 0; i < pills.length; i++) {
      statRow.appendChild(mcp.el("span", pills[i].cls, pills[i].label));
    }
    body.appendChild(statRow);

    var keywords = mcp.splitPipeList(card.keywords);
    var symbols = mcp.splitPipeList(card.symbols);
    if (symbols.length > 0 || keywords.length > 0) {
      var traitRow = mcp.el("div", "stat-row");
      for (var s = 0; s < symbols.length; s++) traitRow.appendChild(mcp.el("span", "pill", symbols[s]));
      for (var k = 0; k < keywords.length; k++) traitRow.appendChild(mcp.el("span", "pill", keywords[k]));
      body.appendChild(traitRow);
    }

    if (card.text) {
      body.appendChild(mcp.el("div", "ability-box", card.text));
    }
    box.appendChild(body);
    return box;
  }

  function render() {
    root.textContent = "";

    if (state.mode === "loading") {
      root.appendChild(mcp.el("div", "state-box", "Loading deck from TCGDecks.gg..."));
      mcp.reportSize();
      return;
    }

    if (state.mode === "error" || !state.payload || !state.payload.deck) {
      root.appendChild(mcp.el("div", "state-box", state.errorMessage || "Unable to display deck."));
      mcp.reportSize();
      return;
    }

    var deck = state.payload.deck;
    var sections = state.payload.sections || {};
    var stats = state.payload.stats || {};
    var validation = state.payload.validation || null;
    var social = state.payload.socialStats || null;

    var banner = mcp.el("div", "deck-banner");
    var header = mcp.el("div", "header-bar");
    var titleGroup = mcp.el("div", "header-title-group");
    titleGroup.appendChild(mcp.el("h2", "app-title", deck.name || "Untitled Deck"));
    if (deck.isDraft) titleGroup.appendChild(mcp.el("span", "pill pill-accent", "Draft Preview"));
    if (deck.ownerUsername) titleGroup.appendChild(mcp.el("span", "pill", "by @" + deck.ownerUsername));
    if (deck.format) titleGroup.appendChild(mcp.el("span", "pill pill-accent", deck.format));
    if (stats.totalCards) {
      titleGroup.appendChild(mcp.el("span", "pill", stats.totalCards + " cards"));
    }
    if (validation && typeof validation.isValid === "boolean") {
      var errs = Array.isArray(validation.errors) ? validation.errors : [];
      if (validation.isValid) {
        titleGroup.appendChild(mcp.el("span", "pill pill-success", "Legal"));
      } else {
        var issueBtn = mcp.el("button", "pill pill-danger", errs.length + " legality issue" + (errs.length === 1 ? "" : "s"));
        issueBtn.type = "button";
        issueBtn.style.cursor = "pointer";
        issueBtn.addEventListener("click", function () {
          state.showIssues = !state.showIssues;
          render();
        });
        titleGroup.appendChild(issueBtn);
      }
    }
    header.appendChild(titleGroup);

    var controls = mcp.el("div", "header-controls");
    if (social && typeof social.likes === "number") {
      controls.appendChild(mcp.el("span", "pill", social.likes + " likes"));
    }
    var url = deckUrl(deck);
    if (url) {
      var openBtn = mcp.el("button", "btn", "Open on TCGDecks.gg");
      openBtn.type = "button";
      openBtn.addEventListener("click", function () {
        mcp.openExternalLink(url);
      });
      controls.appendChild(openBtn);
    }
    header.appendChild(controls);
    banner.appendChild(header);

    if (deck.description) {
      banner.appendChild(mcp.el("p", "deck-desc", deck.description));
    }

    if (state.showIssues && validation && Array.isArray(validation.errors) && validation.errors.length > 0) {
      var ul = mcp.el("ul", "issue-list");
      for (var e = 0; e < validation.errors.length; e++) {
        var err = validation.errors[e];
        ul.appendChild(mcp.el("li", "", typeof err === "string" ? err : (err && err.message) || JSON.stringify(err)));
      }
      banner.appendChild(ul);
    }

    if (Array.isArray(deck.setupCards) && deck.setupCards.length > 0) {
      var setupRow = mcp.el("div", "setup-row");
      for (var s = 0; s < deck.setupCards.length; s++) {
        (function (setupCard) {
          var cardBtn = mcp.el("button", "setup-card");
          cardBtn.type = "button";
          var thumbWrap = mcp.el("div", "setup-thumb");
          thumbWrap.appendChild(mcp.createCardImageNode(setupCard));
          cardBtn.appendChild(thumbWrap);
          var info = mcp.el("div");
          info.appendChild(mcp.el("div", "card-tile-name", setupCard.name || "Character"));
          info.appendChild(mcp.el("div", "card-tile-sub", mcp.compactCardSubtitle(setupCard)));
          if (setupCard.symbols) {
            info.appendChild(mcp.el("div", "muted-note", setupCard.symbols.replace(/\\|/g, " · ")));
          }
          cardBtn.appendChild(info);
          cardBtn.addEventListener("click", function () {
            state.selectedCard = setupCard;
            render();
          });
          setupRow.appendChild(cardBtn);
        })(deck.setupCards[s]);
      }
      banner.appendChild(setupRow);
    }

    if (stats.typeDistribution && typeof stats.typeDistribution === "object") {
      var strip = mcp.el("div", "stats-strip");
      var keys = Object.keys(stats.typeDistribution).sort(function (a, b) {
        var ra = typeRank(a);
        var rb = typeRank(b);
        return ra !== rb ? ra - rb : a.localeCompare(b);
      });
      for (var t = 0; t < keys.length; t++) {
        (function (typeName) {
          var cnt = stats.typeDistribution[typeName];
          if (!(cnt > 0)) return;
          var isActive = state.activeTypeFilter === typeName;
          var pillBtn = mcp.el("button", isActive ? "pill type-filter-pill active" : "pill type-filter-pill", typeName + ": " + cnt);
          pillBtn.type = "button";
          pillBtn.addEventListener("click", function () {
            state.activeTypeFilter = isActive ? null : typeName;
            render();
          });
          strip.appendChild(pillBtn);
        })(keys[t]);
      }
      if (strip.childNodes.length > 0) banner.appendChild(strip);
    }
    root.appendChild(banner);

    if (state.selectedCard) {
      root.appendChild(renderSelectedCard(state.selectedCard));
    }

    var sectionDefs = [
      { key: "main", label: "Main", count: stats.mainCount || 0, entries: Array.isArray(sections.main) ? sections.main : [] },
      { key: "side", label: "Sideboard", count: stats.sideCount || 0, entries: Array.isArray(sections.side) ? sections.side : [] },
      { key: "reference", label: "Reference", count: stats.referenceCount || 0, entries: Array.isArray(sections.reference) ? sections.reference : [] }
    ];

    var tabsRow = mcp.el("div", "tabs-row");
    var tabGroup = mcp.el("div", "tab-group");
    var activeEntries = [];
    for (var d = 0; d < sectionDefs.length; d++) {
      (function (sec) {
        if (sec.key !== "main" && sec.entries.length === 0) return;
        if (sec.key === state.activeSection) activeEntries = sec.entries;
        var btn = mcp.el("button", state.activeSection === sec.key ? "btn btn-active" : "btn", sec.label + " (" + sec.count + ")");
        btn.type = "button";
        btn.addEventListener("click", function () {
          state.activeSection = sec.key;
          state.activeTypeFilter = null;
          render();
        });
        tabGroup.appendChild(btn);
      })(sectionDefs[d]);
    }
    tabsRow.appendChild(tabGroup);

    var layoutControls = mcp.el("div", "tab-group");
    if (state.activeTypeFilter) {
      var clearBtn = mcp.el("button", "btn", "Show All Types");
      clearBtn.type = "button";
      clearBtn.addEventListener("click", function () {
        state.activeTypeFilter = null;
        render();
      });
      layoutControls.appendChild(clearBtn);
    }
    var groupedBtn = mcp.el("button", state.groupByType ? "btn btn-active" : "btn", "By Type");
    groupedBtn.type = "button";
    groupedBtn.addEventListener("click", function () {
      state.groupByType = true;
      render();
    });
    var flatBtn = mcp.el("button", !state.groupByType ? "btn btn-active" : "btn", "All Cards");
    flatBtn.type = "button";
    flatBtn.addEventListener("click", function () {
      state.groupByType = false;
      render();
    });
    layoutControls.appendChild(groupedBtn);
    layoutControls.appendChild(flatBtn);
    tabsRow.appendChild(layoutControls);
    root.appendChild(tabsRow);

    var visibleEntries = activeEntries.filter(function (entry) {
      if (!entry || !entry.card) return false;
      if (!state.activeTypeFilter) return true;
      return (entry.card.type || "Other") === state.activeTypeFilter;
    });

    if (visibleEntries.length === 0) {
      root.appendChild(mcp.el("div", "state-box", "No cards in this section."));
      mcp.reportSize();
      return;
    }

    if (state.groupByType && !state.activeTypeFilter) {
      var byType = {};
      for (var i = 0; i < visibleEntries.length; i++) {
        var entry = visibleEntries[i];
        var tKey = (entry.card && entry.card.type) || "Other";
        if (!byType[tKey]) byType[tKey] = [];
        byType[tKey].push(entry);
      }
      var typeKeys = Object.keys(byType).sort(function (a, b) {
        var ra = typeRank(a);
        var rb = typeRank(b);
        return ra !== rb ? ra - rb : a.localeCompare(b);
      });
      for (var g = 0; g < typeKeys.length; g++) {
        var groupType = typeKeys[g];
        var groupEntries = sortEntries(byType[groupType]);
        var groupCopies = 0;
        for (var m = 0; m < groupEntries.length; m++) groupCopies += groupEntries[m].count || 0;

        var groupBox = mcp.el("div", "deck-group");
        var gHead = mcp.el("div", "deck-group-header");
        gHead.appendChild(mcp.el("h3", "deck-group-title", groupType + " (" + groupCopies + ")"));
        gHead.appendChild(mcp.el("span", "muted-note", groupEntries.length + " unique"));
        groupBox.appendChild(gHead);

        var groupGrid = mcp.el("div", "deck-card-grid");
        for (var j = 0; j < groupEntries.length; j++) {
          groupGrid.appendChild(buildTile(groupEntries[j]));
        }
        groupBox.appendChild(groupGrid);
        root.appendChild(groupBox);
      }
    } else {
      var grid = mcp.el("div", "deck-card-grid");
      var sorted = sortEntries(visibleEntries);
      for (var c = 0; c < sorted.length; c++) {
        grid.appendChild(buildTile(sorted[c]));
      }
      root.appendChild(grid);
    }

    mcp.reportSize();
  }

  mcp.connect({
    onToolResult: function (data, isError) {
      state.selectedCard = null;
      state.activeSection = "main";
      state.activeTypeFilter = null;
      state.showIssues = false;
      if (isError || (data && data.error)) {
        state.mode = "error";
        state.errorMessage = (data && data.error && data.error.message) || "Failed to load deck.";
      } else {
        state.mode = "ready";
        state.payload = data;
      }
      render();
    },
    onToolCancelled: function (reason) {
      state.mode = "error";
      state.errorMessage = reason || "Request cancelled.";
      render();
    }
  });
})();
</script>
</body>
</html>`;
}
