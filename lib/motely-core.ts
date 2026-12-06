import bootsharp, {
  CancellationToken,
  Errors,
  JamlConfigLoader,
  JamlSearchBuilder,
  MotelyAesthetic,
  MotelyBoosterPack,
  MotelyBossBlind,
  MotelyItemEdition,
  MotelyItemEnhancement,
  MotelyItemSeal,
  MotelyItemType,
  MotelyItemTypeCategory,
  MotelyJamlyzer,
  MotelyJoker,
  MotelyJokerRarity,
  MotelyJokers,
  MotelyLuck,
  MotelyStandardcardRank,
  MotelyStandardcardSuit,
  MotelyTag,
  MotelyVoucher,
  type JamlConfig,
  type MotelyItem,
  type MotelyJamlyzerPack,
  type MotelyJamlyzerSeedResult,
  type MotelyJamlyzerStreamStates,
  type MotelyWith,
} from "motely-wasm";
import {
  convertJamlFormatWithRuntime,
  normalizeDeck,
  normalizeSeed,
  validateAndNormalizeJamlWithRuntime,
  type JamlClause,
  type JamlDiagnostic,
  type JamlFilter,
  type JamlFormat,
  type JamlWith,
  type MotelyDeckName,
  type ParsedJamlDocument,
} from "./jaml";
import {
  ANTE1_STREAM_OPTIONS,
  type AllStreamsMap,
  type Ante1InitialWindow,
  type Ante1PackBuildingSpec,
  type Ante1StreamId,
  type Ante1StreamPage,
  type Ante1SummaryMetadata,
  type DecodedBoosterPack,
  type DecodedHighwayItem,
  type DecodedItemCategory,
  type SeedSearchHit,
  type SeedSearchMode,
} from "./highway-types";

export { CancellationToken };

let bootPromise: Promise<void> | null = null;

export async function ensureMotelyBooted(): Promise<void> {
  if (bootsharp.getStatus() === bootsharp.BootStatus.Booted) {
    return;
  }
  if (!bootPromise) {
    bootPromise = bootsharp
      .boot()
      .then(() => undefined)
      .catch((err) => {
        bootPromise = null;
        throw err;
      });
  }
  await bootPromise;
}

const RUNTIME_LOADER = {
  check: (yaml: string) => JamlConfigLoader.check(yaml),
  toJson: (yaml: string) => JamlConfigLoader.toJson(yaml),
  toYaml: (json: string) => JamlConfigLoader.toYaml(json),
  lastError: () => Errors.last(),
};

export function validateAndNormalizeJaml(
  input: string,
): ParsedJamlDocument | JamlDiagnostic {
  return validateAndNormalizeJamlWithRuntime(input, RUNTIME_LOADER);
}

export function convertJamlFormat(input: string, target: JamlFormat): string {
  return convertJamlFormatWithRuntime(input, target, RUNTIME_LOADER);
}

const DISPLAY_NAME_OVERRIDES: Readonly<Record<string, string>> = {
  EightBall: "8 Ball",
  ChaostheClown: "Chaos the Clown",
  RideTheBus: "Ride the Bus",
  ToDoList: "To Do List",
  RiffRaff: "Riff-raff",
  Cloud9: "Cloud 9",
  ToTheMoon: "To the Moon",
  MrBones: "Mr. Bones",
  SockAndBuskin: "Sock and Buskin",
  OopsAll6s: "Oops! All 6s",
  HitTheRoad: "Hit the Road",
  ShootTheMoon: "Shoot the Moon",
  DriversLicense: "Driver's License",
  TheWheelOfFortune: "The Wheel of Fortune",
  DejaVu: "Deja Vu",
  PlanetX: "Planet X",
  DirectorsCut: "Director's Cut",
  TopupTag: "Top-up Tag",
  D6Tag: "D6 Tag",
};

const RANK_LABELS: Readonly<Record<string, string>> = {
  Two: "2",
  Three: "3",
  Four: "4",
  Five: "5",
  Six: "6",
  Seven: "7",
  Eight: "8",
  Nine: "9",
  Ten: "10",
  Jack: "Jack",
  Queen: "Queen",
  King: "King",
  Ace: "Ace",
};

export function humanizeMotelyEnumKey(enumKey: string): string {
  const override = DISPLAY_NAME_OVERRIDES[enumKey];
  if (override) return override;

  if (enumKey.includes("Of") && !enumKey.startsWith("WheelOf")) {
    const [rankPart, suitPart] = enumKey.split("Of");
    if (rankPart && suitPart && RANK_LABELS[rankPart]) {
      return `${RANK_LABELS[rankPart]} of ${suitPart}`;
    }
  }

  return enumKey
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .trim();
}

function buildMotelyWith(withSpec?: JamlWith): MotelyWith | undefined {
  if (!withSpec) return undefined;

  let luck = MotelyLuck.X1;
  if (withSpec.luck !== undefined) {
    const luckKey =
      typeof withSpec.luck === "number" ? `X${withSpec.luck}` : withSpec.luck;
    const mapped = (MotelyLuck as unknown as Record<string, number>)[luckKey];
    if (typeof mapped === "number") {
      luck = mapped as MotelyLuck;
    }
  }

  const jokerNames = Array.isArray(withSpec.jokers)
    ? withSpec.jokers
    : withSpec.jokers && withSpec.jokers !== "Any"
      ? [withSpec.jokers]
      : [];
  const jokers = new Int32Array(
    jokerNames
      .map((name) => (MotelyJoker as unknown as Record<string, number>)[name])
      .filter((v): v is number => typeof v === "number"),
  );

  const voucherNames = Array.isArray(withSpec.vouchers)
    ? withSpec.vouchers
    : withSpec.vouchers && withSpec.vouchers !== "Any"
      ? [withSpec.vouchers]
      : [];
  const vouchers = new Int32Array(
    voucherNames
      .map((name) => (MotelyVoucher as unknown as Record<string, number>)[name])
      .filter((v): v is number => typeof v === "number"),
  );

  return { luck, jokers, vouchers };
}

