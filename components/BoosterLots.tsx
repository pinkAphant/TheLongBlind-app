"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import { Container, Text } from "@react-three/uikit";
import { useM6FontFamilies } from "@/lib/uikit-font";
import { Vehicle } from "@pinkaphant/kolmo";
import {
  CHUNK_SIZE,
  LOT_BUILDING_X,
  buildLotVehicleBundle,
  deriveLotDealershipCars,
  highwayElevationAtZ,
  lotIndexToWorldZ,
  packCapSignWorldZ,
  type LotVehicleSpec,
} from "@/lib/highway";
import type { Ante1PackBuildingSpec } from "@/lib/highway-types";
import { nearbyLotSignal } from "@/lib/signals";
import { useHighwayStore } from "@/lib/store";
import { getHighwayAudio } from "@/lib/audio";

function LotParkedCar({ spec }: { readonly spec: LotVehicleSpec }) {
  const bundle = useMemo(() => buildLotVehicleBundle(spec), [spec]);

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
        const cars = deriveLotDealershipCars(
          seed,
          deck,
          building.lotIndex,
          building.pack?.items.length,
        );
        return { building, z, y, cars };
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
      if (Math.abs(dz) > 26) continue;
      const dx = camPos.x - LOT_BUILDING_X;
      const dSq = dx * dx + dz * dz;
      if (dSq <= 520 && (!closest || dSq < closest.distSq)) {
        const cars = deriveLotDealershipCars(
          useHighwayStore.getState().seed,
          useHighwayStore.getState().deck,
          b.lotIndex,
          b.pack?.items.length,
        );
        closest = {
          building: b,
          carLabel: `${cars[0]!.label} (+${cars.length - 1} in lot)`,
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
    <group name="RightShoulderAnte1PackDealerships">
      {visibleLots.map(({ building, z, y, cars }) => {
        const packTitle = building.pack
          ? `${building.pack.displayName} ($${building.pack.cost})`
          : "PETROGLYPH VAULT BAY";
        const cardSummary = building.pack
          ? building.pack.items
              .slice(0, 4)
              .map((c) => c.displayName)
              .join(" • ")
          : building.statusBadge;

        return (
          <group key={building.buildingNumber}>
            <group
              position={[LOT_BUILDING_X, y, z]}
              rotation={[0, Math.PI * 0.5, 0]}
            >
              {/* Dealership forecourt slab offset cleanly above shoulder */}
              <mesh position={[0, 0.06, 2.5]}>
                <boxGeometry args={[28, 0.12, 13]} />
                <meshStandardMaterial color="#1f2937" roughness={0.9} />
              </mesh>

              {/* Fixed Rapier dealership showroom volume */}
              <RigidBody type="fixed" colliders={false}>
                <CuboidCollider args={[5.2, 2.2, 2.8]} position={[0, 2.32, -2.2]} />
              </RigidBody>

              {/* Modular low-poly dealership showroom */}
              <mesh
                position={[0, 2.32, -2.2]}
                onClick={(e) => {
                  e.stopPropagation();
                  openBuilding(building);
                }}
              >
                <boxGeometry args={[10.4, 4.4, 5.6]} />
                <meshStandardMaterial
                  color="#111827"
                  roughness={0.75}
                  metalness={0.2}
                />
              </mesh>

              {/* Color-coded tier fascia trim cleanly above roof */}
              <mesh position={[0, 4.74, -2.2]}>
                <boxGeometry args={[10.8, 0.44, 6.0]} />
                <meshStandardMaterial
                  color={building.trimColor}
                  emissive={building.trimColor}
                  emissiveIntensity={0.35}
                  roughness={0.4}
                />
              </mesh>

              {/* Interactive Booster Pack Pedestal */}
              <mesh
                position={[0, 0.96, 1.4]}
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

              {building.isJamlMatch ? (
                <mesh position={[0, 26, -2.2]}>
                  <cylinderGeometry args={[0.22, 0.48, 44, 8]} />
                  <meshBasicMaterial
                    color="#fbbf24"
                    transparent
                    opacity={0.42}
                    depthWrite={false}
                  />
                </mesh>
              ) : null}
            </group>

            {/* Oncoming `-Z` Highway Marquee Pylon angled directly at approaching +Z drivers */}
            <group
              position={[LOT_BUILDING_X + 6.4, y, z - 11.5]}
              rotation={[0, Math.PI + 0.28, 0]}
            >
              <mesh position={[-2.8, 2.1, -0.08]}>
                <boxGeometry args={[0.2, 4.2, 0.2]} />
                <meshStandardMaterial color="#334155" roughness={0.6} metalness={0.5} />
              </mesh>
              <mesh position={[2.8, 2.1, -0.08]}>
                <boxGeometry args={[0.2, 4.2, 0.2]} />
                <meshStandardMaterial color="#334155" roughness={0.6} metalness={0.5} />
              </mesh>
              <group position={[0, 5.4, 0]}>
                <Container
                  sizeX={7.8}
                  sizeY={2.8}
                  pixelSize={0.01}
                  fontFamilies={fontFamilies}
                  fontFamily="m6"
                  flexDirection="column"
                  justifyContent="center"
                  gap={8}
                  paddingX={24}
                  paddingY={16}
                  borderRadius={8}
                  borderWidth={4}
                  borderColor={building.trimColor}
                  backgroundColor="#0b0f19"
                  cursor="pointer"
                  onClick={(e) => {
                    e.stopPropagation();
                    openBuilding(building);
                  }}
                >
                  <Text fontSize={28} fontWeight="bold" color={building.trimColor}>
                    {`PACK LOT #${building.buildingNumber} • ${building.tierLabel.toUpperCase()} • ${cars.length} CARS`}
                  </Text>
                  <Text fontSize={44} fontWeight="bold" color="#f8fafc">
                    {packTitle}
                  </Text>
                  <Text fontSize={24} color="#cbd5e1">
                    {`${cardSummary} • CLICK PACK / [E] DRIVE ANY LOT CAR`}
                  </Text>
                </Container>
              </group>
            </group>

            {/* 2–5 Deterministic Driveable Dealership Cars ([E]/[F] to board) */}
            {cars.map((car) => (
              <LotParkedCar key={car.id} spec={car} />
            ))}
          </group>
        );
      })}

      {/* Roadside Cap Milepost Sign marking transition to Open Desert on Right Shoulder */}
      {showCapSign ? (
        <group
          position={[LOT_BUILDING_X + 4.5, capSignY, capSignZ]}
          rotation={[0, Math.PI + 0.3, 0]}
        >
          <mesh position={[-2.6, 1.5, 0]}>
            <boxGeometry args={[0.18, 3.0, 0.18]} />
            <meshStandardMaterial color="#334155" />
          </mesh>
          <mesh position={[2.6, 1.5, 0]}>
            <boxGeometry args={[0.18, 3.0, 0.18]} />
            <meshStandardMaterial color="#334155" />
          </mesh>
          <group position={[0, 4.0, 0.05]}>
            <Container
              sizeX={7.2}
              sizeY={2.2}
              pixelSize={0.01}
              fontFamilies={fontFamilies}
              fontFamily="m6"
              flexDirection="column"
              justifyContent="center"
              alignItems="center"
              gap={8}
              paddingX={22}
              paddingY={16}
              borderRadius={8}
              borderWidth={4}
              borderColor="#f59e0b"
              backgroundColor="#111827"
            >
              <Text fontSize={24} fontWeight="bold" color="#fbbf24">
                {`— ANTE 1 PACK CAP REACHED (${packBuildings.length} MAX) —`}
              </Text>
              <Text fontSize={18} color="#e2e8f0">
                RIGHT SHOULDER: OPEN DESERT AHEAD • LEFT BILLBOARDS CONTINUE -&gt; INFINITY
              </Text>
            </Container>
          </group>
        </group>
      ) : null}
    </group>
  );
}
