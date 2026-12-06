export type SpriteSheetKey =
  | "jokers"
  | "tarots"
  | "deck"
  | "enhancers"
  | "editions"
  | "stickers"
  | "blinds"
  | "vouchers"
  | "tags"
  | "boosters"
  | "stakes";

export interface SpriteSheetMeta {
  readonly key: SpriteSheetKey;
  readonly fileName: string;
  readonly publicUrl: string;
  readonly columns: number;
  readonly rows: number;
  readonly cellWidth: number;
  readonly cellHeight: number;
}

export interface SpriteSlice {
  readonly sheet: SpriteSheetMeta;
  readonly col: number;
  readonly row: number;
  readonly bgSizePercent: string;
  readonly bgPositionPercent: string;
  readonly uvRepeat: readonly [number, number];
  readonly uvOffset: readonly [number, number];
}

export const SPRITE_SHEETS: Record<SpriteSheetKey, SpriteSheetMeta> = {
  jokers: {
    key: "jokers",
    fileName: "Jokers.png",
    publicUrl: "/sprites/Jokers.png",
    columns: 10,
    rows: 16,
    cellWidth: 71,
    cellHeight: 95,
  },
  tarots: {
    key: "tarots",
    fileName: "Tarots.png",
    publicUrl: "/sprites/Tarots.png",
    columns: 10,
    rows: 6,
    cellWidth: 71,
    cellHeight: 95,
  },
  deck: {
    key: "deck",
    fileName: "8BitDeck.png",
    publicUrl: "/sprites/8BitDeck.png",
    columns: 13,
    rows: 4,
    cellWidth: 71,
    cellHeight: 95,
  },
  enhancers: {
    key: "enhancers",
    fileName: "Enhancers.png",
    publicUrl: "/sprites/Enhancers.png",
    columns: 7,
    rows: 5,
    cellWidth: 71,
    cellHeight: 95,
  },
  editions: {
    key: "editions",
    fileName: "Editions.png",
    publicUrl: "/sprites/Editions.png",
    columns: 5,
    rows: 1,
    cellWidth: 71,
    cellHeight: 94,
  },
  stickers: {
    key: "stickers",
    fileName: "stickers.png",
    publicUrl: "/sprites/stickers.png",
    columns: 5,
    rows: 3,
    cellWidth: 71,
    cellHeight: 95,
  },
  blinds: {
    key: "blinds",
    fileName: "BlindChips.png",
    publicUrl: "/sprites/BlindChips.png",
    columns: 21,
    rows: 31,
    cellWidth: 34,
    cellHeight: 34,
  },
  vouchers: {
    key: "vouchers",
    fileName: "Vouchers.png",
    publicUrl: "/sprites/Vouchers.png",
    columns: 9,
    rows: 4,
    cellWidth: 71,
    cellHeight: 95,
  },
  tags: {
    key: "tags",
    fileName: "tags.png",
    publicUrl: "/sprites/tags.png",
    columns: 6,
    rows: 5,
    cellWidth: 34,
    cellHeight: 34,
  },
  boosters: {
    key: "boosters",
    fileName: "Boosters.png",
    publicUrl: "/sprites/Boosters.png",
    columns: 4,
    rows: 9,
    cellWidth: 71,
    cellHeight: 95,
  },
  stakes: {
    key: "stakes",
    fileName: "balatro-stake-chips.png",
    publicUrl: "/sprites/balatro-stake-chips.png",
    columns: 5,
    rows: 2,
    cellWidth: 29,
    cellHeight: 29,
  },
};

function makeSlice(
  sheetKey: SpriteSheetKey,
  col: number,
  row: number,
): SpriteSlice {
  const sheet = SPRITE_SHEETS[sheetKey];
  const pctX =
    sheet.columns <= 1 ? 0 : (col / (sheet.columns - 1)) * 100;
  const pctY = sheet.rows <= 1 ? 0 : (row / (sheet.rows - 1)) * 100;
  const uRepeat = 1 / sheet.columns;
  const vRepeat = 1 / sheet.rows;
  return {
    sheet,
    col,
    row,
    bgSizePercent: `${sheet.columns * 100}% ${sheet.rows * 100}%`,
    bgPositionPercent: `${pctX.toFixed(4)}% ${pctY.toFixed(4)}%`,
    uvRepeat: [uRepeat, vRepeat],
    uvOffset: [col * uRepeat, 1 - (row + 1) * vRepeat],
  };
}

