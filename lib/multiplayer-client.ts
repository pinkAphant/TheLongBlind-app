import PartySocket from "partysocket";
import {
  POSE_PACKET_BYTES,
  decodePosePacket,
  encodePosePacket,
  formatHighwayRoomId,
  sanitizeHandle,
  type CharacterId,
  type ClientControlMessage,
  type DecodedPosePacket,
  type PeerMeta,
  type RoomPingEntry,
  type ServerControlMessage,
} from "./multiplayer-protocol";
import { partyStatusSignal, peerCountSignal } from "./signals";

export interface PeerPoseTarget {
  slot: number;
  driving: boolean;
  pos: [number, number, number];
  quat: [number, number, number, number];
  speedKmh: number;
  carGeneUint32: number;
  updatedAt: number;
}

type RosterListener = (peers: readonly PeerMeta[]) => void;
type PingListener = (ping: RoomPingEntry) => void;

class HighwayMultiplayerClient {
  private socket: PartySocket | null = null;
  private selfPeerId = "";
  private selfSlot = 0;
  private currentRoomId = "";
  private peersBySlot = new Map<number, PeerMeta>();
  public readonly remotePeerTargets = new Map<number, PeerPoseTarget>();
  private rosterListeners = new Set<RosterListener>();
  private pingListeners = new Set<PingListener>();
  private txBuffer = new ArrayBuffer(POSE_PACKET_BYTES);
  private lastSendMs = 0;
  private lastSentSpeed = 0;

