// 匹配器：2–4 人首发桌实时联机（等待 1 秒内成局，不足则三位生肖守夜人补齐）+ 单人 1 秒匹配生肖守夜人。
import { QUICK_MATCH_WAIT_MS } from "./protocol.ts";
import type { Conn, Hub } from "./hub.ts";
import { clampRoomSize } from "./rules.ts";

export interface MatchState {
  uid: string;
  name: string;
  conn: Conn;
  size: number;
  joinedAt: number;
}

export class Matchmaker {
  queues = new Map<number, MatchState[]>();
  private timers = new Map<number, () => void>();

  private hub: Hub;
  private now: () => number;

  constructor(hub: Hub, now: () => number = () => Date.now()) {
    this.hub = hub;
    this.now = now;
  }

  /** 加入匹配队列；队列满员立即开局，否则在 deadline 后 AI 补齐。 */
  enqueue(conn: Conn, size: unknown, waitMs: number = QUICK_MATCH_WAIT_MS): void {
    const target = clampRoomSize(size);
    // 同一人重复匹配先移除
    this.remove(conn.uid);
    let q = this.queues.get(target);
    if (!q) {
      q = [];
      this.queues.set(target, q);
    }
    q.push({ uid: conn.uid, name: conn.name, conn, size: target, joinedAt: this.now() });
    if (q.length >= target) {
      const group = q.splice(0, target);
      this.clearTimer(target);
      this.startGroup(target, group, true);
    } else {
      if (!this.timers.has(target)) {
        const cancel = setTimeout(() => this.onWaitExpired(target), waitMs);
        cancel.unref?.();
        this.timers.set(target, () => clearTimeout(cancel));
      }
    }
  }

  private onWaitExpired(size: number): void {
    this.timers.delete(size);
    const q = this.queues.get(size);
    if (!q || q.length === 0) return;
    // 到点：队列中所有真人放进同一个房间，空位用 AI 补齐
    const group = q.splice(0, size);
    this.startGroup(size, group, false);
  }

  private startGroup(size: number, group: MatchState[], full: boolean): void {
    const host = group[0];
    if (!host) return;
    const room = this.hub.createRoom(size, { uid: host.uid, name: host.name });
    for (const m of group) {
      this.hub.joinRoom(room, m.conn, m.name);
    }
    if (!full) {
      // 单人 1 秒匹配：生肖守夜人补满（也适用于不足整桌的小组）
      this.hub.fillAi(room, size);
    }
    // 匹配房自动开局
    for (const s of room.seats) s.ready = true;
    const starter = room.seats.find((s) => !s.ai)?.uid ?? host.uid;
    room.startGame(starter);
  }

  remove(uid: string): void {
    for (const [size, q] of this.queues) {
      const idx = q.findIndex((m) => m.uid === uid);
      if (idx >= 0) q.splice(idx, 1);
      if (q.length === 0) {
        this.clearTimer(size);
        this.queues.delete(size);
      }
    }
  }

  private clearTimer(size: number): void {
    const cancel = this.timers.get(size);
    if (cancel) {
      cancel();
      this.timers.delete(size);
    }
  }

  dispose(): void {
    for (const cancel of this.timers.values()) cancel();
    this.timers.clear();
  }

  /** 测试辅助：查看某队列人数 */
  queueSize(size: number): number {
    return this.queues.get(size)?.length ?? 0;
  }
}