"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { damp3, dampQ } from "maath/easing";
import { Container, Text, type FontFamilies } from "@react-three/uikit";
import { useM6FontFamilies } from "@/lib/uikit-font";
import { signal } from "@preact/signals-core";
import { cloneKhrBundle, disposeKhrBundle } from "@khr3/core";
import { compileKolmogorovCarBundle } from "@pinkaphant/kolmo/cars";
import { getMultiplayerClient } from "@/lib/multiplayer-client";
import type { PeerMeta } from "@/lib/multiplayer-protocol";
import { parseVehicleGeneOrFallback } from "@/lib/highway";

function RemotePeerAvatar({
  peer,
  fontFamilies,
}: {
  readonly peer: PeerMeta;
  readonly fontFamilies: FontFamilies;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const carGroupRef = useRef<THREE.Group>(null);
  const walkerMeshRef = useRef<THREE.Mesh>(null);
  const speedTagSig = useMemo(() => signal(`${peer.handle}`), [peer.handle]);
  const initializedRef = useRef(false);

  const carGene = useMemo(
    () => parseVehicleGeneOrFallback(peer.carKeyOrGene),
    [peer.carKeyOrGene],
  );

  const carClone = useMemo(() => {
    const raw = compileKolmogorovCarBundle(carGene, { label: peer.handle });
    return cloneKhrBundle(raw);
  }, [carGene, peer.handle]);

  useEffect(() => {
    return () => {
      disposeKhrBundle(carClone);
    };
  }, [carClone]);

  const targetQuatScratch = useMemo(() => new THREE.Quaternion(), []);

  useFrame((_, rawDelta) => {
    const dt = Math.min(Math.max(rawDelta, 0), 0.1);
    const target = getMultiplayerClient().remotePeerTargets.get(peer.slot);
    const grp = groupRef.current;
    if (!grp || !target) return;

    if (!initializedRef.current) {
      grp.position.set(target.pos[0], target.pos[1], target.pos[2]);
      grp.quaternion.set(
        target.quat[0],
        target.quat[1],
        target.quat[2],
        target.quat[3],
      );
      initializedRef.current = true;
    } else {
      damp3(grp.position, target.pos, 0.12, dt);
      targetQuatScratch.set(
        target.quat[0],
        target.quat[1],
        target.quat[2],
        target.quat[3],
      );
      dampQ(grp.quaternion, targetQuatScratch, 0.12, dt);
    }

    if (carGroupRef.current) {
      carGroupRef.current.visible = target.driving;
    }
    if (walkerMeshRef.current) {
      walkerMeshRef.current.visible = !target.driving;
    }

    const spd = Math.round(Math.abs(target.speedKmh));
    speedTagSig.value =
      spd > 1 ? `${peer.handle} • ${spd} KM/H` : `${peer.handle}`;
  });

  return (
    <group ref={groupRef}>
      <group ref={carGroupRef}>
        <primitive object={carClone.scene} dispose={null} />
      </group>

      <mesh ref={walkerMeshRef} visible={false} position={[0, 0.9, 0]}>
        <capsuleGeometry args={[0.3, 1.0, 6, 12]} />
        <meshStandardMaterial
          color={peer.character === "brainstorm" ? "#f43f5e" : "#38bdf8"}
          roughness={0.5}
        />
      </mesh>

      <group position={[0, 2.55, 0]}>
        <Container
          sizeX={2.6}
          sizeY={0.48}
          pixelSize={0.01}
          fontFamilies={fontFamilies}
          fontFamily="m6"
          alignItems="center"
          justifyContent="center"
          paddingX={10}
          paddingY={4}
          borderRadius={6}
          borderWidth={2}
          borderColor="#38bdf8"
          backgroundColor="rgba(15, 23, 42, 0.88)"
        >
          <Text fontSize={18} fontWeight="bold" color="#f8fafc">
            {speedTagSig}
          </Text>
        </Container>
      </group>
    </group>
  );
}

export function RemotePeers() {
  const [peers, setPeers] = useState<readonly PeerMeta[]>([]);
  const fontFamilies = useM6FontFamilies();

  useEffect(() => {
    return getMultiplayerClient().subscribeRoster((nextPeers) => {
      setPeers(nextPeers);
    });
  }, []);

  return (
    <group name="RemoteMultiplayerPeers">
      {peers.map((peer) => (
        <RemotePeerAvatar
          key={`${peer.slot}-${peer.peerId}`}
          peer={peer}
          fontFamilies={fontFamilies}
        />
      ))}
    </group>
  );
}
