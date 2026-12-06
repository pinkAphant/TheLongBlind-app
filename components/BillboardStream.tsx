"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { Container, Text } from "@react-three/uikit";
import { useM6FontFamilies } from "@/lib/uikit-font";
import {
  BILLBOARD_POOL_SIZE,
  billboardSignalPool,
  highwayStreamEpoch,
} from "@/lib/signals";
import {
  BILLBOARD_SPACING_M,
  BILLBOARD_START_Z,
  BILLBOARD_X,
  BILLBOARD_YAW_RAD,
  highwayElevationAtZ,
} from "@/lib/highway";
import { getMotelyClient } from "@/lib/motely-client";
import { useHighwayStore } from "@/lib/store";
import { resolveItemSprite, SPRITE_SHEETS, type SpriteSheetKey } from "@/lib/sprites";
import { getHighwayAudio } from "@/lib/audio";

function createNearestAtlasMap(onLoaded?: () => void): Record<SpriteSheetKey, THREE.Texture> {
  const loader = new THREE.TextureLoader();
  const map = {} as Record<SpriteSheetKey, THREE.Texture>;
  for (const key of Object.keys(SPRITE_SHEETS) as SpriteSheetKey[]) {
    const meta = SPRITE_SHEETS[key];
    const tex = loader.load(meta.publicUrl, (loaded) => {
      loaded.magFilter = THREE.NearestFilter;
      loaded.minFilter = THREE.NearestFilter;
      loaded.generateMipmaps = false;
      loaded.colorSpace = THREE.SRGBColorSpace;
      loaded.needsUpdate = true;
      onLoaded?.();
    });
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    map[key] = tex;
  }
  return map;
}

