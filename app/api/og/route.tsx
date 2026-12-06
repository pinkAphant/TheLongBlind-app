import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { createAnte1Session, ensureMotelyBooted } from "@/lib/motely-core";
import { DEFAULT_DECK, DEFAULT_SEED, normalizeDeck, normalizeSeed } from "@/lib/jaml";
import {
  resolveBossSprite,
  resolveItemSprite,
  resolveTagSprite,
  resolveVoucherSprite,
} from "@/lib/sprites";
import { cropSpriteDataUri } from "@/lib/og-sprites";

export const runtime = "nodejs";

let cachedFontBuffer: Buffer | null = null;
function loadM6Font(): Buffer {
  if (!cachedFontBuffer) {
    cachedFontBuffer = readFileSync(
      join(process.cwd(), "public", "fonts", "m6x11plus.ttf"),
    );
  }
  return cachedFontBuffer;
}

export async function GET(request: Request): Promise<Response> {
  try {
    const url = new URL(request.url);
    const seed = normalizeSeed(url.searchParams.get("seed") ?? DEFAULT_SEED);
    const deck = normalizeDeck(url.searchParams.get("deck") ?? DEFAULT_DECK);
    const slot = Math.max(
      0,
      Number.parseInt(url.searchParams.get("slot") ?? "0", 10) || 0,
    );

    await ensureMotelyBooted();
    const session = createAnte1Session({
      seed,
      deck,
      pageSize: 8,
    });

    const { summary, packBuildings, firstPage } = session.initial;
    const buffoonPack = packBuildings[0]?.pack;
    const buffoonCards = (buffoonPack?.items ?? []).slice(0, 2);
    const shopCards = firstPage.streams.shopItems.slice(0, 4);

    const bossUri = cropSpriteDataUri(resolveBossSprite(summary.bossEnumKey), 2);
    const voucherUri = cropSpriteDataUri(
      resolveVoucherSprite(summary.voucherEnumKey),
      2,
    );
    const smallTagUri = cropSpriteDataUri(
      resolveTagSprite(summary.smallBlindTagEnumKey),
      2,
    );
    const bigTagUri = cropSpriteDataUri(
      resolveTagSprite(summary.bigBlindTagEnumKey),
      2,
    );

    const fontData = loadM6Font();

    return new ImageResponse(
      (
        <div
          style={{
            width: "1200px",
            height: "630px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "36px 44px",
            background:
              "linear-gradient(160deg, #0b0e17 0%, #1a1221 55%, #2a1812 100%)",
            color: "#f8fafc",
            fontFamily: "m6x11plus",
            border: "6px solid #f59e0b",
          }}
        >
          {/* Header Row */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              borderBottom: "3px solid rgba(248, 250, 252, 0.16)",
              paddingBottom: "18px",
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "12px",
                  fontSize: "20px",
                  color: "#38bdf8",
                }}
              >
                <span>THE LONG BLIND • ANTE 1 INFINITE HIGHWAY (+Z)</span>
                {slot > 0 ? (
                  <span style={{ color: "#fbbf24" }}>• SLOT #{slot + 1}</span>
                ) : null}
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "16px",
                  fontSize: "48px",
                  color: "#ffffff",
                }}
              >
                <span>SEED: {summary.seed}</span>
                <span
                  style={{
                    fontSize: "26px",
                    padding: "6px 14px",
                    borderRadius: "8px",
                    background: "#312e81",
                    border: "2px solid #818cf8",
                    color: "#e0e7ff",
                  }}
                >
                  {summary.deck.toUpperCase()} DECK
                </span>
                <span
                  style={{
                    fontSize: "24px",
                    padding: "6px 14px",
                    borderRadius: "8px",
                    background: "#78350f",
                    border: "2px solid #fbbf24",
                    color: "#fef08a",
                  }}
                >
                  GOLD STAKE
                </span>
              </div>
            </div>

            {/* Boss + Voucher + Skip Tags */}
            <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  background: "rgba(15, 23, 42, 0.85)",
                  border: "2px solid #ef4444",
                  borderRadius: "10px",
                  padding: "10px 14px",
                }}
              >
                <img src={bossUri} width={52} height={52} alt="Boss" />
                <div style={{ display: "flex", flexDirection: "column" }}>
                  <span style={{ fontSize: "15px", color: "#fca5a5" }}>
                    ANTE 1 BOSS
                  </span>
                  <span style={{ fontSize: "22px", color: "#ffffff" }}>
                    {summary.bossDisplayName}
                  </span>
                </div>
              </div>

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  background: "rgba(15, 23, 42, 0.85)",
                  border: "2px solid #10b981",
                  borderRadius: "10px",
                  padding: "10px 14px",
                }}
              >
                <img src={voucherUri} width={44} height={58} alt="Voucher" />
                <div style={{ display: "flex", flexDirection: "column" }}>
                  <span style={{ fontSize: "15px", color: "#6ee7b7" }}>
                    VOUCHER
                  </span>
                  <span style={{ fontSize: "22px", color: "#ffffff" }}>
                    {summary.voucherDisplayName}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Middle Section: $4 Guaranteed Buffoon Pack + Opening Shop Queue */}
          <div
            style={{
              display: "flex",
              gap: "24px",
              flex: 1,
              marginTop: "20px",
              marginBottom: "18px",
            }}
          >
            {/* $4 Guaranteed 2-Joker Buffoon Pack */}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                width: "390px",
                background: "rgba(16, 185, 129, 0.12)",
                border: "3px solid #10b981",
                borderRadius: "14px",
                padding: "16px 18px",
                justifyContent: "space-between",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  fontSize: "20px",
                  color: "#6ee7b7",
                }}
              >
                <span>SHOP #1 • $4 BUFFOON PACK</span>
                <span style={{ fontSize: "16px", color: "#a7f3d0" }}>
                  2 JOKERS
                </span>
              </div>

              <div
                style={{
                  display: "flex",
                  gap: "14px",
                  marginTop: "10px",
                }}
              >
                {buffoonCards.map((card, i) => {
                  const uri = cropSpriteDataUri(
                    resolveItemSprite(
                      card.enumKey,
                      card.category,
                      card.rank,
                      card.suit,
                    ),
                    2,
                  );
                  const stickers = [
                    card.edition !== "None" ? card.edition.toUpperCase() : "",
                    card.isEternal ? "ETERNAL" : "",
                    card.isPerishable ? "PERISH" : "",
                    card.isRental ? "RENTAL" : "",
                  ].filter(Boolean);

                  return (
                    <div
                      key={`${card.enumKey}-${i}`}
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        flex: 1,
                        background: "rgba(15, 23, 42, 0.9)",
                        border: "2px solid rgba(148, 163, 184, 0.35)",
                        borderRadius: "10px",
                        padding: "12px 8px",
                      }}
                    >
                      <img src={uri} width={96} height={128} alt={card.displayName} />
                      <span
                        style={{
                          fontSize: "20px",
                          color: "#f8fafc",
                          marginTop: "8px",
                          textAlign: "center",
                        }}
                      >
                        {card.displayName}
                      </span>
                      <span
                        style={{
                          fontSize: "15px",
                          color: stickers.length ? "#fbbf24" : "#94a3b8",
                          marginTop: "4px",
                        }}
                      >
                        {stickers.length ? stickers.join(" / ") : (card.rarity ?? "JOKER").toUpperCase()}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Opening 4 Left-Shoulder Shop Billboards */}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                flex: 1,
                background: "rgba(56, 189, 248, 0.1)",
                border: "3px solid #38bdf8",
                borderRadius: "14px",
                padding: "16px 18px",
                justifyContent: "space-between",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  fontSize: "20px",
                  color: "#7dd3fc",
                }}
              >
                <span>LEFT-SHOULDER BILLBOARDS (SLOTS #1 TO #4 -&gt; INFINITY)</span>
                <span style={{ fontSize: "16px", color: "#bae6fd" }}>
                  SHOP STREAM
                </span>
              </div>

              <div style={{ display: "flex", gap: "12px", marginTop: "10px" }}>
                {shopCards.map((card, idx) => {
                  const uri = cropSpriteDataUri(
                    resolveItemSprite(
                      card.enumKey,
                      card.category,
                      card.rank,
                      card.suit,
                    ),
                    2,
                  );
                  const stickers = [
                    card.edition !== "None" ? card.edition.toUpperCase() : "",
                    card.isEternal ? "ETERNAL" : "",
                    card.isPerishable ? "PERISH" : "",
                    card.isRental ? "RENTAL" : "",
                  ].filter(Boolean);

                  return (
                    <div
                      key={`${card.enumKey}-${idx}`}
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        flex: 1,
                        background: "rgba(15, 23, 42, 0.9)",
                        border: "2px solid rgba(56, 189, 248, 0.35)",
                        borderRadius: "10px",
                        padding: "12px 6px",
                      }}
                    >
                      <span
                        style={{
                          fontSize: "14px",
                          color: "#38bdf8",
                          marginBottom: "4px",
                        }}
                      >
                        SLOT #{idx + 1} (${card.cost})
                      </span>
                      <img src={uri} width={88} height={118} alt={card.displayName} />
                      <span
                        style={{
                          fontSize: "18px",
                          color: "#f8fafc",
                          marginTop: "8px",
                          textAlign: "center",
                        }}
                      >
                        {card.displayName}
                      </span>
                      <span
                        style={{
                          fontSize: "14px",
                          color: stickers.length ? "#fbbf24" : "#94a3b8",
                          marginTop: "3px",
                        }}
                      >
                        {stickers.length
                          ? stickers.join(" / ")
                          : (card.rarity ?? card.category.replace("Card", "")).toUpperCase()}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Footer Bar */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: "19px",
              color: "#cbd5e1",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
              <img src={smallTagUri} width={28} height={28} alt="Small Tag" />
              <span>Small: {summary.smallBlindTagDisplayName}</span>
              <span style={{ color: "#64748b" }}>|</span>
              <img src={bigTagUri} width={28} height={28} alt="Big Tag" />
              <span>Big: {summary.bigBlindTagDisplayName}</span>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "10px", color: "#fbbf24" }}>
              <span>thelongblind.app/?seed={summary.seed}&amp;deck={summary.deck}</span>
            </div>
          </div>
        </div>
      ),
      {
        width: 1200,
        height: 630,
        fonts: [
          {
            name: "m6x11plus",
            data: fontData,
            style: "normal",
            weight: 400,
          },
        ],
        headers: {
          "Cache-Control":
            "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400",
          "CDN-Cache-Control":
            "public, s-maxage=604800, stale-while-revalidate=86400",
        },
      },
    );
  } catch (err) {
    console.error("[/api/og] Failed to render OG card:", err);
    return new Response("Failed to generate OG image", { status: 500 });
  }
}
