"use client";

import dynamic from "next/dynamic";
import type { MotelyDeckName } from "@/lib/jaml";
import type { Ante1StreamId } from "@/lib/highway-types";
import type { HighwayExperienceProps } from "./HighwayExperience";

const DynamicHighwayExperience = dynamic(
  () => import("./HighwayExperience").then((m) => m.HighwayExperience),
  {
    ssr: false,
    loading: () => (
      <div className="fixed inset-0 w-full h-full bg-[#0b0e14] text-slate-200 flex items-center justify-center font-mono text-sm">
        BOOTING ANTE 1 HIGHWAY +Z...
      </div>
    ),
  },
);

export function HighwayClientShell(props: HighwayExperienceProps) {
  return <DynamicHighwayExperience {...props} />;
}

export type { MotelyDeckName, Ante1StreamId };
