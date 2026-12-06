# The Long Blind V1 — Ante 1 Infinite Highway Balatro Seed & JAML Analyzer

*   **Author:** Nat Howard
*   **Status:** Draft
*   **Date:** 2026-12-06

--------------------------------------------------------------------------------

## Overview

**The Long Blind** (`thelongblind.app`, developed in `/Users/nate/Documents/GitHub/TheLongBlind-app`) is a 3D spatial Balatro seed analyzer, JAML (Jimbo's Ante Markup Language) filter runner, and multiplayer desert highway sandbox. It serves as an interactive companion and easter-egg destination linked directly from `seedfinder.app` and `jackOS`: when a user scrolls horizontally through Ante 1 shop items and clicks `"Scroll faster...?"`, the browser opens `https://thelongblind.app/?seed=<SEED>&deck=<DECK>` and places them in a vehicle on an endless straight `+Z` desert highway representing **Ante 1** of that seed.

V1 builds from a fresh repository on `@pinkaphant/kolmo@0.22.0`, `@khr3/core@0.2.27`, `@khr3/roads@0.1.3`, `jaml-ui@10.0.0`, `motely-wasm@32.3.0`, `@react-three/uikit@1.0.78`, `@preact/signals-core@1.14.5`, and `partysocket@1.3.0` / `partyserver@0.5.10`:

1.  **Infinite Straight `+Z` Ante 1 Highway (`@pinkaphant/kolmo` + `@khr3/roads`)**: Streams `288 m` terrain heightfields and road ribbons along `+Z` via a bounded 9-chunk LRU cache (`HighwayChunkCache`), reusing Kolmo's `<Game>`, `<Terrain>`, `<RoadRibbon>`, `<Vehicle>`, `<Actor>`, `<Prop>`, `<Toolgun>`, `<Hud>`, and `<Radar>` primitives directly with zero scene `<fog>`.
2.  **Stateful PRNG Stream Paging in a Dedicated Web Worker (`motely-wasm@32.3.0`)**: Runs `MotelyJamlyzer.analyze` once and pages arbitrary chunks ahead via `MotelyJamlyzer.resume(..., streamStates, ...)` inside a dedicated Web Worker so driving at 300+ km/h never blocks the main thread and never re-rolls earlier slots. All highway analysis runs in **Gold Stake** (`"Gold"`) so identical base card rolls also expose Eternal, Perishable, and Rental stickers.
3.  **Left-Shoulder Infinite 3D Billboards (`@react-three/uikit` + `@preact/signals-core`, `Slot 1 -> ∞`)**: A fixed pool of world-space `<Container>` billboards along the left shoulder continues without bound along `+Z`, paging any user-selected Ante 1 PRNG stream (`shopItems`, `shopStreams.*`, `pulls.*`, `events.*`, `erraticDeck`, `legendaryOrder`, including deterministic `pseudohash = NaN` lock seeds) and highlighting JAML clause matches via signal mutations with zero React re-renders in `useFrame`.
4.  **Right-Shoulder Finite 16–18 Ante 1 Booster Pack Buildings, Then Open Desert (`-> ∞`)**: Roadside buildings along the right shoulder map strictly to Ante 1's true booster pack ceiling — `#1–#4` Normal (`Big` + `Boss` shops; `#1` is always the guaranteed `$4` 2-Joker Buffoon Pack), `#5–#10` (`+6` from redeeming `Hieroglyph` into Ante 0 and returning to Ante 1 with Small/Big/Boss shops live), and `#11–#16` (`+6` from redeeming `Petroglyph` back into Ante 1 a second time), plus up to `2` Blind Skip-Tag Pack shrines (`tagPacks[0..1]`, `18` max) and parked Kolmo vehicles. Beyond Building `#16` (`#18` with tag packs), the right shoulder is pure open desert while the left-shoulder card billboards continue `-> ∞`.
5.  **Dual-Format Typed JAML (`JSON` + `YAML`) & Shared Engine Runtimes (Browser Worker + Vercel Node `/api/og` + Node CLI)**: Uses `motely-wasm/jaml` TypeScript definitions and `JamlConfigLoader` (`check`, `fromJaml`, `toJson`, `toYaml`) identically across the browser Web Worker, the Vercel Node.js `/api/og` route, and a headless terminal CLI (`npm run jaml -- ...`).
6.  **Vercel Web + Live Gold-Stake `/api/og` & Cloudflare `partyserver` Multiplayer (`${seed}:${deck}`)**: Deploys the Next.js 16 App Router frontend and Node.js `/api/og` route (`export const runtime = "nodejs"`, rendering each seed's real Gold-Stake Ante 1 Boss Blind, Voucher, `$4` Buffoon Pack Jokers, and first Shop Cards) to Vercel, while `partysocket` connects drivers sharing the same `${seed}:${deck}` pair to a dedicated Cloudflare Worker SQLite Durable Object (`party/highway-room.ts`, `wrangler.party.jsonc`).

## The Problem

Horizontal 2D tables in seed analyzers (`seedfinder.app`) make deep Ante 1 reroll queues (`slot 100..50,000+`) and parallel PRNG streams (`judgementJokers`, `wraithJokers`, `wheelOfFortune`, `shopTarots`) tedious to scan and impossible to explore socially. Turning that linear Ante 1 queue into a shared 3D highway solves the spatial browsing and social exploration gap, **provided** the 3D loop, WASM PRNG engine, and WebSocket presence do not stall frame pacing or diverge from Balatro's exact RNG.

An audit of the earlier prototypes (`/Users/nate/Documents/GitHub/motely-mmo-prng`, pinned to `@pinkaphant/kolmo@^0.4.5`, `@khr3/core@^0.2.7`, `jaml-ui@^9.1.0`, and `motely-wasm@^31.0.0`) identified eight concrete failure modes and engine constraints that preclude incremental patching and shape the clean-slate architecture in `/Users/nate/Documents/GitHub/TheLongBlind-app`:

1.  **Main-Thread WASM Stalls & Cloudflare `workerd` Runtime Codegen Block**: `motely-wasm@32.3.0` embeds its NativeAOT `.wasm` binary and .NET assemblies as base64 inside `bin/motely-wasm/generated/resources.g.mjs` (**`9,996,564` bytes** raw, **`3,263,127` bytes / `3.11 MiB`** gzipped). Importing `motely-wasm` on the browser main thread stalls page load and blocks frame rendering during `MotelyJamlyzer` / `JamlSearchBuilder` calls. On the server, Cloudflare `workerd` blocks Bootsharp's runtime base64 `WebAssembly.instantiate(Uint8Array)` path with `Wasm code generation disallowed by embedder` (and `3.11 MiB` gzipped alone exceeds Cloudflare's 3 MB Free-tier Worker script limit), whereas Vercel's Node.js runtime (`export const runtime = "nodejs"`) instantiates `motely-wasm` natively in `~95 ms` and reuses the booted singleton across warm invocations.
2.  **Fixed-Depth Stream Exhaustion**: The prototype called `MotelyJamlyzer.analyze(..., 20, 2000)` once without retaining `MotelyJamlyzerStreamStates` or calling `MotelyJamlyzer.resume`. Driving past slot 2,000 (`70 km`) exhausted all billboards, while increasing `count` froze the UI thread linearly.
3.  **Breaking Upstream Removals in `jaml-ui@10.0.0`**: `jaml-ui@10.0.0` removed `./jimbo.css`, `./motely`, `./sprites`, `./ui`, `./assets`, `DeckStakePicker`, `JamlGameCard`, `JamlVoucher`, `JamlTag`, `Jamlyzer`, `JimboModal`, `JimboButton`, `JimboText`, `JimboBadge`, `JimboSeedCopyChip`, `parseJaml`, `matchMotelyItemToClause`, and `normalizeJamlSeed` from `package.json#exports`. It now exports Base UI 2D primitives (`Badge`, `Button`, `Cycle`, `Dialog`, `JimboBackground`, `Panel`, `Select`, `Slider`, `Switch`, `Tabs`, `TabList`, `Tab`, `TabPanel`, `TextField`, `Tooltip`, `TooltipProvider`), `./tokens`, `./styles.css`, `./tailwind.css`, `./fonts.css`, and `./assets/*`. In addition, `jaml-ui@10.0.0` still declares `"peerDependencies": { "motely-wasm": "^31.1.1" }`, which causes `npm install` `ERESOLVE` failures against `motely-wasm@32.3.0` unless pinned via `overrides` in `package.json`.
4.  **Breaking Engine Architecture in `@pinkaphant/kolmo@0.22.0`**: Kolmo `0.22.0` replaced the `0.4.5` API (`kolmoTelemetry`, `useActiveKolmoWorld`, legacy console-branded `retro` and `fogExp2` props on `<Game>`, and manual `carConfig` props on `<Vehicle>`) with Koota `0.6.6` world traits (`useWorld`, `readPilotTelemetry`, `usePilotSession`), `<Terrain>` + `<RoadRibbon>` over `@khr3/roads`, auto-headlight `<Vehicle>` over `@khr3/core@0.2.27` `KhrAssetBundle`, and a built-in signal-driven `<Hud />`.
5.  **React State Mutations Inside `useFrame`**: The prototype called Zustand setters (`setCarSpeed`, `setPlayerPosition`, `setIsDriving`, `setNearCar`, `setNearbyPack`) inside `useFrame`, triggering React re-renders across the HUD and 3D scene trees during acceleration and driving, and mounted/unmounted Drei `<Billboard>` + `<Text>` subtrees as the vehicle moved.
6.  **Ad-Hoc Line-Splitting JAML Heuristics & Silent Error Swallowing**: Instead of using `JamlConfigLoader.check`, `toJson`, `toYaml`, and `Errors.last()` (required because NativeAOT surfaces thrown C# exceptions to JS as generic `"C# exception from NativeAOT"`), the prototype split YAML text on newlines with string prefixes, failed on JSON JAML documents, and truncated timeline antes whenever a filter restricted `antes: [1]`.
7.  **Ante 1's 16–18 Booster Pack Cap vs. `motely-wasm@32.3.0` `packCount(1) === 4`**: In Balatro, Ante 1 has a hard maximum of **16 shop Booster Packs** (`4` normal from Big + Boss shops where Pack #1 is always a `$4` 2-Joker Buffoon Pack, `+6` after `Hieroglyph` drops to Ante 0 and returns to Ante 1 for 3 full shops, `+6` after `Petroglyph` repeats that cycle = `16`, plus up to `2` Small/Big Blind Skip-Tag Packs = `18` max) — never an infinite pack stream. Empirically in `motely-wasm@32.3.0`, `MotelyJamlyzer.packCount(1)` currently returns `4` (`antes[1].packs.length === 4`, `antes[0].packs.length === 6`) even when `$with` passes `MotelyVoucher.Hieroglyph` and `MotelyVoucher.Petroglyph`, while `MotelyJamlyzer.resume` advances `shopItems`, `shopStreams.*`, `pulls.*`, and `events.*` infinitely. The right-shoulder adapter must therefore render `antes[1].packs[0..N-1]` dynamically up to `16` (so all 16 light up automatically when `motely-wasm` bumps `PackCount(1)` to `16`), never invent fake repeating packs past `#16`/`#18`, and leave open desert on the right shoulder past the cap.
8.  **Uncompressed `.glb` Bloat & Vehicle Axle Orientation Risk**: `motely-mmo-prng` loaded uncompressed `2.9 MB` / `2.4 MB` `BlueprintJoker.glb` and `BrainstormJoker.glb` files while leaving `1.8 MB` / `1.4 MB` `-compressed.glb` variants unused. In addition, un-gated `.glb` vehicles risk sideways chassis axes or kayak-paddle wheel tumbling because `<ShapeCastWheel>` spins visual wheel children around local `+X` (`rotation.x += wheelAngVel * dt`).

## Goals

*   **G1 — Clean-Slate Kolmo `0.22.0` Ante 1 Highway**: Implement `/Users/nate/Documents/GitHub/TheLongBlind-app` directly on `@pinkaphant/kolmo@0.22.0`, `@khr3/core@0.2.27`, `@khr3/roads@0.1.3`, and `@pinkaphant/ecctrl@2.0.4-beta.13` with infinite straight `+Z` sector streaming, zero `<fog>`, zero console brand identifiers, and zero duplicated physics, headlight, or speedometer code.
*   **G2 — Non-Blocking Stateful Jamlyzer Paging at Gold Stake**: Isolate `motely-wasm@32.3.0` inside a dedicated browser Web Worker (`./lib/motely.worker.ts`) that runs all highway analyses at `stake: "Gold"` (exposing `isEternal`, `isPerishable`, `isRental` stickers) and pages arbitrary lookahead windows via `MotelyJamlyzer.resume` using `MotelyJamlyzerStreamStates` so driving at 360 km/h (`100 m/s`) incurs zero main-thread WASM stalls and constant per-page CPU time at any `Z` depth.
*   **G3 — Selectable Ante 1 PRNG Streams on Pooled `@react-three/uikit` Signal Billboards**: Allow the user (via JAML or HUD stream selector) to project any Ante 1 PRNG stream (`shopItems`, `shopStreams.*`, `pulls.*`, `events.*`, `erraticDeck`, `legendaryOrder`) onto a fixed-size pool of left-shoulder `@react-three/uikit` (`1.0.78`) `<Container>` billboards driven by `@preact/signals-core` (`1.14.5`) `signal(...)` instances and wrapped in `<Bvh firstHitOnly>`, with zero React `useState` / `setState` mutations inside `useFrame`.
*   **G4 — Canonical 16–18 Right-Shoulder Ante 1 Pack Buildings & Open Desert Beyond**: Place at most `16` shop Booster Pack buildings along the right shoulder (`#1–#4` Normal Big/Boss with `#1` guaranteed `$4` 2-Joker Buffoon, `#5–#10` `+6` Hieroglyph tier, `#11–#16` `+6` Petroglyph tier) plus `0–2` Blind Skip-Tag Pack shrines (`18` max), paired with deterministic parked Kolmo cars (`compileKolmogorovCarBundle` and `loadR2CarBundle`), dynamically consuming `antes[1].packs[0..15]` from `motely-wasm` and transitioning to pure open desert past the final building while left-shoulder billboards continue `-> ∞`.
*   **G5 — Strongly Typed JSON + YAML JAML Across Browser & Headless Node CLI**: Support authoring, validating (`JamlConfigLoader.check` + `Errors.last()`), round-tripping (`toJson` / `toYaml`), and executing JAML filters in both JSON and YAML, typed directly with `JamlFilter` and `JamlClause` from `motely-wasm/jaml`, and expose the exact same engine + JAML pipeline via `npm run jaml -- <analyze|search|check|convert>` (`./scripts/jaml-cli.ts`).
*   **G6 — Vercel Hosting + Live `motely-wasm` `/api/og` & Cloudflare `${seed}:${deck}` Multiplayer (`partysocket`)**: Deploy the Next.js 16 App Router UI and Node.js `/api/og` route (`export const runtime = "nodejs"`, rendering decoded Gold-Stake Ante 1 Boss Blind, Voucher, `$4` Buffoon Pack Jokers, and opening Shop Cards via `motely-wasm@32.3.0`) on Vercel (`vercel deploy`), while connecting concurrent drivers on the same `Seed + Deck` via `partysocket@1.3.0` (`NEXT_PUBLIC_PARTY_HOST`) to a standalone `partyserver@0.5.10` Cloudflare Durable Object (`party/highway-room.ts`, `wrangler.party.jsonc`).

## Non-Goals

*   **Multi-Ante Highway Segments (Antes 2–39)**: V1 models **Ante 1 only** along the infinite `+Z` highway. Multi-ante highway interchanges and Ante 0 side-roads are out of scope for V1.
*   **Balatro Hand-Scoring / Blind Combat Simulation**: The Long Blind inspects PRNG streams, JAML matches, shop/pack items, stickers, and vehicles; it does not simulate poker hand play or chip-threshold blind combat.
*   **Authoritative Server-Side Physics**: Multiplayer presence synchronizes peer poses, active vehicle genes/keys, and driver tags via `partysocket` for social cruising; each client runs local Rapier physics without server-authoritative rigid-body lockstep.
*   **Custom WASM / C# Engine Forks**: V1 consumes the published `motely-wasm@32.3.0`, `jaml-ui@10.0.0`, and `@pinkaphant/kolmo@0.22.0` npm packages without vendored `.tgz` tarballs or C# rebuilds.
*   **Directory Names Ending in `.app` on macOS**: Local workspace checkouts use `TheLongBlind-app` (never `thelongblind.app` as a folder name) so macOS Finder and LaunchServices do not treat the repository directory as an application bundle.

## Open Questions

None (all V1 architecture gates resolved).

## Critical User Journeys (CUJs)

### CUJ 1: Deep-Link Entry from `"Scroll faster...?"` & Ultra-High-Speed Ante 1 Stream Cruising

*   **Given**: A user on `seedfinder.app` or `jackOS` is scrolling horizontally through Ante 1 shop items for seed `F9111111` on `Ghost` deck (at slot `48`) and clicks `"Scroll faster...?"`, opening `https://thelongblind.app/?seed=F9111111&deck=Ghost&slot=48`.
*   **When**: The page loads, spawns the player piloted inside a starter Kolmo vehicle aligned to `+Z` at `slot 48`'s highway coordinate, boots `motely-wasm@32.3.0` inside `motely.worker.ts` at **Gold Stake**, and the player holds `W` + `Shift` to accelerate above 250 km/h while switching the active Ante 1 stream from `shopItems` to `pulls.judgementJokers`.
*   **Then**:
    *   The Web Worker pages 512-slot lookahead chunks via `MotelyJamlyzer.resume` whenever remaining lookahead drops below 256 slots, keeping main-thread frame times smooth with zero WASM hitches.
    *   The 18 pooled left-shoulder `@react-three/uikit` billboards update in place via `@preact/signals-core` `signal.value` assignments, displaying each item's name, category, edition (`Foil`, `Holographic`, `Polychrome`, `Negative`), and Gold-Stake stickers (`Eternal`, `Perishable`, `Rental`) in `m6x11plus` — continuing endlessly (`Slot -> ∞`, including `pseudohash = NaN` lock seeds) even after the right-shoulder pack buildings terminate into open desert past Building `#16` (`#18` with skip-tag packs).
    *   Kolmo's built-in `<Hud />` displays live speed, gear, RPM, and view mode (`[V]`) without triggering React re-renders.

### CUJ 2: Inspecting the 16–18 Right-Shoulder Ante 1 Pack Buildings & Swapping Cars

*   **Given**: The player is driving down the Ante 1 highway for `DESOLATE:Red` past right-shoulder Pack Buildings `#1–#16` (`#1` guaranteed `$4` 2-Joker Buffoon Pack, `#2–#4` Big/Boss shops in green trim, `#5–#10` `+6` Hieroglyph shops in amber trim, `#11–#16` `+6` Petroglyph shops in purple trim, plus `0–2` Blind Skip-Tag Pack shrines), each graded flat (`minShoulder: 18 m`) with 2–5 pack offerings and a parked deterministic `<Vehicle>`.
*   **When**: The player pulls into a building lot, either clicks the pack pedestal / presses `[E]` to open the `jaml-ui@10.0.0` `<Dialog>` (featuring Balatro's bottom-anchored orange `Back` button), walks up to the lot's parked Kolmo car and presses `[F]` to board it, and then continues driving north past Building `#16`/`#18`.
*   **Then**:
    *   Opening the building `<Dialog>` reveals its 2–5 offerings with nearest-neighbor Balatro sprites (`jaml-ui/assets/*.png`), editions, Gold-Stake stickers, tier badge (`Guaranteed 1st` / `Big Blind` / `Boss Shop` / `Hieroglyph` / `Petroglyph` / `Tag Pack`), and vehicle specs (`0xXXXXXXXX` gene, HP, mass).
    *   Boarding the parked vehicle via Kolmo's native pilot link (`[F]`) transfers camera and driving controls immediately to the new vehicle and broadcasts the new `carGene` / `r2Key` to peers in the `DESOLATE:Red` multiplayer room.
    *   Passing the cap milepost sign after the final Ante 1 pack building leaves uninterrupted open desert on the right shoulder while left-shoulder stream billboards continue indefinitely.

### CUJ 3: Dual-Format JAML (`JSON` / `YAML`) Filtering & Live Web Worker Seed Search

*   **Given**: The player presses `[Tab]` to open the `jaml-ui@10.0.0` Analyzer drawer (`<Panel>`, `<Tabs>`, `<TextField>`, `<Select>`, `<Cycle>`, `<Button>`).
*   **When**: The player enters a JAML document in either **YAML** or **JSON** (for example `{ "must": [{ "joker": "Blueprint", "antes": [1] }], "should": [{ "joker": "Brainstorm", "edition": "Polychrome", "antes": [1] }] }`), toggles between JSON and YAML views (`JamlConfigLoader.toYaml` / `toJson`), applies the filter to the current highway, and clicks **Search Matching Seeds**.
*   **Then**:
    *   Invalid syntax or out-of-range clauses (`antes > 39`, unknown enum names, `max < min`) surface exact line-numbered diagnostics from `JamlConfigLoader.check(text)` / `Errors.last()` inside `TextField`'s `error` prop without crashing the worker.
    *   Valid clauses highlight matching left-shoulder billboards and right-shoulder lots with vertical sky beacons and gold `@react-three/uikit` borders via signal updates.
    *   Clicking **Search Matching Seeds** starts a cancellable (`CancellationToken`) `JamlSearchBuilder` sequential/keyword/random search inside `motely.worker.ts`, streaming `MotelyProgress` (`seedsPerMillisecond`, `matchingSeeds`) and scored seed hits into the drawer, where clicking any hit navigates to `/?seed=<HIT>&deck=<DECK>` and joins that seed's highway room.

### CUJ 4: Multiplayer Highway Presence (`partysocket` Keyed by `${seed}:${deck}`) & Live `motely-wasm` Link Sharing

*   **Given**: Two browsers open `https://thelongblind.app/?seed=BLUEPRNT&deck=Ghost` (or a user shares that bare URL in Discord/Slack/iMessage).
*   **When**: Link unfurlers fetch page metadata and `/api/og?seed=BLUEPRNT&deck=Ghost` from Vercel's Node.js runtime, and both browsers connect via `partysocket` (`NEXT_PUBLIC_PARTY_HOST`) to room `BLUEPRNT:Ghost` on Cloudflare Durable Objects.
*   **Then**:
    *   `/api/og` boots (or reuses its warm singleton) `motely-wasm@32.3.0` on Node.js, analyzes `BLUEPRNT` (`Ghost` deck, `Gold` stake) for Ante 1, and returns a CDN-cached `1200×630` PNG card rendering the seed's actual Ante 1 Boss Blind, Voucher, `$4` 2-Joker Buffoon Pack cards, and opening Shop Cards with Gold-Stake stickers.
    *   Both drivers appear on the exact same Ante 1 highway with identical left-shoulder billboards and right-shoulder pack buildings; remote peer vehicles and walking actors damp smoothly via `maath/easing` (`damp3`, `dampQ`) in `useFrame` with variable `delta` and zero React `useState` updates per tick.

### CUJ 5: Headless Terminal Execution via `npm run jaml`

*   **Given**: A developer or power user has `/Users/nate/Documents/GitHub/TheLongBlind-app` installed locally with Node.js `>=24`.
*   **When**: They execute `npm run jaml -- analyze --seed DESOLATE --deck Ghost --stream shopItems --slots 30` or `npm run jaml -- search --filter ./filters/perkeo.jaml.yaml --limit 5 --json` in the terminal.
*   **Then**:
    *   `scripts/jaml-cli.ts` boots the exact same `motely-wasm@32.3.0` module (`./lib/motely-core.ts`) and dual JSON/YAML JAML loader (`./lib/jaml.ts`) used by the browser worker and `/api/og`, runs at `Gold` stake by default, disposes native `IMotelySearch` handles cleanly before exit, and writes deterministic human-readable or `--json` output to `stdout` with exit code `0` (or structured diagnostics to `stderr` with non-zero exit code on invalid JAML).

## Technical Plan (Architecture)

### 1. System Topology & Data Flow

```text
                       ┌──────────────────────────────────────────────────┐
                       │   seedfinder.app / jackOS ("Scroll faster...?")  │
                       └───────────┬──────────────────────────┬───────────┘
     GET /?seed=F9111111&deck=Ghost│                          │ Unfurl /api/og?seed=F9111111&deck=Ghost
                                   ▼                          ▼
┌────────────────────────────────────────────────────────┐  ┌─────────────────────────────────────────┐
│ Browser Client (Vercel Next.js 16 Static/Client Shell) │  │ Vercel Node.js Function (app/api/og)    │
│                                                        │  │ export const runtime = "nodejs"         │
│  ┌────────────────────────────────────┐   postMessage  │  │ • Warm singleton motely-wasm@32.3.0     │
│  │ Main Thread (Zero motely-wasm)     │◄──────────┐    │  │ • Gold Stake Ante 1 Boss, Voucher,      │
│  │ • 2D UI (jaml-ui@10.0.0)           │           │    │  │   $4 Buffoon Pack & First Shop Cards    │
│  │ • Signals (@preact/signals-core)   │           ▼    │  │ • 1200x630 next/og PNG + CDN s-maxage   │
│  │ • 3D (@pinkaphant/kolmo@0.22.0)    │  ┌───────────┐ │  └────────────────────▲────────────────────┘
│  │   <Game skybox="dusk"> (zero <fog>)│  │ WebWorker │ │                       │
│  │   ├─ <Terrain> + <RoadRibbon>      │  │ motely.   │ │        Shared Pure TS Engine Modules
│  │   ├─ <Vehicle> + <Actor> + <Hud /> │  │ worker.ts │◄────────────────────────┤ ./lib/jaml.ts
│  │   ├─ <Bvh firstHitOnly>            │  │ • Gold    │ │                       │ ./lib/motely-core.ts
│  │   │  ├─ Left: 18 uikit Billboards  │  │   Stake   │ │                       ▼
│  │   │  │  (Slot -> ∞)                │  │ • analyze │ │  ┌─────────────────────────────────────────┐
│  │   │  └─ Right: 16–18 Pack Bldgs,   │  │   + resume│ │  │ Headless Node >=24 CLI                  │
│  │   │     then Open Desert (-> ∞)    │  └───────────┘ │  │ ./scripts/jaml-cli.ts (`npm run jaml`)  │
│  │   └─ RemotePeers (damp3 / dampQ)   │                │  │ analyze | search | check | convert      │
│  └──────────────────┬─────────────────┘                │  └─────────────────────────────────────────┘
└─────────────────────┼──────────────────────────────────┘
                      │ WSS via NEXT_PUBLIC_PARTY_HOST (12 Hz binary pose, Room = "${seed}:${deck}")
                      ▼
       ┌────────────────────────────────────────────────┐
       │ Standalone Cloudflare Worker (wrangler.party)  │
       │ party/highway-room.ts (partyserver@0.5.10)     │
       │ HighwayRoom SQLite DO • 1.5 km +Z Filtering    │
       └────────────────────────────────────────────────┘
```

### 2. Upstream Package Contracts & Breaking-Change Mitigations

| Package | Target Version | Verified Contract & Required Mitigation |
| :--- | :--- | :--- |
| `motely-wasm` | `32.3.0` | NativeAOT-LLVM via Bootsharp with embedded base64 `resources.g.mjs` (`9,996,564` bytes raw, `3,263,127` bytes / `3.11 MiB` gzipped). Exports default `bootsharp` (`boot`, `getStatus`, `BootStatus`), `JamlConfigLoader` (`fromJaml`, `check`, `toJson`, `toYaml`), `MotelyJamlyzer` (`analyze`, `resume`, `createRiderDesc`, `defaultShopSlots`, `packCount`), `JamlSearchBuilder`, `MotelyJokers.rarity`, `Errors.last()`, `CancellationToken`, and bit-packed enums (`MotelyItemType`, `MotelyItemTypeCategory`, `MotelyItemEdition`, `MotelyItemSeal`, `MotelyItemEnhancement`, `MotelyBoosterPack`, `MotelyBossBlind`, `MotelyVoucher`, `MotelyTag`, `MotelyDeck`, `MotelyStake`, `MotelyLuck`). Subpath `motely-wasm/jaml` exports generated TypeScript types (`JamlFilter`, `JamlClause`, `MotelyDeckName`, `MotelyStakeName`, etc.), `motely-wasm/jaml/schema.json`, and `motely-wasm/jaml/vocab.json`. Externalized via `serverExternalPackages: ["motely-wasm"]` on Vercel Node.js; isolated in `./lib/motely.worker.ts` in the browser. Requires zero COOP/COEP headers and zero `SharedArrayBuffer`. |
| `jaml-ui` | `10.0.0` | Exports **only** `.` (`Badge`, `Button`, `Cycle`, `Dialog`, `JimboBackground`, `Panel`, `Select`, `Slider`, `Switch`, `Tab`, `TabList`, `TabPanel`, `Tabs`, `TextField`, `Tooltip`, `TooltipProvider`, `cx`, `toneNames`, `useBalatroBackground`), `./tokens`, `./styles.css`, `./tokens.css`, `./tailwind.css`, `./fonts.css`, and `./assets/*`. Declares `"peerDependencies": { "motely-wasm": "^31.1.1" }`; `package.json` **must** set `"overrides": { "motely-wasm": "32.3.0" }` so `npm install` resolves one copy of `motely-wasm@32.3.0` without `ERESOLVE` errors. Root HTML element wears `className="j-app"` and `data-theme="dark"`. |
| `@pinkaphant/kolmo` | `0.22.0` | Exports `<Game>`, `<Actor>`, `<Vehicle>`, `<Prop>`, `<Terrain>`, `<RoadRibbon>`, `<Settlement>`, `<Toolgun>`, `<Hud>`, `<Radar>`, `computeSplineSpawnPose`, `radarRoadFromSpline`, `preserveNearestTextures`, `useWorld`, `readPilotTelemetry`, `usePilotSession`, `/cars` (`compileKolmogorovCarBundle`, `parseKolmogorovGene`, `formatKolmogorovGene`, `encodeCurveLutByte`), `/vault` (`R2_CAR_CATALOG`, `loadR2CarBundle`), and `/vite` (`KOLMO_SINGLETON_DEDUPE`). Requires Node `>=24` for tooling and peers `@khr3/core@^0.2.27`, `@pinkaphant/ecctrl@>=2.0.4-beta.13`, `koota@^0.6.6`, `@dimforge/rapier3d-compat@^0.19.2`, `three@>=0.184.0`. |
| `@react-three/uikit` | `1.0.78` | `<Root>`, `<DefaultProperties>`, `<FontFamilyProvider>`, and `<Icon>` are deprecated in `1.0.78`. World-space panels use `<Container sizeX={...} sizeY={...} pixelSize={...}>` inside a positioned Three.js `<group>`, `useTTF('/fonts/m6x11plus.ttf')` on `fontFamilies`, and `@preact/signals-core` `Signal<T>` props/children. `@pmndrs/uikit@1.0.78` is listed as a direct dependency so strict bundlers resolve shared types cleanly. |
| `partysocket` / `partyserver` | `1.3.0` / `0.5.10` | `PartySocket` connects to `HighwayRoom extends Server` (SQLite-backed Cloudflare Durable Object via `new_sqlite_classes: ["HighwayRoom"]`) routed deterministically by room name `${seed}:${deck}`. |

### 3. Infinite Straight `+Z` Ante 1 Coordinate System & Highway Streaming

*   **Closed-Form Straight Highway Spline (`./lib/highway.ts`)**:
    *   Centerline `highwayCenterAtZ(z): [0, highwayElevationAtZ(z), z]` keeps `X = 0` straight along `+Z` (`z ∈ [0, +∞)`) with gentle long-wavelength vertical desert crests (`wavelength >= 600 m`, `maxSlope <= 0.08`) so high-speed vehicles at 300+ km/h remain planted while preserving horizon sightlines to upcoming JAML sky beacons without scene `<fog>`.
    *   Road half-width `HIGHWAY_HALF_WIDTH = 6.0 m` (`12.0 m` two-lane asphalt ribbon via Kolmo `<RoadRibbon road={corridorRoad} />`).
    *   Terrain sectors are `CHUNK_SIZE = 288 m` (`CHUNK_SEGMENTS = 96`), graded flat across `minShoulder: 18 m` (`verge: 10 m`) via `@khr3/roads` `makeTerrain` and sampled into Rapier column-major `Float32Array` tiles cached in `HighwayChunkCache(9)` (3×3 grid around `(0, currentSectorZ)`).
*   **Deterministic Spatial Cadence Along `+Z`**:
    *   **Left-Shoulder Infinite Stream Billboards (`X = -10.5 m`, angled `+18°` toward oncoming driver, `Slot 1 -> ∞`)**: Spaced every `BILLBOARD_SPACING_M = 32 m` starting at `BILLBOARD_START_Z = 32 m` (`9` billboards per `288 m` sector). Slot `i` (`0`-indexed, displayed as `Billboard #${i + 1}`) sits at `z_slot(i) = 32 + i * 32` for all `i ∈ [0, +∞)`. Deep-linking with `?slot=k` spawns the player's car at `z = Math.max(8, z_slot(k) - 24)` so slot `k` is directly ahead through the windshield.
    *   **Right-Shoulder Finite 16–18 Ante 1 Pack Buildings & Open Desert Beyond (`X = +14.5 m`, facing `-X` toward road)**: Spaced every `LOT_SPACING_M = 96 m` starting at `LOT_START_Z = 64 m` (`3` buildings per `288 m` sector). Building `j` (`0`-indexed, displayed as `Shop #${j + 1}`) sits at `z_lot(j) = 64 + j * 96` strictly for `j < totalPackBuildings` (`16` shop pack buildings + `0..2` Blind Skip-Tag Pack shrines = `16..18` buildings total, ending at `z <= 1,792 m`):
        *   `j = 0` (`Shop #1` — Green Trim, `"Guaranteed 1st"`): Ante 1's guaranteed `$4` 2-Joker Buffoon Pack (`antes[1].packs[0]`) + 1 deterministic parked `<Vehicle>`.
        *   `j ∈ {1, 2, 3}` (`Shops #2–#4` — Green Trim, `"Big Blind #2"`, `"Boss Shop #1–#2"`): Normal Ante 1 shop Booster Packs (`antes[1].packs[1..3]`, 2–5 cards each) + 1 deterministic parked `<Vehicle>` per building.
        *   `j ∈ {4..9}` (`Shops #5–#10` — Amber Trim, `"Hieroglyph S1..Boss2"`): The `+6` Ante 1 (`shop_pack1`) Booster Packs unlocked by redeeming `Hieroglyph` (`-1` Ante -> `Ante 0` -> back into `Ante 1` across Small, Big, and Boss shops) + 1 deterministic parked `<Vehicle>` per building.
        *   `j ∈ {10..15}` (`Shops #11–#16` — Purple Trim, `"Petroglyph S1..Boss2 (Cap)"`): The `+6` Ante 1 Booster Packs unlocked by redeeming `Petroglyph` (`-1` Ante a second time) + 1 deterministic parked `<Vehicle>` per building.
        *   `j ∈ {16, 17}` (Optional Cyan Trim, `"Small/Big Blind Skip-Tag Pack"`): Mounted only when Ante 1's `smallBlindTag` or `bigBlindTag` is a pack-granting tag (`CharmTag`, `EtherealTag`, `BuffoonTag`, `StandardTag`, `MeteorTag`).
        *   **Cap Milepost & Open Desert (`z > z_lot(totalPackBuildings - 1)`)**: A single roadside marker sign at `z_lot(totalPackBuildings) - 32` reads `"— ANTE 1 PACK CAP REACHED • LEFT BILLBOARDS CONTINUE -> ∞ —"`. Beyond that `Z` coordinate, zero buildings or fake pack lots spawn on the right shoulder — only open desert terrain stretching `-> ∞`.
*   **Vehicle & Wheel Orientation Gate**: Every starter, R2 vault, and procedural `compileKolmogorovCarBundle` vehicle mounted on the highway satisfies SI metres (`1.0 = 1 m`), `+Y` up, `+Z` forward, root `scale = [1, 1, 1]`, and `Wheel_*` axle bores aligned to local `+X` so `<ShapeCastWheel>` (`rotation.x += wheelAngVel * dt`) rolls forward cleanly without sideways chassis or paddle-wheel tumbling.

### 4. Stateful Jamlyzer Paging, Dynamic 16-Pack Adapter, Gold Stake & Item Decoding

*   **Gold Stake Invariant**:
    *   Every `MotelyJamlyzer.analyze` and `MotelyJamlyzer.resume` call in `./lib/motely-core.ts` constructs its baseline timeline `JamlConfig` with `stake: "Gold"` (`{ seeds: [seed], deck, stake: "Gold" }`). Because Balatro uses separate sub-streams for edition/joker selection versus stake stickers (`eternalPerishable`, `rental`), running at Gold Stake yields the exact same cards and booster packs as White–Orange Stake while populating `item.isEternal`, `item.isPerishable`, and `item.isRental` on every Joker.
    *   **Filter Decoupling Guard**: `MotelyJamlyzer.analyze` scopes its `antes` array to the maximum ante referenced in `must`/`should`/`mustNot`. Therefore, `./lib/motely-core.ts` **separates** (a) the unconstrained Ante 1 stream-paging config (`{ seeds: [seed], deck, stake: "Gold" }`) used for `analyze` / `resume` cursor advancement from (b) the user's `JamlFilter` config used for `JamlConfigLoader.check`, clause matching, and `JamlSearchBuilder`.
*   **Dynamic `antes[1].packs` Adapter (`motely-wasm@32.3.0` Reality & Forward Compatibility)**:
    *   Verified empirically against `motely-wasm@32.3.0`: `MotelyJamlyzer.packCount(1)` currently returns `4` (`antes[1].packs.length === 4` and `antes[0].packs.length === 6`), even when `$with` includes `MotelyVoucher.Hieroglyph` and `MotelyVoucher.Petroglyph`.
    *   `buildAnte1PackBuildings(seedResult)` reads `const livePacks = ante1.packs.slice(0, 16)` **dynamically** rather than hardcoding length `4`:
        *   For every index `j < livePacks.length` (`0..3` in `32.3.0`; `0..15` automatically once `motely-wasm` bumps `PackCount(1)` to `16`), Building `j + 1` renders the live decoded `MotelyJamlyzerPack` (`2–5` cards).
        *   When `livePacks.length < 16` (in `32.3.0`), Buildings `#5–#10` (`Hieroglyph` tier) optionally preview `antes[0].packs[0..5]` (explicitly badged `ANTE 0 HIEROGLYPH PACK • PENDING shop_pack1[4..9]`) and Buildings `#11–#16` (`Petroglyph` tier) render structured Hieroglyph/Petroglyph vault bays (`PENDING MOTELY shop_pack1[10..15]`) alongside their live driveable Kolmo cars — lighting up all 16 buildings automatically with zero UI or schema edits as soon as `motely-wasm` emits 16 Ante 1 packs.
*   **Constant-Time Window Paging (`MotelyJamlyzer.resume`) & `pseudohash = NaN` Seeds**:
    *   Page size: `PAGE_SLOTS = 512` (`eventRolls = 512`, `shopSlots = 512`).
    *   Worker holds `{ seed, deck, withKey, nextPageIndex, streamStates: MotelyJamlyzerStreamStates }` in memory.
    *   Page `0` calls `MotelyJamlyzer.analyze(baseConfig, 512, 512, motelyWith)`; Page `p >= 1` calls `MotelyJamlyzer.resume(baseConfig, streamStates, 512, 512, motelyWith)` and replaces `streamStates` with the returned cursor (faithfully preserving degenerate Balatro PRNG states such as `pseudohash = NaN` deterministic card loops down the infinite left-shoulder billboard line).
    *   Prefetch trigger: when `loadedSlotCount - currentCameraSlot < 256` (`8,192 m` ahead), `./lib/motely-client.ts` requests the next page asynchronously (single-flight guarded). At `360 km/h` (`100 m/s` = `3.125 slots/s`), `256` slots represents **81 seconds of lookahead**, while one `resume(512)` call completes in `< 5 ms` inside the worker.
*   **Self-Contained Enum & Sprite Decoder (`./lib/motely-core.ts` + `./lib/sprites.ts`)**:
    *   Because `jaml-ui@10.0.0` no longer exports `jaml-ui/motely` or `jaml-ui/sprites`, `./lib/motely-core.ts` decodes `MotelyItem` directly against `motely-wasm@32.3.0`'s runtime enums (`MotelyItemType[item.type]`, `MotelyItemTypeCategory[item.typeCategory]`, `MotelyItemEdition[item.edition]`, `MotelyItemSeal[item.seal]`, `MotelyItemEnhancement[item.enhancement]`, `MotelyJokers.rarity(item.type)`), applying the 65 Balatro display-name overrides (`EightBall` -> `"8 Ball"`, `OopsAll6s` -> `"Oops! All 6s"`, playing cards, etc.).
    *   `./lib/sprites.ts` maps canonical `MotelyItemType`, `MotelyVoucher`, `MotelyTag`, `MotelyBossBlind`, and `MotelyBoosterPack` enum keys to `{ sheetUrl, columns, rows, col, row }` UV coordinates over `jaml-ui/assets/{Jokers,Tarots,8BitDeck,Enhancers,Editions,stickers,BlindChips,Vouchers,tags,Boosters,balatro-stake-chips}.png` rendered with `THREE.NearestFilter` in 3D and `image-rendering: pixelated` in 2D.

### 5. Pooled `@react-three/uikit` Signal Billboards & Frame-Loop Discipline

*   **Zero Mount/Unmount Churn**:
    *   `BillboardStream.tsx` mounts a static array of `POOL_SIZE = 18` billboard slots (`576 m` span: `3` behind `-96 m` to `15` ahead `+480 m`).
    *   Each slot `k ∈ [0..17]` owns a `<group ref={groupRefs[k]}>` and a `BillboardSignalSlot` record of `@preact/signals-core` `signal(...)` instances: `headerSig`, `titleSig`, `metaSig`, `stickerSig`, `borderColorSig`, `surfaceColorSig`, `beaconScaleYSig`, and `visibleSig`.
    *   Inside `useFrame((_, rawDelta)`:
        1. Clamp `dt = Math.min(Math.max(rawDelta, 0), 0.1)`.
        2. Read camera/pilot `z` from `state.camera.position.z` / `readPilotTelemetry(world)` — **zero React `useState` / `setState`**.
        3. Compute `baseSlot = Math.max(0, Math.floor((z - 96) / 32))`.
        4. For each `k ∈ [0..17]`, compute `targetSlot = baseSlot + k`. Only when `assignedSlots[k] !== targetSlot` or `dataEpochRef.current !== renderedEpochs[k]`, reposition `groupRefs[k].position.set(-10.5, roadY, 32 + targetSlot * 32)` and assign the new strings/colors into `slotSignals[k].*.value`.
    *   Every interactive 3D subtree (`BillboardStream` + `BoosterLots`) sits inside `<Bvh firstHitOnly>` from `@react-three/drei`. Clicking a billboard `<Container>` reads `assignedSlots[k]` from the ref and opens the 2D `jaml-ui@10.0.0` `<Dialog>` via an event callback outside `useFrame`.

### 6. Dual-Format Typed JAML Pipeline (`./lib/jaml.ts`)

*   Accepts arbitrary UTF-8 input as either **JSON** or **YAML** (since YAML 1.2 is a superset of JSON and `JamlConfigLoader.check` / `fromJaml` / `toJson` / `toYaml` accept both).
*   **Scientific-Notation Seed Guard**: Before serializing programmatic `JamlFilter` objects or user seed inputs (`"99E99"`, `"12345678"`), `./lib/jaml.ts` enforces string typing and quotes seeds so YAML/JSON parsing never coerces seeds like `99E99` into `9.9e+100`.
*   **Error Recovery**: Wraps every `JamlConfigLoader` and `JamlSearchBuilder` call in a helper that calls `JamlConfigLoader.check(source)` up front and reads `Errors.last()` on any thrown NativeAOT exception, returning structured `{ ok: false, message, line }` diagnostics.
*   **Vocabulary Autocomplete & Quick Clauses**: Imports `motely-wasm/jaml/vocab.json` to drive typed stream/joker/voucher/edition/sticker selectors in the `jaml-ui@10.0.0` Analyzer panel without hardcoded string lists.

### 7. Multiplayer Highway Room (`partysocket` + `partyserver` Durable Object)

*   **Deterministic Coordination Atom**: One `HighwayRoom` SQLite Durable Object instance per normalized `${seed}:${deck}` (`idFromName` / `routePartykitRequest` on `/parties/highway/${encodeURIComponent(`${seed}:${deck}`)}`).
*   **Wire Protocol (`./lib/multiplayer-protocol.ts`)**:
    *   **JSON Control Messages** (low frequency — join, leave, vehicle change, JAML beacon ping):
        *   `{ type: "hello", peerId, handle, character: "blueprint" | "brainstorm", carKeyOrGene: string }`
        *   `{ type: "peers", peers: PeerMeta[] }` / `{ type: "peer_join", peer: PeerMeta }` / `{ type: "peer_leave", peerId }`
        *   `{ type: "ping_slot", peerId, slotIndex: number, label: string }` (lets a driver ping a specific shop slot / pack lot on the shared highway for peers in the same seed+deck room).
    *   **Binary Pose Packets (`ArrayBuffer`, 40 bytes, 12 Hz while moving, 1 Hz idle)**:
        *   `Uint8[0]` = `0x01` (pose opcode), `Uint8[1]` = flags (`bit 0`: driving vs on-foot), `Uint16[1]` = numeric peer slot `0..65535`, `Float32[1..3]` = `(x, y, z)`, `Float32[4..7]` = `(qx, qy, qz, qw)`, `Float32[8]` = `speedKmh`, `Uint32[9]` = `carGeneUint32`.
*   **1D `+Z` Spatial Interest Filtering**: Inside `HighwayRoom`, each connection tracks its latest `lastZ: number`. Pose broadcasts only forward to peers where `Math.abs(recipient.lastZ - sender.lastZ) <= 1500` (and cap at the 24 closest peers), keeping client bandwidth bounded even if hundreds of `seedfinder.app` users click `"Scroll faster...?"` on the same daily seed simultaneously.
*   **Client Interpolation**: `RemotePeers.tsx` stores latest network targets in a plain `Map<number, PeerPoseTarget>` ref (never React state) and steps Three.js `Group` transforms in `useFrame` via `damp3(group.position, target.pos, 0.12, dt)` and `dampQ(group.quaternion, target.quat, 0.12, dt)`.

### 8. Live Gold-Stake `/api/og` Card on Vercel Node.js Runtime

*   **Runtime & Singleton Reuse**: `app/api/og/route.tsx` sets `export const runtime = "nodejs"` on Vercel and imports `./lib/motely-core.ts` (with `serverExternalPackages: ["motely-wasm"]` in `next.config.mjs` so Next.js loads `node_modules/motely-wasm` directly in Node without bundling the `9,996,564`-byte `resources.g.mjs`). On cold start, `await ensureMotelyBooted()` initializes NativeAOT in `~95 ms`; warm Vercel Fluid Compute invocations reuse the booted module in `< 3 ms`.
*   **Decoded Ante 1 Payload**: Calls `MotelyJamlyzer.analyze` (`eventRolls: 1, shopSlots: 6`) at `stake: "Gold"` for the normalized `(seed, deck)` query pair, decoding the exact Ante 1 **Boss Blind**, **Voucher**, **`$4` Guaranteed 2-Joker Buffoon Pack** (`antes[1].packs[0].items`), and **first 4–6 Shop Cards** (`antes[1].shopItems`) complete with Edition and Eternal/Perishable/Rental sticker badges.
*   **Rendering & Edge Caching**: Composes a `1200×630` `next/og` `ImageResponse` with `m6x11plus.ttf` typography and cropped Balatro sprite data URIs from `jaml-ui/assets/*.png`, returning `Cache-Control: public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400` so repeated unfurls for the same `seed + deck` are served directly from Vercel's edge cache.

## Alternatives Considered

### Alternative A: Incremental Upgrade Inside `/Users/nate/Documents/GitHub/motely-mmo-prng`

*   **Pros**: Preserves git commit history and existing static assets (`public/models/*.glb`, `public/sounds/*.wav`, `public/fonts/*.ttf`) in place without copying them.
*   **Cons**: Nearly every file in `motely-mmo-prng` imports removed `jaml-ui@^9.1.0` symbols (`JimboModal`, `JamlGameCard`, `Jamlyzer`, `jaml-ui/motely`, `jaml-ui/jimbo.css`), removed `@pinkaphant/kolmo@^0.4.5` symbols (`kolmoTelemetry`, `useActiveKolmoWorld`, `retro`, `fogExp2`), and main-thread fixed-size `motely-wasm` calls. Patching file-by-file leaves dead shims and legacy state couplings.
*   **Reason for Rejection**: Rejected by author: clean-slate repository `/Users/nate/Documents/GitHub/TheLongBlind-app` avoids carrying forward legacy `0.4.5` / `9.1.0` workarounds while copying over only verified static assets (`.glb` models, `.ttf` fonts, `.wav` samples).

### Alternative B: Running `motely-wasm@32.3.0` on the Browser Main Thread

*   **Pros**: Avoids `postMessage` worker RPC serialization between the UI thread and WASM runtime.
*   **Cons**: `resources.g.mjs` is 9.99 MB of embedded base64 WASM and .NET assemblies; main-thread parsing, compilation, `MotelyJamlyzer.resume` paging, and `JamlSearchBuilder` batches compete directly with the 60/120 Hz R3F + Rapier physics loop, causing dropped frames while driving at high speed.
*   **Reason for Rejection**: Rejected by technical evaluation: isolating `motely-wasm` inside `./lib/motely.worker.ts` removes 9.99 MB from the initial main-thread JS bundle and guarantees non-blocking frame pacing during both high-speed highway paging and multi-second seed searches.

### Alternative C: Rendering Left-Shoulder Billboards with Drei `<Html>` DOM Portals + `jaml-ui`

*   **Pros**: Would allow mounting 2D HTML `jaml-ui@10.0.0` DOM components directly onto 3D billboard coordinates.
*   **Cons**: Drei `<Html transform>` projects CSS3D/DOM overlays per frame on the main thread, fails depth-buffer occlusion against vehicles and terrain without expensive raycast occlusion checks, triggers browser layout thrashing at 200+ km/h, and cannot batch glyphs inside WebGL.
*   **Reason for Rejection**: Rejected by author: 3D billboards must use `@react-three/uikit` (`<Container>`, `<Text>`, `<Image>`) bound to `@preact/signals-core` signals inside `<Bvh firstHitOnly>`, reserving `jaml-ui@10.0.0` for 2D HUD panels and modal dialogs.

### Alternative D: Custom JS YAML/Regex JAML Parser Instead of `JamlConfigLoader` + `motely-wasm/jaml`

*   **Pros**: Could validate simple key-value filters before `motely-wasm` finishes booting.
*   **Cons**: Drifts from Motely's actual YamlDotNet static schema (40+ clause types, `with:` blocks, `sources:` overrides, `and`/`or` nesting, YAML number spellings), leading to filters that highlight differently in JS than in C# `JamlSearchBuilder`.
*   **Reason for Rejection**: Rejected by technical evaluation: `motely-wasm@32.3.0` boots in ~95 ms in worker/Node and ships `JamlConfigLoader.{check, fromJaml, toJson, toYaml}`, `motely-wasm/jaml` types, and `motely-wasm/jaml/vocab.json` generated directly from the C# filter loader.

### Alternative E: Hosting Next.js & `/api/og` on Cloudflare Workers (`@opennextjs/cloudflare`)

*   **Pros**: Would place the Next.js frontend and the `HighwayRoom` Durable Object under a single cloud provider.
*   **Cons**: `motely-wasm@32.3.0` embeds `9,996,564` bytes raw (`3,263,127` bytes / `3.11 MiB` gzipped) in `resources.g.mjs` and compiles WASM from runtime-decoded base64 via `WebAssembly.instantiate(Uint8Array)`, which Cloudflare `workerd` blocks with `Wasm code generation disallowed by embedder` (while also exceeding Cloudflare's 3 MB Free-tier compressed Worker limit and adding `@opennextjs/cloudflare` wrapper complexity).
*   **Reason for Rejection**: Rejected by author: deploying Next.js 16 + Node.js `/api/og` to Vercel runs live `motely-wasm@32.3.0` OG image decoding natively on Node.js without `workerd` WASM codegen restrictions, while Cloudflare Workers hosts only the small, WASM-free `partyserver` Durable Object (`party/highway-room.ts`).

--------------------------------------------------------------------------------

## Non-Functional Requirements

*   **Performance & Frame-Time Budget**:
    *   Zero `useState` / `setState` calls inside any R3F `useFrame` callback.
    *   Left-shoulder billboard pool fixed at `18` `<Container>` instances; terrain heightfield LRU cache capped at `9` `Float32Array` chunks (`96 × 96` samples each).
    *   Web Worker Jamlyzer paging maintains `>= 256` slots (`8,192 m`) of lookahead ahead of the camera; each `MotelyJamlyzer.resume(..., 512, 512)` page executes in `< 10 ms` off-thread regardless of cumulative `shopOffset`.
*   **WASM Memory & Search Handle Lifecycle**:
    *   Every `IMotelySearch` started via `JamlSearchBuilder.createSettings(config)...start(token)` holds pinned NativeAOT buffers until `.dispose()` is called. Both `motely.worker.ts` (on new search, cancel, or `beforeunload`) and `scripts/jaml-cli.ts` (in a `try / finally` block) **must** call `search.dispose()` deterministically.
*   **Bundle Isolation, Asset Size & Observability Compliance**:
    *   In the browser build, `motely-wasm` must never be imported on the main thread — only inside `./lib/motely.worker.ts`. On the server, `motely-wasm` is externalized via `serverExternalPackages: ["motely-wasm"]` and imported strictly by `app/api/og/route.tsx` (`runtime = "nodejs"` on Vercel) with edge caching (`s-maxage=604800, stale-while-revalidate=86400`).
    *   Static `.glb` models committed in `public/models/` must stay `<= 2 MB` each (`BalatroSupercar.glb` `698 KB`, `BlueprintJoker-compressed.glb` `1.8 MB`, `BrainstormJoker-compressed.glb` `1.4 MB` — never raw `> 2 MB` unsimplified exports) and pass SI bounds + `+Y` up / `+Z` forward / `+X` wheel-spin verification; additional vehicles stream on demand from `@pinkaphant/kolmo/vault` (`khr3.optimuspi.workers.dev`) with procedural fallback.
    *   `wrangler.party.jsonc` sets a current `compatibility_date` (`"2026-12-05"`), stays completely free of `motely-wasm` / Next.js dependencies, and enables both `observability.enabled: true` and `observability.traces.enabled: true`.
*   **Security & Multiplayer Input Validation**:
    *   `HighwayRoom` validates incoming room names (`^[A-Z0-9]{1,8}:[A-Za-z]{3,12}$`), caps binary pose packet size at `64` bytes, rate-limits messages per socket (`<= 25 msg/s`), validates finite `Float32` coordinates (`Number.isFinite`), and sanitizes player display handles (`<= 16` printable ASCII chars).

--------------------------------------------------------------------------------

### Additional Resources

*   Canonical Ante 1 Highway 16-pack + infinite left-billboard specification: `/Users/nate/.gemini/antigravity/brain/44960b86-e6d0-437b-9166-77116619187e/ante1_highway.html`
*   Historical prototype audited (read-only): `/Users/nate/Documents/GitHub/motely-mmo-prng`
*   `@pinkaphant/kolmo@0.22.0` `longline` & `road` reference templates (`HighwayChunkCache`, `<Game>`, `<Terrain>`, `<RoadRibbon>`, `<Hud>`)
*   `motely-wasm@32.3.0` (`README.md`, `bin/motely-wasm/generated/modules/index.g.d.mts`, `jaml/index.d.ts`, `jaml/vocab.json`)
*   `jaml-ui@10.0.0` (`AGENTS.md`, `llms.txt`, `dist/index.d.ts`, `dist/tokens.d.ts`)
*   `@react-three/uikit@1.0.78` (`skills/react-three-uikit/SKILL.md`)

### Future Improvements

*   **Upstream `motely-wasm` `PackCount(1) = 16` Activation**: Once `motely-wasm` extends `MotelyJamlyzer` to emit all 16 Ante 1 `shop_pack1` entries (`4` normal + `6` Hieroglyph + `6` Petroglyph), Buildings `#5–#16` automatically populate from `antes[1].packs[4..15]` via the dynamic pack adapter with zero frontend code changes.
*   **Swappable `<ShapeCastWheel>` Visual Wheel Library (Wooden ABC Block Gag Wheels)**: Decouple smooth cylindrical `<ShapeCastWheel>` suspension physics from instanced visual wheel meshes so drivers can mount gag wheels such as solid beechwood `A/B/C` nursery-block cubes (`side = 2 * radius`, spinning around local `+X`) alongside 12-gon and R2 alloy rims.
*   **Floating-Origin Rebase Beyond `Z > 100 km` & Multi-Ante Interchanges**: Add floating-origin `Z` sector rebasing for ultra-long `> 100 km` runs (preventing `Float32` vertex jitter) and highway exit ramps onto Antes 0 and 2–39.
*   **WebMCP Studio & Replay Export**: Expose live highway teleport, JAML filter injection, and `.glb` replay capture (`@pinkaphant/kolmo/replay`) over `navigator.modelContext` (`<Game webMcp />`).

--------------------------------------------------------------------------------

## Detailed Implementation Plan

All files below are created or modified inside **`/Users/nate/Documents/GitHub/TheLongBlind-app`**. Zero implementation code is included here; each entry specifies exact module responsibilities, types, and function/CLI contracts. Static `.glb`, `.ttf`, `.wav`, and icon assets are copied unchanged from `/Users/nate/Documents/GitHub/motely-mmo-prng/public/` without modifying `motely-mmo-prng`.

### Target Files to Create/Modify

#### 1. [`./package.json`](./package.json) (Create)

*   **Type / Scope**: Package Manifest & Scripts (`type: "module"`, `engines: { "node": ">=24" }`)
*   **Proposed Changes**:
    *   Declare runtime dependencies: `jaml-ui@^10.0.0`, `motely-wasm@^32.3.0`, `@pinkaphant/kolmo@^0.22.0`, `@khr3/core@^0.2.27`, `@khr3/roads@^0.1.3`, `@pinkaphant/ecctrl@2.0.4-beta.13`, `@dimforge/rapier3d-compat@0.19.2`, `@react-three/fiber@9.6.1`, `@react-three/drei@10.7.7`, `@react-three/rapier@2.2.0`, `@react-three/uikit@1.0.78`, `@pmndrs/uikit@1.0.78`, `@preact/signals-core@^1.14.5`, `koota@^0.6.6`, `maath@^0.10.8`, `three@0.184.0`, `partysocket@^1.3.0`, `partyserver@^0.5.10`, `next@16.4.2`, `react@19.2.8`, `react-dom@19.2.8`, `zustand@^5.0.14` (zero `@opennextjs/cloudflare` dependency).
    *   Declare `devDependencies`: `typescript@^5.8.3`, `tsx@^4.23.15`, `tailwindcss@^4.3.3`, `@tailwindcss/postcss@^4.3.3`, `wrangler@^4.151.3`, `@cloudflare/workers-types@^4.20260424.1`, `@types/node@^22.15.0`, `@types/react@^19.2.16`, `@types/react-dom@^19.2.3`, `@types/three@0.184.0`.
    *   Add `"overrides"` pinning `"motely-wasm": "^32.3.0"`, `"@dimforge/rapier3d-compat": "0.19.2"`, `"@pinkaphant/ecctrl": "2.0.4-beta.13"`, and `"three": "0.184.0"` to resolve `jaml-ui@10.0.0`'s `^31.1.1` peer range and keep Three/Rapier singletons deduplicated.
    *   Define scripts: `"dev"`, `"dev:web": "next dev --turbopack -H 127.0.0.1 -p 3141"`, `"dev:party": "wrangler dev -c wrangler.party.jsonc --port 8787"`, `"typecheck": "tsc --noEmit"`, `"build": "next build"`, `"start": "next start"`, `"jaml": "node --import tsx ./scripts/jaml-cli.ts"`, `"deploy:party": "wrangler deploy -c wrangler.party.jsonc"`, `"cf-typegen": "wrangler types -c wrangler.party.jsonc party/env.d.ts"`.

#### 2. [`./tsconfig.json`](./tsconfig.json), [`./postcss.config.mjs`](./postcss.config.mjs), and [`./next.config.mjs`](./next.config.mjs) (Create)

*   **Type / Scope**: TypeScript (`strict: true`), Tailwind v4 PostCSS & Next.js 16 Build/Singleton Configuration
*   **Proposed Changes**:
    *   Configure `tsconfig.json` with `"strict": true`, `"target": "ES2022"`, `"module": "esnext"`, `"moduleResolution": "bundler"`, `lib: ["dom", "dom.iterable", "esnext", "webworker"]`, and `@/*` path alias (excluding `party/` from DOM worker globals or checking `party/` against `@cloudflare/workers-types`).
    *   Configure `next.config.mjs` to:
        1. Inject `NEXT_PUBLIC_MOTELY_WASM` and `NEXT_PUBLIC_JAML_UI` versions read from installed `package.json` manifests.
        2. Set `serverExternalPackages: ["motely-wasm"]` so Vercel's Node.js runtime (`app/api/og/route.tsx`) loads `motely-wasm` directly from `node_modules` without bundling `resources.g.mjs`.
        3. Set `transpilePackages` for `@pinkaphant/kolmo`, `@pinkaphant/ecctrl`, `@khr3/core`, `@khr3/roads`, `@khr3/c12`, `@khr3/body`, `@khr3/launchers`, `@react-three/fiber`, `@react-three/drei`, `@react-three/rapier`, `@react-three/uikit`, `@pmndrs/uikit`, and `jaml-ui`.
        4. Configure singleton module aliases (`turbopack.resolveAlias` and `webpack.resolve.alias` pointing to root `./node_modules/<pkg>`) for `three`, `@dimforge/rapier3d-compat`, `@pinkaphant/ecctrl`, `koota`, `@preact/signals-core`, `@react-three/fiber`, `@react-three/uikit`, `@pmndrs/uikit`, `react`, and `react-dom` (mirroring `KOLMO_SINGLETON_DEDUPE` from `@pinkaphant/kolmo@0.22.0/vite`), and serve `application/wasm` headers.

#### 3. [`./wrangler.party.jsonc`](./wrangler.party.jsonc) (Create)

*   **Type / Scope**: Standalone Cloudflare Worker & SQLite Durable Object Configuration (`HighwayRoom`)
*   **Proposed Changes**:
    *   Configures only the lightweight `the-long-blind-party` Worker (`main: "party/highway-room.ts"`, `compatibility_date: "2026-12-05"`, `durable_objects.bindings: [{ name: "HighwayRoom", class_name: "HighwayRoom" }]`, `migrations: [{ tag: "v1", new_sqlite_classes: ["HighwayRoom"] }]`, `observability: { enabled: true, traces: { enabled: true } }`). Zero root web `wrangler.jsonc` and zero `open-next.config.ts`.

#### 4. [`./README.md`](./README.md) (Modify)

*   **Type / Scope**: Repository Documentation
*   **Proposed Changes**: Document quickstart commands (`npm install`, `npm run dev`, `npm run jaml -- ...`, `npm run typecheck`, `npm run build`, `vercel deploy`, `npm run deploy:party`), `NEXT_PUBLIC_PARTY_HOST` setup, URL query parameters (`?seed=&deck=&slot=&stream=`), JAML JSON/YAML CLI usage, and the macOS `TheLongBlind-app` folder-naming rule.

#### 5. [`./public/`](./public) Static Assets, [`./public/sw.js`](./public/sw.js), and [`./public/manifest.webmanifest`](./public/manifest.webmanifest) (Create)

*   **Type / Scope**: Static 3D Models, Fonts, Audio Samples & Offline Service Worker
*   **Proposed Changes**:
    *   Copy only the compressed, SI-gated `.glb` models (`models/BalatroSupercar.glb` `698 KB`, `models/BlueprintJoker-compressed.glb` `1.8 MB`, `models/BrainstormJoker-compressed.glb` `1.4 MB` — omitting uncompressed `> 2 MB` duplicates), `fonts/m6x11.ttf`, `fonts/m6x11plus.ttf`, `sounds/{booster,brake,card_flip,door,engine}.wav`, `icons/icon-{192,512}.png`, and `favicon.ico` from `/Users/nate/Documents/GitHub/motely-mmo-prng/public/`.
    *   Write `public/sw.js` (`CACHE = "long-blind-v3"`) caching static `.js`, `.css`, `.glb`, `.ttf`, `.png`, and worker chunks while **bypassing** WebSocket upgrades and `/api/og` dynamic image requests.

#### 6. [`./lib/jaml.ts`](./lib/jaml.ts) (Create)

*   **Type / Scope**: Pure Isomorphic TypeScript Module (Browser Worker + Main Thread + Node CLI)
*   **Proposed Changes**:
    *   Re-export `JamlFilter`, `JamlClause`, `MotelyDeckName`, `MotelyStakeName`, `MotelyJokerName`, `MotelyVoucherName`, `MotelyItemEditionName`, `MotelyJokerStickerName`, and `MotelyBoosterPackName` from `motely-wasm/jaml`, plus typed accessors over `motely-wasm/jaml/vocab.json`.
    *   Define `JamlFormat = "yaml" | "json"`, `JamlDiagnostic = { readonly ok: false; readonly message: string; readonly line: number | null }`, and `ParsedJamlDocument = { readonly ok: true; readonly format: JamlFormat; readonly filter: JamlFilter; readonly normalizedJson: string; readonly normalizedYaml: string }`.
    *   Expose `normalizeSeed(raw: string): string` (1–8 uppercase alphanumeric ASCII chars, preserving string representation for numeric/scientific seeds like `"99E99"`), `normalizeDeck(raw?: string | null): MotelyDeckName`, `validateAndNormalizeJaml(input: string): ParsedJamlDocument | JamlDiagnostic` (using `JamlConfigLoader.check`, `toJson`, `toYaml`, and `Errors.last()`), and `convertJamlFormat(input: string, target: JamlFormat): string`.

#### 7. [`./lib/motely-core.ts`](./lib/motely-core.ts) (Create)

*   **Type / Scope**: Pure Isomorphic TypeScript Engine Module (Browser Web Worker + Vercel Node.js `/api/og` + Node CLI; never imported on Browser Main Thread)
*   **Proposed Changes**:
    *   Manage idempotent single-flight `ensureMotelyBooted(): Promise<void>` over `bootsharp.boot()` / `bootsharp.getStatus()`.
    *   Define `Ante1StreamId` union covering `"shopItems"` | `"shopStreams.shopJokers"` | `"shopStreams.commonShopJokers"` | `"shopStreams.uncommonShopJokers"` | `"shopStreams.rareShopJokers"` | `"shopStreams.shopTarots"` | `"shopStreams.shopPlanets"` | `"shopStreams.shopSpectrals"` | `"pulls.judgementJokers"` | `"pulls.wraithJokers"` | `"pulls.emperorTarots"` | `"pulls.purpleSealTarots"` | `"pulls.sixthSenseSpectrals"` | `"pulls.seanceSpectrals"` | `"pulls.riffRaffJokers"` | `"pulls.rareTagJokers"` | `"pulls.uncommonTagJokers"` | `"pulls.voucherSequence"` | `"events.wheelOfFortune"` | `"events.luckyMoney"` | `"events.luckyMult"` | `"events.cavendish"` | `"events.grosMichel"` | `"events.space"` | `"events.business"` | `"events.bloodstone"` | `"events.parking"` | `"events.eightBall"` | `"events.glass"` | `"events.omenGlobe"` | `"events.theWheel"` | `"events.misprint"` | `"erraticDeck"` | `"legendaryOrder"`.
    *   Define `DecodedHighwayItem` (`slotIndex`, `enumKey`, `displayName`, `category`, `rarity`, `edition`, `seal`, `enhancement`, `rank`, `suit`, `isEternal`, `isPerishable`, `isRental`, `cost`, `isJamlMatch`) and `Ante1PackBuildingSpec` (`buildingNumber: 1..18`, `tier: "guaranteed_first" | "normal_ante1" | "hieroglyph" | "petroglyph" | "blind_tag"`, `tierLabel`, `status: "live_ante1" | "ante0_preview" | "pending_upstream"`, `pack: DecodedBoosterPack | null`, `isJamlMatch`).
    *   Expose `createAnte1Session(params: { seed: string; deck: MotelyDeckName; jamlSource?: string; withConfig?: JamlWith; pageSize?: number }): Ante1Session` which **always analyzes at `stake: "Gold"`**, decouples the unconstrained Ante 1 stream config from the user's filter config, builds up to `16` shop pack buildings dynamically from `antes[1].packs[0..15]` (with `antes[0].packs` / pending Hieroglyph-Petroglyph states when `antes[1].packs.length === 4` in `motely-wasm@32.3.0`, plus `0..2` Blind Skip-Tag Pack shrines), returns `Ante1InitialWindow`, and exposes `nextPage(): Ante1StreamPage` backed by `MotelyJamlyzer.resume(baseConfig, cursor, pageSize, pageSize, motelyWith)`.
    *   Expose `runMotelySeedSearch(options: SeedSearchOptions, handlers: SeedSearchCallbacks, token: CancellationToken): Promise<SeedSearchSummary>` wrapping `JamlSearchBuilder.createSettings(...)` (`sequential`, `random`, `keyword`, `aesthetic`, or `seedList`), capturing `Errors.last()` on failure, and calling `search.dispose()` in `finally`.

#### 8. [`./lib/sprites.ts`](./lib/sprites.ts) (Create)

*   **Type / Scope**: Balatro Sprite Atlas Lookup Table
*   **Proposed Changes**: Map `MotelyItemType`, `MotelyVoucher`, `MotelyTag`, `MotelyBossBlind`, `MotelyBoosterPack`, `MotelyItemEdition`, and `MotelyJokerStickerName` to `jaml-ui/assets/*.png` grid coordinates (`columns`, `rows`, `col`, `row`, CSS `background-position` / `background-size` percentages, and Three.js UV `offset`/`repeat` tuples for `THREE.NearestFilter` rendering).

#### 9. [`./lib/motely.worker.ts`](./lib/motely.worker.ts) and [`./lib/motely-client.ts`](./lib/motely-client.ts) (Create)

*   **Type / Scope**: Dedicated Browser Web Worker & Main-Thread Async Client
*   **Proposed Changes**:
    *   Define discriminated union RPC messages `MotelyWorkerRequest` (`init_session`, `fetch_next_page`, `update_jaml`, `check_jaml`, `convert_jaml`, `start_search`, `cancel_search`) and `MotelyWorkerResponse` (`ready`, `session_initialized`, `page_loaded`, `jaml_checked`, `jaml_converted`, `search_progress`, `search_hit`, `search_done`, `error`).
    *   `motely-client.ts` lazily spawns `new Worker(new URL("./motely.worker.ts", import.meta.url), { type: "module" })`, maintains a paged ring cache of `DecodedHighwayItem` entries per `Ante1StreamId`, triggers single-flight `fetch_next_page` when `maxSlot - cameraSlot < 256`, and writes updates directly into `./lib/signals.ts` without importing `motely-wasm` on the main thread.

#### 10. [`./lib/signals.ts`](./lib/signals.ts) and [`./lib/store.ts`](./lib/store.ts) (Create)

*   **Type / Scope**: Frame-Loop Signal Registry (`@preact/signals-core`) & Coarse UI Zustand Store
*   **Proposed Changes**:
    *   `./lib/signals.ts`: Allocates the `18` pooled `BillboardSignalSlot` objects, `nearbyLotSignal: Signal<NearbyLotPrompt | null>`, `odometerKmSignal: Signal<string>`, `activeSlotSignal: Signal<number>`, `peerCountSignal: Signal<number>`, and `searchProgressSignal: Signal<SearchProgressSnapshot | null>`. Mutated from `useFrame` and worker/socket callbacks with zero React re-renders.
    *   `./lib/store.ts`: Holds **only** coarse user-initiated UI state (`seed`, `deck`, `activeStream: Ante1StreamId`, `jamlText`, `jamlFormat`, `character`, `activeVehicle`, `ownedJokers`, `dollars`, `selectedCardModal`, `selectedLotModal`, `analyzerOpen`, `controlsOpen`). Contains **zero** high-frequency fields (`playerPosition`, `carSpeed`, `nearCar`, `streamChunk` are forbidden in Zustand).

#### 11. [`./lib/highway.ts`](./lib/highway.ts) (Create)

*   **Type / Scope**: Closed-Form Ante 1 `+Z` Highway Geometry, `HighwayChunkCache`, & Lot Vehicle Determinism
*   **Proposed Changes**:
    *   Implement `highwayCenterAtZ(z)`, `buildSectorRoad(sectorZ, spanSectors)`, `HighwayChunkCache(9)`, and `buildActiveAnte1Window(centerSectorZ, cache)` using `@khr3/roads` (`roadFromPoints`, `makeTerrain` with `minShoulder: 18`, `sampleRapierHeightfield`) and `@pinkaphant/kolmo` (`computeSplineSpawnPose`).
    *   Implement `slotIndexToWorldZ(slotIndex)`, `worldZToSlotIndex(z)`, `lotIndexToWorldZ(lotIndex)` (bounded strictly to `0 <= lotIndex < totalPackBuildings`, `<= 18`), `packCapSignWorldZ(totalPackBuildings)`, and `deriveLotVehicleSpec(seed, deck, lotIndex)` returning deterministic 32-bit Kolmogorov genes (`compileKolmogorovCarBundle`) and R2 catalog entries (`R2_CAR_CATALOG` via `loadR2CarBundle` with `fallbackToProcedural: true`), gated for `+Y` up / `+Z` forward / `+X` wheel-axle spin.

#### 12. [`./lib/multiplayer-protocol.ts`](./lib/multiplayer-protocol.ts), [`./lib/multiplayer-client.ts`](./lib/multiplayer-client.ts), and [`./party/highway-room.ts`](./party/highway-room.ts) (Create)

*   **Type / Scope**: `partysocket` Client, Binary Pose Codec & Standalone `partyserver` Cloudflare SQLite Durable Object
*   **Proposed Changes**:
    *   `./lib/multiplayer-protocol.ts`: Encodes/decodes the 40-byte `ArrayBuffer` pose packet (`encodePosePacket`, `decodePosePacket`), JSON control messages (`hello`, `peers`, `peer_join`, `peer_leave`, `ping_slot`), and canonical room ID `formatHighwayRoomId(seed, deck): "${seed}:${deck}"`.
    *   `./party/highway-room.ts`: Exports `HighwayRoom extends Server` (`partyserver@0.5.10`) and default Worker `fetch` calling `routePartykitRequest(request, env)` with CORS headers for `thelongblind.app` / localhost. Persists room visit counter and recent slot pings in `this.ctx.storage.sql`, enforces message validation and 25 msg/s rate limits, and filters pose broadcasts to peers within `|dz| <= 1500 m` (max 24 nearest peers).
    *   `./lib/multiplayer-client.ts`: Connects `PartySocket` (`host: process.env.NEXT_PUBLIC_PARTY_HOST`) to `${seed}:${deck}`, maintains the non-reactive `remotePeerTargets: Map<number, PeerPoseTarget>` ref read by `useFrame`, and emits React events only on peer join/leave.

#### 13. [`./lib/audio.ts`](./lib/audio.ts) (Create)

*   **Type / Scope**: Web Audio Synthesizer & `.wav` Sample Player
*   **Proposed Changes**: Port sample-cached card flip, booster chime, door latch, and speed-modulated engine synthesis from the prototype, driven from a non-React frame telemetry listener rather than Zustand state updates.

#### 14. [`./app/layout.tsx`](./app/layout.tsx), [`./app/globals.css`](./app/globals.css), [`./app/register-sw.tsx`](./app/register-sw.tsx) (Create)

*   **Type / Scope**: Next.js Root Layout & `jaml-ui@10.0.0` Theme Wiring
*   **Proposed Changes**:
    *   `app/layout.tsx`: Imports `'jaml-ui/styles.css'` and `'./globals.css'`, sets `<html lang="en" className="j-app" data-theme="dark">`, wraps children in `<TooltipProvider>`, and mounts `<RegisterSW />`.
    *   `app/globals.css`: Imports `@import 'tailwindcss';` followed by `@import 'jaml-ui/tailwind.css';`, configuring nearest-neighbor sprite rendering (`image-rendering: pixelated`) and full-viewport canvas layout.

#### 15. [`./app/page.tsx`](./app/page.tsx), [`./app/play/[seed]/page.tsx`](./app/play/[seed]/page.tsx), and [`./app/api/og/route.tsx`](./app/api/og/route.tsx) (Create)

*   **Type / Scope**: Deep-Link Entry Route, Dynamic Metadata & Social OG Card Generator
*   **Proposed Changes**:
    *   `app/page.tsx`: Exports `generateMetadata({ searchParams })` pointing `openGraph.images` and `twitter.images` to `/api/og?seed=<SEED>&deck=<DECK>&slot=<SLOT>&stream=<STREAM>`. When `?seed=` is present (e.g. from `"Scroll faster...?"`), mounts the highway client directly at the requested `seed`, `deck`, `slot`, and `stream`; when bare `/` is visited without `?seed=`, mounts the highway with a `jaml-ui@10.0.0` Launch Setup `<Dialog>` (`JimboBackground`, `Panel`, `TextField`, `Cycle` for `MotelyDeckName`, `Button`, `Badge`).
    *   `app/play/[seed]/page.tsx`: Redirects `/play/[seed]` to `/?seed=<seed>` (preserving query params) so legacy path links and query links share one canonical URL format.
    *   `app/api/og/route.tsx`: Declares `export const runtime = "nodejs"` on Vercel, boots/reuses singleton `motely-wasm@32.3.0` via `./lib/motely-core.ts` (`~95 ms` cold start, `< 3 ms` warm), runs Gold-Stake Ante 1 analysis (`eventRolls: 1, shopSlots: 6`) for `(seed, deck)`, and renders a `1200×630` `next/og` `ImageResponse` with `m6x11plus.ttf` showing the seed's actual Ante 1 Boss Blind, Voucher, `$4` 2-Joker Buffoon Pack cards, and first Shop Cards (with Edition + Eternal/Perishable/Rental stickers), served with `Cache-Control: public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400`.

#### 16. [`./components/HighwayExperience.tsx`](./components/HighwayExperience.tsx) and [`./components/HighwayWorld.tsx`](./components/HighwayWorld.tsx) (Create)

*   **Type / Scope**: Clean-Slate `@pinkaphant/kolmo@0.22.0` 3D Scene & Sector Streamer
*   **Proposed Changes**:
    *   `HighwayExperience.tsx`: Mounts `<Game skybox="dusk" webMcp>` containing `<Actor ref={actorRef} view="tps">` (with `AnimatedJokerModel`), `<HighwayWorld />`, `<Toolgun actorRef={actorRef} />`, and Kolmo's built-in signal `<Hud />`, plus `<Radar />` and 2D `jaml-ui@10.0.0` overlays outside `<Game>`. Zero `fog` / `fogExp2` and zero console brand props.
    *   `HighwayWorld.tsx`: Streams active 3×3 `<Terrain>` chunks and `<RoadRibbon>` via `HighwayChunkCache(9)` when `Math.floor(cameraZ / 288)` crosses a sector boundary (dispatched via `CustomEvent`, never setting state every frame), mounts the player's starter `<Vehicle headlights />` at `slotIndexToWorldZ(initialSlot)`, triggers worker page prefetching, transmits 12 Hz `partysocket` poses, and wraps `<BillboardStream />` and `<BoosterLots />` in `<Bvh firstHitOnly>`.

#### 17. [`./components/BillboardStream.tsx`](./components/BillboardStream.tsx) (Create)

*   **Type / Scope**: Pooled Left-Shoulder `@react-three/uikit` (`1.0.78`) + `@preact/signals-core` 3D Billboards
*   **Proposed Changes**:
    *   Preloads `useTTF.preload('/fonts/m6x11plus.ttf')` and renders `18` pooled `<group>` + `<Container sizeX={4.4} sizeY={2.8} pixelSize={0.01}>` billboards along `X = -10.5 m`.
    *   Displays slot index (`SLOT #k`), active stream badge, item name, edition/rarity bar, Gold-Stake sticker badges (`ETERNAL` / `PERISHABLE` / `RENTAL`), Balatro sprite `<Image>`, and JAML match sky beacon mesh, driven entirely by `BillboardSignalSlot` signal mutations inside `useFrame`.
    *   Handles `onClick` on `<Container>` to open `ItemInspectorDialog` or ping the slot to room peers.

#### 18. [`./components/BoosterLots.tsx`](./components/BoosterLots.tsx) and [`./components/RemotePeers.tsx`](./components/RemotePeers.tsx) (Create)

*   **Type / Scope**: Right-Shoulder Booster/Car Lots & `maath/easing` Multiplayer Peer Renderer
*   **Proposed Changes**:
    *   `BoosterLots.tsx`: Renders only the finite `16..18` Ante 1 Pack Buildings (`X = +14.5 m`, `z <= 1,792 m`, color-coded green `#1–#4`, amber `#5–#10` Hieroglyph, purple `#11–#16` Petroglyph, cyan `#17–#18` Blind Skip-Tag) within the active visibility window using Kolmo `<Prop fixed>` structures, card pedestals, and 1 parked `<Vehicle>` per building, plus the `"— ANTE 1 PACK CAP REACHED —"` roadside sign immediately past the final building and pure open desert beyond. Updates `nearbyLotSignal.value` in `useFrame` (zero React `setState`) when the player is within `20 m` and opens `LotInspectorDialog` on `[E]` or click.
    *   `RemotePeers.tsx`: Renders connected peers in the `${seed}:${deck}` room using `damp3` and `dampQ` (`maath/easing`) with variable `delta` inside `useFrame`, mounting peer `<Container>` handle/speed tags above each peer vehicle or walker.

#### 19. [`./components/AnimatedJokerModel.tsx`](./components/AnimatedJokerModel.tsx) and [`./components/MobileControls.tsx`](./components/MobileControls.tsx) (Create)

*   **Type / Scope**: Joker Character Rig & Coarse-Pointer Touch Controls
*   **Proposed Changes**:
    *   `AnimatedJokerModel.tsx`: Loads `BlueprintJoker-compressed.glb` / `BrainstormJoker-compressed.glb` with `preserveNearestTextures` from `@pinkaphant/kolmo` and binds animation transitions to `useEcctrlAnimationStore` from `@pinkaphant/ecctrl/animation` (removing the legacy `ecctrl` package alias).
    *   `MobileControls.tsx`: Mounts `Joystick` and `VirtualButton` from `@pinkaphant/ecctrl/input` on coarse-pointer devices.

#### 20. [`./components/TopBarHud.tsx`](./components/TopBarHud.tsx), [`./components/AnalyzerDrawer.tsx`](./components/AnalyzerDrawer.tsx), [`./components/LotInspectorDialog.tsx`](./components/LotInspectorDialog.tsx), [`./components/ItemInspectorDialog.tsx`](./components/ItemInspectorDialog.tsx), [`./components/BalatroSprite.tsx`](./components/BalatroSprite.tsx), and [`./components/OfflineBadge.tsx`](./components/OfflineBadge.tsx) (Create)

*   **Type / Scope**: 2D `jaml-ui@10.0.0` Overlay Components
*   **Proposed Changes**:
    *   Built strictly from `jaml-ui@10.0.0` exports (`Panel`, `Dialog`, `Tabs`, `TabList`, `Tab`, `TabPanel`, `Button`, `Badge`, `Cycle`, `Select`, `Slider`, `Switch`, `TextField`, `Tooltip`).
    *   `TopBarHud.tsx`: Seed + Deck copy/share button (copies `https://thelongblind.app/?seed=...&deck=...&slot=...`), active `Ante1StreamId` `<Select>`, multiplayer room peer count badge, JAML beacon status, economy counters (`$` / owned Jokers), and `[Tab]` Analyzer toggle (leaving 60 Hz speed/RPM/gear to Kolmo's `<Hud />`).
    *   `AnalyzerDrawer.tsx`: Dual-mode JSON / YAML JAML editor (`convertJamlFormat` toggle), live `JamlConfigLoader.check` line error banner, vocabulary-driven quick-clause chips (`motely-wasm/jaml/vocab.json`), Ante 1 Boss/Voucher/Tags/Soul summary, and live Web Worker `JamlSearchBuilder` runner with `CancellationToken` stop button and one-click warp to matched seeds.
    *   `LotInspectorDialog.tsx` & `ItemInspectorDialog.tsx`: Base UI `<Dialog>` modals (using `jaml-ui@10.0.0`'s bottom-anchored orange `Back` button) displaying 2–5 pack building offerings (`Guaranteed 1st` / `Normal` / `Hieroglyph` / `Petroglyph` / `Tag Pack`) or single billboard items via `BalatroSprite.tsx` (`jaml-ui/assets/*.png`), Gold-Stake stickers, and vehicle claim/spawn buttons.

#### 21. [`./scripts/jaml-cli.ts`](./scripts/jaml-cli.ts) (Create)

*   **Type / Scope**: Headless Node.js `>=24` ESM CLI Runner (`npm run jaml -- ...`)
*   **Proposed Changes**:
    *   Imports `./lib/jaml.ts` and `./lib/motely-core.ts` directly with zero browser globals.
    *   Supports four subcommands:
        1. `analyze`: `--seed <SEED> [--deck <MotelyDeckName>] [--stream <Ante1StreamId>] [--slots <N>] [--pages <P>] [--filter <path|inline>] [--json]` — boots `motely-wasm@32.3.0` at Gold Stake, pages `P` windows via `MotelyJamlyzer.analyze` + `resume`, and prints decoded items, stickers, packs, and JAML match flags.
        2. `search`: `--filter <path|inline> [--mode sequential|random|keyword|aesthetic] [--keywords <csv>] [--limit <N>] [--timeout-ms <ms>] [--json]` — runs `JamlSearchBuilder` with `CancellationToken` (`SIGINT` + timeout wired to `token.cancel()`), streams matches, and calls `search.dispose()` before exit.
        3. `check`: `--filter <path|inline>` — validates JSON or YAML JAML via `JamlConfigLoader.check` and exits `0` (valid) or `1` with line-numbered diagnostic on `stderr`.
        4. `convert`: `--filter <path|inline> --to <json|yaml>` — converts between YAML and canonical JSON JAML via `JamlConfigLoader.toJson` / `toYaml`.

### Verification Plan

*   **Type Checking**: `npm run typecheck` (`tsc --noEmit` under `strict: true`) must exit `0` with zero errors across `app/`, `components/`, `lib/`, `party/`, and `scripts/`.
*   **Production Next.js (Vercel) & Cloudflare Party Worker Builds**:
    *   `npm run build` (`next build`) must exit `0`, confirming `motely-wasm` is externalized on Node.js (`app/api/og/route.tsx`) and absent from all browser main-thread chunks (present client-side strictly inside the Web Worker asset chunk).
    *   `wrangler deploy --dry-run -c wrangler.party.jsonc` must exit `0` and confirm `party/highway-room.ts` bundles only `partyserver` + protocol helpers (`< 100 KB`).
*   **Headless CLI Deterministic Verification (`npm run jaml`)**:
    *   `npm run jaml -- check` on both `.json` and `.yaml` JAML filters (including scientific-notation seed `"99E99"` and intentional invalid clause `ante: 40`) to verify exit `0` on valid filters and exact line-numbered `JamlConfigLoader.check` / `Errors.last()` error reporting on invalid filters.
    *   `npm run jaml -- convert` round-tripping YAML -> JSON -> YAML and verifying `JamlConfigLoader.fromJaml` equivalence.
    *   `npm run jaml -- analyze --seed DESOLATE --deck Ghost --slots 64 --pages 3 --json` verifying Gold-Stake sticker fields (`isEternal`, `isPerishable`, `isRental`), 4 Ante 1 packs, and continuous `shopOffset` advancement (`0 -> 64 -> 128 -> 192`) via `MotelyJamlyzer.resume`.
    *   `npm run jaml -- search --filter '{"deck":"Ghost","must":[{"legendaryJoker":"Perkeo","antes":[1]}]}' --limit 3 --json` verifying deterministic seed matches (`F9111111`, `MZ111111`, `54211111`) and clean process exit after `search.dispose()`.
*   **Live Browser, `/api/og`, SI Bounds & Multiplayer Smoke Checks**:
    *   Verify imported `.glb` bounds numerically in SI metres (`1.0 = 1 m`, `+Y` up, `+Z` forward, `[1,1,1]` scale, `+X` `Wheel_*` spin axis), zero `<fog>` in scene graph, zero console brand strings across the repository (`rg -i`), and zero `useState`/`setState` calls inside `useFrame`.
    *   Fetch `http://127.0.0.1:3141/api/og?seed=F9111111&deck=Ghost` and verify `200 image/png` (`1200×630`), `Cache-Control` headers, and rendered Gold-Stake Ante 1 Boss Blind, Voucher, `$4` Buffoon Pack Jokers, and opening Shop Cards.
    *   Open two browser tabs at `http://127.0.0.1:3141/?seed=F9111111&deck=Ghost&slot=48` against local `wrangler dev -c wrangler.party.jsonc --port 8787`, verify Building `#1` (`$4` 2-Joker Buffoon Pack) through `#16` (`Petroglyph` cap) and open desert on the right shoulder past `z > 1,800 m` while left-shoulder billboards continue past `z > 5,000 m` at max boost, switch Ante 1 streams (`shopItems` -> `pulls.judgementJokers`), inspect a building `<Dialog>`, swap into a parked vehicle, and verify smooth remote peer interpolation.

--------------------------------------------------------------------------------

*Drafted with EGM*
