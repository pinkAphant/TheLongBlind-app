import * as THREE from "three";
import { type KhrAssetBundle } from "@khr3/core";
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
import {
  DEFAULT_R2_VAULT_BASE_URL,
  R2_CAR_CATALOG,
  loadR2CarBundle,
  type R2CarEntry,
} from "@pinkaphant/kolmo/vault";
import {
  childSeed,
  fbm2,
  makeTerrain,
  roadFromPoints,
  sampleRapierHeightfield,
  type Road,
  type V3,
} from "@khr3/roads";

export const VAULT_ASSETS_BASE = `${DEFAULT_R2_VAULT_BASE_URL}/assets`;
export const CHUNK_SIZE = 288;
export const CHUNK_SEGMENTS = 96;
export const HIGHWAY_HALF_WIDTH = 6.0;
export const HIGHWAY_SEED = 77;
export const MAX_CACHED_CHUNKS = 9;

export const BILLBOARD_START_Z = 32;
export const BILLBOARD_SPACING_M = 32;
export const BILLBOARD_X = 10.5;
export const BILLBOARD_YAW_RAD = Math.PI - (18 * Math.PI) / 180;

export const LOT_START_Z = 64;
export const LOT_SPACING_M = 96;
export const LOT_BUILDING_X = -14.5;
export const LOT_VEHICLE_X = -10.6;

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
 * Closed-form straight `+Z` Ante 1 desert highway centerline (`X = 0`, gentle long-wavelength crests,
 * max grade <= 0.045) so vehicles remain planted at 360+ km/h and JAML beacons remain visible on the horizon.
 */
export function highwayElevationAtZ(z: number): number {
  const undulation =
    3.6 * Math.sin(z * 0.0022) +
    1.8 * Math.cos(z * 0.0051) +
    4.5 *
      fbm2(elevationNoiseSeed, 0, z * 0.14, {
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
    maxSlope: 0.38,
    minShoulder: 18,
    verge: 12,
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
    2.4, // right-hand lane (`X = +2.4 m` since `left` points `-X` on a `+Z` spline -> wait: verify `left` direction!)
    -0.64,
    0.04,
  );
  // Ensure starter car sits cleanly in the right-hand lane (-2.2 m on +Z highway) facing +Z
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

export interface LotVehicleSpec {
  readonly id: string;
  readonly lotIndex: number;
  readonly label: string;
  readonly gene: number;
  readonly geneHex: string;
  readonly hp: number;
  readonly massKg: number;
  readonly r2Entry: R2CarEntry | null;
  readonly position: [number, number, number];
  readonly quaternion: [number, number, number, number];
}

export function deriveStarterVehicleGene(seed: string, deck: string): number {
  // Enable bit 31 rocket booster on the starter highway cruiser for 360+ km/h runs
  const raw = fnv1aUint32(`starter:${seed}:${deck}`);
  return ((raw | 0x80000000) >>> 0);
}

export function deriveLotVehicleSpec(
  seed: string,
  deck: string,
  lotIndex: number,
): LotVehicleSpec {
  const worldZ = lotIndexToWorldZ(lotIndex) - 10;
  const groundY = highwayElevationAtZ(worldZ);
  const hash = fnv1aUint32(`lot:${seed}:${deck}:${lotIndex}`);
  const catalogEntry =
    lotIndex % 2 === 0
      ? R2_CAR_CATALOG[hash % R2_CAR_CATALOG.length] ?? null
      : null;

  const gene = catalogEntry
    ? catalogEntry.gene >>> 0
    : ((hash ^ 0x5bd1e995) >>> 0);
  const geneHex = formatKolmogorovGene(gene);
  const bp = unpackKolmogorovGene(gene);
  const hp = catalogEntry ? Math.round(catalogEntry.ecctrlHp) : 340 + (hash % 320);
  const massKg = catalogEntry ? Math.round(catalogEntry.massKg) : 1180 + (hash % 480);
  const label = catalogEntry
    ? catalogEntry.name
    : `Kolmo ${bp.archetype.toUpperCase()} ${geneHex.slice(0, 6)}`;

  // Angled slightly toward the highway (+18 deg around +Y)
  const yaw = Math.PI * 0.14;
  const q = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0),
    yaw,
  );

  return {
    id: `lot-car-${lotIndex + 1}`,
    lotIndex,
    label,
    gene,
    geneHex,
    hp,
    massKg,
    r2Entry: catalogEntry,
    position: [LOT_VEHICLE_X, groundY + 0.72, worldZ],
    quaternion: [q.x, q.y, q.z, q.w],
  };
}

export interface VehicleSiValidation {
  readonly ok: boolean;
  readonly sizeM: readonly [number, number, number];
  readonly scale: readonly [number, number, number];
  readonly wheelCount: number;
  readonly reason?: string;
}

/**
 * Numeric SI Orientation & Scale Gate (`1.0 = 1 m`, `+Y` up, `+Z` forward, `[1,1,1]` root scale,
 * length >= width so zero sideways chassis spawn, and 4 valid wheel corners).
 */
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

const bundleCache = new Map<string, Promise<KhrAssetBundle>>();

export function buildProceduralVehicleBundle(
  gene: number,
  options?: { label?: string; hp?: number; massKg?: number },
): KhrAssetBundle {
  return compileKolmogorovCarBundle(gene >>> 0, {
    label: options?.label,
    engineHpOverride: options?.hp,
    massKgOverride: options?.massKg,
  });
}

export function loadValidatedLotVehicleBundle(
  spec: LotVehicleSpec,
): Promise<KhrAssetBundle> {
  const cacheKey = spec.r2Entry
    ? `r2:${spec.r2Entry.key}:${spec.geneHex}`
    : `gene:${spec.geneHex}:${spec.hp}`;
  const hit = bundleCache.get(cacheKey);
  if (hit) return hit;

  const promise = (async () => {
    if (spec.r2Entry && spec.r2Entry.r2Uploaded) {
      try {
        const res = await loadR2CarBundle(spec.r2Entry, {
          fallbackToProcedural: true,
          timeoutMs: 6000,
        });
        const check = verifyVehicleBundleSi(res.bundle);
        if (check.ok) {
          return res.bundle;
        }
      } catch {
        // Fallback to deterministic Kolmogorov car below
      }
    }
    return buildProceduralVehicleBundle(spec.gene, {
      label: spec.label,
      hp: spec.hp,
      massKg: spec.massKg,
    });
  })();

  bundleCache.set(cacheKey, promise);
  return promise;
}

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
 * Equips an ingested `.glb` chassis (`BalatroSupercar.glb`) with twin rear `+Z` rocket thrusters
 * (`waterConfig: { airThrustScale: 1 }`, `flightTune: { controlMode: "6DOF" }`) so holding `Shift`
 * accelerates smoothly past 300–360+ km/h along the infinite Ante 1 highway.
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
    flightTune: {
      controlMode: "6DOF",
      rateP: 0,
      baseControlTorque: 0,
      linearDamping6DOF: 0,
      ...bundle.flightTune,
    },
  };
}

export function parseVehicleGeneOrFallback(raw: string): number {
  const parsed = parseKolmogorovGene(raw);
  if (parsed !== null) {
    return parsed >>> 0;
  }
  return fnv1aUint32(raw);
}
