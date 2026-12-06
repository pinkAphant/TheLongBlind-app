export const POSE_OPCODE = 0x01;
export const POSE_PACKET_BYTES = 40;
export const MAX_POSE_PACKET_BYTES = 64;

export const ROOM_ID_RE = /^[A-Z0-9]{1,8}:[A-Za-z]{3,12}$/;

export type CharacterId = "blueprint" | "brainstorm";

export interface PeerMeta {
  readonly peerId: string;
  readonly slot: number;
  readonly handle: string;
  readonly character: CharacterId;
  readonly carKeyOrGene: string;
  readonly joinedAt: number;
}

export interface RoomPingEntry {
  readonly peerId: string;
  readonly handle: string;
  readonly slotIndex: number;
  readonly label: string;
  readonly createdAt: number;
}

export type ClientControlMessage =
  | {
      readonly type: "hello";
      readonly peerId: string;
      readonly handle: string;
      readonly character: CharacterId;
      readonly carKeyOrGene: string;
    }
  | {
      readonly type: "vehicle_change";
      readonly peerId: string;
      readonly carKeyOrGene: string;
    }
  | {
      readonly type: "ping_slot";
      readonly peerId: string;
      readonly slotIndex: number;
      readonly label: string;
    };

export type ServerControlMessage =
  | {
      readonly type: "welcome";
      readonly selfSlot: number;
      readonly roomId: string;
      readonly visitCount: number;
      readonly peers: readonly PeerMeta[];
      readonly recentPings: readonly RoomPingEntry[];
    }
  | {
      readonly type: "peers";
      readonly peers: readonly PeerMeta[];
    }
  | {
      readonly type: "peer_join";
      readonly peer: PeerMeta;
    }
  | {
      readonly type: "peer_update";
      readonly peer: PeerMeta;
    }
  | {
      readonly type: "peer_leave";
      readonly peerId: string;
      readonly slot: number;
    }
  | {
      readonly type: "ping_slot";
      readonly ping: RoomPingEntry;
    }
  | {
      readonly type: "error";
      readonly message: string;
    };

export interface DecodedPosePacket {
  readonly slot: number;
  readonly driving: boolean;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly qx: number;
  readonly qy: number;
  readonly qz: number;
  readonly qw: number;
  readonly speedKmh: number;
  readonly carGeneUint32: number;
}

export function sanitizeHandle(raw: string): string {
  const cleaned = String(raw || "")
    .replace(/[^\x20-\x7E]/g, "")
    .trim()
    .slice(0, 16);
  return cleaned.length > 0 ? cleaned : "DRIVER";
}

export function formatHighwayRoomId(seed: string, deck: string): string {
  const cleanSeed =
    String(seed || "F9111111")
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 8) || "F9111111";
  const cleanDeck =
    String(deck || "Ghost")
      .replace(/[^A-Za-z]/g, "")
      .slice(0, 12) || "Ghost";
  return `${cleanSeed}:${cleanDeck}`;
}

export function isValidHighwayRoomId(roomId: string): boolean {
  return ROOM_ID_RE.test(roomId);
}

export function encodePosePacket(
  pose: DecodedPosePacket,
  outBuffer?: ArrayBuffer,
): ArrayBuffer {
  const buffer =
    outBuffer && outBuffer.byteLength === POSE_PACKET_BYTES
      ? outBuffer
      : new ArrayBuffer(POSE_PACKET_BYTES);
  const view = new DataView(buffer);
  view.setUint8(0, POSE_OPCODE);
  view.setUint8(1, pose.driving ? 1 : 0);
  view.setUint16(2, pose.slot & 0xffff, true);
  view.setFloat32(4, pose.x, true);
  view.setFloat32(8, pose.y, true);
  view.setFloat32(12, pose.z, true);
  view.setFloat32(16, pose.qx, true);
  view.setFloat32(20, pose.qy, true);
  view.setFloat32(24, pose.qz, true);
  view.setFloat32(28, pose.qw, true);
  view.setFloat32(32, pose.speedKmh, true);
  view.setUint32(36, pose.carGeneUint32 >>> 0, true);
  return buffer;
}

export function decodePosePacket(
  input: ArrayBuffer | Uint8Array,
): DecodedPosePacket | null {
  const byteLength = input.byteLength;
  if (byteLength < POSE_PACKET_BYTES || byteLength > MAX_POSE_PACKET_BYTES) {
    return null;
  }
  const view =
    input instanceof Uint8Array
      ? new DataView(input.buffer, input.byteOffset, input.byteLength)
      : new DataView(input);

  const opcode = view.getUint8(0);
  if (opcode !== POSE_OPCODE) return null;

  const flags = view.getUint8(1);
  const slot = view.getUint16(2, true);
  const x = view.getFloat32(4, true);
  const y = view.getFloat32(8, true);
  const z = view.getFloat32(12, true);
  const qx = view.getFloat32(16, true);
  const qy = view.getFloat32(20, true);
  const qz = view.getFloat32(24, true);
  const qw = view.getFloat32(28, true);
  const speedKmh = view.getFloat32(32, true);
  const carGeneUint32 = view.getUint32(36, true);

  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(z) ||
    !Number.isFinite(qx) ||
    !Number.isFinite(qy) ||
    !Number.isFinite(qz) ||
    !Number.isFinite(qw) ||
    !Number.isFinite(speedKmh)
  ) {
    return null;
  }

  return {
    slot,
    driving: (flags & 1) === 1,
    x,
    y,
    z,
    qx,
    qy,
    qz,
    qw,
    speedKmh,
    carGeneUint32,
  };
}