const JOKER_COORDS: Record<string, readonly [number, number]> = {
  Joker: [0, 0],
  GreedyJoker: [6, 1],
  LustyJoker: [7, 1],
  WrathfulJoker: [8, 1],
  GluttonousJoker: [9, 1],
  JollyJoker: [2, 0],
  ZanyJoker: [3, 0],
  MadJoker: [4, 0],
  CrazyJoker: [5, 0],
  DrollJoker: [6, 0],
  SlyJoker: [0, 14],
  WilyJoker: [1, 14],
  CleverJoker: [2, 14],
  DeviousJoker: [3, 14],
  CraftyJoker: [4, 14],
  HalfJoker: [7, 0],
  JokerStencil: [2, 5],
  FourFingers: [6, 6],
  Mime: [4, 1],
  CreditCard: [5, 1],
  CeremonialDagger: [5, 5],
  Banner: [1, 2],
  MysticSummit: [2, 2],
  MarbleJoker: [3, 2],
  LoyaltyCard: [4, 2],
  EightBall: [0, 5],
  Misprint: [6, 2],
  Dusk: [4, 7],
  RaisedFist: [8, 2],
  ChaostheClown: [1, 0],
  Fibonacci: [1, 5],
  SteelJoker: [7, 2],
  ScaryFace: [2, 3],
  AbstractJoker: [3, 3],
  DelayedGratification: [4, 3],
  Hack: [5, 2],
  Pareidolia: [6, 3],
  GrosMichel: [7, 6],
  EvenSteven: [8, 3],
  OddTodd: [9, 3],
  Scholar: [3, 6],
  BusinessCard: [1, 4],
  Supernova: [2, 4],
  RideTheBus: [1, 6],
  SpaceJoker: [3, 5],
  Egg: [0, 10],
  Burglar: [1, 10],
  Blackboard: [2, 10],
  Runner: [3, 10],
  IceCream: [4, 10],
  DNA: [5, 10],
  Splash: [6, 10],
  BlueJoker: [7, 10],
  SixthSense: [8, 10],
  Constellation: [9, 10],
  Hiker: [0, 11],
  FacelessJoker: [1, 11],
  GreenJoker: [2, 11],
  Superposition: [3, 11],
  ToDoList: [4, 11],
  Cavendish: [5, 11],
  CardSharp: [6, 11],
  RedCard: [7, 11],
  Madness: [8, 11],
  SquareJoker: [9, 11],
  Seance: [0, 12],
  RiffRaff: [1, 12],
  Vampire: [2, 12],
  Shortcut: [3, 12],
  Hologram: [4, 12],
  Vagabond: [5, 12],
  Baron: [6, 12],
  Cloud9: [7, 12],
  Rocket: [8, 12],
  Obelisk: [9, 12],
  MidasMask: [0, 13],
  Luchador: [1, 13],
  Photograph: [2, 13],
  GiftCard: [3, 13],
  TurtleBean: [4, 13],
  Erosion: [5, 13],
  ReservedParking: [6, 13],
  MailInRebate: [7, 13],
  ToTheMoon: [8, 13],
  Hallucination: [9, 13],
  FortuneTeller: [7, 5],
  Juggler: [0, 1],
  Drunkard: [1, 1],
  StoneJoker: [9, 0],
  GoldenJoker: [9, 2],
  LuckyCat: [5, 14],
  BaseballCard: [6, 14],
  Bull: [7, 14],
  DietCola: [8, 14],
  TradingCard: [9, 14],
  FlashCard: [0, 15],
  Popcorn: [1, 15],
  SpareTrousers: [4, 15],
  AncientJoker: [7, 15],
  Ramen: [2, 15],
  WalkieTalkie: [8, 15],
  Seltzer: [3, 15],
  Castle: [9, 15],
  SmileyFace: [6, 15],
  Campfire: [5, 15],
  GoldenTicket: [5, 3],
  MrBones: [3, 4],
  Acrobat: [2, 1],
  SockAndBuskin: [3, 1],
  Swashbuckler: [9, 5],
  Troubadour: [0, 2],
  Certificate: [8, 8],
  SmearedJoker: [4, 6],
  Throwback: [5, 7],
  HangingChad: [9, 6],
  RoughGem: [9, 7],
  Bloodstone: [0, 8],
  Arrowhead: [1, 8],
  OnyxAgate: [2, 8],
  GlassJoker: [1, 3],
  Showman: [6, 5],
  FlowerPot: [0, 6],
  Blueprint: [0, 3],
  WeeJoker: [0, 4],
  MerryAndy: [8, 0],
  OopsAll6s: [5, 6],
  TheIdol: [6, 7],
  SeeingDouble: [4, 4],
  Matador: [4, 5],
  HitTheRoad: [8, 5],
  TheDuo: [5, 4],
  TheTrio: [6, 4],
  TheFamily: [7, 4],
  TheOrder: [8, 4],
  TheTribe: [9, 4],
  Stuntman: [8, 6],
  InvisibleJoker: [1, 7],
  Brainstorm: [7, 7],
  Satellite: [8, 7],
  ShootTheMoon: [2, 6],
  DriversLicense: [0, 7],
  Cartomancer: [7, 3],
  Astronomer: [2, 7],
  BurntJoker: [3, 7],
  Bootstraps: [9, 8],
  Canio: [3, 8],
  Triboulet: [4, 8],
  Yorick: [5, 8],
  Chicot: [6, 8],
  Perkeo: [7, 8],
};

