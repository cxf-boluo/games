// 房间快照持久化与结算/战绩存储。
// Redis（可选）+ MySQL（可选）：两者均未配置时退回纯内存，保证本地秒起。
import { Redis } from "ioredis";
import mysql from "mysql2/promise";
import { ROOM_TTL_MS, type RankRow } from "./protocol.ts";

export interface Store {
  saveRoom(id: string, snapshot: unknown): Promise<void>;
  loadRoom(id: string): Promise<Record<string, unknown> | null>;
  deleteRoom(id: string): Promise<void>;
  recordSettle(roomId: string, roundCount: number, ranks: RankRow[]): Promise<void>;
  recordGames(ranks: RankRow[], roomId: string): Promise<void>;
  close(): Promise<void>;
}

/** 内存存储：测试与本地无 Redis/MySQL 时使用 */
export class MemoryStore implements Store {
  rooms = new Map<string, string>();
  settles: Array<{ roomId: string; roundCount: number; ranks: RankRow[] }> = [];
  games: Array<{ uid: string; name: string; place: number; roomId: string }> = [];

  async saveRoom(id: string, snapshot: unknown): Promise<void> {
    this.rooms.set(id, JSON.stringify(snapshot));
  }
  async loadRoom(id: string): Promise<Record<string, unknown> | null> {
    const raw = this.rooms.get(id);
    return raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
  }
  async deleteRoom(id: string): Promise<void> {
    this.rooms.delete(id);
  }
  async recordSettle(roomId: string, roundCount: number, ranks: RankRow[]): Promise<void> {
    this.settles.push({ roomId, roundCount, ranks });
  }
  async recordGames(ranks: RankRow[], roomId: string): Promise<void> {
    for (const r of ranks) this.games.push({ uid: r.u, name: r.n, place: r.pl, roomId });
  }
  async close(): Promise<void> {}
}

export interface StoreConfig {
  redisUrl?: string;
  mysqlUrl?: string;
}

export class RedisStore implements Store {
  private redis: Redis;

  constructor(redis: Redis) {
    this.redis = redis;
  }

  async saveRoom(id: string, snapshot: unknown): Promise<void> {
    await this.redis.set(`bieniu:room:${id}`, JSON.stringify(snapshot), "PX", ROOM_TTL_MS);
  }
  async loadRoom(id: string): Promise<Record<string, unknown> | null> {
    const raw = await this.redis.get(`bieniu:room:${id}`);
    return raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
  }
  async deleteRoom(id: string): Promise<void> {
    await this.redis.del(`bieniu:room:${id}`);
  }
  async recordSettle(roomId: string, roundCount: number, ranks: RankRow[]): Promise<void> {
    // 对局结算写审计日志（可选）
    await this.redis.lpush(
      `bieniu:settle:${roomId}`,
      JSON.stringify({ t: Date.now(), roundCount, ranks }),
    );
  }
  async recordGames(): Promise<void> {}
  async close(): Promise<void> {
    await this.redis.quit();
  }
}

export class MysqlStore implements Store {
  private pool: mysql.Pool;

  constructor(pool: mysql.Pool) {
    this.pool = pool;
  }

  async saveRoom(): Promise<void> {}
  async loadRoom(): Promise<Record<string, unknown> | null> {
    return null;
  }
  async deleteRoom(): Promise<void> {}
  async recordSettle(roomId: string, _roundCount: number, ranks: RankRow[]): Promise<void> {
    // 结算写入 game_record
    const values = ranks.map((r) => [roomId, r.u, r.n, r.pl, new Date()]);
    await this.pool.query(
      "INSERT INTO game_record (room_id, uid, name, place, created_at) VALUES ?",
      [values],
    );
    for (const r of ranks) {
      await this.pool.query(
        "INSERT INTO player_stats (uid, name, games, wins, updated_at) VALUES (?, ?, 1, ?, NOW()) ON DUPLICATE KEY UPDATE games = games + 1, wins = wins + ?, name = VALUES(name), updated_at = NOW()",
        [r.u, r.n, r.pl === 1 ? 1 : 0, r.pl === 1 ? 1 : 0],
      );
    }
  }
  async recordGames(): Promise<void> {}
  async close(): Promise<void> {
    await this.pool.end();
  }
}

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS game_record (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  room_id VARCHAR(64) NOT NULL,
  uid VARCHAR(64) NOT NULL,
  name VARCHAR(64) NOT NULL,
  place TINYINT NOT NULL,
  created_at DATETIME NOT NULL
);
CREATE TABLE IF NOT EXISTS player_stats (
  uid VARCHAR(64) PRIMARY KEY,
  name VARCHAR(64) NOT NULL,
  games INT NOT NULL DEFAULT 0,
  wins INT NOT NULL DEFAULT 0,
  updated_at DATETIME NOT NULL
);
`;

/** 组合存储：有 Redis 用 Redis 存房间，结算优先 MySQL，失败降级日志。 */
export class CompositeStore implements Store {
  private cache: Store;
  private db: Store;

  constructor(cache: Store, db: Store) {
    this.cache = cache;
    this.db = db;
  }
  saveRoom(id: string, snapshot: unknown): Promise<void> {
    return this.cache.saveRoom(id, snapshot).catch(() => {});
  }
  loadRoom(id: string): Promise<Record<string, unknown> | null> {
    return this.cache.loadRoom(id).catch(() => null);
  }
  deleteRoom(id: string): Promise<void> {
    return this.cache.deleteRoom(id).catch(() => {});
  }
  async recordSettle(roomId: string, roundCount: number, ranks: RankRow[]): Promise<void> {
    await this.db.recordSettle(roomId, roundCount, ranks).catch((e) => {
      console.error("[store] recordSettle failed:", e instanceof Error ? e.message : String(e));
    });
    await this.cache.recordSettle(roomId, roundCount, ranks).catch(() => {});
  }
  async recordGames(ranks: RankRow[], roomId: string): Promise<void> {
    await this.db.recordGames(ranks, roomId).catch(() => {});
  }
  async close(): Promise<void> {
    await this.cache.close().catch(() => {});
    await this.db.close().catch(() => {});
  }
}

export async function createStore(cfg: StoreConfig): Promise<Store> {
  const parts: { cache: Store; db: Store } = { cache: new MemoryStore(), db: new MemoryStore() };
  if (cfg.redisUrl) {
    const redis = new Redis(cfg.redisUrl, { lazyConnect: true, maxRetriesPerRequest: 1 });
    await redis.connect();
    parts.cache = new RedisStore(redis);
  }
  if (cfg.mysqlUrl) {
    const url = new URL(cfg.mysqlUrl);
    const pool = mysql.createPool({
      host: url.hostname,
      port: Number(url.port || 3306),
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      database: url.pathname.replace(/^\//, ""),
      connectionLimit: 5,
    });
    await pool.query(SCHEMA_SQL.replace(/;/g, ";\n"));
    parts.db = new MysqlStore(pool);
  }
  return new CompositeStore(parts.cache, parts.db);
}