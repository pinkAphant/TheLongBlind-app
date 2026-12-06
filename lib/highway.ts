import * as THREE from "three";
import { cloneKhrBundle, type KhrAssetBundle } from "@khr3/core";
import { createMathCarTemplateBundle } from "@khr3/world";
import {
  computeSplineSpawnPose,
  type SurfaceSpawnPose,
} from "@pinkaphant/kolmo";
import {
  compileKolmogorovCarBundle,
  formatKolmogorovGene,
  parseKolmogorovGene,
  unpackKolmogorovGene,
} from "@pinkaphant/kolmo/cars";
import { ingestPlayableGlb } from "@pinkaphant/kolmo/autorig";
import { DEFAULT_VAULT_URL } from "@pinkaphant/kolmo/vault";
import {
  childSeed,
  fbm2,
  makeTerrain,
  roadFromPoints,
  sampleRapierHeightfield,
  type Road,
  type V3,
} from "@khr3/roads";

export const VAULT_ASSETS_BASE = `${DEFAULT_VAULT_URL}/assets`;
export const CHUNK_SIZE = 288;
export const CHUNK_SEGMENTS = 96;
export const HIGHWAY_HALF_WIDTH = 6.0;
export const HIGHWAY_SEED = 77;
export const MAX_CACHED_CHUNKS = 9;

export const BILLBOARD_START_Z = 32;
export const BILLBOARD_SPACING_M = 32;
export const BILLBOARD_X = 11.4;
export const BILLBOARD_YAW_RAD = Math.PI - (16 * Math.PI) / 180;

export const LOT_START_Z = 64;
export const LOT_SPACING_M = 96;
export const LOT_BUILDING_X = -16.0;
export const LOT_VEHICLE_X = -10.8;

const CONTROL_STEP_Z = 72;
const elevationNoiseSeed = childSeed(HIGHWAY_SEED, "ante1-highway-crest");

export function fnv1aUint32(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/**
 * Smooth long-wavelength `+Z` Ante 1 desert highway centerline (`X = 0`, true `680 m` wavelength crests,
 * max grade <= 0.032) so vehicles stay planted at 360+ km/h and distant JAML beacons read clearly.
 */
export function highwayElevationAtZ(z: number): number {
  const undulation =
    3.2 * Math.sin(z * 0.0018) +
    1.5 * Math.cos(z * 0.0041) +
    4.2 *
      fbm2(elevationNoiseSeed, 0, z, {
        wavelength: 680,
        octaves: 3,
        gain: 0.5,
        lacunarity: 2,
      });
  return 4.0 + undulation;
}

export function highwayCenterAtZ(z: number): V3 {
  return [0, highwayElevationAtZ(z), z];
}

export function slotIndexToWorldZ(slotIndex: number): number {
  return BILLBOARD_START_Z + Math.max(0, Math.floor(slotIndex)) * BILLBOARD_SPACING_M;
}

export function worldZToSlotIndex(z: number): number {
  return Math.max(0, Math.floor((z - BILLBOARD_START_Z) / BILLBOARD_SPACING_M));
}

export function spawnWorldZForSlot(slotIndex: number): number {
  if (slotIndex <= 0) return 12;
  return Math.max(8, slotIndexToWorldZ(slotIndex) - 24);
}

export function lotIndexToWorldZ(lotIndex: number): number {
  return LOT_START_Z + Math.max(0, Math.floor(lotIndex)) * LOT_SPACING_M;
}

export function packCapSignWorldZ(totalPackBuildings: number): number {
  const clamped = Math.max(1, Math.min(18, totalPackBuildings));
  return lotIndexToWorldZ(clamped) - 32;
}

export function buildSectorRoad(sectorZ: number, spanSectors = 1): Road {
  const zStart = sectorZ * CHUNK_SIZE;
  const zEnd = (sectorZ + spanSectors) * CHUNK_SIZE;
  const subPts: V3[] = [];
  for (let z = zStart; z <= zEnd + 1e-6; z += 24) {
    subPts.push(highwayCenterAtZ(z));
  }
  return roadFromPoints(subPts, HIGHWAY_HALF_WIDTH, 3);
}

export class HighwayChunkCache {
  private readonly map = new Map<string, Float32Array>();

  constructor(private readonly maxEntries = MAX_CACHED_CHUNKS) {}

  get size(): number {
    return this.map.size;
  }

  getOrBuild(key: string, build: () => Float32Array): Float32Array {
    const hit = this.map.get(key);
    if (hit !== undefined) {
      this.map.delete(key);
      this.map.set(key, hit);
      return hit;
    }
    const created = build();
    this.map.set(key, created);
    while (this.map.size > this.maxEntries) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey === undefined) break;
      this.map.delete(oldestKey);
    }
    return created;
  }
}