function collectPositiveClauses(filter: JamlFilter | null): JamlClause[] {
  if (!filter) return [];
  const out: JamlClause[] = [];
  const pushAll = (clauses?: JamlClause[] | null) => {
    if (!Array.isArray(clauses)) return;
    for (const c of clauses) {
      if (!c || typeof c !== "object") continue;
      if ("and" in c && Array.isArray(c.and)) {
        pushAll(c.and);
      } else if ("or" in c && Array.isArray(c.or)) {
        pushAll(c.or);
      } else if ("clauses" in c && Array.isArray(c.clauses)) {
        pushAll(c.clauses as JamlClause[]);
      } else {
        out.push(c);
      }
    }
  };
  pushAll(filter.must);
  pushAll(filter.should);
  return out;
}

function normalizeNamesField(val: unknown): string[] {
  if (typeof val === "string") return [val];
  if (Array.isArray(val)) return val.map((v) => String(v));
  return [];
}

function clauseAppliesToAnte1(clause: Record<string, unknown>): boolean {
  const raw = clause.antes ?? clause.ante;
  if (raw === undefined || raw === null) return true; // Motely default is Antes 1..8
  if (typeof raw === "number") return raw === 1;
  if (Array.isArray(raw)) return raw.includes(1);
  return true;
}

export function doesDecodedItemMatchFilter(
  item: Omit<DecodedHighwayItem, "isJamlMatch">,
  filter: JamlFilter | null,
): boolean {
  const clauses = collectPositiveClauses(filter);
  if (clauses.length === 0) return false;

  for (const rawClause of clauses) {
    const c = rawClause as unknown as Record<string, unknown>;
    if (!clauseAppliesToAnte1(c)) continue;

    if (c.edition && c.edition !== item.edition) {
      continue;
    }

    if (c.stickers) {
      const reqStickers = normalizeNamesField(c.stickers);
      if (reqStickers.length > 0 && !reqStickers.includes("Any")) {
        const stickerOk = reqStickers.every((st) => {
          if (st === "None") {
            return !item.isEternal && !item.isPerishable && !item.isRental;
          }
          if (st === "Eternal") return item.isEternal;
          if (st === "Perishable") return item.isPerishable;
          if (st === "Rental") return item.isRental;
          return false;
        });
        if (!stickerOk) continue;
      }
    }

    const jokerTargets = [
      ...normalizeNamesField(c.joker),
      ...normalizeNamesField(c.jokers),
      ...normalizeNamesField(c.commonJoker),
      ...normalizeNamesField(c.commonJokers),
      ...normalizeNamesField(c.uncommonJoker),
      ...normalizeNamesField(c.uncommonJokers),
      ...normalizeNamesField(c.rareJoker),
      ...normalizeNamesField(c.rareJokers),
      ...normalizeNamesField(c.legendaryJoker),
      ...normalizeNamesField(c.legendaryJokers),
      ...normalizeNamesField(c.soulJoker),
    ];
    if (jokerTargets.length > 0) {
      if (item.category !== "Joker") continue;
      if (jokerTargets.includes("Any") || jokerTargets.includes(item.enumKey)) {
        return true;
      }
      continue;
    }

    const tarotTargets = [
      ...normalizeNamesField(c.tarotCard),
      ...normalizeNamesField(c.tarotCards),
    ];
    if (tarotTargets.length > 0) {
      if (item.category !== "TarotCard") continue;
      if (tarotTargets.includes("Any") || tarotTargets.includes(item.enumKey)) {
        return true;
      }
      continue;
    }

    const planetTargets = [
      ...normalizeNamesField(c.planetCard),
      ...normalizeNamesField(c.planetCards),
    ];
    if (planetTargets.length > 0) {
      if (item.category !== "PlanetCard") continue;
      if (planetTargets.includes("Any") || planetTargets.includes(item.enumKey)) {
        return true;
      }
      continue;
    }

    const spectralTargets = [
      ...normalizeNamesField(c.spectralCard),
      ...normalizeNamesField(c.spectralCards),
    ];
    if (spectralTargets.length > 0) {
      if (item.category !== "SpectralCard") continue;
      if (
        spectralTargets.includes("Any") ||
        spectralTargets.includes(item.enumKey)
      ) {
        return true;
      }
      continue;
    }

    const voucherTargets = [
      ...normalizeNamesField(c.voucher),
      ...normalizeNamesField(c.vouchers),
    ];
    if (voucherTargets.length > 0) {
      if (item.category !== "Voucher") continue;
      if (
        voucherTargets.includes("Any") ||
        voucherTargets.includes(item.enumKey)
      ) {
        return true;
      }
      continue;
    }

    const stdTargets = [
      ...normalizeNamesField(c.standardCard),
      ...normalizeNamesField(c.standardCards),
      ...normalizeNamesField(c.erraticRank),
      ...normalizeNamesField(c.erraticRanks),
      ...normalizeNamesField(c.erraticSuit),
      ...normalizeNamesField(c.erraticSuits),
    ];
    if (
      stdTargets.length > 0 ||
      "standardCard" in c ||
      "standardCards" in c ||
      "erraticRank" in c ||
      "erraticRanks" in c ||
      "erraticSuit" in c ||
      "erraticSuits" in c
    ) {
      if (item.category !== "Standardcard") continue;
      const reqRanks = [
        ...normalizeNamesField(c.rank),
        ...normalizeNamesField(c.ranks),
        ...normalizeNamesField(c.erraticRank),
        ...normalizeNamesField(c.erraticRanks),
      ];
      if (
        reqRanks.length > 0 &&
        !reqRanks.includes("Any") &&
        (!item.rank || !reqRanks.includes(item.rank))
      ) {
        continue;
      }
      const reqSuits = [
        ...normalizeNamesField(c.suit),
        ...normalizeNamesField(c.suits),
        ...normalizeNamesField(c.erraticSuit),
        ...normalizeNamesField(c.erraticSuits),
      ];
      if (
        reqSuits.length > 0 &&
        !reqSuits.includes("Any") &&
        (!item.suit || !reqSuits.includes(item.suit))
      ) {
        continue;
      }
      const reqEnh = [
        ...normalizeNamesField(c.enhancement),
        ...normalizeNamesField(c.enhancements),
      ];
      if (
        reqEnh.length > 0 &&
        !reqEnh.includes("Any") &&
        !reqEnh.includes(item.enhancement)
      ) {
        continue;
      }
      const reqSeals = [
        ...normalizeNamesField(c.seal),
        ...normalizeNamesField(c.seals),
      ];
      if (
        reqSeals.length > 0 &&
        !reqSeals.includes("Any") &&
        !reqSeals.includes(item.seal)
      ) {
        continue;
      }
      const cardNames = [
        ...normalizeNamesField(c.standardCard),
        ...normalizeNamesField(c.standardCards),
      ];
      if (
        cardNames.length === 0 ||
        cardNames.includes("Any") ||
        cardNames.includes(item.enumKey)
      ) {
        return true;
      }
      continue;
    }

    const soulOrderEntries = [
      ...(Array.isArray(c.soulOrder) ? c.soulOrder : []),
      ...(Array.isArray(c.soulOrders) ? c.soulOrders : []),
      ...(Array.isArray(c.entries) ? c.entries : []),
    ];
    if (soulOrderEntries.length > 0) {
      if (item.category !== "Joker") continue;
      for (const entry of soulOrderEntries) {
        if (typeof entry === "string" && entry === item.enumKey) {
          return true;
        }
        if (entry && typeof entry === "object" && "joker" in entry) {
          const j = String((entry as Record<string, unknown>).joker);
          if (j === "Any" || j === item.enumKey) return true;
        }
      }
    }
  }

  return false;
}

