// 《年关酒馆·十二生肖局》服务端入口：HTTP + WebSocket。
import { createServer } from "node:http";
import { WebSocketServer } from "ws";
import { Hub } from "./hub.ts";
import { Matchmaker } from "./matchmaker.ts";
import { attachGateway } from "./gateway.ts";
import { createStore, MemoryStore, type Store } from "./store.ts";

export interface ServerConfig {
  port: number;
  redisUrl?: string;
  mysqlUrl?: string;
  store?: Store;
}

export interface RunningServer {
  port: number;
  hub: Hub;
  matcher: Matchmaker;
  close(): Promise<void>;
}

export async function startServer(cfg: ServerConfig): Promise<RunningServer> {
  const store = cfg.store ?? (await resolveStore(cfg));
  const hub = new Hub(store);
  const matcher = new Matchmaker(hub);

  const http = createServer((req, res) => {
    if (req.url === "/health") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          ok: true,
          rooms: hub.rooms.size,
          online: hub.connsByUid.size,
          ts: Date.now(),
        }),
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });
  const wss = new WebSocketServer({ server: http, maxPayload: 16 * 1024 });
  const gw = attachGateway(wss, hub, matcher);

  const sweeper = setInterval(() => hub.sweep(), 30_000);
  sweeper.unref?.();

  const listening = Promise.withResolvers<void>();
  http.once("error", (e) => listening.reject(e));
  http.listen(cfg.port, "0.0.0.0", () => listening.resolve());
  await listening.promise;
  const addr = http.address();
  const port = typeof addr === "object" && addr ? addr.port : cfg.port;

  return {
    port,
    hub,
    matcher,
    async close() {
      clearInterval(sweeper);
      await gw.closeAll();
      matcher.dispose();
      for (const room of hub.rooms.values()) room.dispose();
      const closed = Promise.withResolvers<void>();
      http.close(() => closed.resolve());
      http.closeAllConnections?.();
      http.closeIdleConnections?.();
      await closed.promise;
      await store.close().catch(() => {});
    },
  };
}

async function resolveStore(cfg: ServerConfig): Promise<Store> {
  const redisUrl = cfg.redisUrl ?? process.env.REDIS_URL;
  const mysqlUrl = cfg.mysqlUrl ?? process.env.MYSQL_URL;
  if (!redisUrl && !mysqlUrl) return new MemoryStore();
  try {
    return await createStore({ redisUrl, mysqlUrl });
  } catch (e) {
    console.error(
      "[server] external store unavailable, fallback to memory:",
      e instanceof Error ? e.message : String(e),
    );
    return new MemoryStore();
  }
}

// 直接运行：node src/main.ts
const isMain = process.argv[1] && import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  const port = Number(process.env.PORT ?? 8080);
  startServer({ port })
    .then((s) => {
      console.log(`[bieniu] server listening on :${s.port}`);
      const shutdown = () => {
        s.close().finally(() => process.exit(0));
      };
      process.on("SIGINT", shutdown);
      process.on("SIGTERM", shutdown);
    })
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}