export interface Ante1TerrainChunk {
  readonly key: string;
  readonly heights: Float32Array;
  readonly position: [number, number, number];
}

export function buildActiveAnte1Window(
  centerSectorZ: number,
  cache: HighwayChunkCache,
): {
  readonly corridorRoad: Road;
  readonly chunks: readonly Ante1TerrainChunk[];
} {
  const zWindowStart = (centerSectorZ - 2) * CHUNK_SIZE;
  const zWindowEnd = (centerSectorZ + 3) * CHUNK_SIZE;
  const pts: V3[] = [];
  for (let z = zWindowStart; z <= zWindowEnd + 1e-6; z += CONTROL_STEP_Z) {
    pts.push(highwayCenterAtZ(z));
  }
  const corridorLandRoad = roadFromPoints(pts, HIGHWAY_HALF_WIDTH, 3);
  const land = makeTerrain(HIGHWAY_SEED, corridorLandRoad, {
    amplitude: 14,
    noise: { wavelength: 240, octaves: 4, gain: 0.5, lacunarity: 2 },
    maxSlope: 0.36,
    minShoulder: 22,
    verge: 28,
  });

  const visiblePts: V3[] = [];
  const zVisStart = (centerSectorZ - 1) * CHUNK_SIZE;
  const zVisEnd = (centerSectorZ + 2) * CHUNK_SIZE;
  for (let z = zVisStart; z <= zVisEnd + 1e-6; z += 18) {
    visiblePts.push(highwayCenterAtZ(z));
  }
  const corridorRoad = roadFromPoints(visiblePts, HIGHWAY_HALF_WIDTH, 3);

  const chunks: Ante1TerrainChunk[] = [];
  for (let dz = -1; dz <= 1; dz++) {
    const cz = centerSectorZ + dz;
    for (let dx = -1; dx <= 1; dx++) {
      const cx = dx;
      const key = `${cx},${cz}`;
      const heights = cache.getOrBuild(key, () =>
        sampleRapierHeightfield(
          land,
          [cx * CHUNK_SIZE, 0, cz * CHUNK_SIZE],
          CHUNK_SIZE,
          CHUNK_SEGMENTS,
        ),
      );
      chunks.push({
        key,
        heights,
        position: [(cx + 0.5) * CHUNK_SIZE, 0, (cz + 0.5) * CHUNK_SIZE],
      });
    }
  }

  return { corridorRoad, chunks };
}

export function computeStarterSpawnAtSlot(slotIndex: number): {
  readonly carPose: SurfaceSpawnPose;
  readonly actorPos: [number, number, number];
  readonly startZ: number;
  readonly startSectorZ: number;
} {
  const spawnZ = spawnWorldZForSlot(slotIndex);
  const startSectorZ = Math.floor(spawnZ / CHUNK_SIZE);
  const localS = spawnZ - startSectorZ * CHUNK_SIZE;
  const sectorRoad = buildSectorRoad(startSectorZ, 1);
  const carPose = computeSplineSpawnPose(
    sectorRoad,
    Math.max(4, Math.min(sectorRoad.length - 4, localS)),
    2.4,
    -0.64,
    0.04,
  );
  const y = highwayElevationAtZ(spawnZ);
  const alignedPose: SurfaceSpawnPose = {
    position: [-2.2, y + 0.72, spawnZ],
    rotation: carPose.rotation,
    quaternion: carPose.quaternion,
    normal: carPose.normal,
  };
  const actorPos: [number, number, number] = [1.4, y + 0.95, spawnZ];
  return {
    carPose: alignedPose,
    actorPos,
    startZ: spawnZ,
    startSectorZ,
  };
}

