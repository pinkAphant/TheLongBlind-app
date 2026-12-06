"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import { type KhrAssetBundle } from "@khr3/core";
import {
  ActorTrait,
  PilotLink,
  RoadRibbon,
  Terrain,
  TransformTrait,
  Vehicle,
  VehicleTrait,
  kolmoActions,
  readPilotTelemetry,
  usePilotSession,
  useWorld,
  type PilotLiveTelemetry,
} from "@pinkaphant/kolmo";
import { formatKolmogorovGene } from "@pinkaphant/kolmo/cars";
import {
  CHUNK_SEGMENTS,
  CHUNK_SIZE,
  HighwayChunkCache,
  buildActiveAnte1Window,
  buildProceduralVehicleBundle,
  computeStarterSpawnAtSlot,
  deriveLotDealershipCars,
  deriveStarterVehicleGene,
  loadValidatedStarterSupercarBundle,
  parseVehicleGeneOrFallback,
  worldZToSlotIndex,
} from "@/lib/highway";
import { getMotelyClient } from "@/lib/motely-client";
import { getMultiplayerClient } from "@/lib/multiplayer-client";
import { activeSlotSignal, odometerKmSignal } from "@/lib/signals";
import { useHighwayStore } from "@/lib/store";
import { getHighwayAudio } from "@/lib/audio";
import { BillboardStream } from "./BillboardStream";
import { BoosterLots } from "./BoosterLots";
import { RemotePeers } from "./RemotePeers";

