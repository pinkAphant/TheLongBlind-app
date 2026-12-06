import { redirect } from "next/navigation";
import { normalizeSeed } from "@/lib/jaml";

export default async function LegacyPlaySeedRedirect({
  params,
  searchParams,
}: {
  params: Promise<{ seed: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { seed } = await params;
  const sp = await searchParams;
  const nextQuery = new URLSearchParams();
  nextQuery.set("seed", normalizeSeed(seed));

  for (const [k, v] of Object.entries(sp)) {
    if (k === "seed" || v === undefined) continue;
    if (Array.isArray(v)) {
      if (v[0] !== undefined) nextQuery.set(k, v[0]);
    } else {
      nextQuery.set(k, v);
    }
  }

  redirect(`/?${nextQuery.toString()}`);
}