export type DealershipCarArchetype = "gt380" | "kolmogorov";

export interface LotVehicleSpec {
  readonly id: string;
  readonly lotIndex: number;
  readonly bayIndex: number;
  readonly archetype: DealershipCarArchetype;
  readonly label: string;
  readonly gene: number;
  readonly geneHex: string;
  readonly hp: number;
  readonly massKg: number;
  readonly position: [number, number, number];
  readonly quaternion: [number, number, number, number];
}

export function deriveStarterVehicleGene(seed: string, deck: string): number {
  const raw = fnv1aUint32(`starter:${seed}:${deck}`);
  return (raw | 0x80000000) >>> 0;
}

/**
 * Generates `2–5` deterministic parked vehicles for an Ante 1 Booster Pack dealership (`#1..#16`),
 * mixing `@khr3/world`'s `KHR-GT380` lofted coupe and single-chassis `uint32` Kolmogorov highway cars.
 */
export function deriveLotDealershipCars(
  seed: string,
  deck: string,
  lotIndex: number,
  offeredCardCount?: number,
): readonly LotVehicleSpec[] {
  const baseHash = fnv1aUint32(`lot:${seed}:${deck}:${lotIndex}`);
  const count =
    offeredCardCount !== undefined && offeredCardCount >= 2
      ? Math.min(5, Math.max(2, offeredCardCount))
      : 2 + (baseHash % 4); // 2..5 cars

  const centerZ = lotIndexToWorldZ(lotIndex) + 3.5;
  const spacingZ = 5.4;
  const startOffsetZ = -((count - 1) * 0.5) * spacingZ;
  const yaw = Math.PI * 0.16;
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  const quat: [number, number, number, number] = [q.x, q.y, q.z, q.w];

  const cars: LotVehicleSpec[] = [];
  for (let bay = 0; bay < count; bay++) {
    const h = fnv1aUint32(`lot:${seed}:${deck}:${lotIndex}:bay:${bay}`);
    const isGt380 = bay === 0 && lotIndex % 2 === 0;
    const gene = ((h ^ 0x5bd1e995) | (bay === count - 1 ? 0x80000000 : 0)) >>> 0;
    const geneHex = formatKolmogorovGene(gene);
    const bp = unpackKolmogorovGene(gene);
    const hp = isGt380 ? 420 : 340 + (h % 320);
    const massKg = isGt380 ? 1300 : 1180 + (h % 460);
    const label = isGt380
      ? `KHR-GT380 Coupe #${lotIndex + 1}`
      : `Kolmo ${bp.archetype.toUpperCase()} ${geneHex.slice(0, 6)}`;
    const wz = centerZ + startOffsetZ + bay * spacingZ;
    const gy = highwayElevationAtZ(wz);
    cars.push({
      id: bay === 0 ? `lot-car-${lotIndex + 1}` : `lot-car-${lotIndex + 1}-${bay + 1}`,
      lotIndex,
      bayIndex: bay,
      archetype: isGt380 ? "gt380" : "kolmogorov",
      label,
      gene,
      geneHex,
      hp,
      massKg,
      position: [LOT_VEHICLE_X, gy + 0.72, wz],
      quaternion: quat,
    });
  }
  return cars;
}

export function deriveLotVehicleSpec(
  seed: string,
  deck: string,
  lotIndex: number,
): LotVehicleSpec {
  return deriveLotDealershipCars(seed, deck, lotIndex)[0]!;
}

export interface VehicleSiValidation {
  readonly ok: boolean;
  readonly sizeM: readonly [number, number, number];
  readonly scale: readonly [number, number, number];
  readonly wheelCount: number;
  readonly reason?: string;
}