export function decodeMotelyItemAtSlot(
  item: MotelyItem,
  slotIndex: number,
  filter: JamlFilter | null,
): DecodedHighwayItem {
  const enumKey = MotelyItemType[item.type] || "Joker";
  const rawCategory =
    (MotelyItemTypeCategory[item.typeCategory] as DecodedItemCategory) ||
    "Invalid";
  const edition =
    (MotelyItemEdition[item.edition] as DecodedHighwayItem["edition"]) ||
    "None";
  const seal =
    (MotelyItemSeal[item.seal] as DecodedHighwayItem["seal"]) || "None";
  const enhancement =
    (MotelyItemEnhancement[
      item.enhancement
    ] as DecodedHighwayItem["enhancement"]) || "None";

  let rarity: DecodedHighwayItem["rarity"] = null;
  let baseCost = 3;

  if (rawCategory === "Joker") {
    try {
      const rEnum = MotelyJokers.rarity(item.type);
      const rKey = MotelyJokerRarity[rEnum] as DecodedHighwayItem["rarity"];
      rarity = rKey ?? "Common";
    } catch {
      rarity = "Common";
    }
    baseCost =
      rarity === "Legendary"
        ? 20
        : rarity === "Rare"
          ? 8
          : rarity === "Uncommon"
            ? 6
            : 4;
  } else if (rawCategory === "SpectralCard") {
    baseCost = 4;
  } else if (rawCategory === "Standardcard") {
    baseCost = 1;
  }

  const editionBonus =
    edition === "Negative"
      ? 5
      : edition === "Polychrome"
        ? 5
        : edition === "Holographic"
          ? 3
          : edition === "Foil"
            ? 2
            : 0;

  const cost = item.isRental ? 1 : baseCost + editionBonus;
  const rank =
    rawCategory === "Standardcard"
      ? MotelyStandardcardRank[item.standardcardRank] || null
      : null;
  const suit =
    rawCategory === "Standardcard"
      ? MotelyStandardcardSuit[item.standardcardSuit] || null
      : null;

  const displayName = humanizeMotelyEnumKey(enumKey);
  const subtitleParts: string[] = [];
  if (rarity) subtitleParts.push(rarity.toUpperCase());
  else subtitleParts.push(rawCategory.replace("Card", "").toUpperCase());
  if (edition !== "None") subtitleParts.push(edition.toUpperCase());
  if (enhancement !== "None") subtitleParts.push(enhancement.toUpperCase());
  if (seal !== "None") subtitleParts.push(`${seal.toUpperCase()} SEAL`);

  const draft: Omit<DecodedHighwayItem, "isJamlMatch"> = {
    slotIndex,
    enumKey,
    displayName,
    category: rawCategory,
    rarity,
    edition,
    seal,
    enhancement,
    rank,
    suit,
    isEternal: Boolean(item.isEternal),
    isPerishable: Boolean(item.isPerishable),
    isRental: Boolean(item.isRental),
    cost,
    subtitle: subtitleParts.join(" • "),
  };

  return {
    ...draft,
    isJamlMatch: doesDecodedItemMatchFilter(draft, filter),
  };
}

