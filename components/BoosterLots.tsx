"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import { Container, Text } from "@react-three/uikit";
import { useM6FontFamilies } from "@/lib/uikit-font";
import { type KhrAssetBundle } from "@khr3/core";
import { Prop, Vehicle } from "@pinkaphant/kolmo";
import {
  CHUNK_SIZE,
  LOT_BUILDING_X,
  VAULT_ASSETS_BASE,
  buildProceduralVehicleBundle,
  deriveLotVehicleSpec,
  highwayElevationAtZ,
  loadValidatedLotVehicleBundle,
  lotIndexToWorldZ,
  packCapSignWorldZ,
  type LotVehicleSpec,
} from "@/lib/highway";
import type { Ante1PackBuildingSpec } from "@/lib/highway-types";
import { nearbyLotSignal } from "@/lib/signals";
import { useHighwayStore } from "@/lib/store";
import { getHighwayAudio } from "@/lib/audio";

function LotParkedCar({ spec }: { readonly spec: LotVehicleSpec }) {
  const initialBundle = useMemo(
    () =>
      buildProceduralVehicleBundle(spec.gene, {
        label: spec.label,
        hp: spec.hp,
        massKg: spec.massKg,
      }),
    [spec.gene, spec.label, spec.hp, spec.massKg],
  );
  const [bundle, setBundle] = useState<KhrAssetBundle>(initialBundle);

  useEffect(() => {
    setBundle(initialBundle);
    if (!spec.r2Entry?.r2Uploaded) return;
    let cancelled = false;
    loadValidatedLotVehicleBundle(spec)
      .then((loaded) => {
        if (!cancelled) setBundle(loaded);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [initialBundle, spec]);

  return (
    <Vehicle
      id={spec.id}
      label={spec.label}
      bundle={bundle}
      position={spec.position}
      quaternion={spec.quaternion}
      headlights
    />
  );
}

export function BoosterLots({
  centerSectorZ,
}: {
  readonly centerSectorZ: number;
}) {
  const seed = useHighwayStore((s) => s.seed);
  const deck = useHighwayStore((s) => s.deck);
  const packBuildings = useHighwayStore((s) => s.packBuildings);
  const setSelectedLotModal = useHighwayStore((s) => s.setSelectedLotModal);

  const fontFamilies = useM6FontFamilies();

  const zMin = (centerSectorZ - 1.2) * CHUNK_SIZE;
  const zMax = (centerSectorZ + 2.2) * CHUNK_SIZE;

  const visibleLots = useMemo(() => {
    return packBuildings
      .map((building) => {
        const z = lotIndexToWorldZ(building.lotIndex);
        const y = highwayElevationAtZ(z);
        const car = deriveLotVehicleSpec(seed, deck, building.lotIndex);
        return { building, z, y, car };
      })
      .filter((entry) => entry.z >= zMin && entry.z <= zMax);
  }, [packBuildings, seed, deck, zMin, zMax]);

  const capSignZ = useMemo(
    () => packCapSignWorldZ(packBuildings.length || 16),
    [packBuildings.length],
  );
  const showCapSign = capSignZ >= zMin && capSignZ <= zMax;
  const capSignY = useMemo(() => highwayElevationAtZ(capSignZ), [capSignZ]);

  const lastNearbyBuildingRef = useRef<number>(-1);

  useFrame((state) => {
    const camPos = state.camera.position;
    let closest: {
      building: Ante1PackBuildingSpec;
      carLabel: string;
      distSq: number;
    } | null = null;

    const buildings = useHighwayStore.getState().packBuildings;
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i]!;
      const bz = lotIndexToWorldZ(b.lotIndex);
      const dz = camPos.z - bz;
      if (Math.abs(dz) > 22) continue;
      const dx = camPos.x - LOT_BUILDING_X;
      const dSq = dx * dx + dz * dz;
      if (dSq <= 440 && (!closest || dSq < closest.distSq)) {
        const car = deriveLotVehicleSpec(
          useHighwayStore.getState().seed,
          useHighwayStore.getState().deck,
          b.lotIndex,
        );
        closest = {
          building: b,
          carLabel: car.label,
          distSq: dSq,
        };
      }
    }

    const nextNum = closest ? closest.building.buildingNumber : -1;
    if (nextNum !== lastNearbyBuildingRef.current) {
      lastNearbyBuildingRef.current = nextNum;
      nearbyLotSignal.value = closest
        ? {
            buildingNumber: closest.building.buildingNumber,
            packTitle:
              closest.building.pack?.displayName ??
              closest.building.tierLabel,
            tierLabel: closest.building.tierLabel,
            statusLabel: closest.building.statusBadge,
            carLabel: closest.carLabel,
          }
        : null;
    }
  });

  const openBuilding = (building: Ante1PackBuildingSpec) => {
    getHighwayAudio().playBoosterOpen();
    setSelectedLotModal(building);
  };

  return (
    <group name="RightShoulderAnte1PackBuildings">
      {visibleLots.map(({ building, z, y, car }) => {
        const packTitle = building.pack
          ? `${building.pack.displayName} ($${building.pack.cost})`
          : "PETROGLYPH VAULT BAY";
        const cardSummary = building.pack
          ? building.pack.items
              .slice(0, 3)
              .map((c) => c.displayName)
              .join(" • ")
          : building.statusBadge;

        return (
          <group key={building.buildingNumber}>
            <group
              position={[LOT_BUILDING_X, y, z]}
              rotation={[0, Math.PI * 0.5, 0]}
            >
              {/* Concrete lot slab offset cleanly above shoulder */}
              <mesh position={[0, 0.06, 0]}>
                <boxGeometry args={[12, 0.12, 9]} />
                <meshStandardMaterial color="#1f2937" roughness={0.9} />
              </mesh>

              {/* Fixed Rapier building volume so cars can bump the storefront */}
              <RigidBody type="fixed" colliders={false}>
                <CuboidCollider args={[4.4, 2.1, 2.6]} position={[0, 2.22, -1.5]} />
              </RigidBody>

              {/* Modular low-poly shop pavilion */}
              <mesh
                position={[0, 2.22, -1.5]}
                onClick={(e) => {
                  e.stopPropagation();
                  openBuilding(building);
                }}
              >
                <boxGeometry args={[8.8, 4.2, 5.2]} />
                <meshStandardMaterial
                  color="#111827"
                  roughness={0.75}
                  metalness={0.2}
                />
              </mesh>

              {/* Color-coded tier fascia trim (non-overlapping above pavilion roof) */}
              <mesh position={[0, 4.55, -1.5]}>
                <boxGeometry args={[9.2, 0.44, 5.6]} />
                <meshStandardMaterial
                  color={building.trimColor}
                  emissive={building.trimColor}
                  emissiveIntensity={0.35}
                  roughness={0.4}
                />
              </mesh>

              {/* Optional R2 vault roadside canopy accent on Landmark Building #1 */}
              {building.buildingNumber === 1 ? (
                <Prop
                  id={`pack-lot-sign-${building.buildingNumber}`}
                  src={`${VAULT_ASSETS_BASE}/city/neon-petro-sign.glb`}
                  position={[-5.2, 0.12, 2.6]}
                  fixed
                />
              ) : null}

              {/* Interactive Booster Pack Pedestal in front of shop */}
              <mesh
                position={[0, 0.92, 2.2]}
                onClick={(e) => {
                  e.stopPropagation();
                  openBuilding(building);
                }}
              >
                <boxGeometry args={[1.6, 1.6, 1.2]} />
                <meshStandardMaterial
                  color={building.trimColor}
                  roughness={0.35}
                  metalness={0.45}
                />
              </mesh>

              {/* JAML match sky beacon over matching pack buildings */}
              {building.isJamlMatch ? (
                <mesh position={[0, 26, -1.5]}>
                  <cylinderGeometry args={[0.2, 0.45, 44, 8]} />
                  <meshBasicMaterial
                    color="#fbbf24"
                    transparent
                    opacity={0.4}
                    depthWrite={false}
                  />
                </mesh>
              ) : null}

              {/* Storefront @react-three/uikit Fascia Sign facing the highway (-X in world) */}
              <group position={[0, 3.1, 1.15]}>
                <Container
                  sizeX={7.4}
                  sizeY={2.0}
                  pixelSize={0.01}
                  fontFamilies={fontFamilies}
                  fontFamily="m6"
                  flexDirection="column"
                  justifyContent="center"
                  gap={6}
                  paddingX={22}
                  paddingY={14}
                  borderRadius={8}
                  borderWidth={3}
                  borderColor={building.trimColor}
                  backgroundColor="#0b0f19"
                  cursor="pointer"
                  onClick={(e) => {
                    e.stopPropagation();
                    openBuilding(building);
                  }}
                >
                  <Text
                    fontSize={18}
                    fontWeight="bold"
                    color={building.trimColor}
                  >
                    {`SHOP #${building.buildingNumber} • ${building.tierLabel.toUpperCase()}`}
                  </Text>
                  <Text fontSize={26} fontWeight="bold" color="#f8fafc">
                    {packTitle}
                  </Text>
                  <Text fontSize={15} color="#cbd5e1">
                    {`${cardSummary} • [E] / CLICK TO OPEN`}
                  </Text>
                </Container>
              </group>
            </group>

            {/* Deterministic Driveable Kolmo Vehicle ([F] to board) */}
            <LotParkedCar spec={car} />
          </group>
        );
      })}

      {/* Roadside Cap Milepost Sign marking transition to Open Desert on Right Shoulder */}
      {showCapSign ? (
        <group
          position={[LOT_BUILDING_X + 2.0, capSignY, capSignZ]}
          rotation={[0, Math.PI + 0.35, 0]}
        >
          <mesh position={[-2.2, 1.3, 0]}>
            <boxGeometry args={[0.16, 2.6, 0.16]} />
            <meshStandardMaterial color="#334155" />
          </mesh>
          <mesh position={[2.2, 1.3, 0]}>
            <boxGeometry args={[0.16, 2.6, 0.16]} />
            <meshStandardMaterial color="#334155" />
          </mesh>
          <group position={[0, 3.3, 0.05]}>
            <Container
              sizeX={6.4}
              sizeY={1.9}
              pixelSize={0.01}
              fontFamilies={fontFamilies}
              fontFamily="m6"
              flexDirection="column"
              justifyContent="center"
              alignItems="center"
              gap={8}
              paddingX={20}
              paddingY={14}
              borderRadius={8}
              borderWidth={3}
              borderColor="#f59e0b"
              backgroundColor="#111827"
            >
              <Text fontSize={20} fontWeight="bold" color="#fbbf24">
                {`— ANTE 1 PACK CAP REACHED (${packBuildings.length} MAX) —`}
              </Text>
              <Text fontSize={16} color="#e2e8f0">
                RIGHT SHOULDER: OPEN DESERT AHEAD • LEFT BILLBOARDS CONTINUE -&gt; INFINITY
              </Text>
            </Container>
          </group>
        </group>
      ) : null}
    </group>
  );
}