const CONSUMABLE_COORDS: Record<string, readonly [number, number]> = {
  TheFool: [0, 0],
  TheMagician: [1, 0],
  TheHighPriestess: [2, 0],
  TheEmpress: [3, 0],
  TheEmperor: [4, 0],
  TheHierophant: [5, 0],
  TheLovers: [6, 0],
  TheChariot: [7, 0],
  Justice: [8, 0],
  TheHermit: [9, 0],
  TheWheelOfFortune: [0, 1],
  Strength: [1, 1],
  TheHangedMan: [2, 1],
  Death: [3, 1],
  Temperance: [4, 1],
  TheDevil: [5, 1],
  TheTower: [6, 1],
  TheStar: [7, 1],
  TheMoon: [8, 1],
  TheSun: [9, 1],
  Judgement: [0, 2],
  TheWorld: [1, 2],
  Mercury: [0, 3],
  Venus: [1, 3],
  Earth: [2, 3],
  Mars: [3, 3],
  Jupiter: [4, 3],
  Saturn: [5, 3],
  Uranus: [6, 3],
  Neptune: [7, 3],
  Pluto: [8, 3],
  PlanetX: [9, 2],
  Ceres: [8, 2],
  Eris: [3, 2],
  Familiar: [0, 4],
  Grim: [1, 4],
  Incantation: [2, 4],
  Talisman: [3, 4],
  Aura: [4, 4],
  Wraith: [5, 4],
  Sigil: [6, 4],
  Ouija: [7, 4],
  Ectoplasm: [8, 4],
  Immolate: [9, 4],
  Ankh: [0, 5],
  DejaVu: [1, 5],
  Hex: [2, 5],
  Trance: [3, 5],
  Medium: [4, 5],
  Cryptid: [5, 5],
  TheSoul: [2, 2],
  BlackHole: [9, 3],
};

const VOUCHER_COORDS: Record<string, readonly [number, number]> = {
  Overstock: [0, 0],
  ClearanceSale: [3, 0],
  Hone: [4, 0],
  RerollSurplus: [0, 2],
  CrystalBall: [2, 2],
  Telescope: [3, 2],
  Grabber: [5, 0],
  Wasteful: [6, 0],
  TarotMerchant: [1, 0],
  PlanetMerchant: [2, 0],
  SeedMoney: [1, 2],
  Blank: [7, 0],
  MagicTrick: [4, 2],
  Hieroglyph: [5, 2],
  DirectorsCut: [6, 2],
  PaintBrush: [7, 2],
  OverstockPlus: [0, 1],
  Liquidation: [3, 1],
  GlowUp: [4, 1],
  RerollGlut: [0, 3],
  OmenGlobe: [2, 3],
  Observatory: [3, 3],
  NachoTong: [5, 1],
  Recyclomancy: [6, 1],
  TarotTycoon: [1, 1],
  PlanetTycoon: [2, 1],
  MoneyTree: [1, 3],
  Antimatter: [7, 1],
  Illusion: [4, 3],
  Petroglyph: [5, 3],
  Retcon: [6, 3],
  Palette: [7, 3],
};

const TAG_COORDS: Record<string, readonly [number, number]> = {
  UncommonTag: [0, 0],
  RareTag: [1, 0],
  NegativeTag: [2, 0],
  FoilTag: [3, 0],
  HolographicTag: [0, 1],
  PolychromeTag: [1, 1],
  InvestmentTag: [2, 1],
  VoucherTag: [3, 1],
  BossTag: [0, 2],
  StandardTag: [1, 2],
  CharmTag: [2, 2],
  MeteorTag: [3, 2],
  BuffoonTag: [4, 2],
  HandyTag: [1, 3],
  GarbageTag: [2, 3],
  EtherealTag: [3, 3],
  CouponTag: [4, 0],
  DoubleTag: [5, 0],
  JuggleTag: [5, 1],
  D6Tag: [5, 3],
  TopupTag: [4, 1],
  SpeedTag: [0, 3],
  OrbitalTag: [5, 2],
  EconomyTag: [4, 3],
};