export function verifyVehicleBundleSi(
  bundle: KhrAssetBundle,
): VehicleSiValidation {
  bundle.scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(bundle.scene);
  const size = new THREE.Vector3();
  box.getSize(size);
  const scale: [number, number, number] = [
    bundle.scene.scale.x,
    bundle.scene.scale.y,
    bundle.scene.scale.z,
  ];
  const wheelCount = bundle.wheels?.length ?? 0;

  if (
    Math.abs(scale[0] - 1) > 1e-3 ||
    Math.abs(scale[1] - 1) > 1e-3 ||
    Math.abs(scale[2] - 1) > 1e-3
  ) {
    return {
      ok: false,
      sizeM: [size.x, size.y, size.z],
      scale,
      wheelCount,
      reason: `Non-unit root scale: ${scale.join(",")}`,
    };
  }

  if (
    !Number.isFinite(size.x) ||
    !Number.isFinite(size.y) ||
    !Number.isFinite(size.z) ||
    size.x < 0.8 ||
    size.x > 4.5 ||
    size.y < 0.5 ||
    size.y > 4.2 ||
    size.z < 1.8 ||
    size.z > 9.5 ||
    size.z < size.x * 1.05
  ) {
    return {
      ok: false,
      sizeM: [size.x, size.y, size.z],
      scale,
      wheelCount,
      reason: `Out-of-bounds or sideways SI dimensions: [${size.x.toFixed(2)}, ${size.y.toFixed(2)}, ${size.z.toFixed(2)}]`,
    };
  }

  if (wheelCount < 2) {
    return {
      ok: false,
      sizeM: [size.x, size.y, size.z],
      scale,
      wheelCount,
      reason: `Insufficient wheel count (${wheelCount})`,
    };
  }

  return {
    ok: true,
    sizeM: [size.x, size.y, size.z],
    scale,
    wheelCount,
  };
}

/**
 * Strips multi-body breakaway panel joints (`b.joint === null`) so high-speed highway cruisers and
 * parked dealership vehicles mount as a rock-solid single Rapier rigid body with zero panel rattle.
 */
function freezeSingleChassisBodies(raw: KhrAssetBundle): KhrAssetBundle {
  const primaryBodies = raw.bodies.filter((b) => b.joint === null);
  const chassis = primaryBodies[0];
  return {
    ...raw,
    socketPoses: raw.socketPoses ?? {},
    bodies: primaryBodies,
    totalDynamicMass: chassis ? chassis.mass : raw.totalDynamicMass,
    centerOfMass: chassis ? chassis.centerOfMass : raw.centerOfMass,
  };
}

let cachedGt380SingleBody: KhrAssetBundle | null = null;

export function buildGt380HighwayBundle(): KhrAssetBundle {
  if (!cachedGt380SingleBody) {
    const base = createMathCarTemplateBundle();
    const withPoses: KhrAssetBundle = {
      ...base,
      socketPoses: base.socketPoses ?? {},
    };
    cachedGt380SingleBody = freezeSingleChassisBodies(cloneKhrBundle(withPoses));
  }
  return cachedGt380SingleBody;
}

export function buildProceduralVehicleBundle(
  gene: number,
  options?: { label?: string; hp?: number; massKg?: number },
): KhrAssetBundle {
  const raw = compileKolmogorovCarBundle(gene >>> 0, {
    label: options?.label,
    engineHpOverride: options?.hp,
    massKgOverride: options?.massKg,
  });
  return freezeSingleChassisBodies(raw);
}

export function buildLotVehicleBundle(spec: LotVehicleSpec): KhrAssetBundle {
  if (spec.archetype === "gt380") {
    return buildGt380HighwayBundle();
  }
  return buildProceduralVehicleBundle(spec.gene, {
    label: spec.label,
    hp: spec.hp,
    massKg: spec.massKg,
  });
}