function decodeVoucherAtSlot(
  voucher: MotelyVoucher,
  slotIndex: number,
  filter: JamlFilter | null,
): DecodedHighwayItem {
  const enumKey = MotelyVoucher[voucher] || "Overstock";
  const displayName = humanizeMotelyEnumKey(enumKey);
  const draft: Omit<DecodedHighwayItem, "isJamlMatch"> = {
    slotIndex,
    enumKey,
    displayName,
    category: "Voucher",
    rarity: null,
    edition: "None",
    seal: "None",
    enhancement: "None",
    rank: null,
    suit: null,
    isEternal: false,
    isPerishable: false,
    isRental: false,
    cost: 10,
    subtitle: "VOUCHER • $10",
  };
  return {
    ...draft,
    isJamlMatch: doesDecodedItemMatchFilter(draft, filter),
  };
}

function decodeBoolEventAtSlot(
  label: string,
  hit: boolean,
  slotIndex: number,
  enumKey: string,
): DecodedHighwayItem {
  return {
    slotIndex,
    enumKey,
    displayName: hit ? `${label}: HIT` : `${label}: MISS`,
    category: "Event",
    rarity: null,
    edition: hit ? "Polychrome" : "None",
    seal: "None",
    enhancement: "None",
    rank: null,
    suit: null,
    isEternal: false,
    isPerishable: false,
    isRental: false,
    cost: 0,
    subtitle: hit ? "TRIGGERED" : "NO TRIGGER",
    isJamlMatch: hit,
  };
}

function decodeBoosterPack(
  rawPack: MotelyJamlyzerPack,
  filter: JamlFilter | null,
  forceCost?: number,
): DecodedBoosterPack {
  const packEnumKey = MotelyBoosterPack[rawPack.pack] || "Buffoon";
  const size: DecodedBoosterPack["size"] = packEnumKey.startsWith("Mega")
    ? "Mega"
    : packEnumKey.startsWith("Jumbo")
      ? "Jumbo"
      : "Normal";
  const familyRaw = packEnumKey.replace(/^(Mega|Jumbo)/, "");
  const family = (
    ["Arcana", "Celestial", "Standard", "Buffoon", "Spectral"].includes(
      familyRaw,
    )
      ? familyRaw
      : "Buffoon"
  ) as DecodedBoosterPack["family"];

  const cost =
    forceCost ?? (size === "Mega" ? 8 : size === "Jumbo" ? 6 : 4);
  const displayName =
    size === "Normal" ? `${family} Pack` : `${size} ${family} Pack`;

  const items = (rawPack.items || []).map((it, idx) =>
    decodeMotelyItemAtSlot(it, idx, filter),
  );

  return {
    packEnumKey,
    displayName,
    family,
    size,
    cost,
    items,
  };
}

const CANONICAL_16_TIERS: ReadonlyArray<{
  readonly tier: Ante1PackBuildingSpec["tier"];
  readonly label: string;
  readonly trimColor: string;
}> = [
  { tier: "guaranteed_first", label: "Guaranteed 1st ($4 Buffoon)", trimColor: "#10b981" },
  { tier: "normal_ante1", label: "Big Blind Shop #2", trimColor: "#10b981" },
  { tier: "normal_ante1", label: "Boss Shop #1", trimColor: "#10b981" },
  { tier: "normal_ante1", label: "Boss Shop #2", trimColor: "#10b981" },
  { tier: "hieroglyph", label: "Hieroglyph S1", trimColor: "#f59e0b" },
  { tier: "hieroglyph", label: "Hieroglyph S2", trimColor: "#f59e0b" },
  { tier: "hieroglyph", label: "Hieroglyph B1", trimColor: "#f59e0b" },
  { tier: "hieroglyph", label: "Hieroglyph B2", trimColor: "#f59e0b" },
  { tier: "hieroglyph", label: "Hieroglyph Boss1", trimColor: "#f59e0b" },
  { tier: "hieroglyph", label: "Hieroglyph Boss2", trimColor: "#f59e0b" },
  { tier: "petroglyph", label: "Petroglyph S1", trimColor: "#a855f7" },
  { tier: "petroglyph", label: "Petroglyph S2", trimColor: "#a855f7" },
  { tier: "petroglyph", label: "Petroglyph B1", trimColor: "#a855f7" },
  { tier: "petroglyph", label: "Petroglyph B2", trimColor: "#a855f7" },
  { tier: "petroglyph", label: "Petroglyph Boss1", trimColor: "#a855f7" },
  { tier: "petroglyph", label: "Petroglyph Boss2 (Cap)", trimColor: "#a855f7" },
];

const PACK_GRANTING_TAGS: Readonly<
  Record<string, { packEnumKey: string; displayName: string; family: DecodedBoosterPack["family"] }>
> = {
  CharmTag: { packEnumKey: "MegaArcana", displayName: "Mega Arcana Pack (Charm Tag)", family: "Arcana" },
  EtherealTag: { packEnumKey: "Spectral", displayName: "Spectral Pack (Ethereal Tag)", family: "Spectral" },
  BuffoonTag: { packEnumKey: "MegaBuffoon", displayName: "Mega Buffoon Pack (Buffoon Tag)", family: "Buffoon" },
  StandardTag: { packEnumKey: "MegaStandard", displayName: "Mega Standard Pack (Standard Tag)", family: "Standard" },
  MeteorTag: { packEnumKey: "MegaCelestial", displayName: "Mega Celestial Pack (Meteor Tag)", family: "Celestial" },
};

