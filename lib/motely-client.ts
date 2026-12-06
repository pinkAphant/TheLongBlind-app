import type { JamlFormat, MotelyDeckName } from "./jaml";
import {
  ANTE1_STREAM_OPTIONS,
  type AllStreamsMap,
  type Ante1InitialWindow,
  type Ante1PackBuildingSpec,
  type Ante1StreamId,
  type Ante1SummaryMetadata,
  type DecodedHighwayItem,
  type SeedSearchHit,
  type SeedSearchMode,
} from "./highway-types";
import type {
  MotelyWorkerRequest,
  MotelyWorkerResponse,
} from "./motely.worker";
import {
  highwayStreamEpoch,
  loadedSlotsSignal,
  searchProgressSignal,
} from "./signals";

export const PAGE_SLOTS = 512;
export const LOOKAHEAD_PREFETCH_SLOTS = 256;

type SessionListener = (snapshot: {
  readonly summary: Ante1SummaryMetadata;
  readonly packBuildings: readonly Ante1PackBuildingSpec[];
  readonly jamlError: string | null;
}) => void;

class MotelyHighwayClient {
  private worker: Worker | null = null;
  private reqCounter = 1;
  private sessionEpoch = 0;
  private loadedSlots = 0;
  private pageInFlight = false;
  private minRequiredSlot = 0;

  private streamBuffers: Record<Ante1StreamId, DecodedHighwayItem[]> =
    this.createEmptyBuffers();
  private summary: Ante1SummaryMetadata | null = null;
  private packBuildings: readonly Ante1PackBuildingSpec[] = [];
  private listeners = new Set<SessionListener>();
  private pendingRpc = new Map<
    number,
    {
      resolve: (res: MotelyWorkerResponse) => void;
      reject: (err: Error) => void;
    }
  >();

  private searchHitListeners = new Set<(hit: SeedSearchHit) => void>();
  private searchDoneListeners = new Set<
    (info: {
      readonly hits: readonly SeedSearchHit[];
      readonly totalSeedsSearched: number;
      readonly elapsedMs: number;
      readonly cancelled: boolean;
    }) => void
  >();

  private createEmptyBuffers(): Record<Ante1StreamId, DecodedHighwayItem[]> {
    const map = {} as Record<Ante1StreamId, DecodedHighwayItem[]>;
    for (const opt of ANTE1_STREAM_OPTIONS) {
      map[opt.id] = [];
    }
    return map;
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const w = new Worker(new URL("./motely.worker.ts", import.meta.url), {
      type: "module",
    });
    w.addEventListener("message", (ev: MessageEvent<MotelyWorkerResponse>) => {
      this.handleWorkerMessage(ev.data);
    });
    if (typeof window !== "undefined") {
      window.addEventListener("beforeunload", () => {
        w.postMessage({
          type: "cancel_search",
          requestId: ++this.reqCounter,
        } satisfies MotelyWorkerRequest);
      });
    }
    this.worker = w;
    return w;
  }