export function HighwayWorld({
  sectorZ,
}: {
  readonly sectorZ: number;
}) {
  const world = useWorld();
  const { world: rapierWorld } = useRapier();
  const session = usePilotSession();

  const seed = useHighwayStore((s) => s.seed);
  const deck = useHighwayStore((s) => s.deck);
  const initialSlot = useHighwayStore((s) => s.initialSlot);

  const cacheRef = useRef<HighwayChunkCache | null>(null);
  if (!cacheRef.current) {
    cacheRef.current = new HighwayChunkCache(9);
  }

  const starterSpawn = useMemo(
    () => computeStarterSpawnAtSlot(initialSlot),
    [initialSlot],
  );

  const starterGene = useMemo(
    () => deriveStarterVehicleGene(seed, deck),
    [seed, deck],
  );

  const fallbackStarterBundle = useMemo(
    () =>
      buildProceduralVehicleBundle(starterGene, {
        label: "Long Blind Interceptor",
        hp: 620,
        massKg: 1280,
      }),
    [starterGene],
  );

  const [starterBundle, setStarterBundle] = useState<KhrAssetBundle | null>(
    null,
  );

  useEffect(() => {
    setStarterBundle(null);
    let cancelled = false;
    loadValidatedStarterSupercarBundle(starterGene)
      .then((b) => {
        if (!cancelled) setStarterBundle(b);
      })
      .catch(() => {
        if (!cancelled) setStarterBundle(fallbackStarterBundle);
      });
    return () => {
      cancelled = true;
    };
  }, [fallbackStarterBundle, starterGene]);

  const activeWindow = useMemo(
    () => buildActiveAnte1Window(sectorZ, cacheRef.current!),
    [sectorZ],
  );

  // Auto-pilot the starter vehicle on spawn ("Scroll faster...?" CUJ 1) and align chase camera along +Z
  const autoBoardedKeyRef = useRef<string>("");
  useEffect(() => {
    if (!starterBundle) return;
    const runKey = `${seed}:${deck}:${initialSlot}:${starterBundle.scene.uuid}`;
    if (autoBoardedKeyRef.current === runKey) return;

    let attempts = 0;
    const timer = setInterval(() => {
      attempts += 1;
      if (attempts > 45) {
        clearInterval(timer);
        return;
      }
      const actorEnt = world.queryFirst(ActorTrait);
      let starterVehEnt: ReturnType<typeof world.queryFirst> = undefined;
      for (const ent of world.query(VehicleTrait)) {
        const vt = ent.get(VehicleTrait);
        if (vt?.id === "starter-cruiser" && vt.handle) {
          starterVehEnt = ent;
          break;
        }
      }
      if (
        actorEnt &&
        actorEnt.isAlive() &&
        actorEnt.get(ActorTrait)?.handle &&
        starterVehEnt &&
        starterVehEnt.isAlive()
      ) {
        const boarded = kolmoActions(world).boardVehicle(
          rapierWorld,
          actorEnt,
          starterVehEnt,
        );
        if (boarded) {
          // Align camera in FPS along +Z first, then switch to TPS chase behind the car
          kolmoActions(world).setPerspective("fps");
          setTimeout(() => {
            kolmoActions(world).setPerspective("tps");
          }, 180);
          autoBoardedKeyRef.current = runKey;
          clearInterval(timer);
        }
      }
    }, 90);

    return () => clearInterval(timer);
  }, [seed, deck, initialSlot, starterBundle, world, rapierWorld]);

  // Broadcast vehicle changes when swapping into a parked lot vehicle via [F]
  useEffect(() => {
    if (!session.pilotedVehicleId) return;
    getHighwayAudio().playDoorLatch();
    let nextGeneHex = formatKolmogorovGene(starterGene);
    if (session.pilotedVehicleId.startsWith("lot-car-")) {
      const parts = session.pilotedVehicleId
        .replace("lot-car-", "")
        .split("-")
        .map((s) => Number.parseInt(s, 10));
      const lotNum = parts[0] ?? 1;
      const bayNum = parts[1] ?? 1;
      if (Number.isFinite(lotNum) && lotNum >= 1) {
        const cars = deriveLotDealershipCars(seed, deck, lotNum - 1);
        const picked = cars[Math.max(0, Math.min(cars.length - 1, bayNum - 1))] ?? cars[0];
        if (picked) nextGeneHex = picked.geneHex;
      }
    }
    useHighwayStore.getState().setActiveVehicleGeneOrKey(nextGeneHex);
    getMultiplayerClient().sendVehicleChange(nextGeneHex);
  }, [session.pilotedVehicleId, seed, deck, starterGene]);

  const sectorZRef = useRef(sectorZ);
  sectorZRef.current = sectorZ;
  const lastSlotRef = useRef(-1);
  const lastOdoHundredthsRef = useRef(-1);
  const telemetryScratch = useMemo<PilotLiveTelemetry>(
    () => ({
      mode: "foot",
      vehicleLabel: "",
      speedKmh: 0,
      rpm: 0,
      gear: 1,
      throttle: 0,
      slip: 0,
    }),
    [],
  );

  useFrame((state) => {
    const camZ = state.camera.position.z;
    const nextSec = Math.floor(camZ / CHUNK_SIZE);
    if (nextSec !== sectorZRef.current) {
      sectorZRef.current = nextSec;
      window.dispatchEvent(
        new CustomEvent("longblind:highway-sector", { detail: nextSec }),
      );
    }

    const slot = worldZToSlotIndex(camZ);
    if (slot !== lastSlotRef.current) {
      lastSlotRef.current = slot;
      activeSlotSignal.value = slot;
      getMotelyClient().requestNextPageIfNeeded(slot);
    }

    const km = Math.max(0, (camZ - starterSpawn.startZ) * 0.001);
    const hundredths = Math.round(km * 100);
    if (hundredths !== lastOdoHundredthsRef.current) {
      lastOdoHundredthsRef.current = hundredths;
      odometerKmSignal.value = `${km.toFixed(2)} km`;
    }

    const live = readPilotTelemetry(world, telemetryScratch);
    getHighwayAudio().updateEngineSpeed(
      Math.abs(live.speedKmh),
      live.mode !== "foot",
    );

    // Read authoritative Koota TransformTrait of piloted vehicle or actor for 12 Hz binary pose sync
    const actorEnt = world.queryFirst(ActorTrait);
    const activeVehEnt =
      actorEnt && actorEnt.isAlive() ? actorEnt.targetFor(PilotLink) : undefined;
    const poseEnt =
      activeVehEnt && activeVehEnt.isAlive() ? activeVehEnt : actorEnt;
    const tf =
      poseEnt && poseEnt.isAlive() && poseEnt.has(TransformTrait)
        ? poseEnt.get(TransformTrait)
        : null;

    const x = tf ? tf.x : state.camera.position.x;
    const y = tf ? tf.y : state.camera.position.y;
    const z = tf ? tf.z : camZ;
    const qx = tf ? tf.qx : 0;
    const qy = tf ? tf.qy : 0;
    const qz = tf ? tf.qz : 0;
    const qw = tf ? tf.qw : 1;

    const carGeneUint32 = parseVehicleGeneOrFallback(
      useHighwayStore.getState().activeVehicleGeneOrKey,
    );

    getMultiplayerClient().maybeSendLocalPose({
      driving: live.mode !== "foot",
      x,
      y,
      z,
      qx,
      qy,
      qz,
      qw,
      speedKmh: live.speedKmh,
      carGeneUint32,
    });
  });

  return (
    <>
      {activeWindow.chunks.map((chunk) => (
        <Terrain
          key={chunk.key}
          heights={chunk.heights}
          segments={CHUNK_SEGMENTS}
          size={[CHUNK_SIZE, CHUNK_SIZE]}
          position={chunk.position}
          color="#7a5d43"
        />
      ))}

      <RoadRibbon road={activeWindow.corridorRoad} />

      {starterBundle ? (
        <Vehicle
          key={`starter-${seed}-${deck}-${initialSlot}-${starterBundle.scene.uuid}`}
          id="starter-cruiser"
          label="Long Blind Interceptor"
          bundle={starterBundle}
          position={starterSpawn.carPose.position}
          quaternion={starterSpawn.carPose.quaternion}
          headlights
        />
      ) : null}

      <Suspense fallback={null}>
        <BillboardStream />
        <BoosterLots centerSectorZ={sectorZ} />
      </Suspense>

      <Suspense fallback={null}>
        <RemotePeers />
      </Suspense>
    </>
  );
}
