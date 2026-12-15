import type { ConvexHttpClient } from "convex/browser";
import { api } from "../../../convex/_generated/api";
import type { Doc } from "../../../convex/_generated/dataModel";
import { toPublicCardImageUrl } from "../../../convex/publicCardUrls";
import type { GameId } from "@shared/games/types";
import { canAddCardToDeck } from "@shared/games/uvs/card-eligibility";
import { isCharacterCardType } from "@shared/games/uvs/rules/common";
import { standardMainCardMatchesIdentity } from "@shared/games/uvs/rules/standard";
import { applySearchSyntax } from "@/lib/search-syntax";
import { cardMatchesRarityFilter } from "@/lib/universus/rarity";
import { parseSetLegality } from "@/lib/universus/set-store";

type CardDoc = Doc<"cards">;

interface CachedCatalog {
  version: number;
  cards: CardDoc[];
  loadedAt: number;
}

const CATALOG_CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_DECOMPRESSED_CATALOG_BYTES = 32 * 1024 * 1024;
const catalogCache = new Map<GameId, CachedCatalog>();

/** Decodes raw JSON or gzipped `.json.gz` bytes returned by R2 static catalogs. */
export async function decodeCatalogBytes(buffer: ArrayBuffer): Promise<unknown> {
  const bytes = new Uint8Array(buffer);
  const isGzip = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
  if (isGzip) {
    const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream("gzip"));
    const decompressed = await new Response(stream).arrayBuffer();
    if (decompressed.byteLength > MAX_DECOMPRESSED_CATALOG_BYTES) {
      throw new Error("Static catalog exceeds maximum decompressed size");
    }
    return JSON.parse(new TextDecoder("utf-8").decode(decompressed));
  }
  return JSON.parse(new TextDecoder("utf-8").decode(bytes));
}

export function withPublicCardImageUrl<T extends { imageUrl?: string }>(card: T): T {
  const normalized = toPublicCardImageUrl(card.imageUrl);
  if (normalized === card.imageUrl) return card;
  return { ...card, imageUrl: normalized };
}

/**
 * Loads the prebuilt static card catalog from R2 (`cardDataVersion.catalogUrl`) into a
 * warm-instance cache keyed by `version`, falling back to `null` if unavailable (e.g. local dev).
 */
export async function loadCachedCatalog(
  convex: ConvexHttpClient,
  game: GameId,
): Promise<CardDoc[] | null> {
  const versionInfo = await convex.query(api.cards.getCardDataVersion, { game });
  if (!versionInfo) {
    return null;
  }
  const now = Date.now();
  const cached = catalogCache.get(game);
  if (
    cached &&
    cached.version === versionInfo.version &&
    now - cached.loadedAt < CATALOG_CACHE_TTL_MS
  ) {
    return cached.cards;
  }

  if (!versionInfo.catalogUrl) {
    return null;
  }

  try {
    const response = await fetch(versionInfo.catalogUrl);
    if (!response.ok) return null;
    const raw = await decodeCatalogBytes(await response.arrayBuffer());
    const cards = Array.isArray(raw)
      ? (raw as CardDoc[])
      : raw && typeof raw === "object" && Array.isArray((raw as { cards?: unknown }).cards)
        ? ((raw as { cards: CardDoc[] }).cards)
        : null;
    if (!cards) return null;

    catalogCache.set(game, {
      version: versionInfo.version,
      cards,
      loadedAt: now,
    });
    return cards;
  } catch {
    return null;
  }
}

export interface CompactCardSummary {
  _id: string;
  name: string;
  subname?: string;
  imageUrl?: string;
  setCode?: string;
  setName?: string;
  collectorNumber?: string;
  type?: string;
  rarity?: string;
  symbols?: string;
  difficulty?: number;
  control?: number;
  speed?: number;
  damage?: number;
  blockModifier?: number;
  attackZone?: string;
  blockZone?: string;
  handSize?: number;
  health?: number;
  stamina?: number;
  color?: string;
  cost?: number;
  power?: number;
  ram?: number;
  sellable?: boolean;
  tags?: string;
  keywords?: string;
  text?: string;
  backCardId?: string;
  frontCardId?: string;
  isFrontFace?: boolean;
}

