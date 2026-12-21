import { v, type Infer } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { GAME_IDS } from "../shared/games/types";

/** Built from the shared `GAME_IDS` so adding a game only touches `shared/games/types.ts`. */
export const gameIdValidator = v.union(...GAME_IDS.map((id) => v.literal(id)));

export const deckVisibilityValidator = v.union(
  v.literal("private"),
  v.literal("share"),
  v.literal("unlisted"),
  v.literal("public"),
  v.literal("tournament"),
  v.literal("team"),
);

export const deckTeamCollaborationValidator = v.union(
  v.literal("none"),
  v.literal("team_viewable"),
  v.literal("team_editable"),
);

export const deckBuilderUiStateV1Validator = v.object({
  v: v.literal(1),
  rightSidebarAction: v.optional(v.string()),
  galleryFilters: v.optional(v.any()),
  activeDeckSection: v.optional(
    v.union(v.literal("main"), v.literal("side"), v.literal("reference")),
  ),
});

export const deckPresenceCursorValidator = v.object({
  x: v.number(),
  y: v.number(),
  viewportW: v.number(),
  viewportH: v.number(),
  normX: v.number(),
  normY: v.number(),
});

export const tierListRankingScopeValidator = v.union(
  v.literal("unranked"),
  v.literal("global"),
  v.literal("set_scope")
);

export const cardValidator = v.object({
  _id: v.id("cards"),
  _creationTime: v.number(),
  oracleId: v.optional(v.string()),
  name: v.string(),
  imageUrl: v.optional(v.string()),
  backCardId: v.optional(v.id("cards")),
  frontCardId: v.optional(v.id("cards")),
  isFrontFace: v.optional(v.boolean()),
  isVariant: v.optional(v.boolean()),
  number: v.optional(v.number()),
  setCode: v.optional(v.string()),
  setName: v.optional(v.string()),
  setNumber: v.optional(v.number()),
  collectorNumber: v.optional(v.string()),
  rarity: v.optional(v.string()),
  type: v.optional(v.string()),
  difficulty: v.optional(v.number()),
  control: v.optional(v.number()),
  speed: v.optional(v.number()),
  damage: v.optional(v.number()),
  blockModifier: v.optional(v.number()),
  handSize: v.optional(v.number()),
  health: v.optional(v.number()),
  stamina: v.optional(v.number()),
  attackZone: v.optional(v.string()),
  blockZone: v.optional(v.string()),
  text: v.optional(v.string()),
  keywords: v.optional(v.string()),
  symbols: v.optional(v.string()),
  /** Cyberpunk TCG columns (docs/games/cyberpunk.md "Card data model"); UVS never sets them. */
  color: v.optional(v.string()),
  cost: v.optional(v.number()),
  power: v.optional(v.number()),
  ram: v.optional(v.number()),
  sellable: v.optional(v.boolean()),
  /** Pipe-delimited, e.g. `Corpo|Netrunner`. */
  tags: v.optional(v.string()),
  /** Card subtitle (e.g. a Legend's epithet) and illustrator; used by Cyberpunk TCG. */
  subname: v.optional(v.string()),
  artist: v.optional(v.string()),
  searchName: v.optional(v.string()),
  searchText: v.optional(v.string()),
  searchAll: v.optional(v.string()),
  copyLimit: v.optional(v.number()),
  legality: v.optional(v.string()),
  contentRevisionAt: v.optional(v.number()),
  revealedAt: v.optional(v.number()),
  isRevealHidden: v.optional(v.boolean()),
  game: v.optional(gameIdValidator),
});

/**
 * The only user fields any caller may see about another user. Convex rejects return values with
 * extra fields, so a function that returns this can't send private fields by accident.
 */
export const publicUserProfileValidator = v.object({
  _id: v.id("users"),
  _creationTime: v.number(),
  username: v.optional(v.string()),
  image: v.optional(v.string()),
});

export type PublicUserProfile = Infer<typeof publicUserProfileValidator>;

export function publicUserProfileFromDocument(doc: Doc<"users">): PublicUserProfile {
  return {
    _id: doc._id,
    _creationTime: doc._creationTime,
    username: doc.username,
    image: doc.image,
  };
}

