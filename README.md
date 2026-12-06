# The Long Blind V1

**The Long Blind** (`https://thelongblind.app`) is a 3D spatial Balatro **Ante 1** seed analyzer, typed JAML (`JSON` + `YAML`) filter runner, and multiplayer desert highway sandbox built on `@pinkaphant/kolmo@0.22.0`, `@khr3/core@0.2.27`, `@khr3/roads@0.1.3`, `jaml-ui@10.0.0`, `motely-wasm@32.3.0`, `@react-three/uikit@1.0.78`, `@preact/signals-core@1.14.5`, and `partysocket@1.3.0` / `partyserver@0.5.10`.

> **macOS Workspace Rule:** Local checkouts use `TheLongBlind-app` (never a directory ending in `.app`) so Finder and LaunchServices never treat the git repository as a macOS application bundle.

## Highlights

- **Infinite Straight `+Z` Ante 1 Desert Highway (`@pinkaphant/kolmo@0.22.0` + `@khr3/roads@0.1.3`)**: Streams `288 m` Rapier heightfield tiles (`HighwayChunkCache(9)`) and a `12 m` carriageway ribbon along `+Z` with `<Game skybox="dusk" webMcp>`, `<Terrain>`, `<RoadRibbon>`, `<Vehicle headlights>`, `<Actor>`, `<Toolgun>`, `<Hud />`, and `<Radar />`. Zero scene `<fog>`.
- **Gold Stake Always On + Stateful Web Worker Paging (`lib/motely.worker.ts`)**: Runs `motely-wasm@32.3.0` strictly off the browser main thread at `stake: "Gold"` (exposing `Eternal`, `Perishable`, and `Rental` stickers) and pages `512`-slot lookahead windows via `MotelyJamlyzer.analyze` + `MotelyJamlyzer.resume(..., streamStates, ...)` so 300+ km/h driving never stalls or exhausts streams (preserving `pseudohash = NaN` deterministic loop seeds).
- **Left-Shoulder Pooled `@react-three/uikit` Signal Billboards (`Slot 1 -> ∞`)**: Projects any selectable Ante 1 PRNG stream (`shopItems`, `shopStreams.*`, `pulls.*`, `events.*`, `erraticDeck`, `legendaryOrder`) onto 18 pooled world-space `<Container>` billboards driven by `@preact/signals-core` inside `<Bvh firstHitOnly>`, with zero React `useState` / `setState` calls inside `useFrame`.
- **Right-Shoulder Finite 16–18 Ante 1 Booster Pack Buildings, Then Open Desert (`-> ∞`)**: Maps strictly to Ante 1's canonical pack cap (`#1` guaranteed `$4` 2-Joker Buffoon Pack, `#2–#4` Big/Boss Normal shops, `#5–#10` `+6` Hieroglyph tier, `#11–#16` `+6` Petroglyph tier, plus optional `#17–#18` Small/Big Blind Skip-Tag Pack shrines), each paired with a deterministic driveable Kolmo `<Vehicle>` (`[F]` to board) and `[E]`/click `<Dialog>`. Beyond the cap milepost sign, the right shoulder is open desert while left billboards continue `-> ∞`.
- **Dual-Format Typed JAML (`JSON` + `YAML`) & Headless Node CLI (`npm run jaml`)**: Shares `motely-wasm/jaml` types and `JamlConfigLoader` (`check`, `fromJaml`, `toJson`, `toYaml`, `Errors.last()`) across the browser Web Worker, the Vercel Node.js `/api/og` route, and `scripts/jaml-cli.ts`.
- **Live Node.js `/api/og` + Cloudflare `partyserver` Multiplayer (`${seed}:${deck}`)**: `app/api/og/route.tsx` (`export const runtime = "nodejs"`) renders live `1200×630` Gold-Stake Ante 1 Boss, Voucher, `$4` Buffoon Pack, and Shop Card PNGs on Vercel, while `party/highway-room.ts` synchronizes drivers in SQLite Durable Object rooms (`thelongblind-party.optimuspi.workers.dev`) using 12 Hz 40-byte binary pose packets and `1.5 km` `+Z` spatial filtering.

## Deep-Link Query Parameters (`"Scroll faster...?"`)

```text
https://thelongblind.app/?seed=F9111111&deck=Ghost&slot=48&stream=shopItems
```

- `seed` — 1–8 character Balatro seed (preserves scientific-looking string seeds like `"99E99"`).
- `deck` — Any `MotelyDeckName` (`Red`, `Blue`, `Yellow`, `Green`, `Black`, `Magic`, `Nebula`, `Ghost`, `Abandoned`, `Checkered`, `Zodiac`, `Painted`, `Anaglyph`, `Plasma`, `Erratic`).
- `slot` — Optional 0-indexed billboard slot to spawn directly in front of (`z = max(8, 32 + slot * 32 - 24)`).
- `stream` — Optional `Ante1StreamId` (`shopItems`, `pulls.judgementJokers`, `shopStreams.rareShopJokers`, `events.wheelOfFortune`, etc.).

## Quickstart (Node.js `>=24`)

```bash
npm install
cp .env.example .env.local

# Terminal 1 (optional local multiplayer Durable Object):
npm run dev:party

# Terminal 2 (Next.js 16 App Router on http://127.0.0.1:3141):
npm run dev
```

## Headless JAML CLI (`npm run jaml`)

```bash
# Analyze Gold-Stake Ante 1 streams across multiple resumed pages:
npm run jaml -- analyze --seed DESOLATE --deck Ghost --stream shopItems --slots 32 --pages 3

# Search matching seeds with CancellationToken & deterministic disposal:
npm run jaml -- search --filter '{"deck":"Ghost","must":[{"legendaryJoker":"Perkeo","antes":[1]}]}' --limit 5 --json

# Validate JSON or YAML JAML (exits non-zero with line diagnostics on invalid filters):
npm run jaml -- check --filter $'seeds: ["99E99"]\nmust:\n  - joker: Blueprint\n    antes: [1]'

# Convert between YAML and canonical JSON JAML:
npm run jaml -- convert --filter '{"must":[{"joker":"Blueprint","antes":[1]}]}' --to yaml
```

## Verification & Deployment

```bash
npm run typecheck
npm test
npm run build

# Deploy Cloudflare PartyServer Durable Object Worker:
npm run deploy:party

# Deploy Next.js + Node.js /api/og to Vercel Pro (team pifreak, project thelongblind):
vercel deploy --prod --scope pifreak --yes
```
