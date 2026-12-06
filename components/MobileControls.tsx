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
        <Joystick id="move" />
        <VirtualButton
          id="interact"
          label="F"
          buttonWrapperStyle={{ right: 92, bottom: 92 }}
        />
        <VirtualButton
          id="run"
          label="BOOST"
          buttonWrapperStyle={{ right: 24, bottom: 92 }}
        />
        <VirtualButton
          id="brake"
          label="BRAKE"
          buttonWrapperStyle={{ right: 24, bottom: 24 }}
        />
      </div>
    </div>
  );
}