export const currentUserSelfValidator = v.object({
  _id: v.id("users"),
  _creationTime: v.number(),
  username: v.optional(v.string()),
  email: v.optional(v.string()),
  emailVerificationTime: v.optional(v.number()),
  image: v.optional(v.string()),
  isAnonymous: v.optional(v.boolean()),
  role: v.optional(v.string()),
  profanityFilterEnabled: v.boolean(),
  hasVerifiedEmail: v.optional(v.boolean()),
  accountStatus: v.optional(
    v.union(
      v.literal("active"),
      v.literal("suspended"),
      v.literal("banned"),
      v.literal("write_restricted")
    )
  ),
  statusExpiresAt: v.optional(v.number()),
  userFacingMessage: v.optional(v.string()),
});

/** Self view only (`currentUser`): includes the signed-in user's own private fields. */
export function selfUserFromDocument(doc: Doc<"users">) {
  return {
    _id: doc._id,
    _creationTime: doc._creationTime,
    username: doc.username,
    email: doc.email,
    emailVerificationTime: doc.emailVerificationTime,
    image: doc.image,
    isAnonymous: doc.isAnonymous,
    role: doc.role,
    profanityFilterEnabled: doc.profanityFilterEnabled !== false,
    hasVerifiedEmail: doc.hasVerifiedEmail,
  };
}

export const cardLayoutColumnValidator = v.object({
  id: v.string(),
  name: v.string(),
  color: v.string(),
  cardIds: v.array(v.string()),
});

export const cardLayoutValidator = v.object({
  columns: v.array(cardLayoutColumnValidator),
  unassignedCardIds: v.array(v.string()),
});

/** UVS deck setup (see docs/multi-game.md "Deck setup"; shape mirrors `shared/games/uvs/setup.ts`). */
export const uvsDeckSetupValidator = v.object({
  game: v.literal("uvs"),
  startingCharacterId: v.optional(v.id("cards")),
  selectedIdentity: v.optional(v.string()),
});

/** Cyberpunk TCG deck setup (shape mirrors `shared/games/cyberpunk/setup.ts`): ordered Legends, max 3. */
export const cyberpunkDeckSetupValidator = v.object({
  game: v.literal("cyberpunk"),
  legendIds: v.array(v.id("cards")),
});

/** Union over games, discriminated by `game` (always equal to the deck's `game`). */
export const deckSetupValidator = v.union(uvsDeckSetupValidator, cyberpunkDeckSetupValidator);

/** Partial setup update for `decks.update`: omitted keeps, `null` clears, value sets. */
export const uvsDeckSetupPatchValidator = v.object({
  game: v.literal("uvs"),
  startingCharacterId: v.optional(v.union(v.id("cards"), v.null())),
  selectedIdentity: v.optional(v.union(v.string(), v.null())),
});

/** Cyberpunk patch: omitted keeps the Legends, `null` clears them, an array replaces them. */
export const cyberpunkDeckSetupPatchValidator = v.object({
  game: v.literal("cyberpunk"),
  legendIds: v.optional(v.union(v.array(v.id("cards")), v.null())),
});

export const deckSetupPatchValidator = v.union(uvsDeckSetupPatchValidator, cyberpunkDeckSetupPatchValidator);

export const deckValidator = v.object({
  _id: v.id("decks"),
  _creationTime: v.number(),
  userId: v.id("users"),
  name: v.string(),
  description: v.optional(v.string()),
  visibility: v.optional(deckVisibilityValidator),
  isPublic: v.boolean(),
  format: v.optional(v.string()),
  subFormat: v.optional(v.string()),
  setup: v.optional(deckSetupValidator),
  /** @deprecated read via `normalizeDeckSetup`; kept until the setup backfill has run. */
  startingCharacterId: v.optional(v.id("cards")),
  /** @deprecated read via `normalizeDeckSetup`; kept until the setup backfill has run. */
  selectedIdentity: v.optional(v.string()),
  imageCardId: v.optional(v.id("cards")),
  mainCardIds: v.array(v.id("cards")),
  mainQuantities: v.record(v.string(), v.number()),
  sideCardIds: v.array(v.id("cards")),
  sideQuantities: v.record(v.string(), v.number()),
  referenceCardIds: v.array(v.id("cards")),
  referenceQuantities: v.record(v.string(), v.number()),
  cardLayouts: v.optional(v.record(v.string(), cardLayoutValidator)),
  teamId: v.optional(v.id("teams")),
  teamCollaboration: v.optional(deckTeamCollaborationValidator),
  revision: v.optional(v.number()),
  game: v.optional(gameIdValidator),
  ownerUsername: v.optional(v.string()),
});