/**
 * Dynamically maps `antes[1].packs.slice(0, 16)` onto Right-Shoulder Buildings `#1..#16`
 * plus optional `#17..#18` Small/Big Blind Skip-Tag Pack shrines.
 */
export function buildAnte1PackBuildings(
  seedResult: MotelyJamlyzerSeedResult,
  filter: JamlFilter | null,
): Ante1PackBuildingSpec[] {
  const ante1 = seedResult.antes.find((a) => a.ante === 1);
  const ante0 = seedResult.antes.find((a) => a.ante === 0);
  const livePacks = (ante1?.packs ?? []).slice(0, 16);
  const ante0Packs = (ante0?.packs ?? []).slice(0, 6);

  const buildings: Ante1PackBuildingSpec[] = [];

  for (let j = 0; j < 16; j++) {
    const spec = CANONICAL_16_TIERS[j]!;
    let status: Ante1PackBuildingSpec["status"] = "pending_upstream";
    let statusBadge = `PENDING MOTELY shop_pack1[${j}]`;
    let decodedPack: DecodedBoosterPack | null = null;

    if (j < livePacks.length) {
      status = "live_ante1";
      statusBadge = j === 0 ? "GUARANTEED $4 2-JOKER BUFFOON" : "LIVE ANTE 1 SHOP PACK";
      decodedPack = decodeBoosterPack(
        livePacks[j]!,
        filter,
        j === 0 ? 4 : undefined,
      );
    } else if (j >= 4 && j < 10 && ante0Packs[j - 4]) {
      status = "ante0_preview";
      statusBadge = `ANTE 0 HIEROGLYPH PACK • PENDING shop_pack1[${j}]`;
      decodedPack = decodeBoosterPack(ante0Packs[j - 4]!, filter);
    }

    const packClauseMatch = checkPackClauseMatch(decodedPack, filter);
    const anyCardMatch =
      decodedPack?.items.some((item) => item.isJamlMatch) ?? false;

    buildings.push({
      buildingNumber: j + 1,
      lotIndex: j,
      tier: spec.tier,
      tierLabel: spec.label,
      status,
      statusBadge,
      trimColor: spec.trimColor,
      pack: decodedPack,
      isJamlMatch: packClauseMatch || anyCardMatch,
    });
  }

  if (ante1) {
    const blindTags: Array<{ blindLabel: string; tagKey: string }> = [
      {
        blindLabel: "Small Blind Skip-Tag Shrine",
        tagKey: MotelyTag[ante1.smallBlindTag] || "",
      },
      {
        blindLabel: "Big Blind Skip-Tag Shrine",
        tagKey: MotelyTag[ante1.bigBlindTag] || "",
      },
    ];

    for (const bt of blindTags) {
      const grant = PACK_GRANTING_TAGS[bt.tagKey];
      if (!grant) continue;
      const lotIndex = buildings.length;
      const previewItems = buildSkipTagPackPreviewItems(
        ante1,
        grant.family,
        filter,
      );
      const pack: DecodedBoosterPack = {
        packEnumKey: grant.packEnumKey,
        displayName: grant.displayName,
        family: grant.family,
        size: grant.packEnumKey.startsWith("Mega") ? "Mega" : "Normal",
        cost: 0,
        items: previewItems,
      };
      buildings.push({
        buildingNumber: lotIndex + 1,
        lotIndex,
        tier: "blind_tag",
        tierLabel: bt.blindLabel,
        status: "skip_tag",
        statusBadge: `${humanizeMotelyEnumKey(bt.tagKey).toUpperCase()} FREE PACK`,
        trimColor: "#38bdf8",
        pack,
        isJamlMatch: pack.items.some((it) => it.isJamlMatch),
      });
    }
  }

  return buildings;
}

function buildSkipTagPackPreviewItems(
  ante1: MotelyJamlyzerSeedResult["antes"][number],
  family: DecodedBoosterPack["family"],
  filter: JamlFilter | null,
): DecodedHighwayItem[] {
  const source =
    family === "Buffoon"
      ? ante1.shopStreams.shopJokers.slice(0, 4)
      : family === "Arcana"
        ? ante1.shopStreams.shopTarots.slice(0, 5)
        : family === "Celestial"
          ? ante1.shopStreams.shopPlanets.slice(0, 5)
          : family === "Spectral"
            ? ante1.shopStreams.shopSpectrals.slice(0, 2)
            : ante1.shopItems.slice(0, 5);
  return source.map((it, idx) => decodeMotelyItemAtSlot(it, idx, filter));
}

function checkPackClauseMatch(
  pack: DecodedBoosterPack | null,
  filter: JamlFilter | null,
): boolean {
  if (!pack || !filter) return false;
  const clauses = collectPositiveClauses(filter);
  for (const rawClause of clauses) {
    const c = rawClause as unknown as Record<string, unknown>;
    if (!clauseAppliesToAnte1(c)) continue;
    const targets = [
      ...normalizeNamesField(c.boosterPack),
      ...normalizeNamesField(c.boosterPacks),
    ];
    if (targets.length > 0) {
      if (targets.includes("Any") || targets.includes(pack.packEnumKey)) {
        return true;
      }
    }
  }
  return false;
}