export function summarizeCard(card: CardDoc, includeText = false): CompactCardSummary {
  const summary: CompactCardSummary = {
    _id: String(card._id),
    name: card.name,
  };
  if (card.subname) summary.subname = card.subname;
  const publicImageUrl = toPublicCardImageUrl(card.imageUrl);
  if (publicImageUrl) summary.imageUrl = publicImageUrl;
  if (card.setCode) summary.setCode = card.setCode;
  if (card.setName) summary.setName = card.setName;
  if (card.collectorNumber) summary.collectorNumber = card.collectorNumber;
  if (card.type) summary.type = card.type;
  if (card.rarity) summary.rarity = card.rarity;
  if (card.symbols) summary.symbols = card.symbols;
  if (card.difficulty !== undefined) summary.difficulty = card.difficulty;
  if (card.control !== undefined) summary.control = card.control;
  if (card.speed !== undefined) summary.speed = card.speed;
  if (card.damage !== undefined) summary.damage = card.damage;
  if (card.blockModifier !== undefined) summary.blockModifier = card.blockModifier;
  if (card.attackZone) summary.attackZone = card.attackZone;
  if (card.blockZone) summary.blockZone = card.blockZone;
  if (card.handSize !== undefined) summary.handSize = card.handSize;
  if (card.health !== undefined) summary.health = card.health;
  if (card.stamina !== undefined) summary.stamina = card.stamina;
  if (card.color) summary.color = card.color;
  if (card.cost !== undefined) summary.cost = card.cost;
  if (card.power !== undefined) summary.power = card.power;
  if (card.ram !== undefined) summary.ram = card.ram;
  if (card.sellable !== undefined) summary.sellable = card.sellable;
  if (card.tags) summary.tags = card.tags;
  if (card.keywords) summary.keywords = card.keywords;
  if (includeText && card.text) summary.text = card.text;
  if (card.backCardId) summary.backCardId = String(card.backCardId);
  if (card.frontCardId) summary.frontCardId = String(card.frontCardId);
  if (card.isFrontFace !== undefined) summary.isFrontFace = card.isFrontFace;
  return summary;
}

export interface StructuredCardFilterArgs {
  query?: string;
  type?: string[];
  rarity?: string[];
  setCode?: string[];
  symbols?: string[];
  deckIdentity?: string;
  characterSymbols?: string[];
  mainDeckEligibleOnly?: boolean;
  excludeCardIds?: Set<string>;
  excludeSetCodes?: Set<string>;
  keywords?: string[];
  difficultyMin?: number;
  difficultyMax?: number;
  controlMin?: number;
  controlMax?: number;
  speedMin?: number;
  speedMax?: number;
  damageMin?: number;
  damageMax?: number;
  attackZone?: string;
  blockZone?: string;
  color?: string[];
  costMin?: number;
  costMax?: number;
  powerMin?: number;
  powerMax?: number;
  ramMin?: number;
  ramMax?: number;
  tags?: string[];
  includeBackFaces?: boolean;
}

/**
 * Computes lowercase set codes that are NOT legal in `formatKey` (rotated or excluded).
 * Explicit `setLegality` table entries take precedence over `sets.legality` pipe strings,
 * mirroring the live gallery (`card-data-provider.tsx`) and format store (`use-formats.ts`).
 */
export function computeIllegalSetCodesForFormat(
  sets: Array<{ code: string; legality?: string }>,
  setLegalityEntries: Array<{ setCode: string; isLegal: boolean; rotatesOutAt?: number }>,
  formatKey: string,
  now = Date.now(),
): Set<string> {
  const normalizedFormat = formatKey.trim().toLowerCase();
  const overrideByCode = new Map<string, { isLegal: boolean; rotatesOutAt?: number }>();
  for (const entry of setLegalityEntries) {
    overrideByCode.set(entry.setCode.trim().toLowerCase(), entry);
  }

  const illegal = new Set<string>();
  for (const set of sets) {
    const codeLower = set.code.trim().toLowerCase();
    const override = overrideByCode.get(codeLower);
    if (override) {
      if (!override.isLegal || (override.rotatesOutAt !== undefined && override.rotatesOutAt < now)) {
        illegal.add(codeLower);
      }
      continue;
    }
    const legalFormats = parseSetLegality(set.legality).map((f) => f.toLowerCase());
    if (legalFormats.length > 0 && !legalFormats.includes(normalizedFormat)) {
      illegal.add(codeLower);
    }
  }

  for (const [codeLower, override] of overrideByCode.entries()) {
    if (!override.isLegal || (override.rotatesOutAt !== undefined && override.rotatesOutAt < now)) {
      illegal.add(codeLower);
    }
  }

  return illegal;
}