export const deckCardMutationResultValidator = v.object({
  revision: v.number(),
});

export const deckShareEntryValidator = v.object({
  _id: v.id("deckShares"),
  userId: v.id("users"),
  status: v.union(v.literal("pending"), v.literal("accepted")),
  username: v.optional(v.string()),
  image: v.optional(v.string()),
  createdAt: v.number(),
});

export const tierDefinitionValidator = v.object({
  id: v.string(),
  label: v.string(),
  color: v.string(),
  order: v.number(),
});

export const tierListPoolScopeValidator = v.object({
  setCode: v.string(),
  cardType: v.string(),
});

export const tierListModerationStatusValidator = v.union(
  v.literal("pending"),
  v.literal("approved"),
  v.literal("rejected")
);

export const tierListValidator = v.object({
  _id: v.id("tierLists"),
  _creationTime: v.number(),
  userId: v.id("users"),
  title: v.string(),
  description: v.optional(v.string()),
  isPublic: v.boolean(),
  rankingScope: v.optional(tierListRankingScopeValidator),
  rankingScopeKey: v.optional(v.string()),
  selectedSetCodes: v.array(v.string()),
  poolScopes: v.optional(v.array(tierListPoolScopeValidator)),
  previewCardIds: v.array(v.id("cards")),
  tiers: v.array(tierDefinitionValidator),
  itemCount: v.number(),
  tierCount: v.number(),
  likeCount: v.number(),
  commentCount: v.number(),
  featuredCardId: v.optional(v.id("cards")),
  updatedAt: v.number(),
  listModerationStatus: v.optional(tierListModerationStatusValidator),
  game: v.optional(gameIdValidator),
});

export type TierListModerationStatus = Infer<typeof tierListModerationStatusValidator>;

/**
 * `pending` and `rejected` lists are hidden from everyone except their owner and admins, and don't
 * count toward community rankings. A list with no status predates list moderation and counts as
 * approved.
 */
export function isTierListHiddenByModeration(status: TierListModerationStatus | undefined): boolean {
  return status === "pending" || status === "rejected";
}

/**
 * Tier list fields any viewer may see: everything except `listModerationStatus`. Readers that show
 * a list to people other than its owner return this shape, and send the status separately, only to
 * the owner and admins. Convex rejects return values with extra fields, so a raw document can't be
 * returned by accident.
 */
export const publicTierListValidator = tierListValidator.omit("listModerationStatus");

export type PublicTierList = Infer<typeof publicTierListValidator>;

export function publicTierListFromDocument(doc: Doc<"tierLists">): PublicTierList {
  const { listModerationStatus: _omit, ...publicFields } = doc;
  void _omit;
  return publicFields;
}

export const tierListItemValidator = v.object({
  _id: v.id("tierListItems"),
  _creationTime: v.number(),
  tierListId: v.id("tierLists"),
  cardId: v.id("cards"),
  laneKey: v.string(),
  order: v.number(),
});

export const communityCardRankingValidator = v.object({
  _id: v.id("communityCardRankings"),
  _creationTime: v.number(),
  scopeType: v.union(v.literal("global"), v.literal("set_scope")),
  scopeKey: v.string(),
  scopeLabel: v.string(),
  cardId: v.id("cards"),
  voteCount: v.number(),
  rawMeanScore: v.number(),
  adjustedScore: v.number(),
  topLaneRate: v.number(),
  bottomLaneRate: v.number(),
  lastComputedAt: v.number(),
  game: v.optional(gameIdValidator),
});

