import type { Metadata } from "next";
import { DEFAULT_DECK, DEFAULT_SEED, normalizeDeck, normalizeSeed } from "@/lib/jaml";
import { normalizeStreamId } from "@/lib/highway-types";
import { HighwayClientShell } from "@/components/HighwayClientShell";

type SearchParamsInput = Promise<Record<string, string | string[] | undefined>>;

function firstParam(val: string | string[] | undefined): string | undefined {
  if (Array.isArray(val)) return val[0];
  return val;
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: SearchParamsInput;
}): Promise<Metadata> {
  const params = await searchParams;
  const rawSeed = firstParam(params.seed);
  const seed = normalizeSeed(rawSeed ?? DEFAULT_SEED);
  const deck = normalizeDeck(firstParam(params.deck) ?? DEFAULT_DECK);
  const slot = Math.max(
    0,
    Number.parseInt(firstParam(params.slot) ?? "0", 10) || 0,
  );
  const stream = normalizeStreamId(firstParam(params.stream));

  const ogQuery = new URLSearchParams({
    seed,
    deck,
    ...(slot > 0 ? { slot: String(slot) } : {}),
    ...(stream !== "shopItems" ? { stream } : {}),
  });
  const ogUrl = `https://thelongblind.app/api/og?${ogQuery.toString()}`;
  const title = rawSeed
    ? `${seed} (${deck} Deck) — The Long Blind Ante 1 Highway`
    : "The Long Blind — Ante 1 Infinite Highway Balatro Seed & JAML Analyzer";
  const description = `Cruise Seed ${seed} (${deck} Deck, Gold Stake) down the infinite +Z Ante 1 desert highway: live $4 Buffoon Pack, shop card billboards, JAML beacons & multiplayer drivers.`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      url: `https://thelongblind.app/?seed=${encodeURIComponent(seed)}&deck=${encodeURIComponent(deck)}`,
      siteName: "The Long Blind",
      images: [
        {
          url: ogUrl,
          width: 1200,
          height: 630,
          alt: `The Long Blind Ante 1 Gold Stake card for ${seed} (${deck} Deck)`,
        },
      ],
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [ogUrl],
    },
  };
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: SearchParamsInput;
}) {
  const params = await searchParams;
  const rawSeed = firstParam(params.seed);
  const seed = normalizeSeed(rawSeed ?? DEFAULT_SEED);
  const deck = normalizeDeck(firstParam(params.deck) ?? DEFAULT_DECK);
  const slot = Math.max(
    0,
    Number.parseInt(firstParam(params.slot) ?? "0", 10) || 0,
  );
  const stream = normalizeStreamId(firstParam(params.stream));

  return (
    <HighwayClientShell
      initialSeed={seed}
      initialDeck={deck}
      initialSlot={slot}
      initialStream={stream}
      showLaunchSetupOnBoot={!rawSeed}
    />
  );
}