export function BillboardStream() {
  const fontFamilies = useM6FontFamilies();

  const groupRefs = useRef<(THREE.Group | null)[]>(
    Array.from({ length: BILLBOARD_POOL_SIZE }, () => null),
  );
  const beaconRefs = useRef<(THREE.Mesh | null)[]>(
    Array.from({ length: BILLBOARD_POOL_SIZE }, () => null),
  );
  const cardMaterials = useMemo(
    () =>
      Array.from(
        { length: BILLBOARD_POOL_SIZE },
        () =>
          new THREE.MeshBasicMaterial({
            color: "#ffffff",
            transparent: true,
            depthTest: true,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            side: THREE.DoubleSide,
          }),
      ),
    [],
  );
  const cardGeometries = useMemo(
    () =>
      Array.from({ length: BILLBOARD_POOL_SIZE }, () => {
        const geo = new THREE.PlaneGeometry(1.62, 2.18);
        return geo;
      }),
    [],
  );
  const sheetTexturesRef = useRef<Record<SpriteSheetKey, THREE.Texture> | null>(
    null,
  );

  useEffect(() => {
    sheetTexturesRef.current = createNearestAtlasMap(() => {
      assignedSlotsRef.current.fill(-1);
    });
    assignedSlotsRef.current.fill(-1);
    return () => {
      if (sheetTexturesRef.current) {
        for (const tex of Object.values(sheetTexturesRef.current)) {
          tex.dispose();
        }
      }
      for (const m of cardMaterials) m.dispose();
      for (const g of cardGeometries) g.dispose();
    };
  }, [cardMaterials, cardGeometries]);

  const assignedSlotsRef = useRef<Int32Array>(
    new Int32Array(BILLBOARD_POOL_SIZE).fill(-1),
  );
  const renderedEpochsRef = useRef<Int32Array>(
    new Int32Array(BILLBOARD_POOL_SIZE).fill(-1),
  );
  const renderedStreamsRef = useRef<string[]>(
    Array.from({ length: BILLBOARD_POOL_SIZE }, () => ""),
  );

  useFrame((state) => {
    const z = state.camera.position.z;
    const baseSlot = Math.max(
      0,
      Math.floor((z - 96) / BILLBOARD_SPACING_M),
    );
    const activeStream = useHighwayStore.getState().activeStream;
    const client = getMotelyClient();
    const currentEpoch = highwayStreamEpoch.current;

    for (let k = 0; k < BILLBOARD_POOL_SIZE; k++) {
      const targetSlot = baseSlot + k;
      const prevSlot = assignedSlotsRef.current[k];
      const prevEpoch = renderedEpochsRef.current[k];
      const prevStream = renderedStreamsRef.current[k];

      if (
        sheetTexturesRef.current !== null &&
        cardMaterials[k]?.map !== null &&
        prevSlot === targetSlot &&
        prevEpoch === currentEpoch &&
        prevStream === activeStream
      ) {
        continue;
      }

      assignedSlotsRef.current[k] = targetSlot;
      renderedEpochsRef.current[k] = currentEpoch;
      renderedStreamsRef.current[k] = activeStream;

      const worldZ = BILLBOARD_START_Z + targetSlot * BILLBOARD_SPACING_M;
      const roadY = highwayElevationAtZ(worldZ);
      const grp = groupRefs.current[k];
      if (grp) {
        grp.position.set(BILLBOARD_X, roadY, worldZ);
      }

      const sigs = billboardSignalPool[k]!;
      const item = client.getStreamItem(activeStream, targetSlot);

      if (!item) {
        sigs.headerSig.value = `BILLBOARD #${targetSlot + 1}`;
        sigs.titleSig.value = "PAGING STREAM...";
        sigs.metaSig.value = activeStream.toUpperCase();
        sigs.stickerSig.value = "";
        sigs.borderColorSig.value = "#475569";
        sigs.surfaceColorSig.value = "#0f172a";
        sigs.accentColorSig.value = "#94a3b8";
        sigs.beaconScaleYSig.value = 0;
        const beacon = beaconRefs.current[k];
        if (beacon) beacon.visible = false;
        continue;
      }

      const stickers: string[] = [];
      if (item.isEternal) stickers.push("ETERNAL");
      if (item.isPerishable) stickers.push("PERISHABLE");
      if (item.isRental) stickers.push("RENTAL $1");

      sigs.headerSig.value = `SLOT #${targetSlot + 1} • $${item.cost}`;
      sigs.titleSig.value = item.displayName;
      sigs.metaSig.value = item.subtitle;
      sigs.stickerSig.value = stickers.join(" • ");

      if (item.isJamlMatch) {
        sigs.borderColorSig.value = "#fbbf24";
        sigs.surfaceColorSig.value = "#271b07";
        sigs.accentColorSig.value = "#fde047";
        sigs.beaconScaleYSig.value = 1;
      } else if (item.edition !== "None") {
        sigs.borderColorSig.value = "#c084fc";
        sigs.surfaceColorSig.value = "#1b122b";
        sigs.accentColorSig.value = "#e9d5ff";
        sigs.beaconScaleYSig.value = 0;
      } else {
        sigs.borderColorSig.value = "#38bdf8";
        sigs.surfaceColorSig.value = "#0f172a";
        sigs.accentColorSig.value = "#38bdf8";
        sigs.beaconScaleYSig.value = 0;
      }

      const beacon = beaconRefs.current[k];
      if (beacon) {
        beacon.visible = item.isJamlMatch;
      }

      // Update UV sub-rect on pooled PlaneGeometry + NearestFilter atlas texture (zero allocations)
      const slice = resolveItemSprite(
        item.enumKey,
        item.category,
        item.rank,
        item.suit,
      );
      const texMap = sheetTexturesRef.current;
      const mat = cardMaterials[k];
      const geo = cardGeometries[k];
      if (texMap && mat && geo) {
        const sheetTex = texMap[slice.sheet.key];
        if (mat.map !== sheetTex) {
          mat.map = sheetTex;
          mat.needsUpdate = true;
        }
        const uvAttr = geo.attributes.uv as THREE.BufferAttribute;
        const [u0, v0] = slice.uvOffset;
        const [ur, vr] = slice.uvRepeat;
        // PlaneGeometry vertex order: (0,1), (1,1), (0,0), (1,0)
        uvAttr.setXY(0, u0, v0 + vr);
        uvAttr.setXY(1, u0 + ur, v0 + vr);
        uvAttr.setXY(2, u0, v0);
        uvAttr.setXY(3, u0 + ur, v0);
        uvAttr.needsUpdate = true;
      }
    }
  });

  const handleOpenSlot = (poolIndex: number) => {
    const slotIndex = assignedSlotsRef.current[poolIndex];
    if (slotIndex === undefined || slotIndex < 0) return;
    const activeStream = useHighwayStore.getState().activeStream;
    const item = getMotelyClient().getStreamItem(activeStream, slotIndex);
    if (!item) return;
    getHighwayAudio().playCardFlip();
    useHighwayStore.getState().setSelectedCardModal(item);
  };

  return (
    <group name="LeftShoulderBillboardPool">
      {billboardSignalPool.map((sigs, k) => (
        <group
          key={k}
          ref={(el) => {
            groupRefs.current[k] = el;
          }}
          position={[
            BILLBOARD_X,
            4,
            BILLBOARD_START_Z + k * BILLBOARD_SPACING_M,
          ]}
          rotation={[0, BILLBOARD_YAW_RAD, 0]}
        >
          {/* Steel stanchion legs stopping cleanly beneath the jumbo billboard frame */}
          <mesh position={[-2.4, 1.45, -0.08]}>
            <boxGeometry args={[0.2, 2.9, 0.2]} />
            <meshStandardMaterial
              color="#1e293b"
              roughness={0.6}
              metalness={0.5}
            />
          </mesh>
          <mesh position={[2.4, 1.45, -0.08]}>
            <boxGeometry args={[0.2, 2.9, 0.2]} />
            <meshStandardMaterial
              color="#1e293b"
              roughness={0.6}
              metalness={0.5}
            />
          </mesh>

          {/* JAML match vertical sky beacon */}
          <mesh
            ref={(el) => {
              beaconRefs.current[k] = el;
            }}
            visible={false}
            position={[0, 27, -0.15]}
          >
            <cylinderGeometry args={[0.16, 0.38, 48, 8]} />
            <meshBasicMaterial
              color="#fbbf24"
              transparent
              opacity={0.42}
              depthWrite={false}
            />
          </mesh>

          {/* Nearest-neighbor Balatro card sprite mesh flush on left side of jumbo billboard */}
          <mesh
            position={[-2.38, 5.05, 0.06]}
            geometry={cardGeometries[k]}
            material={cardMaterials[k]}
            renderOrder={2}
            onClick={(e) => {
              e.stopPropagation();
              handleOpenSlot(k);
            }}
          />

          {/* Jumbo @react-three/uikit signal-driven highway billboard */}
          <group position={[0, 5.05, 0]}>
            <Container
              sizeX={7.0}
              sizeY={4.1}
              pixelSize={0.01}
              fontFamilies={fontFamilies}
              fontFamily="m6"
              flexDirection="row"
              alignItems="center"
              paddingLeft={222}
              paddingRight={24}
              paddingY={22}
              borderRadius={8}
              borderWidth={5}
              borderColor={sigs.borderColorSig}
              backgroundColor={sigs.surfaceColorSig}
              cursor="pointer"
              onClick={(e) => {
                e.stopPropagation();
                handleOpenSlot(k);
              }}
            >
              <Container flexDirection="column" gap={12} flexGrow={1}>
                <Text
                  fontSize={30}
                  fontWeight="bold"
                  color={sigs.accentColorSig}
                >
                  {sigs.headerSig}
                </Text>
                <Text fontSize={52} fontWeight="bold" color="#f8fafc">
                  {sigs.titleSig}
                </Text>
                <Text fontSize={28} color="#cbd5e1">
                  {sigs.metaSig}
                </Text>
                <Text fontSize={28} fontWeight="bold" color="#fbbf24">
                  {sigs.stickerSig}
                </Text>
              </Container>
            </Container>
          </group>
        </group>
      ))}
    </group>
  );
}
