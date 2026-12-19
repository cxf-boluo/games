// WebSocket 网关：解析精简 JSON 协议，分发给 Hub / Room / Matchmaker。
import { WebSocketServer, type WebSocket } from "ws";
import type { IncomingMessage } from "node:http";
import { MAX_PLAYERS, MIN_PLAYERS, TABLE_SIZE_HINT, type C2S, type S2C } from "./protocol.ts";
import type { Conn, Hub } from "./hub.ts";
import type { Matchmaker } from "./matchmaker.ts";
import type { Room } from "./room.ts";

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** 边界校验：解析并确认至少带有字符串字段 t，具体字段由各 handler 读取。 */
function decodeMessage(raw: unknown): C2S | null {
  if (typeof raw !== "string") return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || !("t" in parsed) || typeof parsed.t !== "string") {
    return null;
  }
  // 整值边界断言：线上 JSON 字段由 C2S handler 逐项读取（可选字段均为可选）
  return parsed as C2S;
}

interface Session extends Conn {
  ws: WebSocket;
  alive: boolean;
  loggedIn: boolean;
}

export function attachGateway(
  wss: WebSocketServer,
  hub: Hub,
  matcher: Matchmaker,
): { closeAll(): Promise<void>; stats(): { conns: number; rooms: number } } {
  const sessions = new Set<Session>();
  const heartbeat = setInterval(() => {
    for (const s of sessions) {
      if (!s.alive) {
        s.ws.terminate();
        continue;
      }
      s.alive = false;
      try {
        s.ws.ping();
      } catch {
        /* ignore */
      }
    }
  }, 15_000);
  heartbeat.unref?.();

  wss.on("connection", (ws: WebSocket, _req: IncomingMessage) => {
    const conn: Session = {
      id: hub.nextConnId(),
      uid: "",
      name: "玩家",
      roomId: "",
      ws,
      alive: true,
      loggedIn: false,
      send(msg: S2C) {
        if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
      },
      close() {
        ws.close();
      },
    };
    sessions.add(conn);
    ws.on("pong", () => {
      conn.alive = true;
    });
    ws.on("message", (raw) => {
      conn.alive = true;
      const msg = decodeMessage(String(raw));
      if (!msg) {
        conn.send({ t: "err", d: { c: "BAD_JSON", m: "消息格式错误" } });
        return;
      }
      try {
        handleMessage(conn, msg, hub, matcher);
      } catch (e) {
        console.error("[gateway] handle error:", errorMessage(e));
        conn.send({ t: "err", d: { c: "INTERNAL", m: "服务异常" } });
      }
    });
    ws.on("close", () => {
      sessions.delete(conn);
      if (conn.uid) hub.detachConnection(conn);
      matcher.remove(conn.uid);
    });
    ws.on("error", () => {
      /* close 会处理 */
    });
  });

  return {
    async closeAll() {
      clearInterval(heartbeat);
      for (const s of sessions) s.ws.terminate();
      const done = Promise.withResolvers<void>();
      wss.close(() => done.resolve());
      await done.promise;
    },
    stats() {
      return { conns: sessions.size, rooms: hub.rooms.size };
    },
  };
}

function fail(conn: Conn, c: string, m: string): void {
  conn.send({ t: "err", d: { c, m } });
}

function validateRoomSize(conn: Conn, s: unknown): boolean {
  if (s === undefined) return true;
  if (typeof s !== "number" || !Number.isInteger(s) || s < MIN_PLAYERS || s > MAX_PLAYERS) {
    conn.send({ t: "err", d: { c: "BAD_SIZE", m: TABLE_SIZE_HINT } });
    return false;
  }
  return true;
}

