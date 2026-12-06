import type {
  JamlClause,
  JamlFilter,
  JamlWith,
  MotelyBoosterPackName,
  MotelyBossBlindName,
  MotelyDeckName,
  MotelyItemEditionName,
  MotelyJokerName,
  MotelyJokerStickerName,
  MotelyStakeName,
  MotelyTagName,
  MotelyVoucherName,
} from "motely-wasm/jaml";
import vocabJson from "motely-wasm/jaml/vocab.json" with { type: "json" };

export type {
  JamlClause,
  JamlFilter,
  JamlWith,
  MotelyBoosterPackName,
  MotelyBossBlindName,
  MotelyDeckName,
  MotelyItemEditionName,
  MotelyJokerName,
  MotelyJokerStickerName,
  MotelyStakeName,
  MotelyTagName,
  MotelyVoucherName,
};

export type JamlFormat = "yaml" | "json";

export interface JamlDiagnostic {
  readonly ok: false;
  readonly message: string;
  readonly line: number | null;
}

export interface ParsedJamlDocument {
  readonly ok: true;
  readonly format: JamlFormat;
  readonly filter: JamlFilter;
  readonly normalizedJson: string;
  readonly normalizedYaml: string;
}

export interface JamlLoaderRuntime {
  check(yaml: string): string | null;
  toJson(yaml: string): string;
  toYaml(json: string): string;
  lastError: () => string | null;
}

const VALID_DECKS = new Set<string>(vocabJson.enums.MotelyDeck);

export const JAML_VOCAB = {
  decks: vocabJson.enums.MotelyDeck as readonly MotelyDeckName[],
  stakes: vocabJson.enums.MotelyStake as readonly MotelyStakeName[],
  editions: vocabJson.enums.MotelyItemEdition as readonly MotelyItemEditionName[],
  stickers: vocabJson.enums.MotelyJokerSticker as readonly MotelyJokerStickerName[],
  jokers: vocabJson.enums.MotelyJoker as readonly MotelyJokerName[],
  rareJokers: vocabJson.enums.MotelyJokerRare as readonly MotelyJokerName[],
  legendaryJokers: vocabJson.enums.MotelyJokerLegendary as readonly string[],
  vouchers: vocabJson.enums.MotelyVoucher as readonly MotelyVoucherName[],
  tags: vocabJson.enums.MotelyTag as readonly MotelyTagName[],
  bosses: vocabJson.enums.MotelyBossBlind as readonly MotelyBossBlindName[],
  boosterPacks: vocabJson.enums.MotelyBoosterPack as readonly MotelyBoosterPackName[],
  tarots: vocabJson.enums.MotelyTarotCard as readonly string[],
  planets: vocabJson.enums.MotelyPlanetCard as readonly string[],
  spectrals: vocabJson.enums.MotelySpectralCard as readonly string[],
} as const;

export const DEFAULT_SEED = "F9111111";
export const DEFAULT_DECK: MotelyDeckName = "Ghost";

export const DEFAULT_JAML_YAML = `name: Ante 1 Highway Highlights
should:
  - joker: Blueprint
    antes: [1]
    score: 10
  - joker: Brainstorm
    antes: [1]
    score: 10
  - legendaryJoker: Perkeo
    antes: [1]
    score: 25
`;

/**
 * Normalizes a Balatro seed into 1..8 uppercase ASCII alphanumeric characters,
 * strictly preserving string representation for scientific-looking seeds like `"99E99"`.
 */
export function normalizeSeed(raw: unknown): string {
  const str = String(raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 8);
  return str.length > 0 ? str : DEFAULT_SEED;
}

/**
 * Normalizes a deck query/input string against Motely's 15 canonical `MotelyDeckName` values.
 */
export function normalizeDeck(raw?: string | null): MotelyDeckName {
  if (!raw) return DEFAULT_DECK;
  const trimmed = raw.trim().replace(/\s*deck$/i, "");
  for (const deck of JAML_VOCAB.decks) {
    if (deck.toLowerCase() === trimmed.toLowerCase()) {
      return deck;
    }
  }
  if (VALID_DECKS.has(trimmed)) {
    return trimmed as MotelyDeckName;
  }
  return DEFAULT_DECK;
}

export function detectJamlFormat(source: string): JamlFormat {
  const trimmed = source.trim();
  if (trimmed.startsWith("{")) return "json";
  return "yaml";
}

/**
 * Quotes unquoted YAML seed items (`- 99E99`, `seeds: [99E99, 12345678]`) so YAML 1.2 float/int
 * coercion never mutates scientific-notation or leading-zero seeds before `JamlConfigLoader` parses them.
 */