function extractStreamPage(
  seedResult: MotelyJamlyzerSeedResult,
  pageIndex: number,
  startSlot: number,
  slotCount: number,
  filter: JamlFilter | null,
): Ante1StreamPage {
  const ante1 = seedResult.antes.find((a) => a.ante === 1);
  if (!ante1) {
    throw new Error("MotelyJamlyzer result did not contain Ante 1.");
  }

  const mapItems = (arr: readonly MotelyItem[] | undefined) =>
    (arr ?? []).map((it, i) =>
      decodeMotelyItemAtSlot(it, startSlot + i, filter),
    );

  const mapBoolEvents = (
    arr: readonly boolean[] | undefined,
    label: string,
    iconEnum: string,
  ) =>
    (arr ?? []).map((hit, i) =>
      decodeBoolEventAtSlot(label, Boolean(hit), startSlot + i, iconEnum),
    );

  const wheelEditionLabels: Readonly<Record<number, DecodedHighwayItem["edition"]>> = {
    1: "Foil",
    2: "Holographic",
    3: "Polychrome",
  };

  const wheelItems: DecodedHighwayItem[] = Array.from(
    seedResult.events.wheelOfFortune ?? [],
    (edVal, i) => {
      const edition = wheelEditionLabels[edVal] ?? "None";
      const hit = edition !== "None";
      return {
        slotIndex: startSlot + i,
        enumKey: "TheWheelOfFortune",
        displayName: hit ? `Wheel: ${edition}` : "Wheel: NOPE!",
        category: "Event",
        rarity: null,
        edition,
        seal: "None",
        enhancement: "None",
        rank: null,
        suit: null,
        isEternal: false,
        isPerishable: false,
        isRental: false,
        cost: 0,
        subtitle: hit ? `${edition.toUpperCase()} HIT (1/4)` : "NOPE!",
        isJamlMatch: hit,
      };
    },
  );

  const misprintItems: DecodedHighwayItem[] = Array.from(
    seedResult.events.misprint ?? [],
    (multVal, i) => ({
      slotIndex: startSlot + i,
      enumKey: "Misprint",
      displayName: `Misprint +${multVal} Mult`,
      category: "Event",
      rarity: null,
      edition: multVal >= 20 ? "Polychrome" : "None",
      seal: "None",
      enhancement: "None",
      rank: null,
      suit: null,
      isEternal: false,
      isPerishable: false,
      isRental: false,
      cost: 0,
      subtitle: multVal >= 20 ? "HIGH ROLL (+20..23)" : "MULT ROLL (0..23)",
      isJamlMatch: multVal >= 20,
    }),
  );

  const erraticRaw = seedResult.erraticDeck ?? [];
  const erraticItems: DecodedHighwayItem[] =
    erraticRaw.length > 0
      ? Array.from({ length: slotCount }, (_, i) => {
          const card = erraticRaw[(startSlot + i) % erraticRaw.length]!;
          const decoded = decodeMotelyItemAtSlot(card, startSlot + i, filter);
          return {
            ...decoded,
            subtitle: `DECK CARD #${((startSlot + i) % erraticRaw.length) + 1} • ${decoded.subtitle}`,
          };
        })
      : [];

  const legendaries = seedResult.legendaryOrder ?? [];
  const legendaryItems: DecodedHighwayItem[] =
    legendaries.length > 0
      ? Array.from({ length: slotCount }, (_, i) => {
          const entry = legendaries[(startSlot + i) % legendaries.length]!;
          const decoded = decodeMotelyItemAtSlot(
            entry.item,
            startSlot + i,
            filter,
          );
          return {
            ...decoded,
            subtitle: `SOUL #${((startSlot + i) % legendaries.length) + 1} (ANTE ${entry.ante})`,
          };
        })
      : [];

  const streams: AllStreamsMap = {
    shopItems: mapItems(ante1.shopItems),
    "shopStreams.shopJokers": mapItems(ante1.shopStreams.shopJokers),
    "shopStreams.commonShopJokers": mapItems(
      ante1.shopStreams.commonShopJokers,
    ),
    "shopStreams.uncommonShopJokers": mapItems(
      ante1.shopStreams.uncommonShopJokers,
    ),
    "shopStreams.rareShopJokers": mapItems(ante1.shopStreams.rareShopJokers),
    "shopStreams.shopTarots": mapItems(ante1.shopStreams.shopTarots),
    "shopStreams.shopPlanets": mapItems(ante1.shopStreams.shopPlanets),
    "shopStreams.shopSpectrals": mapItems(ante1.shopStreams.shopSpectrals),
    "pulls.judgementJokers": mapItems(ante1.pulls.judgementJokers),
    "pulls.wraithJokers": mapItems(ante1.pulls.wraithJokers),
    "pulls.emperorTarots": mapItems(ante1.pulls.emperorTarots),
    "pulls.purpleSealTarots": mapItems(ante1.pulls.purpleSealTarots),
    "pulls.sixthSenseSpectrals": mapItems(ante1.pulls.sixthSenseSpectrals),
    "pulls.seanceSpectrals": mapItems(ante1.pulls.seanceSpectrals),
    "pulls.riffRaffJokers": mapItems(ante1.pulls.riffRaffJokers),
    "pulls.rareTagJokers": mapItems(ante1.pulls.rareTagJokers),
    "pulls.uncommonTagJokers": mapItems(ante1.pulls.uncommonTagJokers),
    "pulls.voucherSequence": (ante1.pulls.voucherSequence ?? []).map((v, i) =>
      decodeVoucherAtSlot(v, startSlot + i, filter),
    ),
    "events.wheelOfFortune": wheelItems,
    "events.luckyMoney": mapBoolEvents(
      seedResult.events.luckyMoney,
      "Lucky $20",
      "LuckyCat",
    ),
    "events.luckyMult": mapBoolEvents(
      seedResult.events.luckyMult,
      "Lucky +20m",
      "TheMagician",
    ),
    "events.cavendish": mapBoolEvents(
      seedResult.events.cavendish,
      "Cavendish Extinct",
      "Cavendish",
    ),
    "events.grosMichel": mapBoolEvents(
      seedResult.events.grosMichel,
      "Gros Michel Extinct",
      "GrosMichel",
    ),
    "events.space": mapBoolEvents(
      seedResult.events.space,
      "Space Level-Up",
      "SpaceJoker",
    ),
    "events.business": mapBoolEvents(
      seedResult.events.business,
      "Business $2",
      "BusinessCard",
    ),
    "events.bloodstone": mapBoolEvents(
      seedResult.events.bloodstone,
      "Bloodstone 1.5x",
      "Bloodstone",
    ),
    "events.parking": mapBoolEvents(
      seedResult.events.parking,
      "Parking $1",
      "ReservedParking",
    ),
    "events.eightBall": mapBoolEvents(
      seedResult.events.eightBall,
      "8 Ball Tarot",
      "EightBall",
    ),
    "events.glass": mapBoolEvents(
      seedResult.events.glass,
      "Glass Shatter",
      "GlassJoker",
    ),
    "events.omenGlobe": mapBoolEvents(
      seedResult.events.omenGlobe,
      "Omen Globe",
      "TheSoul",
    ),
    "events.theWheel": mapBoolEvents(
      seedResult.events.theWheel,
      "Boss Flip",
      "TheWheelOfFortune",
    ),
    "events.misprint": misprintItems,
    erraticDeck: erraticItems,
    legendaryOrder: legendaryItems,
  };

  return {
    pageIndex,
    startSlot,
    slotCount,
    shopOffset: seedResult.streamStates.shopOffset,
    rollOffset: seedResult.streamStates.rollOffset,
    streams,
  };
}