  private handleWorkerMessage(msg: MotelyWorkerResponse): void {
    if (!msg || typeof msg !== "object") return;

    if (msg.type === "ready") {
      return;
    }

    if (msg.type === "session_initialized") {
      this.sessionEpoch = msg.sessionEpoch;
      this.pageInFlight = false;
      this.applyInitialWindow(msg.window);
      const pending = this.pendingRpc.get(msg.requestId);
      if (pending) {
        this.pendingRpc.delete(msg.requestId);
        pending.resolve(msg);
      }
      if (this.loadedSlots < this.minRequiredSlot + LOOKAHEAD_PREFETCH_SLOTS) {
        this.requestNextPageIfNeeded(this.minRequiredSlot);
      }
      return;
    }

    if (msg.type === "page_loaded") {
      if (msg.sessionEpoch !== this.sessionEpoch) return;
      this.pageInFlight = false;
      this.appendStreams(msg.page.streams, msg.page.slotCount);
      if (this.loadedSlots < this.minRequiredSlot + LOOKAHEAD_PREFETCH_SLOTS) {
        this.requestNextPageIfNeeded(this.minRequiredSlot);
      }
      return;
    }

    if (msg.type === "search_progress") {
      searchProgressSignal.value = {
        running: true,
        searchedSeeds: msg.searchedSeeds,
        matchingSeeds: msg.matchingSeeds,
        seedsPerMs: msg.seedsPerMs,
      };
      return;
    }

    if (msg.type === "search_hit") {
      for (const fn of this.searchHitListeners) fn(msg.hit);
      return;
    }

    if (msg.type === "search_done") {
      searchProgressSignal.value = {
        running: false,
        searchedSeeds: msg.totalSeedsSearched,
        matchingSeeds: msg.hits.length,
        seedsPerMs:
          msg.elapsedMs > 0 ? msg.totalSeedsSearched / msg.elapsedMs : 0,
      };
      for (const fn of this.searchDoneListeners) {
        fn({
          hits: msg.hits,
          totalSeedsSearched: msg.totalSeedsSearched,
          elapsedMs: msg.elapsedMs,
          cancelled: msg.cancelled,
        });
      }
      const pending = this.pendingRpc.get(msg.requestId);
      if (pending) {
        this.pendingRpc.delete(msg.requestId);
        pending.resolve(msg);
      }
      return;
    }

    if (msg.type === "error") {
      this.pageInFlight = false;
      searchProgressSignal.value = null;
      const pending = this.pendingRpc.get(msg.requestId);
      if (pending) {
        this.pendingRpc.delete(msg.requestId);
        pending.reject(new Error(msg.message));
      }
      return;
    }

    const pending = this.pendingRpc.get(msg.requestId);
    if (pending) {
      this.pendingRpc.delete(msg.requestId);
      pending.resolve(msg);
    }
  }

  private applyInitialWindow(windowData: Ante1InitialWindow): void {
    this.streamBuffers = this.createEmptyBuffers();
    this.loadedSlots = 0;
    this.summary = windowData.summary;
    this.packBuildings = windowData.packBuildings;
    this.appendStreams(
      windowData.firstPage.streams,
      windowData.firstPage.slotCount,
    );
    for (const fn of this.listeners) {
      fn({
        summary: windowData.summary,
        packBuildings: windowData.packBuildings,
        jamlError: windowData.jamlError,
      });
    }
  }

  private appendStreams(streams: AllStreamsMap, slotCount: number): void {
    for (const opt of ANTE1_STREAM_OPTIONS) {
      const incoming = streams[opt.id];
      if (incoming?.length) {
        this.streamBuffers[opt.id].push(...incoming);
      }
    }
    this.loadedSlots += slotCount;
    loadedSlotsSignal.value = this.loadedSlots;
    highwayStreamEpoch.current += 1;
  }

  private sendRpc(
    build: (requestId: number) => MotelyWorkerRequest,
  ): Promise<MotelyWorkerResponse> {
    const worker = this.ensureWorker();
    const requestId = ++this.reqCounter;
    return new Promise((resolve, reject) => {
      this.pendingRpc.set(requestId, { resolve, reject });
      worker.postMessage(build(requestId));
    });
  }

  async initSession(params: {
    seed: string;
    deck: MotelyDeckName;
    jamlSource?: string;
    initialSlot?: number;
  }): Promise<Ante1InitialWindow> {
    this.minRequiredSlot = Math.max(0, params.initialSlot ?? 0);
    const res = await this.sendRpc((requestId) => ({
      type: "init_session",
      requestId,
      seed: params.seed,
      deck: params.deck,
      jamlSource: params.jamlSource,
      pageSize: PAGE_SLOTS,
    }));
    if (res.type !== "session_initialized") {
      throw new Error("Unexpected worker response on init_session");
    }
    return res.window;
  }

