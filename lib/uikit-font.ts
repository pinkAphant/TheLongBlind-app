"use client";

import { useMemo } from "react";
import { useTTF, type FontFamilies } from "@react-three/uikit";

useTTF.preload("/fonts/m6x11plus.ttf");

/**
 * Loads `/fonts/m6x11plus.ttf` via `@react-three/uikit`'s `useTTF` and adapts the returned
 * `FontFamily` (`Record<fontName, Record<weight, MSDFBitmapFont>>`) into a typed UIKit `FontFamilies`
 * map under the `"m6"` key for crisp 3D highway typography.
 */
export function useM6FontFamilies(): FontFamilies {
  const loaded = useTTF("/fonts/m6x11plus.ttf");
  return useMemo(() => {
    const firstFamily = Object.values(loaded)[0] ?? {};
    const firstFont = Object.values(firstFamily)[0];
    if (!firstFont) {
      return loaded as unknown as FontFamilies;
    }
    const source = firstFont as unknown as FontFamilies[string]["normal"];
    return {
      m6: {
        normal: source,
        medium: source,
        "semi-bold": source,
        bold: source,
      },
    };
  }, [loaded]);
}
