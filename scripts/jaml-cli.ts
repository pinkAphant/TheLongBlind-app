#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  CancellationToken,
  convertJamlFormat,
  createAnte1Session,
  ensureMotelyBooted,
  runMotelySeedSearch,
  validateAndNormalizeJaml,
} from "../lib/motely-core";
import { normalizeDeck, normalizeSeed } from "../lib/jaml";
import { normalizeStreamId, type SeedSearchMode } from "../lib/highway-types";

function parseFlags(argv: readonly string[]): {
  readonly subcommand: string;
  readonly flags: Record<string, string | boolean>;
} {
  const [subcommand = "help", ...rest] = argv;
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < rest.length; i++) {
    const tok = rest[i]!;
    if (!tok.startsWith("--")) continue;
    const eqIdx = tok.indexOf("=");
    if (eqIdx >= 0) {
      flags[tok.slice(2, eqIdx)] = tok.slice(eqIdx + 1);
      continue;
    }
    const key = tok.slice(2);
    const next = rest[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      flags[key] = next;
      i += 1;
    } else {
      flags[key] = true;
    }
  }
  return { subcommand, flags };
}

function loadFilterSource(raw: string | boolean | undefined): string {
  if (!raw || typeof raw !== "string") {
    return "";
  }
  const trimmed = raw.trim();
  if (trimmed.startsWith("{") || trimmed.includes("\n")) {
    return trimmed;
  }
  const abs = resolve(process.cwd(), trimmed);
  if (existsSync(abs)) {
    return readFileSync(abs, "utf8");
  }
  return trimmed;
}

function printUsage(): void {
  const usage = `The Long Blind — Headless JAML & Ante 1 Motely CLI (Gold Stake)

Usage:
  npm run jaml -- analyze --seed <SEED> [--deck <DECK>] [--stream <STREAM>] [--slots <N>] [--pages <P>] [--filter <path|inline>] [--json]
  npm run jaml -- search  --filter <path|inline> [--deck <DECK>] [--mode sequential|random|keyword|aesthetic] [--keywords <csv>] [--limit <N>] [--timeout-ms <ms>] [--json]
  npm run jaml -- check   --filter <path|inline> [--json]
  npm run jaml -- convert --filter <path|inline> --to <json|yaml>
`;
  process.stdout.write(usage);
}

