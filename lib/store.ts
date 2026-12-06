import { create } from "zustand";
import {
  DEFAULT_DECK,
  DEFAULT_JAML_YAML,
  DEFAULT_SEED,
  normalizeDeck,
  normalizeSeed,
  type JamlFormat,
  type MotelyDeckName,
} from "./jaml";
import {
  normalizeStreamId,
  type Ante1PackBuildingSpec,
  type Ante1StreamId,
  type Ante1SummaryMetadata,
  type DecodedHighwayItem,
} from "./highway-types";
import type { CharacterId, RoomPingEntry } from "./multiplayer-protocol";

export interface HighwayUiStore {
  readonly seed: string;
  readonly deck: MotelyDeckName;
  readonly initialSlot: number;
  readonly activeStream: Ante1StreamId;
  readonly jamlText: string;
  readonly jamlFormat: JamlFormat;
  readonly jamlError: string | null;
  readonly character: CharacterId;
  readonly playerHandle: string;
  readonly activeVehicleGeneOrKey: string;
  readonly ownedJokers: readonly DecodedHighwayItem[];
  readonly dollars: number;
  readonly summary: Ante1SummaryMetadata | null;
  readonly packBuildings: readonly Ante1PackBuildingSpec[];
  readonly selectedCardModal: DecodedHighwayItem | null;
  readonly selectedLotModal: Ante1PackBuildingSpec | null;
  readonly analyzerOpen: boolean;
  readonly launchDialogOpen: boolean;
  readonly controlsOpen: boolean;
  readonly recentPings: readonly RoomPingEntry[];

  setRunConfig: (config: {
    seed: string;
    deck: MotelyDeckName;
    slot?: number;
    stream?: Ante1StreamId;
  }) => void;
  setActiveStream: (stream: Ante1StreamId) => void;
  setJamlText: (text: string, format?: JamlFormat) => void;
  setJamlError: (err: string | null) => void;
  setCharacter: (c: CharacterId) => void;
  setPlayerHandle: (handle: string) => void;
  setActiveVehicleGeneOrKey: (v: string) => void;
  setSessionSnapshot: (snap: {
    summary: Ante1SummaryMetadata;
    packBuildings: readonly Ante1PackBuildingSpec[];
    jamlError: string | null;
  }) => void;
  buyOrClaimItem: (item: DecodedHighwayItem, free?: boolean) => void;
  setSelectedCardModal: (item: DecodedHighwayItem | null) => void;
  setSelectedLotModal: (lot: Ante1PackBuildingSpec | null) => void;
  setAnalyzerOpen: (open: boolean) => void;
  setLaunchDialogOpen: (open: boolean) => void;
  setControlsOpen: (open: boolean) => void;
  pushRoomPing: (ping: RoomPingEntry) => void;
}

export const useHighwayStore = create<HighwayUiStore>((set) => ({
  seed: DEFAULT_SEED,
  deck: DEFAULT_DECK,
  initialSlot: 0,
  activeStream: "shopItems",
  jamlText: DEFAULT_JAML_YAML,
  jamlFormat: "yaml",
  jamlError: null,
  character: "blueprint",
  playerHandle: "JIMBO",
  activeVehicleGeneOrKey: "0x4A91E2B4",
  ownedJokers: [],
  dollars: 24,
  summary: null,
  packBuildings: [],
  selectedCardModal: null,
  selectedLotModal: null,
  analyzerOpen: false,
  launchDialogOpen: false,
  controlsOpen: false,
  recentPings: [],

  setRunConfig: ({ seed, deck, slot, stream }) =>
    set((s) => ({
      seed: normalizeSeed(seed),
      deck: normalizeDeck(deck),
      initialSlot:
        slot !== undefined ? Math.max(0, Math.floor(slot)) : s.initialSlot,
      activeStream: stream ? normalizeStreamId(stream) : s.activeStream,
      ownedJokers: [],
      dollars: 24,
    })),

  setActiveStream: (stream) => set({ activeStream: normalizeStreamId(stream) }),

  setJamlText: (jamlText, jamlFormat) =>
    set((s) => ({
      jamlText,
      jamlFormat: jamlFormat ?? s.jamlFormat,
    })),

  setJamlError: (jamlError) => set({ jamlError }),

  setCharacter: (character) => set({ character }),

  setPlayerHandle: (playerHandle) => set({ playerHandle }),

  setActiveVehicleGeneOrKey: (activeVehicleGeneOrKey) =>
    set({ activeVehicleGeneOrKey }),

  setSessionSnapshot: ({ summary, packBuildings, jamlError }) =>
    set({ summary, packBuildings, jamlError }),

  buyOrClaimItem: (item, free = false) =>
    set((s) => {
      const price = free ? 0 : item.cost;
      if (s.dollars < price) return s;
      const already = s.ownedJokers.some(
        (j) => j.slotIndex === item.slotIndex && j.enumKey === item.enumKey,
      );
      if (already) return s;
      return {
        dollars: s.dollars - price,
        ownedJokers: [...s.ownedJokers.slice(-5), item],
      };
    }),

  setSelectedCardModal: (selectedCardModal) => set({ selectedCardModal }),

  setSelectedLotModal: (selectedLotModal) => set({ selectedLotModal }),

  setAnalyzerOpen: (analyzerOpen) => set({ analyzerOpen }),

  setLaunchDialogOpen: (launchDialogOpen) => set({ launchDialogOpen }),

  setControlsOpen: (controlsOpen) => set({ controlsOpen }),

  pushRoomPing: (ping) =>
    set((s) => ({
      recentPings: [ping, ...s.recentPings].slice(0, 8),
    })),
}));
