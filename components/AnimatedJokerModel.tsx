"use client";

import { useEffect, useMemo, useRef } from "react";
import { useAnimations, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { clone as skeletonClone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { ACTOR_GROUND_CLEARANCE, preserveNearestTextures } from "@pinkaphant/kolmo";
import { useEcctrlAnimationStore } from "@pinkaphant/ecctrl/animation";
import type { CharacterId } from "@/lib/multiplayer-protocol";

const MODEL_PATHS: Record<CharacterId, string> = {
  blueprint: "/models/BlueprintJoker-compressed.glb",
  brainstorm: "/models/BrainstormJoker-compressed.glb",
};

useGLTF.preload(MODEL_PATHS.blueprint);
useGLTF.preload(MODEL_PATHS.brainstorm);

export function AnimatedJokerModel({
  character,
}: {
  readonly character: CharacterId;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const url = MODEL_PATHS[character];
  const { scene, animations } = useGLTF(url);

  const clonedScene = useMemo(() => {
    const clone = skeletonClone(scene);
    preserveNearestTextures(clone, false);
    clone.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
    return clone;
  }, [scene]);

  const { actions, clips } = useAnimations(animations, groupRef);

  useEffect(() => {
    if (!clips.length) return;
    const findClip = (...keywords: string[]) => {
      for (const kw of keywords) {
        const hit = clips.find((c) =>
          c.name.toLowerCase().includes(kw.toLowerCase()),
        );
        if (hit) return hit.name;
      }
      return clips[0]?.name ?? "";
    };

    const idleName = findClip("idle", "clip0", "baselayer");
    const walkName = findClip("walking_woman", "walking", "walk") || idleName;
    const runName = findClip("running", "run") || walkName;
    const jumpName = findClip("jump", "bubble_dance") || runName;

    let currentName = idleName;
    actions[currentName]?.reset().fadeIn(0.15).play();

    const unsub = useEcctrlAnimationStore.subscribe((storeState) => {
      const animState = String(storeState.animationState ?? "IDLE");
      const nextName =
        animState === "RUN"
          ? runName
          : animState === "WALK"
            ? walkName
            : animState.startsWith("JUMP")
              ? jumpName
              : idleName;
      if (nextName && nextName !== currentName && actions[nextName]) {
        actions[currentName]?.fadeOut(0.15);
        actions[nextName]!.reset().fadeIn(0.15).play();
        currentName = nextName;
      }
    });

    return () => {
      unsub();
    };
  }, [actions, clips]);

  return (
    <group ref={groupRef} position={[0, -ACTOR_GROUND_CLEARANCE, 0]}>
      <primitive object={clonedScene} scale={1} dispose={null} />
    </group>
  );
}