const BOSS_COORDS: Record<string, readonly [number, number]> = {
  TheOx: [0, 2],
  TheHook: [0, 7],
  TheMouth: [0, 18],
  TheFish: [0, 5],
  TheClub: [0, 4],
  TheManacle: [0, 8],
  TheTooth: [0, 22],
  TheWall: [0, 9],
  TheHouse: [0, 3],
  TheMark: [0, 23],
  CeruleanBell: [0, 26],
  TheWheel: [0, 10],
  TheArm: [0, 11],
  ThePsychic: [0, 12],
  TheGoad: [0, 13],
  TheWater: [0, 14],
  TheEye: [0, 17],
  ThePlant: [0, 19],
  TheNeedle: [0, 20],
  TheHead: [0, 21],
  VerdantLeaf: [0, 28],
  VioletVessel: [0, 29],
  TheWindow: [0, 6],
  TheSerpent: [0, 15],
  ThePillar: [0, 16],
  TheFlint: [0, 24],
  AmberAcorn: [0, 27],
  CrimsonHeart: [0, 25],
};

const BOOSTER_COORDS: Record<string, readonly [number, number]> = {
  Arcana: [0, 0],
  JumboArcana: [0, 2],
  MegaArcana: [2, 2],
  Celestial: [0, 1],
  JumboCelestial: [0, 3],
  MegaCelestial: [2, 3],
  Standard: [0, 6],
  JumboStandard: [0, 7],
  MegaStandard: [2, 7],
  Buffoon: [0, 8],
  JumboBuffoon: [2, 8],
  MegaBuffoon: [3, 8],
  Spectral: [0, 4],
  JumboSpectral: [2, 4],
  MegaSpectral: [3, 4],
};

const RANK_COL: Record<string, number> = {
  Two: 0,
  Three: 1,
  Four: 2,
  Five: 3,
  Six: 4,
  Seven: 5,
  Eight: 6,
  Nine: 7,
  Ten: 8,
  Jack: 9,
  Queen: 10,
  King: 11,
  Ace: 12,
};

const SUIT_ROW: Record<string, number> = {
  Hearts: 0,
  Clubs: 1,
  Diamonds: 2,
  Spades: 3,
};

export function resolveItemSprite(
  enumKey: string,
  category?: string,
  rank?: string | null,
  suit?: string | null,
): SpriteSlice {
  const joker = JOKER_COORDS[enumKey];
  if (joker) {
    return makeSlice("jokers", joker[0], joker[1]);
  }
  const consumable = CONSUMABLE_COORDS[enumKey];
  if (consumable) {
    return makeSlice("tarots", consumable[0], consumable[1]);
  }
  const voucher = VOUCHER_COORDS[enumKey];
  if (voucher) {
    return makeSlice("vouchers", voucher[0], voucher[1]);
  }
  const tag = TAG_COORDS[enumKey];
  if (tag) {
    return makeSlice("tags", tag[0], tag[1]);
  }
  const boss = BOSS_COORDS[enumKey];
  if (boss) {
    return makeSlice("blinds", boss[0], boss[1]);
  }
  const booster = BOOSTER_COORDS[enumKey];
  if (booster) {
    return makeSlice("boosters", booster[0], booster[1]);
  }
  if (category === "Standardcard" || enumKey.includes("Of")) {
    const rKey = rank || enumKey.split("Of")[0] || "Ace";
    const sKey = suit || enumKey.split("Of")[1] || "Spades";
    return makeSlice("deck", RANK_COL[rKey] ?? 12, SUIT_ROW[sKey] ?? 3);
  }
  return makeSlice("jokers", 0, 0);
}

export function resolveBossSprite(bossEnumKey: string): SpriteSlice {
  const pos = BOSS_COORDS[bossEnumKey] ?? [0, 9];
  return makeSlice("blinds", pos[0], pos[1]);
}

export function resolveVoucherSprite(voucherEnumKey: string): SpriteSlice {
  const pos = VOUCHER_COORDS[voucherEnumKey] ?? [0, 0];
  return makeSlice("vouchers", pos[0], pos[1]);
}

export function resolveTagSprite(tagEnumKey: string): SpriteSlice {
  const pos = TAG_COORDS[tagEnumKey] ?? [0, 0];
  return makeSlice("tags", pos[0], pos[1]);
}

export function resolveBoosterSprite(boosterEnumKey: string): SpriteSlice {
  const pos = BOOSTER_COORDS[boosterEnumKey] ?? [0, 8];
  return makeSlice("boosters", pos[0], pos[1]);
}

export function resolveStickerSprite(
  sticker: "Eternal" | "Perishable" | "Rental",
): SpriteSlice {
  if (sticker === "Eternal") return makeSlice("stickers", 0, 0);
  if (sticker === "Perishable") return makeSlice("stickers", 0, 2);
  return makeSlice("stickers", 1, 2);
}