  requestNextPageIfNeeded(currentCameraSlot: number): void {
    this.minRequiredSlot = Math.max(0, currentCameraSlot);
    if (this.sessionEpoch === 0 || this.pageInFlight) return;
    if (this.loadedSlots - currentCameraSlot >= LOOKAHEAD_PREFETCH_SLOTS) {
      return;
    }
    const worker = this.ensureWorker();
    this.pageInFlight = true;
    worker.postMessage({
      type: "fetch_next_page",
      requestId: ++this.reqCounter,
      sessionEpoch: this.sessionEpoch,
    } satisfies MotelyWorkerRequest);
  }

  getStreamItem(
    streamId: Ante1StreamId,
    slotIndex: number,
  ): DecodedHighwayItem | undefined {
    if (slotIndex < 0) return undefined;
    return this.streamBuffers[streamId]?.[slotIndex];
  }

  getLoadedSlotCount(): number {
    return this.loadedSlots;
  }

  getSummary(): Ante1SummaryMetadata | null {
    return this.summary;
  }

  getPackBuildings(): readonly Ante1PackBuildingSpec[] {
    return this.packBuildings;
  }

  subscribeSession(fn: SessionListener): () => void {
    this.listeners.add(fn);
    if (this.summary) {
      fn({
        summary: this.summary,
        packBuildings: this.packBuildings,
        jamlError: null,
      });
    }
    return () => {
      this.listeners.delete(fn);
    };
  }

  async updateJamlFilter(jamlSource: string): Promise<void> {
    await this.sendRpc((requestId) => ({
      type: "update_jaml",
      requestId,
      jamlSource,
    }));
  }

  async checkJaml(jamlSource: string): Promise<{
    readonly ok: boolean;
    readonly format?: JamlFormat;
    readonly normalizedJson?: string;
    readonly normalizedYaml?: string;
    readonly message?: string;
    readonly line?: number | null;
  }> {
    const res = await this.sendRpc((requestId) => ({
      type: "check_jaml",
      requestId,
      jamlSource,
    }));
    if (res.type === "jaml_checked") {
      return res;
    }
    return { ok: false, message: "Unexpected JAML check response", line: null };
  }

  async convertJaml(
    jamlSource: string,
    target: JamlFormat,
  ): Promise<{
    readonly ok: boolean;
    readonly output?: string;
    readonly message?: string;
    readonly line?: number | null;
  }> {
    const res = await this.sendRpc((requestId) => ({
      type: "convert_jaml",
      requestId,
      jamlSource,
      target,
    }));
    if (res.type === "jaml_converted") {
      return res;
    }
    return { ok: false, message: "Unexpected JAML convert response" };
  }

  onSearchHit(fn: (hit: SeedSearchHit) => void): () => void {
    this.searchHitListeners.add(fn);
    return () => {
      this.searchHitListeners.delete(fn);
    };
  }

  onSearchDone(
    fn: (info: {
      readonly hits: readonly SeedSearchHit[];
      readonly totalSeedsSearched: number;
      readonly elapsedMs: number;
      readonly cancelled: boolean;
    }) => void,
  ): () => void {
    this.searchDoneListeners.add(fn);
    return () => {
      this.searchDoneListeners.delete(fn);
    };
  }

  async startSeedSearch(params: {
    jamlSource: string;
    deckOverride?: MotelyDeckName;
    mode?: SeedSearchMode;
    keywords?: readonly string[];
    limit?: number;
  }): Promise<void> {
    searchProgressSignal.value = {
      running: true,
      searchedSeeds: 0,
      matchingSeeds: 0,
      seedsPerMs: 0,
    };
    await this.sendRpc((requestId) => ({
      type: "start_search",
      requestId,
      jamlSource: params.jamlSource,
      deckOverride: params.deckOverride,
      mode: params.mode,
      keywords: params.keywords,
      limit: params.limit ?? 24,
    }));
  }

  cancelSeedSearch(): void {
    if (!this.worker) return;
    this.worker.postMessage({
      type: "cancel_search",
      requestId: ++this.reqCounter,
    } satisfies MotelyWorkerRequest);
  }
}

let singletonClient: MotelyHighwayClient | null = null;

export function getMotelyClient(): MotelyHighwayClient {
  if (!singletonClient) {
    singletonClient = new MotelyHighwayClient();
  }
  return singletonClient;
}
