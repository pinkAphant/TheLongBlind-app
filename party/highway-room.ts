import {
  Server,
  routePartykitRequest,
  type Connection,
  type ConnectionContext,
  type WSMessage,
} from "partyserver";
import {
  MAX_POSE_PACKET_BYTES,
  decodePosePacket,
  encodePosePacket,
  isValidHighwayRoomId,
  sanitizeHandle,
  type CharacterId,
  type ClientControlMessage,
  type PeerMeta,
  type RoomPingEntry,
  type ServerControlMessage,
} from "../lib/multiplayer-protocol";

// `Env` is generated into `party/env.d.ts` via `npm run cf-typegen` (`wrangler types`)

interface ConnLiveMeta {
  slot: number;
  peerId: string;
  handle: string;
  character: CharacterId;
  carKeyOrGene: string;
  joinedAt: number;
  lastZ: number;
  msgWindowStartMs: number;
  msgCountInWindow: number;
}

const MAX_MESSAGES_PER_SEC = 25;
const SPATIAL_INTEREST_DZ_M = 1500;
const MAX_SPATIAL_RECIPIENTS = 24;

function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return true;
  if (origin === "https://thelongblind.app") return true;
  if (/^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin)) return true;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return true;
  return false;
}

function buildCorsHeaders(origin: string | null): Record<string, string> {
  if (origin && !isAllowedOrigin(origin)) {
    return {
      Vary: "Origin",
    };
  }
  const allowOrigin = origin ?? "https://thelongblind.app";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET, POST, HEAD, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, Upgrade",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

export class HighwayRoom extends Server<Env> {
  static override options = { hibernate: false };

  private readonly peersByConnId = new Map<string, ConnLiveMeta>();
  private nextSlot = 1;
  private visitCount = 0;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS room_meta (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          visits INTEGER NOT NULL DEFAULT 0
        );
        INSERT OR IGNORE INTO room_meta (id, visits) VALUES (1, 0);
        CREATE TABLE IF NOT EXISTS room_pings (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          peer_id TEXT NOT NULL,
          handle TEXT NOT NULL,
          slot_index INTEGER NOT NULL,
          label TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
      `);
      const row = this.ctx.storage.sql
        .exec<{ visits: number }>("SELECT visits FROM room_meta WHERE id = 1")
        .one();
      this.visitCount = Number(row?.visits ?? 0);
    });
  }

  private allocateSlot(): number {
    const used = new Set<number>();
    for (const m of this.peersByConnId.values()) {
      used.add(m.slot);
    }
    for (let tries = 0; tries < 65534; tries++) {
      const candidate = ((this.nextSlot + tries - 1) % 65534) + 1;
      if (!used.has(candidate)) {
        this.nextSlot = (candidate % 65534) + 1;
        return candidate;
      }
    }
    return 1;
  }

  private readRecentPings(): RoomPingEntry[] {
    const rows = this.ctx.storage.sql
      .exec<{
        peer_id: string;
        handle: string;
        slot_index: number;
        label: string;
        created_at: number;
      }>(
        "SELECT peer_id, handle, slot_index, label, created_at FROM room_pings ORDER BY id DESC LIMIT 8",
      )
      .toArray();
    return rows.map((r) => ({
      peerId: r.peer_id,
      handle: r.handle,
      slotIndex: r.slot_index,
      label: r.label,
      createdAt: r.created_at,
    }));
  }

  private toPeerMeta(m: ConnLiveMeta): PeerMeta {
    return {
      peerId: m.peerId,
      slot: m.slot,
      handle: m.handle,
      character: m.character,
      carKeyOrGene: m.carKeyOrGene,
      joinedAt: m.joinedAt,
    };
  }

  private sendJson(conn: Connection, payload: ServerControlMessage): void {
    try {
      conn.send(JSON.stringify(payload));
    } catch {
      // Closed socket
    }
  }

  override onConnect(connection: Connection, _ctx: ConnectionContext): void {
    let decodedRoom = this.name;
    try {
      decodedRoom = decodeURIComponent(this.name);
    } catch {
      // keep raw
    }

    if (!isValidHighwayRoomId(decodedRoom)) {
      this.sendJson(connection, {
        type: "error",
        message: `Invalid room name: ${decodedRoom}`,
      });
      connection.close(1008, "Invalid room ID");
      return;
    }

    this.visitCount += 1;
    this.ctx.storage.sql.exec(
      "UPDATE room_meta SET visits = ? WHERE id = 1",
      this.visitCount,
    );

    const slot = this.allocateSlot();
    const now = Date.now();
    const meta: ConnLiveMeta = {
      slot,
      peerId: connection.id,
      handle: `DRIVER-${slot}`,
      character: slot % 2 === 0 ? "brainstorm" : "blueprint",
      carKeyOrGene: "0x8A4F19C2",
      joinedAt: now,
      lastZ: 0,
      msgWindowStartMs: now,
      msgCountInWindow: 0,
    };
    this.peersByConnId.set(connection.id, meta);

    const peers = Array.from(this.peersByConnId.values()).map((p) =>
      this.toPeerMeta(p),
    );
    this.sendJson(connection, {
      type: "welcome",
      selfSlot: slot,
      roomId: decodedRoom,
      visitCount: this.visitCount,
      peers,
      recentPings: this.readRecentPings(),
    });

    this.broadcast(
      JSON.stringify({
        type: "peer_join",
        peer: this.toPeerMeta(meta),
      } satisfies ServerControlMessage),
      [connection.id],
    );
  }

  override onMessage(connection: Connection, message: WSMessage): void {
    const sender = this.peersByConnId.get(connection.id);
    if (!sender) return;

    const now = Date.now();
    if (now - sender.msgWindowStartMs >= 1000) {
      sender.msgWindowStartMs = now;
      sender.msgCountInWindow = 0;
    }
    sender.msgCountInWindow += 1;
    if (sender.msgCountInWindow > MAX_MESSAGES_PER_SEC) {
      return;
    }

    if (typeof message !== "string") {
      const bytes =
        message instanceof ArrayBuffer
          ? new Uint8Array(message)
          : new Uint8Array(
              message.buffer,
              message.byteOffset,
              message.byteLength,
            );
      if (bytes.byteLength > MAX_POSE_PACKET_BYTES) return;
      const decoded = decodePosePacket(bytes);
      if (!decoded) return;

      sender.lastZ = decoded.z;
      const stamped = encodePosePacket({
        ...decoded,
        slot: sender.slot,
      });

      // 1D +Z spatial interest filtering (|dz| <= 1500 m, max 24 nearest peers)
      const candidates: Array<{ conn: Connection; dz: number }> = [];
      for (const conn of this.getConnections()) {
        if (conn.id === connection.id) continue;
        const recipientMeta = this.peersByConnId.get(conn.id);
        if (!recipientMeta) continue;
        const dz = Math.abs(recipientMeta.lastZ - sender.lastZ);
        if (dz <= SPATIAL_INTEREST_DZ_M) {
          candidates.push({ conn, dz });
        }
      }
      if (candidates.length > MAX_SPATIAL_RECIPIENTS) {
        candidates.sort((a, b) => a.dz - b.dz);
        candidates.length = MAX_SPATIAL_RECIPIENTS;
      }
      for (const { conn } of candidates) {
        try {
          conn.send(stamped);
        } catch {
          // Ignore closed socket
        }
      }
      return;
    }

    if (message.length > 2048) return;
    let parsed: ClientControlMessage;
    try {
      parsed = JSON.parse(message) as ClientControlMessage;
    } catch {
      return;
    }
    if (!parsed || typeof parsed !== "object") return;

    if (parsed.type === "hello") {
      sender.peerId =
        typeof parsed.peerId === "string" && parsed.peerId.length <= 48
          ? parsed.peerId
          : connection.id;
      sender.handle = sanitizeHandle(parsed.handle);
      sender.character =
        parsed.character === "brainstorm" ? "brainstorm" : "blueprint";
      sender.carKeyOrGene = String(parsed.carKeyOrGene || "0x8A4F19C2").slice(
        0,
        64,
      );

      const peers = Array.from(this.peersByConnId.values()).map((p) =>
        this.toPeerMeta(p),
      );
      this.sendJson(connection, { type: "peers", peers });
      this.broadcast(
        JSON.stringify({
          type: "peer_update",
          peer: this.toPeerMeta(sender),
        } satisfies ServerControlMessage),
        [connection.id],
      );
      return;
    }

    if (parsed.type === "vehicle_change") {
      sender.carKeyOrGene = String(parsed.carKeyOrGene || "0x8A4F19C2").slice(
        0,
        64,
      );
      this.broadcast(
        JSON.stringify({
          type: "peer_update",
          peer: this.toPeerMeta(sender),
        } satisfies ServerControlMessage),
        [connection.id],
      );
      return;
    }

    if (parsed.type === "ping_slot") {
      const slotIndex = Math.max(
        0,
        Math.min(10_000_000, Math.floor(Number(parsed.slotIndex) || 0)),
      );
      const label = String(parsed.label || `Slot #${slotIndex + 1}`)
        .replace(/[^\x20-\x7E]/g, "")
        .slice(0, 64);
      const ping: RoomPingEntry = {
        peerId: sender.peerId,
        handle: sender.handle,
        slotIndex,
        label,
        createdAt: now,
      };
      this.ctx.storage.sql.exec(
        "INSERT INTO room_pings (peer_id, handle, slot_index, label, created_at) VALUES (?, ?, ?, ?, ?)",
        ping.peerId,
        ping.handle,
        ping.slotIndex,
        ping.label,
        ping.createdAt,
      );
      this.ctx.storage.sql.exec(
        "DELETE FROM room_pings WHERE id NOT IN (SELECT id FROM room_pings ORDER BY id DESC LIMIT 16)",
      );
      this.broadcast(
        JSON.stringify({
          type: "ping_slot",
          ping,
        } satisfies ServerControlMessage),
      );
    }
  }

  override onClose(connection: Connection): void {
    const departed = this.peersByConnId.get(connection.id);
    this.peersByConnId.delete(connection.id);
    if (departed) {
      this.broadcast(
        JSON.stringify({
          type: "peer_leave",
          peerId: departed.peerId,
          slot: departed.slot,
        } satisfies ServerControlMessage),
        [connection.id],
      );
    }
  }

  override onRequest(request: Request): Response {
    let decodedRoom = this.name;
    try {
      decodedRoom = decodeURIComponent(this.name);
    } catch {
      // keep raw
    }
    return Response.json({
      ok: true,
      room: decodedRoom,
      activePeers: this.peersByConnId.size,
      visitCount: this.visitCount,
      recentPings: this.readRecentPings(),
    });
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get("Origin");
    const corsHeaders = buildCorsHeaders(origin);

    if (request.method === "OPTIONS") {
      if (origin && !isAllowedOrigin(origin)) {
        return new Response("Forbidden Origin", {
          status: 403,
          headers: corsHeaders,
        });
      }
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const url = new URL(request.url);
    // Support `/parties/highway/<room>` -> `HighwayRoom` binding cleanly
    let routedReq = request;
    if (url.pathname.startsWith("/parties/highway/")) {
      const rewritten = new URL(request.url);
      rewritten.pathname = url.pathname.replace(
        /^\/parties\/highway\//,
        "/parties/highway-room/",
      );
      routedReq = new Request(rewritten.toString(), request);
    }

    const partyRes = await routePartykitRequest(routedReq, env, {
      cors: corsHeaders,
      onBeforeConnect: (req, lobby) => {
        if (origin && !isAllowedOrigin(origin)) {
          return new Response("Forbidden Origin", {
            status: 403,
            headers: corsHeaders,
          });
        }
        let decoded = lobby.name;
        try {
          decoded = decodeURIComponent(lobby.name);
        } catch {
          // ignore
        }
        if (!isValidHighwayRoomId(decoded)) {
          return new Response("Invalid seed:deck room identifier", {
            status: 400,
            headers: corsHeaders,
          });
        }
        return req;
      },
    });

    if (partyRes) {
      return partyRes;
    }

    if (url.pathname === "/" || url.pathname === "/health") {
      return Response.json(
        {
          service: "thelongblind-party",
          status: "ok",
          durableObject: "HighwayRoom",
        },
        { headers: corsHeaders },
      );
    }

    return new Response("Not Found", { status: 404, headers: corsHeaders });
  },
};
