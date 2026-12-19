// 房间注册、连接会话、广播与快照持久化。
import { randomBytes } from "node:crypto";
import {
  AI_NAMES,
  ROOM_TTL_MS,
  type GameEvent,
  type RoomView,
  type S2C,
} from "./protocol.ts";
import { LAST_IGNITE_MS, Room, type RoomSink } from "./room.ts";
import { clampRoomSize } from "./rules.ts";
import type { Store } from "./store.ts";

export interface Conn {
  id: number;
  uid: string;
  name: string;
  roomId: string;
  send(msg: S2C): void;
  close(): void;
}

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function makeCode(rng: () => number = Math.random): string {
  let out = "";
  const bytes = randomBytes(4);
  for (let i = 0; i < 4; i++) out += CODE_CHARS[(bytes[i]! + Math.floor(rng() * CODE_CHARS.length)) % CODE_CHARS.length];
  return out;
}

export class Hub {
  rooms = new Map<string, Room>();
  codes = new Map<string, string>();
  connsByUid = new Map<string, Set<Conn>>();
  userRoom = new Map<string, string>();
  tokens = new Map<string, string>(); // uid -> token
  names = new Map<string, string>(); // uid -> name
  private persistTimers = new Map<string, () => void>();
  private roomSeq = 0;
  private connSeq = 0;

  store: Store;
  private rng: () => number;

  constructor(store: Store, rng: () => number = Math.random) {
    this.store = store;
    this.rng = rng;
  }

  nextConnId(): number {
    return ++this.connSeq;
  }

  /** 登录：带有效 token 复用身份，否则新建。 */
  login(conn: Conn, name: unknown, token: unknown): { uid: string; name: string; tk: string } {
    const uname = sanitizeName(name);
    if (typeof token === "string" && token.length >= 8) {
      for (const [uid, tk] of this.tokens) {
        if (tk === token) {
          const prev = this.names.get(uid) ?? uname;
          const finalName = uname && uname !== "玩家" ? uname : prev;
          this.names.set(uid, finalName);
          conn.uid = uid;
          conn.name = finalName;
          this.addConn(conn);
          return { uid, name: finalName, tk };
        }
      }
    }
    const uid = "u" + randomBytes(5).toString("hex");
    const tk = randomBytes(12).toString("hex");
    const finalName = uname;
    this.tokens.set(uid, tk);
    this.names.set(uid, finalName);
    conn.uid = uid;
    conn.name = finalName;
    this.addConn(conn);
    return { uid, name: finalName, tk };
  }

  private addConn(conn: Conn): void {
    let set = this.connsByUid.get(conn.uid);
    if (!set) {
      set = new Set();
      this.connsByUid.set(conn.uid, set);
    }
    set.add(conn);
  }

  /** 断线：从会话表移除，并通知其所在房间离线。 */
  detachConnection(conn: Conn): void {
    const set = this.connsByUid.get(conn.uid);
    if (set) {
      set.delete(conn);
      if (set.size === 0) this.connsByUid.delete(conn.uid);
    }
    const rid = conn.roomId || this.userRoom.get(conn.uid);
    if (rid) {
      const room = this.rooms.get(rid);
      const stillHere = this.connsByUid.get(conn.uid);
      if (room && !stillHere) room.onOnline(conn.uid, false);
    }
  }

  /** 重连：若该 uid 仍在某个未结束房间，恢复在线并返回房间。 */
  tryRejoin(conn: Conn): Room | null {
    const rid = this.userRoom.get(conn.uid);
    if (!rid) return null;
    const room = this.rooms.get(rid);
    if (!room) {
      this.userRoom.delete(conn.uid);
      return null;
    }
    conn.roomId = rid;
    const inSeats = room.findSeat(conn.uid) >= 0;
    const inSp = room.spectators.some((s) => s.uid === conn.uid);
    if (!inSeats && !inSp) {
      this.userRoom.delete(conn.uid);
      return null;
    }
    room.onOnline(conn.uid, true, conn.name);
    return room;
  }

  createRoom(size: unknown, host: { uid: string; name: string }): Room {
    const sz = clampRoomSize(size);
    let id = "";
    do {
      id = "r" + (++this.roomSeq).toString(36) + randomBytes(3).toString("hex");
    } while (this.rooms.has(id));
    let code = makeCode(this.rng);
    while (this.codes.has(code)) code = makeCode(this.rng);
    const room = new Room({
      id,
      code,
      size: sz,
      hostUid: host.uid,
      rng: this.rng,
      lastLightMs: LAST_IGNITE_MS,
      sink: this.makeSink(),
    });
    this.rooms.set(id, room);
    this.codes.set(code, id);
    return room;
  }