export const communityTierSnapshotValidator = v.object({
  _id: v.id("communityTierSnapshots"),
  _creationTime: v.number(),
  scopeType: v.union(v.literal("global"), v.literal("set_scope")),
  scopeKey: v.string(),
  scopeLabel: v.string(),
  setCodes: v.array(v.string()),
  contributorCount: v.number(),
  rankedCardCount: v.number(),
  insufficientCardCount: v.number(),
  tiers: v.array(v.object({
    id: v.string(),
    label: v.string(),
    color: v.string(),
    cardIds: v.array(v.id("cards")),
  })),
  insufficientDataCardIds: v.array(v.id("cards")),
  lastComputedAt: v.number(),
  game: v.optional(gameIdValidator),
});

export const tierListLikeValidator = v.object({
  _id: v.id("tierListLikes"),
  _creationTime: v.number(),
  userId: v.id("users"),
  tierListId: v.id("tierLists"),
});

export const tierListCommentStatusValidator = v.union(
  v.literal("approved"),
  v.literal("pending"),
  v.literal("flagged"),
  v.literal("rejected")
);

/**
 * Comment fields any viewer may see. Moderation details (reason, provider, raw result) stay on the
 * server. Convex rejects return values with extra fields, so they can't be sent by accident.
 */
export const publicTierListCommentValidator = v.object({
  _id: v.id("tierListComments"),
  _creationTime: v.number(),
  tierListId: v.id("tierLists"),
  userId: v.id("users"),
  content: v.string(),
  status: tierListCommentStatusValidator,
  createdAt: v.number(),
  updatedAt: v.number(),
});

export type PublicTierListComment = Infer<typeof publicTierListCommentValidator>;

