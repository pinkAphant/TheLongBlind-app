"use client";

import { useEffect, useState } from "react";
import { Joystick, VirtualButton } from "@pinkaphant/ecctrl/input";

export function MobileControls() {
  const [coarsePointer, setCoarsePointer] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(pointer: coarse)");
    const update = () => setCoarsePointer(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  if (!coarsePointer) return null;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none">
      <div className="pointer-events-auto">
        <Joystick
          id="left"
          joystickWrapperStyle={{ left: 16, bottom: 92 }}
        />
        <VirtualButton
          id="interact"
          label="F"
          buttonWrapperStyle={{ right: 92, bottom: 268 }}
        />
        <VirtualButton
          id="run"
          label="BOOST"
          buttonWrapperStyle={{ right: 20, bottom: 268 }}
        />
        <VirtualButton
          id="brake"
          label="BRAKE"
          buttonWrapperStyle={{ right: 20, bottom: 198 }}
        />
      </div>
    </div>
  );
}