export function filterCatalogCards(
  cards: CardDoc[],
  filters: StructuredCardFilterArgs,
): CardDoc[] {
  let pool = cards;
  let remainingText = "";
  if (filters.query?.trim()) {
    const applied = applySearchSyntax(pool, filters.query.trim());
    pool = applied.filtered;
    remainingText = applied.textQuery.trim().toLowerCase();
  }

  return pool.filter((card) => {
    if (!filters.includeBackFaces && card.isFrontFace === false) return false;
    if (filters.excludeCardIds?.has(String(card._id))) return false;
    if (
      filters.excludeSetCodes &&
      card.setCode &&
      filters.excludeSetCodes.has(card.setCode.trim().toLowerCase())
    ) {
      return false;
    }

    if (filters.mainDeckEligibleOnly) {
      const explicitlyWantsCharacter =
        filters.type?.some((t) => t.trim().toLowerCase() === "character") ?? false;
      if (!explicitlyWantsCharacter && isCharacterCardType(card.type)) return false;
      if (!canAddCardToDeck(card)) return false;
    }

    if (filters.deckIdentity?.trim()) {
      const charSyms =
        filters.characterSymbols && filters.characterSymbols.length > 0
          ? filters.characterSymbols
          : [filters.deckIdentity];
      if (
        !standardMainCardMatchesIdentity(card, filters.deckIdentity, {
          symbols: charSyms.join("|"),
        })
      ) {
        return false;
      }
    }

    if (remainingText) {
      const hay = `${card.name} ${card.subname ?? ""} ${card.text ?? ""} ${card.keywords ?? ""}`.toLowerCase();
      if (!hay.includes(remainingText)) return false;
    }

    if (filters.type && filters.type.length > 0) {
      const wanted = filters.type.map((t) => t.toLowerCase());
      if (!card.type || !wanted.includes(card.type.toLowerCase())) return false;
    }

    if (filters.rarity && filters.rarity.length > 0) {
      if (!cardMatchesRarityFilter(card.rarity, filters.rarity)) return false;
    }

    if (filters.setCode && filters.setCode.length > 0) {
      const wanted = filters.setCode.map((s) => s.toLowerCase());
      if (!card.setCode || !wanted.includes(card.setCode.toLowerCase())) return false;
    }

    if (filters.symbols && filters.symbols.length > 0) {
      const cardSymbols = (card.symbols ?? "")
        .split("|")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      const matchesAll = filters.symbols.every((sym) =>
        cardSymbols.includes(sym.trim().toLowerCase()),
      );
      if (!matchesAll) return false;
    }

    if (filters.keywords && filters.keywords.length > 0) {
      const cardKeywords = (card.keywords ?? "")
        .split("|")
        .map((k) => k.trim().toLowerCase())
        .filter(Boolean);
      const matches = filters.keywords.every((kw) => {
        const lower = kw.trim().toLowerCase();
        return cardKeywords.some((ck) => ck === lower || ck.startsWith(`${lower}:`));
      });
      if (!matches) return false;
    }

    if (filters.difficultyMin !== undefined && (card.difficulty ?? -1) < filters.difficultyMin) {
      return false;
    }
    if (
      filters.difficultyMax !== undefined &&
      (card.difficulty === undefined || card.difficulty > filters.difficultyMax)
    ) {
      return false;
    }
    if (filters.controlMin !== undefined && (card.control ?? -1) < filters.controlMin) {
      return false;
    }
    if (
      filters.controlMax !== undefined &&
      (card.control === undefined || card.control > filters.controlMax)
    ) {
      return false;
    }
    if (filters.speedMin !== undefined && (card.speed ?? -1) < filters.speedMin) {
      return false;
    }
    if (
      filters.speedMax !== undefined &&
      (card.speed === undefined || card.speed > filters.speedMax)
    ) {
      return false;
    }
    if (filters.damageMin !== undefined && (card.damage ?? -1) < filters.damageMin) {
      return false;
    }
    if (
      filters.damageMax !== undefined &&
      (card.damage === undefined || card.damage > filters.damageMax)
    ) {
      return false;
    }
    if (
      filters.attackZone &&
      card.attackZone?.toLowerCase() !== filters.attackZone.trim().toLowerCase()
    ) {
      return false;
    }
    if (
      filters.blockZone &&
      card.blockZone?.toLowerCase() !== filters.blockZone.trim().toLowerCase()
    ) {
      return false;
    }

    if (filters.color && filters.color.length > 0) {
      const wanted = filters.color.map((c) => c.toLowerCase());
      if (!card.color || !wanted.includes(card.color.toLowerCase())) return false;
    }
    if (filters.costMin !== undefined && (card.cost ?? -1) < filters.costMin) {
      return false;
    }
    if (filters.costMax !== undefined && (card.cost === undefined || card.cost > filters.costMax)) {
      return false;
    }
    if (filters.powerMin !== undefined && (card.power ?? -1) < filters.powerMin) {
      return false;
    }
    if (
      filters.powerMax !== undefined &&
      (card.power === undefined || card.power > filters.powerMax)
    ) {
      return false;
    }
    if (filters.ramMin !== undefined && (card.ram ?? -1) < filters.ramMin) {
      return false;
    }
    if (filters.ramMax !== undefined && (card.ram === undefined || card.ram > filters.ramMax)) {
      return false;
    }
    if (filters.tags && filters.tags.length > 0) {
      const cardTags = (card.tags ?? "")
        .split("|")
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);
      const matchesTags = filters.tags.every((tag) =>
        cardTags.includes(tag.trim().toLowerCase()),
      );
      if (!matchesTags) return false;
    }

    return true;
  });
}
