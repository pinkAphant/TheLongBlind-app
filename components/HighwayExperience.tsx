"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  Actor,
  Game,
  Hud,
  Radar,
  Toolgun,
  radarRoadFromSpline,
  type EcctrlHandle,
} from "@pinkaphant/kolmo";
import {
  VAULT_ASSETS_BASE,
  buildSectorRoad,
  computeStarterSpawnAtSlot,
} from "@/lib/highway";
import type { MotelyDeckName } from "@/lib/jaml";
import type { Ante1StreamId } from "@/lib/highway-types";
import { getMotelyClient } from "@/lib/motely-client";
import { getMultiplayerClient } from "@/lib/multiplayer-client";
import { useHighwayStore } from "@/lib/store";
import { getHighwayAudio } from "@/lib/audio";
import { AnimatedJokerModel } from "./AnimatedJokerModel";
import { HighwayWorld } from "./HighwayWorld";
import { MobileControls } from "./MobileControls";
import { TopBarHud } from "./TopBarHud";
import { AnalyzerDrawer, LaunchSetupDialog } from "./AnalyzerDrawer";
import { ItemInspectorDialog } from "./ItemInspectorDialog";
import { LotInspectorDialog } from "./LotInspectorDialog";

export interface HighwayExperienceProps {
  readonly initialSeed: string;
  readonly initialDeck: MotelyDeckName;
  readonly initialSlot: number;
  readonly initialStream: Ante1StreamId;
  readonly showLaunchSetupOnBoot: boolean;
}

export function HighwayExperience({
  initialSeed,
  initialDeck,
  initialSlot,
  initialStream,
  showLaunchSetupOnBoot,
}: HighwayExperienceProps) {
  const actorRef = useRef<EcctrlHandle>(null);

  const seed = useHighwayStore((s) => s.seed);
  const deck = useHighwayStore((s) => s.deck);
  const storeSlot = useHighwayStore((s) => s.initialSlot);
  const character = useHighwayStore((s) => s.character);
  const playerHandle = useHighwayStore((s) => s.playerHandle);
  const activeVehicleGeneOrKey = useHighwayStore(
    (s) => s.activeVehicleGeneOrKey,
  );
  const jamlText = useHighwayStore((s) => s.jamlText);

  const setRunConfig = useHighwayStore((s) => s.setRunConfig);
  const setSessionSnapshot = useHighwayStore((s) => s.setSessionSnapshot);
  const setLaunchDialogOpen = useHighwayStore((s) => s.setLaunchDialogOpen);
  const pushRoomPing = useHighwayStore((s) => s.pushRoomPing);

  // Hydrate initial URL deep-link params once on mount
  const hydratedRef = useRef(false);
  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    setRunConfig({
      seed: initialSeed,
      deck: initialDeck,
      slot: initialSlot,
      stream: initialStream,
    });
    if (showLaunchSetupOnBoot) {
      setLaunchDialogOpen(true);
    }
  }, [
    initialSeed,
    initialDeck,
    initialSlot,
    initialStream,
    showLaunchSetupOnBoot,
    setRunConfig,
    setLaunchDialogOpen,
  ]);

  const starterSpawn = useMemo(
    () => computeStarterSpawnAtSlot(storeSlot),
    [storeSlot],
  );
  const [sectorZ, setSectorZ] = useState(starterSpawn.startSectorZ);

  useEffect(() => {
    setSectorZ(starterSpawn.startSectorZ);
  }, [starterSpawn.startSectorZ]);

  useEffect(() => {
    const onSector = (ev: Event) => {
      const next = (ev as CustomEvent<number>).detail;
      if (typeof next === "number") {
        setSectorZ(next);
      }
    };
    window.addEventListener("longblind:highway-sector", onSector);
    return () => window.removeEventListener("longblind:highway-sector", onSector);
  }, []);

  // Boot Web Worker Motely Gold-Stake Ante 1 session whenever seed or deck changes
  useEffect(() => {
    const client = getMotelyClient();
    const unsub = client.subscribeSession((snap) => {
      setSessionSnapshot(snap);
    });
    void client.initSession({
      seed,
      deck,
      jamlSource: jamlText,
      initialSlot: storeSlot,
    });
    return () => {
      unsub();
    };
  }, [seed, deck, storeSlot, setSessionSnapshot]);

  // Connect PartySocket multiplayer room `${seed}:${deck}`
  useEffect(() => {
    const mp = getMultiplayerClient();
    mp.connect({
      seed,
      deck,
      handle: playerHandle,
      character,
      carKeyOrGene: activeVehicleGeneOrKey,
    });
    const unsubPing = mp.subscribePings((ping) => {
      pushRoomPing(ping);
    });
    return () => {
      unsubPing();
    };
  }, [seed, deck, playerHandle, character]);

  useEffect(() => {
    return () => {
      getMultiplayerClient().disconnect();
    };
  }, []);

  // Unlock Web Audio on first user gesture
  useEffect(() => {
    const unlock = () => getHighwayAudio().unlock();
    window.addEventListener("pointerdown", unlock, { once: true, passive: true });
    window.addEventListener("keydown", unlock, { once: true, passive: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  const radarRoad = useMemo(() => buildSectorRoad(sectorZ - 1, 3), [sectorZ]);
  const radarSpec = useMemo(
    () => ({
      range: 190,
      headingUp: true,
      roads: [
        radarRoadFromSpline(radarRoad, {
          id: `ante1-highway-${sectorZ}`,
          maxStep: 12,
        }),
      ],
    }),
    [radarRoad, sectorZ],
  );

  return (
    <div className="fixed inset-0 w-full h-full overflow-hidden select-none">
      <Game skybox="dusk" webMcp>
        <HighwayWorld sectorZ={sectorZ} />

        <Actor
          key={`actor-${seed}-${deck}-${storeSlot}`}
          ref={actorRef}
          position={starterSpawn.actorPos}
          view="fps"
        >
          <Suspense fallback={null}>
            <AnimatedJokerModel character={character} />
          </Suspense>
        </Actor>

        <Toolgun
          src={`${VAULT_ASSETS_BASE}/weapons/kolmogorov_pistol.glb`}
          actorRef={actorRef}
          defaultArmedAsset={{
            id: "hatchback",
            name: "Kolmo Hatchback",
            src: `${VAULT_ASSETS_BASE}/cars/kolmogorov_hatchback.glb`,
            kind: "vehicle",
          }}
        />

        <Hud />
      </Game>

      <Radar spec={radarSpec} />
      <TopBarHud />
      <MobileControls />
      <AnalyzerDrawer />
      <LaunchSetupDialog />
      <ItemInspectorDialog />
      <LotInspectorDialog />
    </div>
  );
}