export function publicTierListCommentFromDocument(doc: Doc<"tierListComments">): PublicTierListComment {
  return {
    _id: doc._id,
    _creationTime: doc._creationTime,
    tierListId: doc.tierListId,
    userId: doc.userId,
    content: doc.content,
    status: doc.status,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export const collectionEntryValidator = v.object({
  _id: v.id("collections"),
  _creationTime: v.number(),
  userId: v.id("users"),
  cardId: v.id("cards"),
  quantity: v.number(),
  condition: v.optional(v.string()),
  isFoil: v.optional(v.boolean()),
  oracleId: v.optional(v.string()),
  tradeQuantity: v.optional(v.number()),
  game: v.optional(gameIdValidator),
});

export const deckSectionValidator = v.union(
  v.literal("main"),
  v.literal("side"),
  v.literal("reference")
);

export const legalityValidator = v.optional(v.string());

export const galleryFiltersValidator = v.object({
  search: v.optional(v.string()),
  searchMode: v.optional(v.union(v.literal("name"), v.literal("text"), v.literal("all"))),
  rarity: v.optional(v.array(v.string())),
  type: v.optional(v.array(v.string())),
  set: v.optional(v.array(v.string())),
  format: v.optional(v.string()),
  symbols: v.optional(v.array(v.string())),
});

export const themePreferenceValidator = v.optional(
  v.union(v.literal("light"), v.literal("dark"), v.literal("system")),
);

export const colorSchemeValidator = v.optional(
  v.union(
    v.literal("default"),
    v.literal("calm-storm"),
    v.literal("cyberpunk"),
    v.literal("bubblegum"),
    v.literal("cotton-candy"),
    v.literal("caffeine"),
    v.literal("darkmatter"),
    v.literal("holoterminal"),
  ),
);

export const chromePreferenceValidator = v.optional(
  v.union(v.literal("auto"), v.literal("calm"), v.literal("expressive")),
);

export const chromeVariantValidator = v.union(
  v.literal("calm"),
  v.literal("expressive"),
  v.literal("holoterminal"),
  v.literal("bubblegum"),
  v.literal("darkmatter"),
);

export const colorPresetValidator = v.union(
  v.literal("default"),
  v.literal("universus"),
  v.literal("calm-storm"),
  v.literal("cyberpunk"),
  v.literal("cotton-candy"),
  v.literal("caffeine"),
  v.literal("aurora"),
  v.literal("sorbet"),
  v.literal("singularity"),
);

export const appearancePrimarySecondaryValidator = v.object({
  primary: v.string(),
  secondary: v.string(),
});

export const appearanceModePairValidator = v.object({
  light: appearancePrimarySecondaryValidator,
  dark: appearancePrimarySecondaryValidator,
});

export const appearanceCustomValidator = v.object({
  fallback: appearanceModePairValidator,
  byChrome: v.optional(
    v.object({
      calm: v.optional(appearanceModePairValidator),
      expressive: v.optional(appearanceModePairValidator),
      holoterminal: v.optional(appearanceModePairValidator),
      bubblegum: v.optional(appearanceModePairValidator),
      darkmatter: v.optional(appearanceModePairValidator),
    }),
  ),
});

export const colorSourceValidator = v.union(
  v.object({
    kind: v.literal("preset"),
    preset: colorPresetValidator,
  }),
  v.object({
    kind: v.literal("custom"),
    custom: appearanceCustomValidator,
  }),
);

export const sessionValidator = v.object({
  _id: v.id("sessions"),
  _creationTime: v.number(),
  userId: v.id("users"),
  activeDeckId: v.optional(v.id("decks")),
  theme: themePreferenceValidator,
  chrome: v.optional(chromeVariantValidator),
  colorSource: v.optional(colorSourceValidator),
  colorScheme: colorSchemeValidator,
  chromePreference: chromePreferenceValidator,
  galleryFilters: v.optional(galleryFiltersValidator),
  rightSidebarAction: v.optional(v.string()),
  lastActiveAt: v.number(),
});

/** Per-game session UI state (`sessions.gameState[game]`). */
export const sessionGameStateEntryValidator = v.object({
  activeDeckId: v.optional(v.id("decks")),
  galleryFilters: v.optional(v.any()),
  rightSidebarAction: v.optional(v.string()),
});

export const subFormatValidator = v.object({
  key: v.string(),
  name: v.string(),
});

export const formatValidator = v.object({
  _id: v.id("formats"),
  _creationTime: v.number(),
  key: v.string(),
  name: v.string(),
  description: v.optional(v.string()),
  isDefault: v.boolean(),
  minDeckSize: v.number(),
  maxDeckSize: v.optional(v.number()),
  sideboardRule: v.string(),
  defaultCopyLimit: v.number(),
  requiresStartingCharacter: v.boolean(),
  requiresIdentity: v.boolean(),
  subFormats: v.optional(v.array(subFormatValidator)),
  game: v.optional(gameIdValidator),
});

export const cardLegalityValidator = v.object({
  _id: v.id("cardLegality"),
  _creationTime: v.number(),
  formatKey: v.string(),
  cardId: v.id("cards"),
  status: v.union(
    v.literal("legal"),
    v.literal("banned"),
    v.literal("restricted")
  ),
  copyLimitOverride: v.optional(v.number()),
  effectiveDate: v.optional(v.number()),
  game: v.optional(gameIdValidator),
});

export const setLegalityValidator = v.object({
  _id: v.id("setLegality"),
  _creationTime: v.number(),
  formatKey: v.string(),
  setCode: v.string(),
  isLegal: v.boolean(),
  rotatesOutAt: v.optional(v.number()),
  game: v.optional(gameIdValidator),
});

export const formatErrataValidator = v.object({
  _id: v.id("formatErrata"),
  _creationTime: v.number(),
  formatKey: v.string(),
  title: v.string(),
  body: v.string(),
  url: v.optional(v.string()),
  sortOrder: v.number(),
  game: v.optional(gameIdValidator),
});

export const cardTextHistoryValidator = v.object({
  _id: v.id("cardTextHistory"),
  _creationTime: v.number(),
  cardId: v.id("cards"),
  text: v.string(),
  recordedAt: v.number(),
  source: v.optional(
    v.union(v.literal("admin_edit"), v.literal("import"), v.literal("printed"))
  ),
  game: v.optional(gameIdValidator),
});

export const setDocValidator = v.object({
  _id: v.id("sets"),
  _creationTime: v.number(),
  code: v.string(),
  name: v.string(),
  setNumber: v.optional(v.number()),
  releasedAt: v.optional(v.number()),
  cardCount: v.optional(v.number()),
  iconUrl: v.optional(v.string()),
  legality: v.optional(v.string()),
  isRotating: v.optional(v.boolean()),
  isFuture: v.optional(v.boolean()),
  spotlightIP: v.optional(v.string()),
  updatedAt: v.optional(v.number()),
  updatedBy: v.optional(v.id("users")),
  game: v.optional(gameIdValidator),
});

export const cardInputValidator = v.object({
  oracleId: v.optional(v.string()),
  name: v.string(),
  imageUrl: v.optional(v.string()),
  backCardId: v.optional(v.id("cards")),
  frontCardId: v.optional(v.id("cards")),
  isFrontFace: v.optional(v.boolean()),
  isVariant: v.optional(v.boolean()),
  setCode: v.optional(v.string()),
  setName: v.optional(v.string()),
  setNumber: v.optional(v.number()),
  collectorNumber: v.optional(v.string()),
  rarity: v.optional(v.string()),
  type: v.optional(v.string()),
  difficulty: v.optional(v.number()),
  control: v.optional(v.number()),
  speed: v.optional(v.number()),
  damage: v.optional(v.number()),
  blockModifier: v.optional(v.number()),
  handSize: v.optional(v.number()),
  health: v.optional(v.number()),
  stamina: v.optional(v.number()),
  attackZone: v.optional(v.string()),
  blockZone: v.optional(v.string()),
  text: v.optional(v.string()),
  keywords: v.optional(v.string()),
  symbols: v.optional(v.string()),
  /** Cyberpunk TCG columns (docs/games/cyberpunk.md "Card data model"); UVS never sets them. */
  color: v.optional(v.string()),
  cost: v.optional(v.number()),
  power: v.optional(v.number()),
  ram: v.optional(v.number()),
  sellable: v.optional(v.boolean()),
  /** Pipe-delimited, e.g. `Corpo|Netrunner`. */
  tags: v.optional(v.string()),
  /** Card subtitle (e.g. a Legend's epithet) and illustrator; used by Cyberpunk TCG. */
  subname: v.optional(v.string()),
  artist: v.optional(v.string()),
  searchName: v.optional(v.string()),
  searchText: v.optional(v.string()),
  searchAll: v.optional(v.string()),
  copyLimit: v.optional(v.number()),
  legality: v.optional(v.string()),
  revealedAt: v.optional(v.number()),
  isRevealHidden: v.optional(v.boolean()),
});

export const cardDraftStatusValidator = v.union(
  v.literal("pending"),
  v.literal("approved"),
  v.literal("skipped")
);

export const cardDraftEditableValidator = v.object({
  oracleId: v.optional(v.string()),
  name: v.optional(v.string()),
  imageUrl: v.optional(v.string()),
  backCardId: v.optional(v.id("cards")),
  frontCardId: v.optional(v.id("cards")),
  isFrontFace: v.optional(v.boolean()),
  isVariant: v.optional(v.boolean()),
  setCode: v.optional(v.string()),
  setName: v.optional(v.string()),
  setNumber: v.optional(v.number()),
  collectorNumber: v.optional(v.string()),
  rarity: v.optional(v.string()),
  type: v.optional(v.string()),
  difficulty: v.optional(v.number()),
  control: v.optional(v.number()),
  speed: v.optional(v.number()),
  damage: v.optional(v.number()),
  blockModifier: v.optional(v.number()),
  handSize: v.optional(v.number()),
  health: v.optional(v.number()),
  stamina: v.optional(v.number()),
  attackZone: v.optional(v.string()),
  blockZone: v.optional(v.string()),
  text: v.optional(v.string()),
  keywords: v.optional(v.string()),
  symbols: v.optional(v.string()),
  /** Cyberpunk TCG columns (docs/games/cyberpunk.md "Card data model"); UVS never sets them. */
  color: v.optional(v.string()),
  cost: v.optional(v.number()),
  power: v.optional(v.number()),
  ram: v.optional(v.number()),
  sellable: v.optional(v.boolean()),
  /** Pipe-delimited, e.g. `Corpo|Netrunner`. */
  tags: v.optional(v.string()),
  /** Card subtitle (e.g. a Legend's epithet) and illustrator; used by Cyberpunk TCG. */
  subname: v.optional(v.string()),
  artist: v.optional(v.string()),
  searchName: v.optional(v.string()),
  searchText: v.optional(v.string()),
  searchAll: v.optional(v.string()),
  copyLimit: v.optional(v.number()),
  revealedAt: v.optional(v.number()),
  isRevealHidden: v.optional(v.boolean()),
});

export const cardDraftValidator = v.object({
  _id: v.id("cardDrafts"),
  _creationTime: v.number(),
  setCode: v.string(),
  setName: v.string(),
  collectorNumber: v.optional(v.string()),
  sortIndex: v.number(),
  fileName: v.string(),
  status: cardDraftStatusValidator,
  imageStorageId: v.id("_storage"),
  ocrRawText: v.optional(v.string()),
  draft: cardDraftEditableValidator,
  parseWarnings: v.optional(v.array(v.string())),
  detectedType: v.optional(v.string()),
  approvedCardId: v.optional(v.id("cards")),
  createdAt: v.number(),
  updatedAt: v.number(),
  reviewedBy: v.optional(v.id("users")),
  approvalError: v.optional(v.string()),
  game: v.optional(gameIdValidator),
});

export const cardDraftReviewRowValidator = v.object({
  _id: v.id("cardDrafts"),
  _creationTime: v.number(),
  setCode: v.string(),
  setName: v.string(),
  collectorNumber: v.optional(v.string()),
  sortIndex: v.number(),
  fileName: v.string(),
  status: cardDraftStatusValidator,
  imageStorageId: v.id("_storage"),
  imageUrl: v.union(v.string(), v.null()),
  ocrRawText: v.optional(v.string()),
  draft: cardDraftEditableValidator,
  parseWarnings: v.optional(v.array(v.string())),
  detectedType: v.optional(v.string()),
  approvedCardId: v.optional(v.id("cards")),
  createdAt: v.number(),
  updatedAt: v.number(),
  reviewedBy: v.optional(v.id("users")),
  approvalError: v.optional(v.string()),
  game: v.optional(gameIdValidator),
});

export const ingestionJobValidator = v.object({
  _id: v.id("ingestionJobs"),
  _creationTime: v.number(),
  userId: v.id("users"),
  status: v.union(
    v.literal("pending"),
    v.literal("processing"),
    v.literal("completed"),
    v.literal("failed")
  ),
  totalRecords: v.number(),
  processedRecords: v.number(),
  failedRecords: v.number(),
  errorMessages: v.optional(v.array(v.string())),
  startedAt: v.number(),
  completedAt: v.optional(v.number()),
  game: v.optional(gameIdValidator),
});

export const cardDataVersionValidator = v.object({
  _id: v.id("cardDataVersion"),
  _creationTime: v.number(),
  version: v.number(),
  updatedAt: v.number(),
  cardCount: v.number(),
  catalogUrl: v.optional(v.string()),
  catalogSha256: v.optional(v.string()),
  catalogSchemaVersion: v.optional(v.number()),
  catalogObjectKey: v.optional(v.string()),
  game: v.optional(gameIdValidator),
});

export const teamRoleValidator = v.union(
  v.literal("captain"),
  v.literal("co_captain"),
  v.literal("architect"),
  v.literal("analyst"),
  v.literal("scout"),
  v.literal("pilot"),
);

export const teamMemberStatusValidator = v.union(
  v.literal("active"),
  v.literal("removed"),
);

export const teamValidator = v.object({
  _id: v.id("teams"),
  _creationTime: v.number(),
  name: v.string(),
  slug: v.optional(v.string()),
  captainUserId: v.id("users"),
  description: v.optional(v.string()),
  imageStorageId: v.optional(v.id("_storage")),
  logoAssetId: v.optional(v.id("mediaAssets")),
  createdAt: v.number(),
  updatedAt: v.number(),
});

export const teamMemberValidator = v.object({
  _id: v.id("teamMembers"),
  _creationTime: v.number(),
  teamId: v.id("teams"),
  userId: v.id("users"),
  role: teamRoleValidator,
  joinedAt: v.number(),
  status: teamMemberStatusValidator,
});

export const teamInviteValidator = v.object({
  _id: v.id("teamInvites"),
  _creationTime: v.number(),
  teamId: v.id("teams"),
  email: v.optional(v.string()),
  invitedUserId: v.optional(v.id("users")),
  tokenHash: v.string(),
  role: teamRoleValidator,
  invitedByUserId: v.id("users"),
  createdAt: v.number(),
  expiresAt: v.number(),
  acceptedAt: v.optional(v.number()),
  declinedAt: v.optional(v.number()),
});

export const teamAnnouncementValidator = v.object({
  _id: v.id("teamAnnouncements"),
  _creationTime: v.number(),
  teamId: v.id("teams"),
  authorUserId: v.id("users"),
  title: v.string(),
  body: v.string(),
  pinned: v.boolean(),
  createdAt: v.number(),
});

/** Chat message fields team members may see. Moderation details stay on the server. */
export const memberTeamChatMessageValidator = v.object({
  _id: v.id("teamChatMessages"),
  _creationTime: v.number(),
  teamId: v.id("teams"),
  authorUserId: v.id("users"),
  body: v.string(),
  createdAt: v.number(),
});

export type MemberTeamChatMessage = Infer<typeof memberTeamChatMessageValidator>;

export function memberTeamChatMessageFromDocument(doc: Doc<"teamChatMessages">): MemberTeamChatMessage {
  return {
    _id: doc._id,
    _creationTime: doc._creationTime,
    teamId: doc.teamId,
    authorUserId: doc.authorUserId,
    body: doc.body,
    createdAt: doc.createdAt,
  };
}

export const teamEventValidator = v.object({
  _id: v.id("teamEvents"),
  _creationTime: v.number(),
  teamId: v.id("teams"),
  title: v.string(),
  description: v.optional(v.string()),
  startsAt: v.number(),
  endsAt: v.optional(v.number()),
  createdByUserId: v.id("users"),
  createdAt: v.number(),
});

export const userFeedbackKindValidator = v.union(
  v.literal("general"),
  v.literal("feature_idea"),
  v.literal("bug"),
  v.literal("enhancement"),
  v.literal("other"),
);

export const subscriptionPlanValidator = v.union(
  v.literal("free"),
  v.literal("pro"),
);

export type SubscriptionPlan = Infer<typeof subscriptionPlanValidator>;

export const subscriptionStatusValidator = v.union(
  v.literal("active"),
  v.literal("trialing"),
  v.literal("past_due"),
  v.literal("canceled"),
  v.literal("incomplete"),
  v.literal("unpaid"),
  v.literal("paused"),
);

export type SubscriptionStatus = Infer<typeof subscriptionStatusValidator>;

export const entitlementOverrideValidator = v.union(
  v.literal("pro"),
  v.literal("none"),
);

export type EntitlementOverride = Infer<typeof entitlementOverrideValidator>;

export const mcpEntitlementSourceValidator = v.union(
  v.literal("override"),
  v.literal("stripe"),
  v.literal("free"),
);

export const mcpEntitlementValidator = v.object({
  effectivePlan: subscriptionPlanValidator,
  canUseMcpRead: v.boolean(),
  canUseMcpWrite: v.boolean(),
  source: mcpEntitlementSourceValidator,
  status: v.optional(subscriptionStatusValidator),
  currentPeriodEnd: v.optional(v.number()),
  cancelAtPeriodEnd: v.boolean(),
  entitlementOverride: v.optional(entitlementOverrideValidator),
  overrideReason: v.optional(v.string()),
  upgradeRequiredReason: v.optional(v.string()),
});

export type McpEntitlement = Infer<typeof mcpEntitlementValidator>;

export const mcpFeatureRequestCategoryValidator = v.union(
  v.literal("deck_builder"),
  v.literal("card_search"),
  v.literal("stats"),
  v.literal("teams"),
  v.literal("collection"),
  v.literal("theming"),
  v.literal("other"),
);

export const mcpFeatureRequestDeliveryStatusValidator = v.union(
  v.literal("pending"),
  v.literal("sent"),
  v.literal("failed"),
  v.literal("skipped"),
);
