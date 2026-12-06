import { signal, type Signal } from "@preact/signals-core";

export const BILLBOARD_POOL_SIZE = 18;

export interface BillboardSignalSlot {
  readonly headerSig: Signal<string>;
  readonly titleSig: Signal<string>;
  readonly metaSig: Signal<string>;
  readonly stickerSig: Signal<string>;
  readonly borderColorSig: Signal<string>;
  readonly surfaceColorSig: Signal<string>;
  readonly accentColorSig: Signal<string>;
  readonly beaconScaleYSig: Signal<number>;
  readonly visibleSig: Signal<boolean>;
}

export interface NearbyLotPrompt {
  readonly buildingNumber: number;
  readonly packTitle: string;
  readonly tierLabel: string;
  readonly statusLabel: string;
  readonly carLabel: string;
}

export interface SearchProgressSnapshot {
  readonly running: boolean;
  readonly searchedSeeds: number;
  readonly matchingSeeds: number;
  readonly seedsPerMs: number;
}

export const billboardSignalPool: readonly BillboardSignalSlot[] = Array.from(
  { length: BILLBOARD_POOL_SIZE },
  (_, index) => ({
    headerSig: signal(`SLOT #${index + 1}`),
    titleSig: signal("BOOTING PRNG..."),
    metaSig: signal("ANTE 1 • GOLD STAKE"),
    stickerSig: signal(""),
    borderColorSig: signal("#334155"),
    surfaceColorSig: signal("#0f172a"),
    accentColorSig: signal("#38bdf8"),
    beaconScaleYSig: signal(0),
    visibleSig: signal(true),
  }),
);

// Non-reactive mutable epoch counter bumped whenever Worker stream items or JAML matches update
export const highwayStreamEpoch = { current: 0 };

export const nearbyLotSignal: Signal<NearbyLotPrompt | null> = signal(null);
export const odometerKmSignal: Signal<string> = signal("0.00 km");
export const activeSlotSignal: Signal<number> = signal(0);
export const loadedSlotsSignal: Signal<number> = signal(0);
export const peerCountSignal: Signal<number> = signal(0);
export const partyStatusSignal: Signal<"connecting" | "online" | "offline"> =
  signal("connecting");
export const searchProgressSignal: Signal<SearchProgressSnapshot | null> =
  signal(null);