async function main(): Promise<void> {
  const { subcommand, flags } = parseFlags(process.argv.slice(2));
  if (subcommand === "help" || flags.help) {
    printUsage();
    return;
  }

  await ensureMotelyBooted();

  if (subcommand === "check") {
    const source = loadFilterSource(flags.filter);
    if (!source) {
      process.stderr.write("Error: --filter <path|inline> is required.\n");
      process.exitCode = 1;
      return;
    }
    const res = validateAndNormalizeJaml(source);
    if (!res.ok) {
      if (flags.json) {
        process.stderr.write(`${JSON.stringify(res, null, 2)}\n`);
      } else {
        const lineLabel = res.line !== null ? ` (line ${res.line})` : "";
        process.stderr.write(`Invalid JAML${lineLabel}: ${res.message}\n`);
      }
      process.exitCode = 1;
      return;
    }
    if (flags.json) {
      process.stdout.write(
        `${JSON.stringify({ ok: true, format: res.format, filter: res.filter }, null, 2)}\n`,
      );
    } else {
      process.stdout.write(`OK (${res.format.toUpperCase()} JAML valid)\n`);
    }
    return;
  }

  if (subcommand === "convert") {
    const source = loadFilterSource(flags.filter);
    const target = flags.to === "json" ? "json" : flags.to === "yaml" ? "yaml" : null;
    if (!source || !target) {
      process.stderr.write("Error: --filter <path|inline> and --to <json|yaml> are required.\n");
      process.exitCode = 1;
      return;
    }
    try {
      const converted = convertJamlFormat(source, target);
      process.stdout.write(converted.endsWith("\n") ? converted : `${converted}\n`);
    } catch (err) {
      process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
      process.exitCode = 1;
    }
    return;
  }

  if (subcommand === "analyze") {
    const seed = normalizeSeed(flags.seed ?? "F9111111");
    const deck = normalizeDeck(typeof flags.deck === "string" ? flags.deck : "Ghost");
    const stream = normalizeStreamId(
      typeof flags.stream === "string" ? flags.stream : "shopItems",
    );
    const slots = Math.max(1, Number.parseInt(String(flags.slots ?? "32"), 10) || 32);
    const pages = Math.max(1, Number.parseInt(String(flags.pages ?? "1"), 10) || 1);
    const filterSource = loadFilterSource(flags.filter);

    if (filterSource) {
      const check = validateAndNormalizeJaml(filterSource);
      if (!check.ok) {
        process.stderr.write(`Invalid JAML: ${check.message}\n`);
        process.exitCode = 1;
        return;
      }
    }

    const session = createAnte1Session({
      seed,
      deck,
      jamlSource: filterSource || undefined,
      pageSize: slots,
    });

    const pageOffsets = [session.initial.firstPage.shopOffset];
    const items = [...session.initial.firstPage.streams[stream]];
    for (let p = 1; p < pages; p++) {
      const next = session.nextPage();
      pageOffsets.push(next.shopOffset);
      items.push(...next.streams[stream]);
    }

    if (flags.json) {
      process.stdout.write(
        `${JSON.stringify(
          {
            summary: session.initial.summary,
            stream,
            pageSize: slots,
            pages,
            shopOffsets: pageOffsets,
            packBuildings: session.initial.packBuildings,
            items,
          },
          null,
          2,
        )}\n`,
      );
      return;
    }

    const { summary } = session.initial;
    process.stdout.write(
      `=== THE LONG BLIND • ANTE 1 HIGHWAY (${summary.seed} / ${summary.deck} / ${summary.stake} Stake) ===\n`,
    );
    process.stdout.write(
      `Boss: ${summary.bossDisplayName} | Voucher: ${summary.voucherDisplayName} | Tags: ${summary.smallBlindTagDisplayName}, ${summary.bigBlindTagDisplayName}\n`,
    );
    process.stdout.write(`Stream: ${stream} (${items.length} slots across ${pages} page(s))\n\n`);
    for (const item of items) {
      const stickers = [
        item.isEternal ? "ETERNAL" : "",
        item.isPerishable ? "PERISHABLE" : "",
        item.isRental ? "RENTAL" : "",
      ]
        .filter(Boolean)
        .join(",");
      const matchMark = item.isJamlMatch ? " [JAML MATCH]" : "";
      process.stdout.write(
        `#${String(item.slotIndex + 1).padStart(4, "0")}  ${item.displayName.padEnd(24)}  ${item.subtitle}${stickers ? ` [${stickers}]` : ""}${matchMark}\n`,
      );
    }
    return;
  }

  if (subcommand === "search") {
    const source = loadFilterSource(flags.filter);
    if (!source) {
      process.stderr.write("Error: --filter <path|inline> is required.\n");
      process.exitCode = 1;
      return;
    }
    const mode = (
      typeof flags.mode === "string" ? flags.mode : "sequential"
    ) as SeedSearchMode;
    const limit = Math.max(1, Number.parseInt(String(flags.limit ?? "5"), 10) || 5);
    const timeoutMs = Number.parseInt(String(flags["timeout-ms"] ?? "15000"), 10) || 15000;
    const keywords =
      typeof flags.keywords === "string"
        ? flags.keywords
            .split(",")
            .map((k) => k.trim())
            .filter(Boolean)
        : undefined;
    const deckOverride =
      typeof flags.deck === "string" ? normalizeDeck(flags.deck) : undefined;

    const cts = new CancellationToken();
    const timer = setTimeout(() => cts.cancel(), timeoutMs);
    const onSigint = () => cts.cancel();
    process.once("SIGINT", onSigint);

    try {
      const result = await runMotelySeedSearch(
        {
          jamlSource: source,
          deckOverride,
          mode,
          keywords,
          limit,
        },
        {
          onHit: (hit) => {
            if (!flags.json) {
              process.stdout.write(`HIT ${hit.seed} (score=${hit.score})\n`);
            }
          },
        },
        cts,
      );

      if (flags.json) {
        process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      } else {
        process.stdout.write(
          `Done: ${result.hits.length} match(es), ${result.totalSeedsSearched} seeds searched in ${result.elapsedMs} ms.\n`,
        );
      }
    } catch (err) {
      process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
      process.exitCode = 1;
    } finally {
      clearTimeout(timer);
      process.removeListener("SIGINT", onSigint);
    }
    return;
  }

  process.stderr.write(`Unknown subcommand "${subcommand}".\n`);
  printUsage();
  process.exitCode = 1;
}

main().catch((err) => {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
  process.exitCode = 1;
});
