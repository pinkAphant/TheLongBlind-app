export type Ante1StreamId =
  | "shopItems"
  | "shopStreams.shopJokers"
  | "shopStreams.commonShopJokers"
  | "shopStreams.uncommonShopJokers"
  | "shopStreams.rareShopJokers"
  | "shopStreams.shopTarots"
  | "shopStreams.shopPlanets"
  | "shopStreams.shopSpectrals"
  | "pulls.judgementJokers"
  | "pulls.wraithJokers"
  | "pulls.emperorTarots"
  | "pulls.purpleSealTarots"
  | "pulls.sixthSenseSpectrals"
  | "pulls.seanceSpectrals"
  | "pulls.riffRaffJokers"
  | "pulls.rareTagJokers"
  | "pulls.uncommonTagJokers"
  | "pulls.voucherSequence"
  | "events.wheelOfFortune"
  | "events.luckyMoney"
  | "events.luckyMult"
  | "events.cavendish"
  | "events.grosMichel"
  | "events.space"
  | "events.business"
  | "events.bloodstone"
  | "events.parking"
  | "events.eightBall"
  | "events.glass"
  | "events.omenGlobe"
  | "events.theWheel"
  | "events.misprint"
  | "erraticDeck"
  | "legendaryOrder";

export interface StreamOptionDesc {
  readonly id: Ante1StreamId;
  readonly label: string;
  readonly group: "Shop" | "Pulls" | "Events" | "Deck & Souls";
}

export const ANTE1_STREAM_OPTIONS: readonly StreamOptionDesc[] = [
  { id: "shopItems", label: "Shop Queue (Mixed)", group: "Shop" },
  { id: "shopStreams.shopJokers", label: "Shop Jokers (All)", group: "Shop" },
  { id: "shopStreams.commonShopJokers", label: "Shop Jokers (Common)", group: "Shop" },
  { id: "shopStreams.uncommonShopJokers", label: "Shop Jokers (Uncommon)", group: "Shop" },
  { id: "shopStreams.rareShopJokers", label: "Shop Jokers (Rare)", group: "Shop" },
  { id: "shopStreams.shopTarots", label: "Shop Tarots", group: "Shop" },
  { id: "shopStreams.shopPlanets", label: "Shop Planets", group: "Shop" },
  { id: "shopStreams.shopSpectrals", label: "Shop Spectrals", group: "Shop" },
  { id: "pulls.judgementJokers", label: "Judgement Jokers", group: "Pulls" },
  { id: "pulls.wraithJokers", label: "Wraith Rare Jokers", group: "Pulls" },
  { id: "pulls.emperorTarots", label: "Emperor Tarots", group: "Pulls" },
  { id: "pulls.purpleSealTarots", label: "Purple Seal / 8 Ball Tarots", group: "Pulls" },
  { id: "pulls.sixthSenseSpectrals", label: "Sixth Sense Spectrals", group: "Pulls" },
  { id: "pulls.seanceSpectrals", label: "Seance Spectrals", group: "Pulls" },
  { id: "pulls.riffRaffJokers", label: "Riff-Raff Common Jokers", group: "Pulls" },
  { id: "pulls.rareTagJokers", label: "Rare Tag Jokers", group: "Pulls" },
  { id: "pulls.uncommonTagJokers", label: "Uncommon Tag Jokers", group: "Pulls" },
  { id: "pulls.voucherSequence", label: "Voucher Sequence", group: "Pulls" },
  { id: "events.wheelOfFortune", label: "Wheel of Fortune (Edition)", group: "Events" },
  { id: "events.luckyMoney", label: "Lucky Card ($20)", group: "Events" },
  { id: "events.luckyMult", label: "Lucky Card (+20 Mult)", group: "Events" },
  { id: "events.cavendish", label: "Cavendish Extinct (1/1000)", group: "Events" },
  { id: "events.grosMichel", label: "Gros Michel Extinct (1/6)", group: "Events" },
  { id: "events.space", label: "Space Joker Level-Up", group: "Events" },
  { id: "events.business", label: "Business Card ($2)", group: "Events" },
  { id: "events.bloodstone", label: "Bloodstone (1.5x)", group: "Events" },
  { id: "events.parking", label: "Reserved Parking ($1)", group: "Events" },
  { id: "events.eightBall", label: "8 Ball Tarot Trigger", group: "Events" },
  { id: "events.glass", label: "Glass Card Shatter", group: "Events" },
  { id: "events.omenGlobe", label: "Omen Globe Spectral", group: "Events" },
  { id: "events.theWheel", label: "The Wheel Boss Flip", group: "Events" },
  { id: "events.misprint", label: "Misprint (+Mult Roll)", group: "Events" },
  { id: "erraticDeck", label: "Erratic Deck 52-Card Order", group: "Deck & Souls" },
  { id: "legendaryOrder", label: "Soul Legendary Sequence", group: "Deck & Souls" },
] as const;