export function handleMessage(
  conn: Session,
  msg: C2S,
  hub: Hub,
  matcher: Matchmaker,
): void {
  if (msg.t === "ping") {
    conn.send({ t: "pong" });
    return;
  }

  if (msg.t === "login") {
    const info = hub.login(conn, msg.d?.n, msg.d?.tk);
    conn.loggedIn = true;
    conn.send({ t: "hello", d: { tk: info.tk, u: info.uid, n: info.name } });
    const room = hub.tryRejoin(conn);
    if (room) {
      conn.send({ t: "room", d: room.viewFor(conn.uid) });
    }
    return;
  }

  if (!conn.loggedIn) {
    fail(conn, "NO_LOGIN", "请先登录");
    return;
  }

  const roomOf = (): Room | undefined => {
    const rid = conn.roomId || hub.userRoom.get(conn.uid) || "";
    return rid ? hub.rooms.get(rid) : undefined;
  };

  switch (msg.t) {
    case "quick": {
      if (!validateRoomSize(conn, msg.d?.s)) return;
      if (conn.roomId || hub.userRoom.get(conn.uid)) {
        const room = roomOf();
        if (room && room.phase !== "LOBBY" && room.phase !== "GAME_SETTLE") {
          conn.send({ t: "room", d: room.viewFor(conn.uid) });
          return;
        }
        hub.leaveRoom(conn);
      }
      matcher.enqueue(conn, msg.d?.s, 1000);
      return;
    }
    case "create": {
      if (!validateRoomSize(conn, msg.d?.s)) return;
      if (hub.userRoom.get(conn.uid)) hub.leaveRoom(conn);
      const room = hub.createRoom(msg.d?.s, { uid: conn.uid, name: conn.name });
      hub.joinRoom(room, conn);
      conn.send({ t: "room", d: room.viewFor(conn.uid) });
      return;
    }
    case "join": {
      const code = typeof msg.d?.c === "string" ? msg.d.c : "";
      const room = hub.findRoomByCode(code);
      if (!room) {
        fail(conn, "NO_ROOM", "房间不存在");
        return;
      }
      if (conn.roomId && conn.roomId !== room.id) hub.leaveRoom(conn);
      hub.joinRoom(room, conn);
      return;
    }
    case "ready": {
      const room = roomOf();
      if (!room) return fail(conn, "NO_ROOM", "不在房间");
      room.setReady(conn.uid, msg.d?.r === 1 ? 1 : 0);
      return;
    }
    case "start": {
      const room = roomOf();
      if (!room) return fail(conn, "NO_ROOM", "不在房间");
      // 房主开桌时空位由 生肖守夜人补满；先检查真人准备情况，未准备时不提前塞入 AI
      if (room.phase === "LOBBY" && conn.uid === room.hostUid) {
        const humans = room.seats.filter((s) => !s.ai);
        const allReady = humans.every((s) => s.uid === room.hostUid || s.ready);
        if (allReady && room.seats.length < room.size) hub.fillAi(room, room.size);
      }
      const chk = room.canStart(conn.uid);
      if (!chk.ok) {
        fail(conn, chk.c ?? "CANNOT_START", "无法开始");
        return;
      }
      room.startGame(conn.uid);
      return;
    }
    case "play": {
      const room = roomOf();
      if (!room) return fail(conn, "NO_ROOM", "不在房间");
      if (!room.play(conn.uid, msg.d?.i)) fail(conn, "BAD_PLAY", "出牌不合法");
      return;
    }
    case "chal": {
      const room = roomOf();
      if (!room) return fail(conn, "NO_ROOM", "不在房间");
      if (!room.chal(conn.uid)) fail(conn, "BAD_CHAL", "现在不能质疑");
      return;
    }
    case "pop": {
      const room = roomOf();
      if (!room) return fail(conn, "NO_ROOM", "不在房间");
      if (!room.pop(conn.uid, msg.d?.i)) fail(conn, "BAD_POP", "不能点这里");
      return;
    }
    case "act": {
      const room = roomOf();
      if (!room) return fail(conn, "NO_ROOM", "不在房间");
      if (!room.act(conn.uid, msg.d?.a)) fail(conn, "BAD_ACT", "现在不能做动作");
      return;
    }
    case "react": {
      const room = roomOf();
      if (!room) return fail(conn, "NO_ROOM", "不在房间");
      if (!room.react(conn.uid, msg.d?.r)) fail(conn, "BAD_REACT", "现在不能表态");
      return;
    }
    case "abort": {
      const room = roomOf();
      if (!room) return fail(conn, "NO_ROOM", "不在房间");
      if (!room.abortGame(conn.uid)) fail(conn, "HOST", "只有房主可以结束对局");
      return;
    }
    case "leave": {
      matcher.remove(conn.uid);
      hub.leaveRoom(conn);
      return;
    }
    default:
      fail(conn, "UNKNOWN", "未知操作");
  }
}

export type { Hub, Matchmaker };