  private makeSink(): RoomSink {
    return {
      event: (room, ev) => this.broadcastEvent(room, ev),
      snapshot: (room) => this.broadcastRoom(room),
      settled: (room, ranks) => {
        this.store.recordSettle(room.id, room.roundNo, ranks).catch((e) => {
          console.error("[hub] settle store failed:", e instanceof Error ? e.message : String(e));
        });
      },
    };
  }

  /** 玩家加入房间（座位或吃瓜席）。返回房间；重名/无效返回 null。 */
  joinRoom(room: Room, conn: Conn, name?: string): Room {
    const n = name ?? conn.name;
    conn.name = n;
    conn.roomId = room.id;
    this.userRoom.set(conn.uid, room.id);
    room.addPlayer(conn.uid, n, { ai: false, online: true });
    return room;
  }

  leaveRoom(conn: Conn): void {
    const rid = conn.roomId || this.userRoom.get(conn.uid);
    if (!rid) return;
    const room = this.rooms.get(rid);
    conn.roomId = "";
    this.userRoom.delete(conn.uid);
    if (room) room.removePlayer(conn.uid);
    conn.send({ t: "left" });
  }

  /** 广播事件到房间内所有在线连接（含观战席）。 */
  broadcastEvent(room: Room, ev: GameEvent): void {
    const eid = room.nextEventId();
    const at = room.clock.now();
    for (const conn of this.roomConns(room)) conn.send({ t: "ev", eid, at, d: ev });
  }

  /** 按各自 uid 生成视图（手牌仅本人可见）并发送 + 节流持久化。 */
  broadcastRoom(room: Room): void {
    const conns = this.roomConns(room);
    if (conns.length > 0) {
      const views = new Map<string, RoomView>();
      for (const conn of conns) {
        let v = views.get(conn.uid);
        if (!v) {
          v = room.viewFor(conn.uid);
          views.set(conn.uid, v);
        }
        conn.send({ t: "room", d: v });
      }
    }
    this.schedulePersist(room);
  }

  roomConns(room: Room): Conn[] {
    const out: Conn[] = [];
    const seen = new Set<Conn>();
    for (const s of room.seats) {
      for (const c of this.connsByUid.get(s.uid) ?? []) {
        if (c.roomId === room.id && !seen.has(c)) {
          seen.add(c);
          out.push(c);
        }
      }
    }
    for (const sp of room.spectators) {
      for (const c of this.connsByUid.get(sp.uid) ?? []) {
        if (c.roomId === room.id && !seen.has(c)) {
          seen.add(c);
          out.push(c);
        }
      }
    }
    return out;
  }

  private schedulePersist(room: Room): void {
    if (this.persistTimers.has(room.id)) return;
    const cancel = setTimeout(() => {
      this.persistTimers.delete(room.id);
      this.store.saveRoom(room.id, room.snapshot()).catch(() => {});
    }, 300);
    cancel.unref?.();
    this.persistTimers.set(room.id, () => clearTimeout(cancel));
  }

  /** 定期清理：全员离线超过 TTL 的房间释放资源。 */
  sweep(now: number = Date.now()): void {
    for (const [id, room] of this.rooms) {
      const hasOnline = room.seats.some((s) => !s.ai && s.online);
      if (hasOnline) {
        room.allOfflineAt = 0;
        continue;
      }
      if (room.allOfflineAt === 0) room.allOfflineAt = now;
      const elapsed = now - room.allOfflineAt;
      if (elapsed >= ROOM_TTL_MS) {
        this.destroyRoom(room);
      }
    }
  }

  destroyRoom(room: Room): void {
    room.dispose();
    this.rooms.delete(room.id);
    this.codes.delete(room.code);
    for (const uid of [...this.userRoom.keys()]) {
      if (this.userRoom.get(uid) === room.id) this.userRoom.delete(uid);
    }
    const cancel = this.persistTimers.get(room.id);
    if (cancel) {
      cancel();
      this.persistTimers.delete(room.id);
    }
    this.store.deleteRoom(room.id).catch(() => {});
  }

  findRoomByCode(code: string): Room | undefined {
    const c = code.trim().toUpperCase();
    const id = this.codes.get(c);
    return id ? this.rooms.get(id) : undefined;
  }

  /** 用 AI 补足房间空位（大厅阶段）。 */
  fillAi(room: Room, targetSize: number): void {
    room.fillWithAi(AI_NAMES, clampRoomSize(targetSize));
  }

}

export function sanitizeName(name: unknown): string {
  if (typeof name !== "string") return "玩家";
  const cleaned = name.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 12);
  return cleaned.length > 0 ? cleaned : "玩家";
}