const VALID_STREAM_SET = new Set<string>(
  ANTE1_STREAM_OPTIONS.map((opt) => opt.id),
);

export function normalizeStreamId(raw?: string | null): Ante1StreamId {
  if (raw && VALID_STREAM_SET.has(raw)) {
    return raw as Ante1StreamId;
  }
  return "shopItems";
}

export type DecodedItemCategory =
  | "Joker"
  | "TarotCard"
  | "PlanetCard"
  | "SpectralCard"
  | "Standardcard"
  | "Voucher"
  | "Event"
  | "Invalid";

export interface DecodedHighwayItem {
  readonly slotIndex: number;
  readonly enumKey: string;
  readonly displayName: string;
  readonly category: DecodedItemCategory;
  readonly rarity: "Common" | "Uncommon" | "Rare" | "Legendary" | null;
  readonly edition: "None" | "Foil" | "Holographic" | "Polychrome" | "Negative";
  readonly seal: "None" | "Gold" | "Red" | "Blue" | "Purple";
  readonly enhancement:
    | "None"
    | "Bonus"
    | "Mult"
    | "Wild"
    | "Glass"
    | "Steel"
    | "Stone"
    | "Gold"
    | "Lucky";
  readonly rank: string | null;
  readonly suit: string | null;
  readonly isEternal: boolean;
  readonly isPerishable: boolean;
  readonly isRental: boolean;
  readonly cost: number;
  readonly subtitle: string;
  readonly isJamlMatch: boolean;
}

export interface DecodedBoosterPack {
  readonly packEnumKey: string;
  readonly displayName: string;
  readonly family: "Arcana" | "Celestial" | "Standard" | "Buffoon" | "Spectral";
  readonly size: "Normal" | "Jumbo" | "Mega";
  readonly cost: number;
  readonly items: readonly DecodedHighwayItem[];
}

export type PackBuildingTier =
  | "guaranteed_first"
  | "normal_ante1"
  | "hieroglyph"
  | "petroglyph"
  | "blind_tag";

export type PackBuildingStatus =
  | "live_ante1"
  | "ante0_preview"
  | "pending_upstream"
  | "skip_tag";

export interface Ante1PackBuildingSpec {
  readonly buildingNumber: number; // 1..18
  readonly lotIndex: number; // 0..17
  readonly tier: PackBuildingTier;
  readonly tierLabel: string;
  readonly status: PackBuildingStatus;
  readonly statusBadge: string;
  readonly trimColor: string;
  readonly pack: DecodedBoosterPack | null;
  readonly isJamlMatch: boolean;
}

export interface Ante1SummaryMetadata {
  readonly seed: string;
  readonly deck: string;
  readonly stake: "Gold";
  readonly bossEnumKey: string;
  readonly bossDisplayName: string;
  readonly voucherEnumKey: string;
  readonly voucherDisplayName: string;
  readonly smallBlindTagEnumKey: string;
  readonly smallBlindTagDisplayName: string;
  readonly bigBlindTagEnumKey: string;
  readonly bigBlindTagDisplayName: string;
  readonly liveAnte1PackCount: number;
  readonly legendaryOrderSummary: readonly string[];
}

export type AllStreamsMap = Record<Ante1StreamId, readonly DecodedHighwayItem[]>;

export interface Ante1StreamPage {
  readonly pageIndex: number;
  readonly startSlot: number;
  readonly slotCount: number;
  readonly shopOffset: number;
  readonly rollOffset: number;
  readonly streams: AllStreamsMap;
}

export interface Ante1InitialWindow {
  readonly summary: Ante1SummaryMetadata;
  readonly packBuildings: readonly Ante1PackBuildingSpec[];
  readonly firstPage: Ante1StreamPage;
  readonly jamlError: string | null;
}

export type SeedSearchMode =
  | "sequential"
  | "random"
  | "keyword"
  | "aesthetic"
  | "seedList";

export interface SeedSearchHit {
  readonly seed: string;
  readonly score: number;
}