  private ensurePeerId(): string {
    if (this.selfPeerId) return this.selfPeerId;
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      this.selfPeerId = crypto.randomUUID().slice(0, 16);
    } else {
      this.selfPeerId = `peer-${Date.now().toString(36)}`;
    }
    return this.selfPeerId;
  }

  connect(params: {
    seed: string;
    deck: string;
    handle: string;
    character: CharacterId;
    carKeyOrGene: string;
  }): void {
    if (typeof window === "undefined") return;
    const host =
      process.env.NEXT_PUBLIC_PARTY_HOST?.trim() ||
      "thelongblind-party.optimuspi.workers.dev";
    const roomId = formatHighwayRoomId(params.seed, params.deck);

    if (this.socket && this.currentRoomId === roomId) {
      this.sendHello(params.handle, params.character, params.carKeyOrGene);
      return;
    }

    this.disconnect();
    this.currentRoomId = roomId;
    partyStatusSignal.value = "connecting";

    const isLocal =
      host.startsWith("localhost") || host.startsWith("127.0.0.1");

    const sock = new PartySocket({
      host,
      party: "highway",
      room: encodeURIComponent(roomId),
      protocol: isLocal ? "ws" : "wss",
      disableNameValidation: true,
    });
    sock.binaryType = "arraybuffer";

    sock.addEventListener("open", () => {
      partyStatusSignal.value = "online";
      this.sendHello(params.handle, params.character, params.carKeyOrGene);
    });

    sock.addEventListener("close", () => {
      partyStatusSignal.value = "offline";
    });

    sock.addEventListener("error", () => {
      partyStatusSignal.value = "offline";
    });

    sock.addEventListener("message", (event: MessageEvent) => {
      this.handleMessage(event.data);
    });

    this.socket = sock;
  }

  disconnect(): void {
    if (this.socket) {
      try {
        this.socket.close();
      } catch {
        // ignore
      }
      this.socket = null;
    }
    this.selfSlot = 0;
    this.currentRoomId = "";
    this.peersBySlot.clear();
    this.remotePeerTargets.clear();
    peerCountSignal.value = 0;
    this.emitRoster();
  }

  sendHello(
    handle: string,
    character: CharacterId,
    carKeyOrGene: string,
  ): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return;
    const msg: ClientControlMessage = {
      type: "hello",
      peerId: this.ensurePeerId(),
      handle: sanitizeHandle(handle),
      character,
      carKeyOrGene,
    };
    this.socket.send(JSON.stringify(msg));
  }

  sendVehicleChange(carKeyOrGene: string): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return;
    const msg: ClientControlMessage = {
      type: "vehicle_change",
      peerId: this.ensurePeerId(),
      carKeyOrGene,
    };
    this.socket.send(JSON.stringify(msg));
  }

  sendSlotPing(slotIndex: number, label: string): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return;
    const msg: ClientControlMessage = {
      type: "ping_slot",
      peerId: this.ensurePeerId(),
      slotIndex,
      label,
    };
    this.socket.send(JSON.stringify(msg));
  }

  /**
   * Transmits 40-byte binary pose packets at 12 Hz while moving (`>= 0.5 km/h`) and 1 Hz while idle.
   * Zero allocations via reusable `txBuffer`.
   */
  maybeSendLocalPose(pose: Omit<DecodedPosePacket, "slot">): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return;
    const now = performance.now();
    const moving =
      Math.abs(pose.speedKmh) >= 0.8 || Math.abs(this.lastSentSpeed) >= 0.8;
    const minIntervalMs = moving ? 83 : 950;
    if (now - this.lastSendMs < minIntervalMs) return;

    this.lastSendMs = now;
    this.lastSentSpeed = pose.speedKmh;

    const encoded = encodePosePacket(
      {
        ...pose,
        slot: this.selfSlot,
      },
      this.txBuffer,
    );
    try {
      this.socket.send(encoded);
    } catch {
      // ignore transient socket drop
    }
  }

  private handleMessage(data: unknown): void {
    if (data instanceof ArrayBuffer || data instanceof Uint8Array) {
      const decoded = decodePosePacket(data);
      if (!decoded || decoded.slot === 0 || decoded.slot === this.selfSlot) {
        return;
      }
      const existing = this.remotePeerTargets.get(decoded.slot);
      if (existing) {
        existing.driving = decoded.driving;
        existing.pos[0] = decoded.x;
        existing.pos[1] = decoded.y;
        existing.pos[2] = decoded.z;
        existing.quat[0] = decoded.qx;
        existing.quat[1] = decoded.qy;
        existing.quat[2] = decoded.qz;
        existing.quat[3] = decoded.qw;
        existing.speedKmh = decoded.speedKmh;
        existing.carGeneUint32 = decoded.carGeneUint32;
        existing.updatedAt = performance.now();
      } else {
        this.remotePeerTargets.set(decoded.slot, {
          slot: decoded.slot,
          driving: decoded.driving,
          pos: [decoded.x, decoded.y, decoded.z],
          quat: [decoded.qx, decoded.qy, decoded.qz, decoded.qw],
          speedKmh: decoded.speedKmh,
          carGeneUint32: decoded.carGeneUint32,
          updatedAt: performance.now(),
        });
      }
      return;
    }

    if (typeof data !== "string") return;
    let msg: ServerControlMessage;
    try {
      msg = JSON.parse(data) as ServerControlMessage;
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object") return;

    if (msg.type === "welcome") {
      this.selfSlot = msg.selfSlot;
      this.peersBySlot.clear();
      for (const p of msg.peers) {
        if (p.slot !== this.selfSlot) {
          this.peersBySlot.set(p.slot, p);
        }
      }
      for (const ping of msg.recentPings) {
        for (const fn of this.pingListeners) fn(ping);
      }
      this.emitRoster();
      return;
    }

    if (msg.type === "peers") {
      this.peersBySlot.clear();
      for (const p of msg.peers) {
        if (p.slot !== this.selfSlot) {
          this.peersBySlot.set(p.slot, p);
        }
      }
      this.emitRoster();
      return;
    }

    if (msg.type === "peer_join" || msg.type === "peer_update") {
      if (msg.peer.slot !== this.selfSlot) {
        this.peersBySlot.set(msg.peer.slot, msg.peer);
        this.emitRoster();
      }
      return;
    }

    if (msg.type === "peer_leave") {
      this.peersBySlot.delete(msg.slot);
      this.remotePeerTargets.delete(msg.slot);
      this.emitRoster();
      return;
    }

    if (msg.type === "ping_slot") {
      for (const fn of this.pingListeners) fn(msg.ping);
    }
  }

  private emitRoster(): void {
    // +1 includes self when connected
    const others = Array.from(this.peersBySlot.values());
    peerCountSignal.value =
      this.socket && this.socket.readyState === WebSocket.OPEN
        ? others.length + 1
        : others.length;
    for (const fn of this.rosterListeners) {
      fn(others);
    }
  }

  subscribeRoster(fn: RosterListener): () => void {
    this.rosterListeners.add(fn);
    fn(Array.from(this.peersBySlot.values()));
    return () => {
      this.rosterListeners.delete(fn);
    };
  }

  subscribePings(fn: PingListener): () => void {
    this.pingListeners.add(fn);
    return () => {
      this.pingListeners.delete(fn);
    };
  }

  getSocketStatus(): {
    readonly roomId: string;
    readonly selfSlot: number;
    readonly readyState: number;
  } {
    return {
      roomId: this.currentRoomId,
      selfSlot: this.selfSlot,
      readyState: this.socket ? this.socket.readyState : -1,
    };
  }
}

let singletonMp: HighwayMultiplayerClient | null = null;

export function getMultiplayerClient(): HighwayMultiplayerClient {
  if (!singletonMp) {
    singletonMp = new HighwayMultiplayerClient();
  }
  return singletonMp;
}
