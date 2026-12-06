"use client";

import type { CSSProperties } from "react";
import {
  resolveBoosterSprite,
  resolveBossSprite,
  resolveItemSprite,
  resolveTagSprite,
  resolveVoucherSprite,
  type SpriteSlice,
} from "@/lib/sprites";

export interface BalatroSpriteProps {
  readonly kind?: "item" | "boss" | "voucher" | "tag" | "booster";
  readonly enumKey: string;
  readonly category?: string;
  readonly rank?: string | null;
  readonly suit?: string | null;
  readonly width?: number;
  readonly className?: string;
  readonly edition?: string;
}

export function BalatroSprite({
  kind = "item",
  enumKey,
  category,
  rank,
  suit,
  width = 58,
  className = "",
  edition,
}: BalatroSpriteProps) {
  let slice: SpriteSlice;
  if (kind === "boss") slice = resolveBossSprite(enumKey);
  else if (kind === "voucher") slice = resolveVoucherSprite(enumKey);
  else if (kind === "tag") slice = resolveTagSprite(enumKey);
  else if (kind === "booster") slice = resolveBoosterSprite(enumKey);
  else slice = resolveItemSprite(enumKey, category, rank, suit);

  const height = Math.round(
    (width * slice.sheet.cellHeight) / slice.sheet.cellWidth,
  );

  const editionGlow =
    edition === "Polychrome"
      ? "0 0 12px rgba(244, 114, 182, 0.72), 0 0 4px rgba(56, 189, 248, 0.75)"
      : edition === "Holographic"
        ? "0 0 10px rgba(56, 189, 248, 0.72)"
        : edition === "Foil"
          ? "0 0 9px rgba(148, 163, 184, 0.78)"
          : edition === "Negative"
            ? "0 0 12px rgba(168, 85, 247, 0.8)"
            : undefined;

  const style: CSSProperties = {
    width,
    height,
    backgroundImage: `url(${slice.sheet.publicUrl})`,
    backgroundSize: slice.bgSizePercent,
    backgroundPosition: slice.bgPositionPercent,
    backgroundRepeat: "no-repeat",
    imageRendering: "pixelated",
    flexShrink: 0,
    borderRadius: kind === "boss" || kind === "tag" ? 6 : 5,
    boxShadow: editionGlow,
    filter: edition === "Negative" ? "invert(0.88) hue-rotate(180deg)" : undefined,
  };

  return <div role="img" aria-label={enumKey} className={className} style={style} />;
}
