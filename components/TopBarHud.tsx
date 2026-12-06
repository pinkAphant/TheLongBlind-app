"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Badge, Button, Panel, Select, Tooltip } from "jaml-ui";
import { useHighwayStore } from "@/lib/store";
import { ANTE1_STREAM_OPTIONS, type Ante1StreamId } from "@/lib/highway-types";
import {
  activeSlotSignal,
  loadedSlotsSignal,
  nearbyLotSignal,
  odometerKmSignal,
  partyStatusSignal,
  peerCountSignal,
} from "@/lib/signals";
import { getHighwayAudio } from "@/lib/audio";
import { OfflineBadge } from "./OfflineBadge";

export function TopBarHud() {
  const seed = useHighwayStore((s) => s.seed);
  const deck = useHighwayStore((s) => s.deck);
  const activeStream = useHighwayStore((s) => s.activeStream);
  const dollars = useHighwayStore((s) => s.dollars);
  const ownedJokers = useHighwayStore((s) => s.ownedJokers);
  const analyzerOpen = useHighwayStore((s) => s.analyzerOpen);
  const jamlError = useHighwayStore((s) => s.jamlError);
  const packBuildings = useHighwayStore((s) => s.packBuildings);

  const setActiveStream = useHighwayStore((s) => s.setActiveStream);
  const setAnalyzerOpen = useHighwayStore((s) => s.setAnalyzerOpen);
  const setLaunchDialogOpen = useHighwayStore((s) => s.setLaunchDialogOpen);
  const setSelectedLotModal = useHighwayStore((s) => s.setSelectedLotModal);

  const odometerDomRef = useRef<HTMLSpanElement>(null);
  const slotDomRef = useRef<HTMLSpanElement>(null);
  const peersDomRef = useRef<HTMLSpanElement>(null);

  const [copied, setCopied] = useState(false);
  const [nearbyPrompt, setNearbyPrompt] = useState(nearbyLotSignal.value);
  const [partyStatus, setPartyStatus] = useState(partyStatusSignal.value);

  // Imperative signal subscriptions outside React's 60 Hz render loop
  useEffect(() => {
    const unsubOdo = odometerKmSignal.subscribe((val) => {
      if (odometerDomRef.current) odometerDomRef.current.textContent = val;
    });
    const unsubSlot = activeSlotSignal.subscribe((slot) => {
      if (slotDomRef.current) {
        slotDomRef.current.textContent = `SLOT #${slot + 1} / ${loadedSlotsSignal.value}`;
      }
    });
    const unsubLoaded = loadedSlotsSignal.subscribe((loaded) => {
      if (slotDomRef.current) {
        slotDomRef.current.textContent = `SLOT #${activeSlotSignal.value + 1} / ${loaded}`;
      }
    });
    const unsubPeers = peerCountSignal.subscribe((count) => {
      if (peersDomRef.current) {
        peersDomRef.current.textContent = `${count} DRIVER${count === 1 ? "" : "S"}`;
      }
    });
    const unsubNearby = nearbyLotSignal.subscribe((lot) => {
      setNearbyPrompt(lot);
    });
    const unsubParty = partyStatusSignal.subscribe((st) => {
      setPartyStatus(st);
    });
    return () => {
      unsubOdo();
      unsubSlot();
      unsubLoaded();
      unsubPeers();
      unsubNearby();
      unsubParty();
    };
  }, []);

  // Keyboard shortcuts: [Tab] toggles Analyzer, [E] opens nearby pack building
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);

      if (e.code === "KeyJ" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (!inInput) {
          e.preventDefault();
          setAnalyzerOpen(!useHighwayStore.getState().analyzerOpen);
        }
        return;
      }

      if ((e.key === "e" || e.key === "E") && !inInput) {
        const prompt = nearbyLotSignal.value;
        if (prompt) {
          const found = useHighwayStore
            .getState()
            .packBuildings.find((b) => b.buildingNumber === prompt.buildingNumber);
          if (found) {
            e.preventDefault();
            getHighwayAudio().playBoosterOpen();
            setSelectedLotModal(found);
          }
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [setAnalyzerOpen, setSelectedLotModal]);

  const streamSelectItems = useMemo(
    () =>
      ANTE1_STREAM_OPTIONS.map((opt) => ({
        value: opt.id,
        label: `${opt.group}: ${opt.label}`,
      })),
    [],
  );

  const handleCopyShareLink = async () => {
    const url = new URL(window.location.href);
    url.searchParams.set("seed", seed);
    url.searchParams.set("deck", deck);
    url.searchParams.set("slot", String(activeSlotSignal.value));
    url.searchParams.set("stream", activeStream);
    try {
      await navigator.clipboard.writeText(url.toString());
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard rejection
    }
  };

  return (
    <>
      <div className="fixed bottom-3 left-3 right-52 z-20 pointer-events-none flex flex-wrap items-end justify-between gap-2.5">
        <Panel className="pointer-events-auto px-3 py-2 flex flex-wrap items-center gap-2.5 max-w-full">
          <Tooltip content="Change Seed, Deck, or Driver Rig">
            <Button
              tone="orange"
              size="sm"
              onClick={() => setLaunchDialogOpen(true)}
            >
              {seed} • {deck}
            </Button>
          </Tooltip>

          <Badge tone="orange" size="sm">
            GOLD STAKE
          </Badge>

          <Tooltip content="Copy deep-link URL with current slot & stream">
            <Button tone="blue" size="xs" onClick={handleCopyShareLink}>
              {copied ? "Copied Link!" : "Share URL"}
            </Button>
          </Tooltip>

          <div className="w-56 sm:w-68">
            <Select<Ante1StreamId>
              label="Left Billboard Stream"
              items={streamSelectItems}
              value={activeStream}
              onValueChange={(next) => {
                if (next) {
                  getHighwayAudio().playCardFlip();
                  setActiveStream(next);
                  const url = new URL(window.location.href);
                  url.searchParams.set("stream", next);
                  window.history.replaceState(null, "", url.toString());
                }
              }}
            />
          </div>
        </Panel>

        <Panel className="pointer-events-auto px-3 py-2 flex flex-wrap items-center gap-2.5">
          <OfflineBadge />

          <Badge
            tone={
              partyStatus === "online"
                ? "green"
                : partyStatus === "connecting"
                  ? "blue"
                  : "red"
            }
            size="sm"
          >
            <span ref={peersDomRef}>1 DRIVER</span>
          </Badge>

          <Badge tone="blue" size="sm">
            <span ref={odometerDomRef} className="font-mono tabular-nums">
              0.00 km
            </span>
          </Badge>

          <Badge tone="purple" size="sm">
            <span ref={slotDomRef} className="font-mono tabular-nums">
              SLOT #1 / 512
            </span>
          </Badge>

          <Badge tone="green" size="sm">
            ${dollars} • {ownedJokers.length}/6 JOKERS
          </Badge>

          <Badge tone="blue" size="sm">
            [Tab] Studio
          </Badge>

          <Button
            tone={jamlError ? "red" : analyzerOpen ? "purple" : "blue"}
            size="sm"
            onClick={() => setAnalyzerOpen(!analyzerOpen)}
          >
            {analyzerOpen ? "Close JAML [J]" : "JAML & Search [J]"}
          </Button>
        </Panel>
      </div>

      {nearbyPrompt ? (
        <div
          className={`fixed bottom-24 z-20 pointer-events-auto transition-all ${
            analyzerOpen
              ? "left-3"
              : "left-1/2 -translate-x-1/2"
          }`}
        >
          <Panel className="px-4 py-2.5 flex items-center gap-3">
            <div className="text-xs font-mono">
              <div className="font-semibold text-amber-300">
                Shop #{nearbyPrompt.buildingNumber}: {nearbyPrompt.packTitle}
              </div>
              <div className="opacity-80">
                {nearbyPrompt.tierLabel} • Car: {nearbyPrompt.carLabel} ([F] Board)
              </div>
            </div>
            <Button
              tone="green"
              size="sm"
              onClick={() => {
                const found = packBuildings.find(
                  (b) => b.buildingNumber === nearbyPrompt.buildingNumber,
                );
                if (found) {
                  getHighwayAudio().playBoosterOpen();
                  setSelectedLotModal(found);
                }
              }}
            >
              Inspect Pack [E]
            </Button>
          </Panel>
        </div>
      ) : null}
    </>
  );
}