export interface Ante1Session {
  readonly seed: string;
  readonly deck: MotelyDeckName;
  readonly pageSize: number;
  readonly initial: Ante1InitialWindow;
  nextPage(): Ante1StreamPage;
  updateFilter(jamlSource?: string): {
    readonly ok: boolean;
    readonly error: string | null;
    readonly filter: JamlFilter | null;
  };
  getFilter(): JamlFilter | null;
}

export function createAnte1Session(params: {
  seed: string;
  deck: MotelyDeckName;
  jamlSource?: string;
  withConfig?: JamlWith;
  pageSize?: number;
}): Ante1Session {
  const seed = normalizeSeed(params.seed);
  const deck = normalizeDeck(params.deck);
  const pageSize = Math.max(1, params.pageSize ?? 512);

  let activeFilter: JamlFilter | null = null;
  let jamlError: string | null = null;

  if (params.jamlSource && params.jamlSource.trim().length > 0) {
    const validated = validateAndNormalizeJaml(params.jamlSource);
    if (validated.ok) {
      activeFilter = validated.filter;
    } else {
      jamlError =
        validated.line !== null
          ? `Line ${validated.line}: ${validated.message}`
          : validated.message;
    }
  }

  // Strictly decoupled unconstrained Gold-Stake timeline config so user filter `antes` never truncate streams
  const baseConfigJson = JSON.stringify({
    id: "highway",
    seeds: [seed],
    deck,
    stake: "Gold",
  });
  const baseConfig: JamlConfig = JamlConfigLoader.fromJaml(baseConfigJson);
  const motelyWith = buildMotelyWith(params.withConfig);

  const initialResults = MotelyJamlyzer.analyze(
    baseConfig,
    pageSize,
    pageSize,
    motelyWith,
  );
  const seedResult = initialResults[0];
  if (!seedResult) {
    throw new Error(`MotelyJamlyzer returned empty result for ${seed}:${deck}`);
  }

  let cursor: MotelyJamlyzerStreamStates = seedResult.streamStates;
  let nextPageIndex = 1;

  const ante1 = seedResult.antes.find((a) => a.ante === 1);
  if (!ante1) {
    throw new Error(`Ante 1 missing in MotelyJamlyzer output for ${seed}`);
  }

  const bossEnumKey = MotelyBossBlind[ante1.boss] || "TheHook";
  const voucherEnumKey = MotelyVoucher[ante1.voucher] || "Overstock";
  const smallTagKey = MotelyTag[ante1.smallBlindTag] || "UncommonTag";
  const bigTagKey = MotelyTag[ante1.bigBlindTag] || "RareTag";

  const summary: Ante1SummaryMetadata = {
    seed,
    deck,
    stake: "Gold",
    bossEnumKey,
    bossDisplayName: humanizeMotelyEnumKey(bossEnumKey),
    voucherEnumKey,
    voucherDisplayName: humanizeMotelyEnumKey(voucherEnumKey),
    smallBlindTagEnumKey: smallTagKey,
    smallBlindTagDisplayName: humanizeMotelyEnumKey(smallTagKey),
    bigBlindTagEnumKey: bigTagKey,
    bigBlindTagDisplayName: humanizeMotelyEnumKey(bigTagKey),
    liveAnte1PackCount: Math.min(16, ante1.packs.length),
    legendaryOrderSummary: (seedResult.legendaryOrder ?? [])
      .slice(0, 5)
      .map((l) => `${MotelyJoker[l.joker]} (A${l.ante})`),
  };

  const packBuildings = buildAnte1PackBuildings(seedResult, activeFilter);
  const firstPage = extractStreamPage(
    seedResult,
    0,
    0,
    pageSize,
    activeFilter,
  );

  return {
    seed,
    deck,
    pageSize,
    initial: {
      summary,
      packBuildings,
      firstPage,
      jamlError,
    },
    nextPage(): Ante1StreamPage {
      const startSlot = nextPageIndex * pageSize;
      const resumed = MotelyJamlyzer.resume(
        baseConfig,
        cursor,
        pageSize,
        pageSize,
        motelyWith,
      );
      const nextSeedResult = resumed[0];
      if (!nextSeedResult) {
        throw new Error(`MotelyJamlyzer.resume returned empty page at ${startSlot}`);
      }
      cursor = nextSeedResult.streamStates;
      const page = extractStreamPage(
        nextSeedResult,
        nextPageIndex,
        startSlot,
        pageSize,
        activeFilter,
      );
      nextPageIndex += 1;
      return page;
    },
    updateFilter(nextJamlSource?: string) {
      if (!nextJamlSource || !nextJamlSource.trim()) {
        activeFilter = null;
        return { ok: true, error: null, filter: null };
      }
      const checked = validateAndNormalizeJaml(nextJamlSource);
      if (!checked.ok) {
        const msg =
          checked.line !== null
            ? `Line ${checked.line}: ${checked.message}`
            : checked.message;
        return { ok: false, error: msg, filter: activeFilter };
      }
      activeFilter = checked.filter;
      return { ok: true, error: null, filter: activeFilter };
    },
    getFilter() {
      return activeFilter;
    },
  };
}