export function guardYamlSeedStrings(source: string): string {
  if (detectJamlFormat(source) === "json") {
    return source;
  }
  const lines = source.split(/\r?\n/);
  let inSeedsBlock = false;
  let seedsIndent = -1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const inlineMatch = line.match(/^(\s*seeds\s*:\s*)\[([^\]]*)\](\s*(?:#.*)?)$/);
    if (inlineMatch) {
      const [, prefix, inner, suffix] = inlineMatch;
      const quotedItems = inner!
        .split(",")
        .map((part) => {
          const t = part.trim();
          if (!t) return "";
          if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
            return t;
          }
          return `"${t.replace(/"/g, '\\"')}"`;
        })
        .filter(Boolean);
      lines[i] = `${prefix}[${quotedItems.join(", ")}]${suffix}`;
      inSeedsBlock = false;
      continue;
    }

    const blockStart = line.match(/^(\s*)seeds\s*:\s*(?:#.*)?$/);
    if (blockStart) {
      inSeedsBlock = true;
      seedsIndent = blockStart[1]!.length;
      continue;
    }

    if (inSeedsBlock) {
      if (!line.trim() || line.trim().startsWith("#")) continue;
      const itemMatch = line.match(/^(\s*)-\s+(.+?)(\s*(?:#.*)?)$/);
      const currentIndent = line.match(/^(\s*)/)?.[1]?.length ?? 0;
      if (itemMatch && currentIndent >= seedsIndent) {
        const [, indent, rawVal, comment] = itemMatch;
        const val = rawVal!.trim();
        if (
          !(
            (val.startsWith('"') && val.endsWith('"')) ||
            (val.startsWith("'") && val.endsWith("'"))
          )
        ) {
          lines[i] = `${indent}- "${val.replace(/"/g, '\\"')}"${comment}`;
        }
        continue;
      }
      if (currentIndent <= seedsIndent) {
        inSeedsBlock = false;
      }
    }
  }

  return lines.join("\n");
}

export function extractLineFromDiagnostic(message: string): number | null {
  const lineMatch =
    message.match(/\bline\s+(\d+)\b/i) ??
    message.match(/\(Line:\s*(\d+)/i);
  if (!lineMatch) return null;
  const parsed = Number.parseInt(lineMatch[1]!, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Enforces string seed serialization on programmatic `JamlFilter` objects before passing to `JamlConfigLoader`.
 */
export function serializeJamlFilterJson(filter: JamlFilter): string {
  const normalized: JamlFilter = {
    ...filter,
    ...(filter.seeds
      ? { seeds: filter.seeds.map((s) => normalizeSeed(String(s))) }
      : {}),
  };
  return JSON.stringify(normalized, null, 2);
}

/**
 * Validates and normalizes either JSON or YAML JAML via `motely-wasm`'s `JamlConfigLoader` + `Errors.last()`.
 */
export function validateAndNormalizeJamlWithRuntime(
  input: string,
  runtime: JamlLoaderRuntime,
): ParsedJamlDocument | JamlDiagnostic {
  const trimmed = input.trim();
  if (!trimmed) {
    const emptyFilter: JamlFilter = {};
    return {
      ok: true,
      format: "yaml",
      filter: emptyFilter,
      normalizedJson: "{}",
      normalizedYaml: "{}\n",
    };
  }

  const format = detectJamlFormat(trimmed);
  const guarded = guardYamlSeedStrings(trimmed);

  try {
    const checkErr = runtime.check(guarded);
    if (checkErr) {
      return {
        ok: false,
        message: checkErr,
        line: extractLineFromDiagnostic(checkErr),
      };
    }

    const normalizedJson = runtime.toJson(guarded).trim();
    const parsed = JSON.parse(normalizedJson) as JamlFilter;
    if (Array.isArray(parsed.seeds)) {
      parsed.seeds = parsed.seeds.map((s) => String(s));
    }
    const canonicalJson = JSON.stringify(parsed, null, 2);
    const normalizedYaml = runtime.toYaml(canonicalJson);

    return {
      ok: true,
      format,
      filter: parsed,
      normalizedJson: canonicalJson,
      normalizedYaml,
    };
  } catch (err) {
    const nativeDetail = runtime.lastError();
    const fallback = err instanceof Error ? err.message : String(err);
    const message = nativeDetail || fallback;
    return {
      ok: false,
      message,
      line: extractLineFromDiagnostic(message),
    };
  }
}

export function convertJamlFormatWithRuntime(
  input: string,
  target: JamlFormat,
  runtime: JamlLoaderRuntime,
): string {
  const checked = validateAndNormalizeJamlWithRuntime(input, runtime);
  if (!checked.ok) {
    const linePart = checked.line !== null ? ` (line ${checked.line})` : "";
    throw new Error(`${checked.message}${linePart}`);
  }
  return target === "json" ? checked.normalizedJson : checked.normalizedYaml;
}