const bundleCache = new Map<string, Promise<KhrAssetBundle>>();

export function loadValidatedStarterSupercarBundle(
  fallbackGene: number,
): Promise<KhrAssetBundle> {
  const cacheKey = `starter-balatro-supercar:${formatKolmogorovGene(fallbackGene)}`;
  const hit = bundleCache.get(cacheKey);
  if (hit) return hit;

  const promise = (async () => {
    try {
      const res = await fetch("/models/BalatroSupercar.glb");
      if (res.ok) {
        const ab = await res.arrayBuffer();
        const rigged = await ingestPlayableGlb(ab, {
          targetLengthM: 4.5,
          massKg: 1280,
          engineHorsepower: 680,
        });
        const check = verifyVehicleBundleSi(rigged);
        if (check.ok) {
          return attachRearRocketBoosters(rigged, 1280);
        }
      }
    } catch {
      // Fallback to Kolmogorov rocket cruiser
    }
    return buildProceduralVehicleBundle(fallbackGene, {
      label: "Long Blind Interceptor",
      hp: 680,
      massKg: 1280,
    });
  })();

  bundleCache.set(cacheKey, promise);
  return promise;
}

/**
 * Equips an ingested `.glb` chassis (`BalatroSupercar.glb`) with twin rear `+Z` `ThrustPropeller`s
 * while keeping standard `VELOCITY` wheeled vehicle dynamics (`waterConfig: { airThrustScale: 1 }`
 * handled automatically by `@pinkaphant/kolmo` `<Vehicle>` — never `controlMode: "6DOF"`).
 */
export function attachRearRocketBoosters(
  bundle: KhrAssetBundle,
  massKg = 1280,
): KhrAssetBundle {
  if (bundle.propellers.length > 0) {
    return bundle;
  }
  bundle.scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(bundle.scene);
  const size = new THREE.Vector3();
  box.getSize(size);

  const chassisObj = bundle.bodies[0]?.object ?? bundle.scene;
  const comY = bundle.centerOfMass?.[1] ?? 0.05;
  const zRear = Number.isFinite(box.min.z) ? box.min.z - 0.06 : -2.0;
  const halfTrackX = Math.max(0.32, size.x * 0.26);

  const podMat = new THREE.MeshStandardMaterial({
    color: "#27272a",
    roughness: 0.38,
    metalness: 0.72,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: "#38bdf8",
    emissive: "#0284c7",
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });

  const propellers: KhrAssetBundle["propellers"][number][] = [];
  for (const [suffix, sx] of [
    ["l", 1],
    ["r", -1],
  ] as const) {
    const pName = `booster_${suffix}`;
    const pGrp = new THREE.Group();
    pGrp.name = pName;
    const px = Math.round(sx * halfTrackX * 1000) / 1000;
    const py = Math.round(Math.max(0.08, comY) * 1000) / 1000;
    const pz = Math.round(zRear * 1000) / 1000;
    pGrp.position.set(px, py, pz);
    pGrp.quaternion.set(Math.SQRT1_2, 0, 0, Math.SQRT1_2);

    const nozzle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.105, 0.26, 10),
      podMat,
    );
    pGrp.add(nozzle);
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 0.04, 10),
      glowMat,
    );
    core.position.set(0, -0.13, 0);
    pGrp.add(core);
    chassisObj.add(pGrp);

    propellers.push({
      nodeName: pName,
      object: pGrp,
      position: [px, py, pz],
      quaternion: [Math.SQRT1_2, 0, 0, Math.SQRT1_2],
      maxThrust: Math.round(massKg * 6.4),
      torqueRatio: 0,
      spinVisual: false,
      boostMultiplier: 1.5,
    });
  }

  bundle.scene.updateMatrixWorld(true);
  return {
    ...bundle,
    propellers,
  };
}

export function parseVehicleGeneOrFallback(raw: string): number {
  const parsed = parseKolmogorovGene(raw);
  if (parsed !== null) {
    return parsed >>> 0;
  }
  return fnv1aUint32(raw);
}