export interface SeedSearchOptions {
  readonly jamlSource: string;
  readonly deckOverride?: MotelyDeckName;
  readonly mode?: SeedSearchMode;
  readonly keywords?: readonly string[];
  readonly aesthetic?: keyof typeof MotelyAesthetic;
  readonly seedList?: readonly string[];
  readonly randomCount?: number;
  readonly limit?: number;
}

export interface SeedSearchCallbacks {
  readonly onProgress?: (progress: {
    readonly searchedSeeds: number;
    readonly matchingSeeds: number;
    readonly seedsPerMs: number;
  }) => void;
  readonly onHit?: (hit: SeedSearchHit) => void;
}

export interface SeedSearchSummary {
  readonly hits: readonly SeedSearchHit[];
  readonly totalSeedsSearched: number;
  readonly elapsedMs: number;
  readonly cancelled: boolean;
}

export async function runMotelySeedSearch(
  options: SeedSearchOptions,
  callbacks: SeedSearchCallbacks,
  token: CancellationToken,
): Promise<SeedSearchSummary> {
  await ensureMotelyBooted();

  const checked = validateAndNormalizeJaml(options.jamlSource);
  if (!checked.ok) {
    const prefix = checked.line !== null ? `Line ${checked.line}: ` : "";
    throw new Error(`${prefix}${checked.message}`);
  }

  const mergedFilter: JamlFilter = {
    ...checked.filter,
    deck: options.deckOverride ?? checked.filter.deck ?? "Ghost",
    stake: checked.filter.stake ?? "Gold",
  };

  const config = JamlConfigLoader.fromJaml(JSON.stringify(mergedFilter));
  const limit = Math.max(1, Math.min(options.limit ?? 20, 500));
  const mode = options.mode ?? "sequential";

  let settings = JamlSearchBuilder.createSettings(config)
    .withQuietMode(true)
    .withProgressReportIntervalMs(100n)
    .stopAfter(BigInt(limit));

  if (mode === "keyword" && options.keywords && options.keywords.length > 0) {
    settings = settings
      .withProviderBatchSeedCount(2048)
      .withKeywordSearch([...options.keywords]);
  } else if (mode === "random") {
    settings = settings
      .withProviderBatchSeedCount(2048)
      .withRandomSearch(options.randomCount ?? 250_000);
  } else if (mode === "aesthetic") {
    const aes =
      options.aesthetic && MotelyAesthetic[options.aesthetic] !== undefined
        ? MotelyAesthetic[options.aesthetic]
        : MotelyAesthetic.Balatro;
    settings = settings
      .withProviderBatchSeedCount(2048)
      .withAestheticSearch(aes);
  } else if (mode === "seedList" && options.seedList?.length) {
    settings = settings
      .withProviderBatchSeedCount(2048)
      .withSeedList([...options.seedList]);
  } else {
    settings = settings.withBatchCharacterCount(2).withSequentialSearch();
  }

  const hits: SeedSearchHit[] = [];
  const seen = new Set<string>();

  settings = settings
    .withProgressCallback((prog) => {
      callbacks.onProgress?.({
        searchedSeeds: Number(prog.seedsSearched),
        matchingSeeds: Number(prog.matchingSeeds),
        seedsPerMs: prog.seedsPerMillisecond,
      });
    })
    .withScoredResultCallback((res) => {
      if (seen.has(res.seed)) return;
      seen.add(res.seed);
      const hit: SeedSearchHit = { seed: res.seed, score: res.score };
      hits.push(hit);
      callbacks.onHit?.(hit);
    })
    .withSeedMatchCallback((seed) => {
      if (seen.has(seed)) return;
      seen.add(seed);
      const hit: SeedSearchHit = { seed, score: 0 };
      hits.push(hit);
      callbacks.onHit?.(hit);
    });

  const search = settings.createSearch();
  try {
    await search.runSearchAsync(token);
    return {
      hits,
      totalSeedsSearched: Number(search.totalSeedsSearched),
      elapsedMs: Number(search.elapsedMs),
      cancelled:
        Boolean(token.isCancellationRequested) && !search.stoppedOnMatchLimit,
    };
  } catch (err) {
    const detail = Errors.last();
    if (detail) {
      throw new Error(detail);
    }
    throw err;
  } finally {
    search.dispose();
  }
}

export { ANTE1_STREAM_OPTIONS };
export type { Ante1StreamId };
